import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {cargarTypescript} from '../scripts/cargar-typescript.mjs';

const perfil={id:randomUUID(),clinica_id:randomUUID(),rol:'ADMIN',estado:'Activo'};
const vacios={ventasBrutas:0,efectivo:0,tarjeta:0,transferencia:0,credito:0,comisionPOS:0,saldoCobrar:0,abonadoCuentas:0,montoAbonos:0};
function preparar({n=1001,meta=m=>m,pagina=p=>p,fallo=false,falloLiberar=false,tamano=500}={}){
    const llamadas=[],paciente=randomUUID(),cuenta=randomUUID();
    const datos={
        pacientes:Array.from({length:n},(_,i)=>({id:i===n-1?paciente:randomUUID(),clinica_id:perfil.clinica_id,nombre:i===n-1?'Paciente antiguo pendiente':'Paciente '+i,creado_en:i===n-1?'2000-01-01':'2026-12-05'})),
        ventas:Array.from({length:n},()=>({id:randomUUID(),clinica_id:perfil.clinica_id,paciente_id:paciente,fecha:'2026-12-05',hora:'09:00',estado:'Pagada',tipo_cobro:'Venta',total:1.01,efectivo:1.01})),
        cuentas_cobrar:Array.from({length:n},(_,i)=>({id:i===n-1?cuenta:randomUUID(),clinica_id:perfil.clinica_id,paciente_id:paciente,fecha:i===n-1?'2000-01-01':'2026-12-05',saldo:i===n-1?250:0,abonado:0,estado:i===n-1?'Pendiente':'Pagada'})),
        abonos_cuentas_cobrar:Array.from({length:n},(_,i)=>({id:randomUUID(),clinica_id:perfil.clinica_id,paciente_id:paciente,cuenta_id:cuenta,fecha:'2026-12-05',hora:'09:00',orden_cobro:i+1,monto:1,estado:'Activo'})),
    };
    let filas=[];
    const cliente={from:()=>{throw Error('Consulta limitada sin captura');},rpc:async(nombre,p)=>{
        assert.equal(nombre,'gestionar_lectura_operativa');llamadas.push(p);
        if(p.p_accion==='liberar'){if(falloLiberar)throw Error('Sin red al liberar');return {data:{liberado:true},error:null};}
        if(p.p_accion==='preparar'){
            filas=p.p_tablas.flatMap(tabla=>(datos[tabla]||[]).filter(d=>(!p.p_filtros.paciente_id||(tabla==='pacientes'?d.id:d.paciente_id)===p.p_filtros.paciente_id)&&(!p.p_filtros.cuenta_id||d.cuenta_id===p.p_filtros.cuenta_id)&&(!p.p_filtros.desde||d.fecha>=p.p_filtros.desde)&&(!p.p_filtros.hasta||d.fecha<=p.p_filtros.hasta)).map(datos=>({tabla,datos}))).map((x,i)=>({...x,orden:i+1}));
            const sum=(t,k)=>filas.filter(f=>f.tabla===t).reduce((a,f)=>a+Math.round(Number(f.datos[k]||0)*100),0)/100;
            const m={id:p.p_solicitud,tipo:'operativa',clinicaId:perfil.clinica_id,perfilId:perfil.id,rol:perfil.rol,capturadoEn:'2026-12-05T22:00:00Z',tablasSolicitadas:p.p_tablas,filtros:p.p_filtros,totalFilas:filas.length,tablas:p.p_tablas.map(tabla=>({tabla,registros:filas.filter(f=>f.tabla===tabla).length})),totales:{...vacios,ventasBrutas:sum('ventas','total'),efectivo:sum('ventas','efectivo'),saldoCobrar:sum('cuentas_cobrar','saldo'),montoAbonos:sum('abonos_cuentas_cobrar','monto')}};
            meta(m);return {data:m,error:null};
        }
        if(fallo&&p.p_cursor>0)return {data:null,error:{message:'Página interrumpida'}};
        return {data:pagina(structuredClone(filas.slice(p.p_cursor,p.p_cursor+tamano)),p.p_cursor),error:null};
    }};
    const dependencias={'@/lib/supabase/client':{crearClienteSupabase:()=>cliente},'@/lib/supabase/perfil':{obtenerPerfilActual:async()=>({perfil,error:null})},'@/lib/supabase/operaciones':{}};
    const lib=cargarTypescript('src/lib/supabase/listasOperativas.ts',dependencias);
    return {lib,dependencias,llamadas,datos,paciente,cuenta};
}

