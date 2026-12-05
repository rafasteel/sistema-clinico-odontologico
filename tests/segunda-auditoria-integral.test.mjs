import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {crearBaseEnsayo} from '../scripts/ensayar-restauracion.mjs';
import {cargarTypescript} from '../scripts/cargar-typescript.mjs';

test('Segunda auditoría integral: roles, cita, tratamiento, crédito, recibo, reportes y cierre concilian tras una reversión',async()=>{
    const db=await crearBaseEnsayo();
    const f=Object.fromEntries(['clinica','auth','perfil','paciente','cita'].map(k=>[k,randomUUID()]));
    const consulta=async(q,a=[])=>{
        await db.exec('savepoint peticion');
        try{const r=await db.query(q,a);await db.exec('release savepoint peticion');return r;}
        catch(e){await db.exec('rollback to savepoint peticion;release savepoint peticion');throw e;}
    };
    const operar=async(op,datos,id=randomUUID())=>(await consulta('select ejecutar_operacion_clinica($1,$2,$3) r',[op,datos,id])).rows[0].r;
    const propietario=async(q,a=[])=>{await db.exec('reset role');try{return await db.query(q,a);}finally{await db.exec('set local role authenticated');}};
    const rol=async(r)=>propietario('update usuarios_perfiles set rol=$1 where id=$2',[r,f.perfil]);
    const estado=async()=>({
        tratamiento:(await propietario('select abonado::float from tratamientos')).rows[0].abonado,
        cita:(await propietario('select estado from citas')).rows[0].estado,
    });
    const gestionar=async(accion,id,tipo='creditos',cursor=0)=>(await consulta('select gestionar_lectura_reporte($1,$2,$3,null,null,$4) r',[accion,id,tipo,cursor])).rows[0].r;
    try{
        await db.exec('begin');
        const hoy=(await db.query("select (statement_timestamp() at time zone 'America/Guatemala')::date::text hoy")).rows[0].hoy;
        await db.query("insert into clinicas(id,nombre,fecha_vencimiento) values($1,'Integral B01–B07','2099-01-01')",[f.clinica]);
        await db.query("insert into auth.users(id,email) values($1,'integral@example.invalid')",[f.auth]);
        await db.query("insert into usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,$3,'Integral','integral','integral@example.invalid','DOCTOR')",[f.perfil,f.auth,f.clinica]);
        await db.query("insert into pacientes(id,clinica_id,nombre) values($1,$2,'Paciente ficticio')",[f.paciente,f.clinica]);
        await db.query("select set_config('request.jwt.claim.sub',$1,true)",[f.auth]);await db.exec('set local role authenticated');
        const plan=await operar('tratamiento.crear',{paciente_id:f.paciente,nombre:'Plan integral',total:100});
        await propietario("insert into citas(id,clinica_id,paciente_id,tratamiento_id,fecha,hora) values($1,$2,$3,$4,$5,'09:00')",[f.cita,f.clinica,f.paciente,plan.id,hoy]);
        const datos={paciente_id:f.paciente,cita_id:f.cita,cliente_nombre:'Paciente ficticio',concepto:'Plan integral',total:100,efectivo:20,credito:80};
        await assert.rejects(operar('venta.registrar',datos),{code:'42501'});
        await rol('CAJA');
        const solicitud=randomUUID(),venta=await operar('venta.registrar',datos,solicitud);
        assert.deepEqual(await operar('venta.registrar',datos,solicitud),venta);
        assert.equal(venta.venta.tratamiento_id,plan.id);
        assert.deepEqual(await estado(),{tratamiento:20,cita:'Atendida'});
        await assert.rejects(operar('producto.crear',{nombre:'No autorizado'}),{code:'42501'});
        await assert.rejects(operar('tratamiento.estado',{id:plan.id,estado:'Completado'}),{code:'42501'});
        await rol('RECEPCION');
        const a=await operar('abono.cobrar',{cuenta_id:venta.cuenta.id,efectivo:30});
        const captura=randomUUID(),meta=await gestionar('preparar',captura);
        const filas=await gestionar('pagina',captura);
        assert.equal(meta.totales.saldoCobrar,50);
        const b=await operar('abono.cobrar',{cuenta_id:venta.cuenta.id,transferencia:50});
        assert.equal(b.abono.orden_cobro,2);
        assert.deepEqual(await estado(),{tratamiento:100,cita:'Cobrada'});
        const recibo=(await consulta('select obtener_recibo_abono($1) r',[b.abono.id])).rows[0].r;
        const {calcularSaldosAbono}=cargarTypescript('src/lib/resumenFinanciero.ts');
        const saldo=calcularSaldosAbono(recibo.cuenta,{...recibo.abono,ordenCobro:recibo.abono.orden_cobro},recibo.abonosCuenta.map(x=>({...x,ordenCobro:x.orden_cobro})));
        assert.equal(saldo.saldoAntes,50);assert.equal(saldo.saldoDespues,0);
        assert.deepEqual(await gestionar('pagina',captura),filas);
        await gestionar('liberar',captura);
        await rol('ADMIN');
        const lib=cargarTypescript('src/lib/supabase/lecturasReportes.ts',{'@/lib/supabase/client':{crearClienteSupabase:()=>({rpc:async(_,p)=>({data:(await consulta('select gestionar_lectura_reporte($1,$2,$3,$4,$5,$6) r',[p.p_accion,p.p_solicitud,p.p_tipo,p.p_desde,p.p_hasta,p.p_cursor])).rows[0].r,error:null})})}});
        const antes=await lib.cargarLecturaCompleta('reportes',hoy,hoy);
        assert.equal(antes.totales.ventasBrutas,100);assert.equal(antes.totales.efectivo,50);assert.equal(antes.totales.transferencia,50);assert.equal(antes.totales.saldoCobrar,0);
        const cierre=await operar('cierre.crear',{fecha:hoy,efectivo_contado:50,transferencia_reportada:50,tarjeta_reportada:0});
        assert.equal(cierre.estado,'Cuadrado');assert.equal(cierre.total_cobrado,100);
        await assert.rejects(operar('abono.anular',{id:b.abono.id}),{code:'PT409'});
        assert.deepEqual(await estado(),{tratamiento:100,cita:'Cobrada'});
        await operar('cierre.reabrir',{id:cierre.id,motivo:'Revisión integral ficticia'});
        await operar('abono.anular',{id:b.abono.id});
        assert.deepEqual(await estado(),{tratamiento:50,cita:'Atendida'});
        const despues=await lib.cargarLecturaCompleta('reportes',hoy,hoy);
        assert.equal(despues.totales.ventasBrutas,100);assert.equal(despues.totales.efectivo,50);assert.equal(despues.totales.transferencia,0);assert.equal(despues.totales.saldoCobrar,50);
        assert.equal(antes.totales.saldoCobrar,0);
        assert.equal((await propietario('select count(*)::int n from clinica_privada.lecturas_sesiones')).rows[0].n,0);
        assert.equal((await propietario('select estado from abonos_cuentas_cobrar where id=$1',[a.abono.id])).rows[0].estado,'Activo');
    }finally{await db.close();}
});
