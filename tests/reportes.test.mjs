import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {cargarTypescript} from '../scripts/cargar-typescript.mjs';
const clinica=randomUUID();
const tablas=['pacientes','ventas','gastos','productos_inventario','proveedores','citas','cuentas_cobrar','cuentas_pagar','compras_proveedores','cierres_caja'];
const cero={ventasBrutas:0,efectivo:0,tarjeta:0,transferencia:0,credito:0,comisionPOS:0,gastos:0,compras:0,saldoCobrar:0,saldoPagar:0};
function preparar({cantidad=1205,cambiarMeta=()=>{},cambiarPagina=p=>p,falloPagina=false,falloLiberar=false}={}){
    const filas=Array.from({length:cantidad},(_,i)=>({orden:i+1,tabla:'ventas',datos:{id:randomUUID(),clinica_id:clinica,fecha:'2026-12-03',estado:'Pagada',total:1.01,efectivo:1.01,tipo_cobro:'Venta'}}));
    const llamadas=[];
    const cliente={rpc:async(_,p)=>{
        llamadas.push(p.p_accion);
        if(p.p_accion==='liberar'){if(falloLiberar)throw Error('Sin red al liberar');return {data:{liberado:true},error:null};}
        if(p.p_accion==='preparar'){
            const m={id:p.p_solicitud,clinicaId:clinica,rol:'ADMIN',tipo:'exportaciones',desde:null,hasta:null,capturadoEn:'2026-12-03T22:00:00Z',totalFilas:cantidad,tablas:tablas.map(tabla=>({tabla,registros:tabla==='ventas'?cantidad:0})),totales:{...cero,ventasBrutas:cantidad*101/100,efectivo:cantidad*101/100}};cambiarMeta(m);return {data:m,error:null};
        }
        if(falloPagina)return {error:{message:'No se pudo descargar una página'}};
        return {data:cambiarPagina(structuredClone(filas.slice(p.p_cursor,p.p_cursor+500)),p.p_cursor),error:null};
    }};
    const lib=cargarTypescript('src/lib/supabase/lecturasReportes.ts',{'@/lib/supabase/client':{crearClienteSupabase:()=>cliente}});
    return {leer:()=>lib.cargarLecturaCompleta('exportaciones'),lib,llamadas,filas};
}
test('B04 cliente: recorre más de mil filas, concilia totales y libera la captura',async()=>{
    const p=preparar();const r=await p.leer();assert.equal(r.ventas.length,1205);assert.equal(r.totales.ventasBrutas,1217.05);assert.deepEqual(p.llamadas,['preparar','pagina','pagina','pagina','liberar']);
});
test('B04 cliente: conjuntos vacíos son válidos con conteo cero y no piden páginas',async()=>{
    const p=preparar({cantidad:0});assert.equal((await p.leer()).ventas.length,0);assert.deepEqual(p.llamadas,['preparar','liberar']);
});
for(const [nombre,cambiarMeta]of [
    ['solicitud ajena',m=>{m.id=randomUUID();}],['tipo ajeno',m=>{m.tipo='dashboard';}],['período distinto',m=>{m.desde='2026-12-01';}],
    ['total negativo',m=>{m.totalFilas=-1;}],['total fraccionario',m=>{m.totalFilas=1.5;}],['total mayor que conteos',m=>{m.totalFilas++;}],
    ['tabla ausente',m=>{m.tablas.pop();}],['tabla repetida',m=>{m.tablas.push(m.tablas[0]);}],['tabla inesperada',m=>{m.tablas[0].tabla='auditoria';}],
    ['conteo negativo',m=>{m.tablas[0].registros=-1;}],['fecha inválida',m=>{m.capturadoEn='ayer';}],['rol ausente',m=>{delete m.rol;}],
    ['total financiero distinto',m=>{m.totales.ventasBrutas++;}],['total financiero ausente',m=>{delete m.totales.gastos;}],
])test(`B04 cliente: rechaza ${nombre} y libera, sin entregar datos parciales`,async()=>{
    const p=preparar({cambiarMeta});await assert.rejects(p.leer(),/No se completó/);assert.equal(p.llamadas.at(-1),'liberar');
});
for(const [nombre,cambiarPagina]of [
    ['página vacía',()=>[]],['salto de orden',p=>{p[0].orden++;return p;}],['fila duplicada',p=>{p[1].datos.id=p[0].datos.id;return p;}],
    ['otra clínica',p=>{p[0].datos.clinica_id=randomUUID();return p;}],['tabla no solicitada',p=>{p[0].tabla='auditoria';return p;}],
    ['más de quinientas filas',p=>[...p,p[0]]],['cambio de importe',p=>{p[0].datos.efectivo=99;return p;}],
    ['conteos por tabla distintos',p=>{p[0].tabla='gastos';return p;}],['segunda página perdida',(p,c)=>c>0?[]:p],
])test(`B04 cliente: ${nombre} bloquea el resultado completo`,async()=>{
    const p=preparar({cambiarPagina});await assert.rejects(p.leer(),/No se completó/);assert.equal(p.llamadas.at(-1),'liberar');
});
test('B04 cliente: fallo de red no se convierte en conjunto vacío y conserva el error aunque falle la liberación',async()=>{
    const p=preparar({falloPagina:true,falloLiberar:true});await assert.rejects(p.leer(),/No se pudo descargar/);assert.equal(p.llamadas.at(-1),'liberar');
});
test('B04 exportación: usa el mismo conjunto completo, no consultas limitadas por tabla',async()=>{
    const p=preparar();
    const lib=cargarTypescript('src/lib/supabase/exportaciones.ts',{'@/lib/supabase/lecturasReportes':{cargarLecturaCompleta:async tipo=>{assert.equal(tipo,'exportaciones');return p.leer();}}});
    const r=await lib.cargarDatosExportacionesSupabase();assert.equal(r.ventas.length,1205);assert.equal(r.errores.length,0);
});
test('B04 exportación: el fallo de una página rechaza toda la carga',async()=>{
    const p=preparar({falloPagina:true});const lib=cargarTypescript('src/lib/supabase/exportaciones.ts',{'@/lib/supabase/lecturasReportes':{cargarLecturaCompleta:()=>p.leer()}});
    await assert.rejects(lib.cargarDatosExportacionesSupabase(),/No se pudo descargar/);
});