for(const n of [1001,10005])test(`C01: cargadores originales recuperan ${n} pacientes, ventas y cuentas, incluida la deuda antigua de 250`,async()=>{
    const p=preparar({n}),finanzas=cargarTypescript('src/lib/supabase/finanzas.ts',p.dependencias),pacientes=cargarTypescript('src/lib/supabase/pacientes.ts',p.dependencias);
    const pacientesLeidos=await pacientes.listarPacientesSupabase(),ventas=await finanzas.listarVentasSupabase(),cuentas=await finanzas.listarCuentasCobrarSupabase();
    assert.equal(pacientesLeidos.length,n);assert.equal(ventas.length,n);assert.equal(cuentas.length,n);
    assert.equal(pacientesLeidos.find(x=>x.nombre==='Paciente antiguo pendiente').id,p.paciente);
    assert.equal(cuentas.find(x=>x.id===p.cuenta).saldo,250);assert.equal(cuentas.reduce((a,c)=>a+c.saldo,0),250);
    assert.equal(ventas.reduce((a,v)=>a+Math.round(v.total*100),0),n*101);
});
test('C01: páginas menores que el tamaño pedido no se interpretan como fin',async()=>{
    const p=preparar({tamano:37});assert.equal((await p.lib.cargarListasOperativas(['ventas'])).ventas.length,1001);assert.equal(p.llamadas.filter(x=>x.p_accion==='pagina').length,28);
});
test('C01: filtros de fecha, paciente y cuenta se conservan en todos los cargadores y páginas',async()=>{
    const p=preparar(),fin=cargarTypescript('src/lib/supabase/finanzas.ts',p.dependencias);
    assert.equal((await fin.listarVentasSupabase('2026-12-05','2026-12-05')).length,1001);
    assert.equal((await fin.listarVentasPacienteSupabase(p.paciente)).length,1001);assert.equal((await fin.listarCuentasPacienteSupabase(p.paciente)).length,1001);
    assert.equal((await fin.listarAbonosCuentaSupabase(p.cuenta)).length,1001);assert.equal((await fin.listarAbonosPacienteSupabase(p.paciente)).length,1001);
    assert.equal((await fin.listarVentasPacienteSupabase(randomUUID())).length,0);
});
test('C01: vacío completo es válido y no descarga páginas',async()=>{
    const p=preparar({n:0});assert.equal((await p.lib.cargarListasOperativas(['pacientes'])).pacientes.length,0);assert.deepEqual(p.llamadas.map(x=>x.p_accion),['preparar','liberar']);
});
for(const [nombre,cambiar]of [
    ['solicitud ajena',m=>m.id=randomUUID()],['perfil ajeno',m=>m.perfilId=randomUUID()],['clínica ajena',m=>m.clinicaId=randomUUID()],['rol distinto',m=>m.rol='CAJA'],
    ['alcance distinto',m=>m.tablasSolicitadas=['pacientes']],['filtro omitido',m=>delete m.filtros],['filtro cambiado',m=>m.filtros={...m.filtros,paciente_id:randomUUID()}],
    ['conteo falso',m=>m.totalFilas++],['conteo negativo',m=>m.totalFilas=-1],['tabla ausente',m=>m.tablas=[]],['tabla duplicada',m=>m.tablas.push(m.tablas[0])],
    ['fecha inválida',m=>m.capturadoEn='ayer'],['importe cambiado',m=>m.totales.efectivo++],['importe ausente',m=>delete m.totales.ventasBrutas],
])test(`C01: manifiesto con ${nombre} rechaza la carga entera`,async()=>{
    const p=preparar({meta:cambiar});await assert.rejects(p.lib.cargarListasOperativas(['ventas']),/No se completó/);assert.equal(p.llamadas.at(-1).p_accion,'liberar');
});
for(const [nombre,cambiar]of [
    ['vacía',()=>[]],['perdida',(p,c)=>c?[]:p],['duplicada',p=>{p[1].datos.id=p[0].datos.id;return p;}],['desordenada',p=>{p[0].orden++;return p;}],
    ['otra clínica',p=>{p[0].datos.clinica_id=randomUUID();return p;}],['otra tabla',p=>{p[0].tabla='pacientes';return p;}],['demasiado larga',p=>[...p,p[0]]],
    ['importe inválido',p=>{p[0].datos.total='NaN';return p;}],['importe inconsistente',p=>{p[0].datos.total=999;return p;}],
])test(`C01: página ${nombre} no entrega una lista parcial ni sus totales`,async()=>{
    const p=preparar({pagina:cambiar});await assert.rejects(p.lib.cargarListasOperativas(['ventas']),/No se completó/);assert.equal(p.llamadas.at(-1).p_accion,'liberar');
});
test('C01: fallo tardío y liberación sin red conservan el error original',async()=>{
    const p=preparar({fallo:true,falloLiberar:true});await assert.rejects(p.lib.cargarListasOperativas(['ventas']),/Página interrumpida/);assert.equal(p.llamadas.at(-1).p_accion,'liberar');
});
test('C01: resultado completo sigue disponible si falla únicamente la liberación',async()=>{
    const p=preparar({falloLiberar:true});assert.equal((await p.lib.cargarListasOperativas(['ventas'])).ventas.length,1001);
});
