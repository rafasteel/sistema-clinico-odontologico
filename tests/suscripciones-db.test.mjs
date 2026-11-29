import { test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { crearBaseEnsayo } from "../scripts/ensayar-restauracion.mjs";

let db, f;
before(async()=>{db=await crearBaseEnsayo();});
after(async()=>{await db?.close();});
beforeEach(async()=>{
    f=Object.fromEntries(["clinica","suscripcion","auth","perfil"].map(k=>[k,randomUUID()]));
    await db.exec("begin");
    await db.query("insert into auth.users(id,email) values($1,'super@example.invalid')",[f.auth]);
    await db.query("insert into usuarios_perfiles(id,auth_user_id,nombre,usuario,correo,rol) values($1,$2,'Super prueba','super','super@example.invalid','SUPER_ADMIN')",[f.perfil,f.auth]);
    await db.query("insert into clinicas(id,nombre,fecha_vencimiento,estado) values($1,'Fixture suscripción','2028-01-31','Suspendida')",[f.clinica]);
    await db.query("insert into suscripciones(id,clinica_id,fecha_vencimiento,estado) values($1,$2,'2028-01-31','Suspendida')",[f.suscripcion,f.clinica]);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[f.auth]);
    await db.exec("set local role authenticated");
});
afterEach(async()=>{await db.exec("reset role; rollback");});
async function admin(sql,args=[]) {await db.exec("reset role");try{return await db.query(sql,args);}finally{await db.exec("set local role authenticated");}}
async function pagar(datos={},solicitud=randomUUID()) {
    await db.exec("savepoint pago");
    try {const r=await db.query("select public.registrar_pago_suscripcion($1,$2) as r",[{clinicaId:f.clinica,monto:25,...datos},solicitud]);await db.exec("release savepoint pago");return r.rows[0].r;}
    catch(e){await db.exec("rollback to savepoint pago; release savepoint pago");throw e;}
}
async function estado() {return (await admin(`select jsonb_build_object(
    'clinicas',(select jsonb_agg(to_jsonb(c) order by id) from clinicas c),
    'suscripciones',(select jsonb_agg(to_jsonb(s) order by id) from suscripciones s),
    'pagos',(select jsonb_agg(to_jsonb(p) order by id) from pagos_suscripcion p),
    'auditoria',(select jsonb_agg(to_jsonb(a) order by id) from auditoria a),
    'ledger',(select count(*) from clinica_privada.solicitudes_operacion)) as r`)).rows[0].r;}

