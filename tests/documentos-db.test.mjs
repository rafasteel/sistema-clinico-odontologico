import { test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { crearBaseEnsayo } from '../scripts/ensayar-restauracion.mjs';

let db, f;
before(async()=>{db=await crearBaseEnsayo();});
after(async()=>{await db?.close();});
beforeEach(async()=>{
    f=Object.fromEntries(['clinica','otra','auth','perfil','paciente','ajeno','doc','docAjeno'].map(k=>[k,randomUUID()]));
    f.ruta=`${f.clinica}/${f.paciente}/fixture.pdf`;
    await db.exec('begin');
    await db.query("insert into clinicas(id,nombre,fecha_vencimiento) values($1,'Fixture B03','2099-01-01'),($2,'Ajena','2099-01-01')",[f.clinica,f.otra]);
    await db.query("insert into auth.users(id,email) values($1,'b03@example.invalid')",[f.auth]);
    await db.query("insert into usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,$3,'Fixture','b03','b03@example.invalid','ADMIN')",[f.perfil,f.auth,f.clinica]);
    await db.query("insert into pacientes(id,clinica_id,nombre) values($1,$2,'Fixture'),($3,$4,'Ajeno')",[f.paciente,f.clinica,f.ajeno,f.otra]);
    await db.query("insert into documentos_pacientes(id,clinica_id,paciente_id,storage_path) values($1,$2,$3,$4),($5,$6,$7,$8)",[f.doc,f.clinica,f.paciente,f.ruta,f.docAjeno,f.otra,f.ajeno,`${f.otra}/${f.ajeno}/ajeno.pdf`]);
    // Doble local de Storage: estos INSERT/DELETE son solo metadatos simulados
    // en PGlite. Producción se prueba mediante la API, nunca con SQL de Storage.
    await db.query("insert into storage.objects(bucket_id,name) values('documentos-pacientes',$1)",[f.ruta]);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[f.auth]);
    await db.exec('set local role authenticated');
});
afterEach(async()=>{await db.exec('reset role; rollback');});
async function admin(q,a=[]){await db.exec('reset role');try{return await db.query(q,a);}finally{await db.exec('set local role authenticated');}}
async function intentar(q,a=[]){await db.exec('savepoint prueba');try{const r=await db.query(q,a);await db.exec('release savepoint prueba');return r;}catch(e){await db.exec('rollback to savepoint prueba;release savepoint prueba');throw e;}}
async function operar(accion='solicitar',id=f.doc){return (await intentar('select public.gestionar_eliminacion_documento($1,$2) as r',[id,accion])).rows[0].r;}
async function fila(){return (await db.query('select * from documentos_pacientes where id=$1',[f.doc])).rows[0];}
async function quitar(){return intentar('delete from storage.objects where name=$1 returning name',[f.ruta]);}

