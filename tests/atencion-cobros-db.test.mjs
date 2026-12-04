import {test,before,after,beforeEach,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {crearBaseEnsayo} from '../scripts/ensayar-restauracion.mjs';
let db,f;
before(async()=>{db=await crearBaseEnsayo();});after(async()=>{await db?.close();});
beforeEach(async()=>{
    f=Object.fromEntries(['clinica','otra','auth','perfil','paciente','ajeno','cita','tratamiento'].map(k=>[k,randomUUID()]));
    await db.exec('begin');
    await db.query("insert into clinicas(id,nombre,fecha_vencimiento) values($1,'B06 B07','2099-01-01'),($2,'Otra','2099-01-01')",[f.clinica,f.otra]);
    await db.query("insert into auth.users(id,email) values($1,'b05@example.invalid')",[f.auth]);
    await db.query("insert into usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,$3,'Autor B05','b05','b05@example.invalid','ADMIN')",[f.perfil,f.auth,f.clinica]);
    await db.query("insert into pacientes(id,clinica_id,nombre) values($1,$2,'Paciente'),($3,$4,'Ajeno')",[f.paciente,f.clinica,f.ajeno,f.otra]);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[f.auth]);await db.exec('set local role authenticated');
});
afterEach(async()=>{await db.exec('reset role;rollback');});
async function admin(q,a=[]){await db.exec('reset role;savepoint propietario');try{const r=await db.query(q,a);await db.exec('release savepoint propietario');return r;}catch(e){await db.exec('rollback to savepoint propietario;release savepoint propietario');throw e;}finally{await db.exec('set local role authenticated');}}
async function intentar(q,a=[]){await db.exec('savepoint prueba');try{const r=await db.query(q,a);await db.exec('release savepoint prueba');return r;}catch(e){await db.exec('rollback to savepoint prueba;release savepoint prueba');throw e;}}
async function rpc(op,d={},id=randomUUID()){return (await intentar('select ejecutar_operacion_clinica($1,$2,$3) r',[op,d,id])).rows[0].r;}
async function tratamiento(total=100){return rpc('tratamiento.crear',{paciente_id:f.paciente,nombre:'Plan ficticio',total});}
async function cita(estado='Programada',tratamiento_id=null){await admin("insert into citas(id,clinica_id,paciente_id,paciente_nombre,fecha,hora,costo,estado,tratamiento_id) values($1,$2,$3,'Paciente','2028-01-03','09:00',100,$4,$5)",[f.cita,f.clinica,f.paciente,estado,tratamiento_id]);}
async function vender(d={},id=randomUUID()){return rpc('venta.registrar',{paciente_id:f.paciente,cliente_nombre:'Paciente',concepto:'Prueba',total:100,efectivo:40,credito:60,...d},id);}
async function abonar(cuenta,monto=20){return rpc('abono.cobrar',{cuenta_id:cuenta.id,efectivo:monto});}
async function estado(t){return (await db.query('select * from tratamientos where id=$1',[t.id])).rows[0];}
async function estadoCita(){return (await admin('select estado from citas where id=$1',[f.cita])).rows[0].estado;}