test("B02: pago, mes, clínica, auditoría y reintento se confirman una sola vez",async()=>{
    const id=randomUUID();const r=await pagar({registrado_por:randomUUID()},id);
    assert.equal(r.nuevaFechaVencimiento,"2028-02-29");assert.equal(r.clinica.estado,"Activa");
    assert.equal(r.suscripcion.fecha_vencimiento,"2028-02-29");assert.equal(r.pago.registrado_por,f.perfil);
    assert.deepEqual(await pagar({},id),r);assert.deepEqual(await pagar({meses:1,moneda:" usd ",metodoPago:"Transferencia",notas:"",referencia:""},id),r);
    const e=await estado();assert.equal(e.pagos.length,1);assert.equal(e.auditoria.length,1);assert.equal(e.ledger,1);
    assert.equal(e.auditoria[0].usuario_perfil_id,f.perfil);
});
test("B02: otra intención de pago amplía una vez más",async()=>{
    const a=await pagar(),b=await pagar();assert.notEqual(a.pago.id,b.pago.id);assert.equal(b.nuevaFechaVencimiento,"2028-03-29");
});
for(const cambio of [{monto:30},{meses:2},{moneda:"NIO"},{clinicaId:randomUUID()}]) test(`B02: el mismo UUID no cambia sus datos ${JSON.stringify(cambio)}`,async()=>{
    const id=randomUUID();await pagar({},id);const antes=await estado();
    await assert.rejects(pagar(cambio,id),{code:"22023"});assert.deepEqual(await estado(),antes);
});
for(const rol of ["ADMIN","CAJA","RECEPCION","DOCTOR"]) test(`B02: ${rol} no registra ni recupera un pago de SUPER_ADMIN`,async()=>{
    const id=randomUUID();await pagar({},id);await admin("update usuarios_perfiles set rol=$1 where id=$2",[rol,f.perfil]);const antes=await estado();
    await assert.rejects(pagar(),{code:"42501"});await assert.rejects(pagar({},id),{code:"42501"});assert.deepEqual(await estado(),antes);
});
test("B02: perfil inactivo y sesión ausente no recuperan el pago anterior",async()=>{
    const id=randomUUID();await pagar({},id);await admin("update usuarios_perfiles set estado='Inactivo' where id=$1",[f.perfil]);
    await assert.rejects(pagar({},id),{code:"42501"});
    await db.query("select set_config('request.jwt.claim.sub','',true)");await assert.rejects(pagar({},id),{code:"42501"});
});
test("B02: otro SUPER_ADMIN no usa la solicitud de su colega",async()=>{
    const id=randomUUID();await pagar({},id);const otro=randomUUID();
    await admin("insert into auth.users(id,email) values($1,'otro@example.invalid')",[otro]);
    await admin("insert into usuarios_perfiles(auth_user_id,nombre,usuario,correo,rol) values($1,'Otro','otro','otro@example.invalid','SUPER_ADMIN')",[otro]);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[otro]);await assert.rejects(pagar({},id),{code:"42501"});
});
for(const datos of [{monto:0},{monto:-1},{monto:"NaN"},{monto:"Infinity"},{monto:1.001},{meses:0},{meses:1.5},{meses:121},{meses:"Infinity"},{moneda:"DÓLAR"}]) test(`B02: rechaza importes o plazos inválidos ${JSON.stringify(datos)}`,async()=>{
    const antes=await estado();await assert.rejects(pagar(datos),e=>e.code?.startsWith("22"));assert.deepEqual(await estado(),antes);
});
for(const tabla of ["suscripciones","clinicas","auditoria","clinica_privada.solicitudes_operacion"]) test(`B02: un fallo tardío en ${tabla} revierte todo y permite reintentar`,async()=>{
    const antes=await estado();const id=randomUUID();
    await admin("create function pg_temp.fallar_pago() returns trigger language plpgsql as $$begin raise exception 'Falla de pago inyectada';end;$$");
    const evento=["suscripciones","clinicas"].includes(tabla)?"update":"insert";
    await admin(`create trigger fallo_pago before ${evento} on ${tabla} for each row execute function pg_temp.fallar_pago()`);
    await assert.rejects(pagar({},id),/Falla de pago inyectada/);assert.deepEqual(await estado(),antes);
    await admin(`drop trigger fallo_pago on ${tabla}`);assert.equal((await pagar({},id)).nuevaFechaVencimiento,"2028-02-29");
    assert.equal((await estado()).pagos.length,1);
});
test("B02: el mayor vencimiento vigente no se acorta y fin de mes se ajusta",async()=>{
    await admin("update clinicas set fecha_vencimiento='2028-03-31' where id=$1",[f.clinica]);
    assert.equal((await pagar()).nuevaFechaVencimiento,"2028-04-30");
});
test("B02: una suscripción vencida se renueva desde hoy en Guatemala",async()=>{
    await admin("update clinicas set fecha_vencimiento='2020-01-01' where id=$1",[f.clinica]);
    await admin("update suscripciones set fecha_vencimiento='2020-01-01' where id=$1",[f.suscripcion]);
    const esperado=(await admin("select ((statement_timestamp() at time zone 'America/Guatemala')::date+interval '1 month')::date::text as d")).rows[0].d;
    const r=await pagar();assert.equal(r.nuevaFechaVencimiento,esperado);
});
test("B02: clínica o suscripción inexistentes no dejan pagos ni solicitudes",async()=>{
    const antes=await estado();await assert.rejects(pagar({clinicaId:randomUUID()}),{code:"PT404"});assert.deepEqual(await estado(),antes);
    await admin("delete from suscripciones where id=$1",[f.suscripcion]);await assert.rejects(pagar(),{code:"PT404"});assert.equal((await estado()).pagos,null);
});
test("B02: ni SUPER_ADMIN ni service_role escriben pagos fuera del RPC",async()=>{
    for(const rol of ["authenticated","service_role"]) {
        await db.exec(`set local role ${rol}; savepoint permiso`);
        await assert.rejects(db.query("insert into pagos_suscripcion(clinica_id,monto) values($1,25)",[f.clinica]),{code:"42501"});
        await db.exec("rollback to savepoint permiso; release savepoint permiso");
    }
});