test('B03: solicitar conserva registro y objeto; repetir conserva la misma intención',async()=>{
    const a=await operar(),antes=await fila();assert.equal(a.estado_documento,'Eliminacion pendiente');
    assert.deepEqual(await operar(),a);assert.deepEqual((await fila()).eliminacion_solicitada_en,antes.eliminacion_solicitada_en);
    assert.equal((await db.query('select count(*)::int n from storage.objects')).rows[0].n,1);
});
test('B03: cierre antes de solicitar o mientras existe el objeto es rechazado',async()=>{
    await assert.rejects(operar('finalizar'),{code:'PT409'});await operar();
    await assert.rejects(operar('finalizar'),{code:'PT409'});assert.equal((await fila()).estado_documento,'Eliminacion pendiente');
});
test('B03: eliminar y cerrar conserva una constancia y admite ambos reintentos',async()=>{
    await operar();assert.equal((await quitar()).rows.length,1);const r=await operar('finalizar');
    assert.equal(r.estado_documento,'Eliminado');assert.ok((await fila()).eliminado_en);
    assert.deepEqual(await operar(),r);assert.deepEqual(await operar('finalizar'),r);
});
test('B03: archivo ya ausente también se puede solicitar y cerrar',async()=>{
    await admin('delete from storage.objects');await operar();assert.equal((await quitar()).rows.length,0);
    assert.equal((await operar('finalizar')).estado_documento,'Eliminado');
});
test('B03: un fallo tardío al cerrar deja la intención pendiente y permite reintentar',async()=>{
    await operar();await quitar();
    await admin("create function pg_temp.fallo_cierre() returns trigger language plpgsql as $$ begin if new.estado_documento='Eliminado' then raise exception 'Fallo inyectado'; end if; return new; end; $$");
    await admin('create trigger fallo before update on documentos_pacientes for each row execute function pg_temp.fallo_cierre()');
    await assert.rejects(operar('finalizar'),/Fallo inyectado/);assert.equal((await fila()).estado_documento,'Eliminacion pendiente');
    await admin('drop trigger fallo on documentos_pacientes');assert.equal((await operar('finalizar')).estado_documento,'Eliminado');
});
test('B03: no se borra un archivo activo ni se reemplaza su contenido',async()=>{
    assert.equal((await quitar()).rows.length,0);
    assert.equal((await intentar("update storage.objects set name=name where name=$1 returning name",[f.ruta])).rows.length,0);
});
test('B03: un archivo eliminado o pendiente no puede recrearse en la misma ruta',async()=>{
    await operar();await quitar();
    const crear=()=>intentar("insert into storage.objects(bucket_id,name) values('documentos-pacientes',$1)",[f.ruta]);
    await assert.rejects(crear(),{code:'42501'});await operar('finalizar');await assert.rejects(crear(),{code:'42501'});
});
test('B03: compensar una carga sin registro sigue permitido',async()=>{
    const ruta=`${f.clinica}/${f.paciente}/sin-registro.pdf`;
    await intentar("insert into storage.objects(bucket_id,name) values('documentos-pacientes',$1)",[ruta]);
    assert.equal((await intentar('delete from storage.objects where name=$1 returning name',[ruta])).rows.length,1);
});
for(const rol of ['ADMIN','DOCTOR','RECEPCION','SUPER_ADMIN']) test(`B03: ${rol} puede completar un documento autorizado`,async()=>{
    await admin('update usuarios_perfiles set rol=$1 where id=$2',[rol,f.perfil]);await operar();await quitar();assert.equal((await operar('finalizar')).estado_documento,'Eliminado');
});
test('B03: SUPER_ADMIN sin clínica conserva su alcance autorizado',async()=>{
    await admin("update usuarios_perfiles set rol='SUPER_ADMIN',clinica_id=null where id=$1",[f.perfil]);assert.equal((await operar()).id,f.doc);
});
test('B03: CAJA no solicita ni cierra, tampoco al cambiar el rol tras solicitar',async()=>{
    await operar();await admin("update usuarios_perfiles set rol='CAJA' where id=$1",[f.perfil]);
    await assert.rejects(operar(),{code:'42501'});await assert.rejects(operar('finalizar'),{code:'42501'});assert.equal((await quitar()).rows.length,0);
});
for(const cambio of ["update usuarios_perfiles set estado='Inactivo'", "update clinicas set estado='Suspendida'", "update clinicas set fecha_vencimiento='2000-01-01'"]) test(`B03: revocar acceso impide retomar: ${cambio}`,async()=>{
    await operar();await admin(cambio);await assert.rejects(operar(),{code:'42501'});await assert.rejects(operar('finalizar'),{code:'42501'});
});
test('B03: clínica ajena e ID inexistente no revelan rutas',async()=>{
    await assert.rejects(operar('solicitar',f.docAjeno),{code:'PT404'});await assert.rejects(operar('solicitar',randomUUID()),{code:'PT404'});
});
test('B03: otro operador autorizado puede retomar una eliminación interrumpida',async()=>{
    await operar();const auth=randomUUID();await admin("insert into auth.users(id,email) values($1,'otro@example.invalid')",[auth]);
    await admin("insert into usuarios_perfiles(auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,'Otro','otro','otro@example.invalid','DOCTOR')",[auth,f.clinica]);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[auth]);await quitar();assert.equal((await operar('finalizar')).estado_documento,'Eliminado');
});
for(const q of ['delete from documentos_pacientes','update documentos_pacientes set storage_path=storage_path',"update documentos_pacientes set estado_documento='Eliminado'",'truncate documentos_pacientes']) test(`B03: vía directa bloqueada: ${q}`,async()=>{
    await assert.rejects(intentar(q),{code:'42501'});
});
test('B03: las cargas conservan INSERT con estado inicial fijado por servidor',async()=>{
    const r=await intentar("insert into documentos_pacientes(clinica_id,paciente_id,storage_path,creado_por) values($1,$2,$3,$4) returning estado_documento",[f.clinica,f.paciente,`${f.clinica}/${f.paciente}/nuevo.pdf`,f.perfil]);assert.equal(r.rows[0].estado_documento,'Activo');
    await assert.rejects(intentar("insert into documentos_pacientes(clinica_id,paciente_id,storage_path,estado_documento,creado_por) values($1,$2,$3,'Eliminado',$4)",[f.clinica,f.paciente,`${f.clinica}/${f.paciente}/falso.pdf`,f.perfil]),{code:'42501'});
});
test('B03: acción inválida, ausencia de sesión, anónimo y servicio rechazados',async()=>{
    await assert.rejects(operar('otra'),{code:'22023'});await assert.rejects(operar(null),{code:'22023'});
    await db.query("select set_config('request.jwt.claim.sub','',true)");await assert.rejects(operar(),{code:'42501'});
    for(const rol of ['anon','service_role']){await db.exec(`set local role ${rol}`);await assert.rejects(operar(),{code:'42501'});}
});