for(const e of ['Cancelada','No asistió'])test(`B06: ${e} rechaza cobro y conserva su estado sin escrituras parciales`,async()=>{
    await cita(e);await assert.rejects(vender({cita_id:f.cita}),{code:'22023'});assert.equal(await estadoCita(),e);
    assert.equal((await admin('select count(*)::int n from ventas')).rows[0].n,0);assert.equal((await admin('select count(*)::int n from cuentas_cobrar')).rows[0].n,0);
    assert.equal((await admin('select count(*)::int n from clinica_privada.solicitudes_operacion')).rows[0].n,0);
});
test('B06: cita válida se cobra una vez y el reintento no duplica deuda',async()=>{
    await cita();const id=randomUUID(),a=await vender({cita_id:f.cita},id);assert.deepEqual(await vender({cita_id:f.cita},id),a);assert.equal(await estadoCita(),'Atendida');await assert.rejects(vender({cita_id:f.cita}),{code:'22023'});
});
test('B06: cancelar o marcar ausencia con cobro activo exige anular primero',async()=>{
    await cita();const v=await vender({cita_id:f.cita,total:100,efectivo:100,credito:0});
    for(const estado of ['Cancelada','No asistió'])await assert.rejects(rpc('cita.actualizar',{id:f.cita,estado}),{code:'PT409'});
    await rpc('venta.anular',{id:v.venta.id});await rpc('cita.actualizar',{id:f.cita,estado:'Cancelada'});assert.equal(await estadoCita(),'Cancelada');
});
test('B06: saldo cero marca Cobrada y revertir el último abono restaura Atendida',async()=>{
    await cita();const v=await vender({cita_id:f.cita});const a=await abonar(v.cuenta,60);assert.equal(await estadoCita(),'Cobrada');await rpc('abono.anular',{id:a.abono.id});assert.equal(await estadoCita(),'Atendida');
});
test('B07: tratamiento nuevo no acepta abonado manual ni autor falso y creación es idempotente',async()=>{
    const d={paciente_id:f.paciente,nombre:'Plan',total:100,creado_por:randomUUID()},id=randomUUID();
    const t=await rpc('tratamiento.crear',d,id);assert.equal(t.abonado,0);assert.equal(t.abonado_historico,0);assert.equal(t.creado_por,f.perfil);assert.deepEqual(await rpc('tratamiento.crear',d,id),t);
    await assert.rejects(rpc('tratamiento.crear',{...d,abonado:20}),{code:'22023'});await assert.rejects(rpc('tratamiento.crear',{...d,paciente_id:f.ajeno}),{code:'42501'});
});
test('B07: pago inicial, abonos y ambas anulaciones mantienen el abonado coherente',async()=>{
    const t=await tratamiento();const v=await vender({tratamiento_id:t.id});assert.equal(v.venta.tratamiento_id,t.id);assert.equal((await estado(t)).abonado,'40.00');
    const a=await abonar(v.cuenta,20);assert.equal((await estado(t)).abonado,'60.00');await rpc('abono.anular',{id:a.abono.id});assert.equal((await estado(t)).abonado,'40.00');
    await rpc('venta.anular',{id:v.venta.id});assert.equal((await estado(t)).abonado,'0.00');
    const lista=(await intentar('select listar_tratamientos_cobro() r')).rows[0].r;assert.equal(lista[0].por_facturar,100);
});
test('B07: varios cargos caben en el plan, sin duplicar el crédito ya facturado',async()=>{
    const t=await tratamiento();await vender({tratamiento_id:t.id,total:30,efectivo:30,credito:0});const v=await vender({tratamiento_id:t.id,total:70,efectivo:20,credito:50});
    assert.equal((await estado(t)).abonado,'50.00');await assert.rejects(vender({tratamiento_id:t.id,total:1,efectivo:1,credito:0}),{code:'22023'});
    await abonar(v.cuenta,50);assert.equal((await estado(t)).abonado,'100.00');
});
test('B07: cita vinculada asigna automáticamente el tratamiento al cobro',async()=>{
    const t=await tratamiento();await cita('Programada',t.id);const v=await vender({cita_id:f.cita});assert.equal(v.venta.tratamiento_id,t.id);assert.equal((await estado(t)).abonado,'40.00');
    const c=(await intentar('select listar_citas_cobro() r')).rows[0].r;assert.equal(c[0].tratamiento_id,t.id);
});
test('B07: venta sin vínculo no cambia tratamientos del mismo paciente',async()=>{
    const t=await tratamiento();await vender();assert.equal((await estado(t)).abonado,'0.00');
});
test('B07: paciente, clínica y tratamiento deben coincidir; productos y abonos no se reasignan',async()=>{
    const t=await tratamiento();await assert.rejects(vender({tratamiento_id:t.id,paciente_id:f.ajeno}),{code:'42501'});
    await assert.rejects(vender({tratamiento_id:randomUUID()}),{code:'42501'});await assert.rejects(vender({tratamiento_id:t.id,tipo_cobro:'Producto'}),{code:'22023'});
    const v=await vender({tratamiento_id:t.id});await assert.rejects(rpc('abono.cobrar',{cuenta_id:v.cuenta.id,efectivo:5,tratamiento_id:t.id}),{code:'22023'});
});
test('B07: fallo tardío del ledger revierte venta, cuenta y tratamiento',async()=>{
    const t=await tratamiento();await admin("create function pg_temp.fallar_pago() returns trigger language plpgsql as $$ begin if new.operacion='venta.registrar' then raise exception 'Fallo ledger';end if;return new;end;$$");
    await admin('create trigger fallo before insert on clinica_privada.solicitudes_operacion for each row execute function pg_temp.fallar_pago()');
    await assert.rejects(vender({tratamiento_id:t.id}),/Fallo ledger/);assert.equal((await estado(t)).abonado,'0.00');assert.equal((await admin('select count(*)::int n from ventas')).rows[0].n,0);assert.equal((await admin('select count(*)::int n from cuentas_cobrar')).rows[0].n,0);
});
for(const rol of ['ADMIN','DOCTOR','RECEPCION'])test(`B07: ${rol} crea y cambia estado clínico sin inventar pagos`,async()=>{
    await admin('update usuarios_perfiles set rol=$1 where id=$2',[rol,f.perfil]);const t=await tratamiento();assert.equal((await rpc('tratamiento.estado',{id:t.id,estado:'En proceso'})).estado,'En proceso');
    if(rol==='DOCTOR')await assert.rejects(vender({tratamiento_id:t.id}),{code:'42501'});
});
for(const rol of ['CAJA','SUPER_ADMIN'])test(`B07: ${rol} no modifica planes clínicos mediante RPC`,async()=>{
    await admin('update usuarios_perfiles set rol=$1 where id=$2',[rol,f.perfil]);await assert.rejects(tratamiento(),{code:'42501'});
});
test('B07: Caja consulta solo la selección financiera, sin descripción clínica',async()=>{
    const t=await rpc('tratamiento.crear',{paciente_id:f.paciente,nombre:'Plan',descripcion:'Secreto clínico',total:100});await admin("update usuarios_perfiles set rol='CAJA' where id=$1",[f.perfil]);
    const r=(await intentar('select listar_tratamientos_cobro() r')).rows[0].r;assert.equal(r[0].id,t.id);assert.equal(r[0].descripcion,undefined);assert.equal(JSON.stringify(r).includes('Secreto'),false);
    await vender({tratamiento_id:t.id});assert.equal((await admin('select abonado from tratamientos where id=$1',[t.id])).rows[0].abonado,'40.00');
});
test('B07: edición directa de abonado e inserción fuera del RPC están revocadas',async()=>{
    const t=await tratamiento();await assert.rejects(intentar('update tratamientos set abonado=30 where id=$1',[t.id]),{code:'42501'});await assert.rejects(intentar("insert into tratamientos(clinica_id,paciente_id,nombre) values($1,$2,'Falso')",[f.clinica,f.paciente]),{code:'42501'});
});
test('B07: pagos mixtos contabilizan el importe completo de tarjeta, sin descontar comisión del abonado',async()=>{
    const t=await tratamiento();await admin("insert into pos_clinica(clinica_id,codigo,nombre,comision) values($1,'POS-B05','POS',4)",[f.clinica]);
    const v=await vender({tratamiento_id:t.id,efectivo:20,tarjeta:30,credito:50,pos_id:'POS-B05'});assert.equal(v.venta.comision_pos_monto,1.2);assert.equal((await estado(t)).abonado,'50.00');
    await rpc('abono.cobrar',{cuenta_id:v.cuenta.id,tarjeta:20,transferencia:30,pos_id:'POS-B05'});assert.equal((await estado(t)).abonado,'100.00');
});
test('B07: una cita y un tratamiento distintos no pueden mezclarse aunque compartan paciente',async()=>{
    const a=await tratamiento(),b=await tratamiento();await cita('Programada',a.id);await assert.rejects(vender({cita_id:f.cita,tratamiento_id:b.id}),{code:'22023'});
});
test('B07: no se reescribe el importe histórico ni se baja el total bajo lo ya facturado',async()=>{
    const t=await tratamiento();await vender({tratamiento_id:t.id});
    await assert.rejects(admin('update tratamientos set abonado_historico=1 where id=$1',[t.id]),{code:'42501'});
    await assert.rejects(admin('update tratamientos set total=99 where id=$1',[t.id]),{code:'22023'});
    await assert.rejects(admin('update tratamientos set abonado=99 where id=$1',[t.id]),{code:'22023'});
    assert.equal((await estado(t)).abonado,'40.00');
});
test('B06: una cuenta histórica de cita cancelada no acepta abonos y anular su origen no reactiva la cita',async()=>{
    await cita();const v=await vender({cita_id:f.cita});
    await admin("set local session_replication_role='replica'");await admin("update citas set estado='Cancelada' where id=$1",[f.cita]);await admin("set local session_replication_role='origin'");
    await assert.rejects(abonar(v.cuenta),{code:'22023'});assert.equal(await estadoCita(),'Cancelada');
    await rpc('venta.anular',{id:v.venta.id});assert.equal(await estadoCita(),'Cancelada');
});
for(const cambio of ["update usuarios_perfiles set estado='Inactivo'", "update clinicas set estado='Suspendida'"])test(`B07: revocación de acceso también bloquea reintentos clínicos y selección de cobros: ${cambio}`,async()=>{
    const id=randomUUID(),d={paciente_id:f.paciente,nombre:'Plan',total:100};await rpc('tratamiento.crear',d,id);await admin(cambio);
    await assert.rejects(rpc('tratamiento.crear',d,id),{code:'42501'});await assert.rejects(intentar('select listar_tratamientos_cobro()'),{code:'42501'});
});
test('B07: histórico preservado y cobros nuevos suman sin volver a facturar el importe anterior',async()=>{
    await admin("set local session_replication_role='replica'");
    await admin("insert into tratamientos(id,clinica_id,paciente_id,nombre,total,abonado,abonado_historico) values($1,$2,$3,'Legado',100,30,30)",[f.tratamiento,f.clinica,f.paciente]);
    await admin("set local session_replication_role='origin'");const t={id:f.tratamiento};
    await assert.rejects(vender({tratamiento_id:t.id,total:71,efectivo:71,credito:0}),{code:'22023'});
    const v=await vender({tratamiento_id:t.id,total:70,efectivo:20,credito:50});assert.equal((await estado(t)).abonado,'50.00');
    const a=await abonar(v.cuenta,10);assert.equal((await estado(t)).abonado,'60.00');await rpc('abono.anular',{id:a.abono.id});await rpc('venta.anular',{id:v.venta.id});assert.equal((await estado(t)).abonado,'30.00');
});
test('B07: fallo de auditoría al anular revierte también el abonado y permite reintentar',async()=>{
    const t=await tratamiento(),v=await vender({tratamiento_id:t.id}),a=await abonar(v.cuenta,20),solicitud=randomUUID();
    await admin("create function pg_temp.fallar_anulacion() returns trigger language plpgsql as $$ begin raise exception 'Fallo auditoría';end;$$");await admin('create trigger fallo before insert on auditoria for each row execute function pg_temp.fallar_anulacion()');
    await assert.rejects(rpc('abono.anular',{id:a.abono.id},solicitud),/Fallo auditoría/);assert.equal((await estado(t)).abonado,'60.00');
    await admin('drop trigger fallo on auditoria');await rpc('abono.anular',{id:a.abono.id},solicitud);assert.equal((await estado(t)).abonado,'40.00');
});
test('B07: anónimos, servicio y acceso directo a auxiliares financieros no ejecutan el flujo',async()=>{
    await assert.rejects(intentar('select * from clinica_privada.importes_tratamiento($1)',[f.tratamiento]),{code:'42501'});
    for(const rol of ['anon','service_role']){await db.exec(`set local role ${rol}`);await assert.rejects(intentar('select listar_tratamientos_cobro()'),{code:'42501'});}
});
