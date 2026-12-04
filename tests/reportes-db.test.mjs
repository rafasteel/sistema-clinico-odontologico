import {test,before,after,beforeEach,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {crearBaseEnsayo} from '../scripts/ensayar-restauracion.mjs';
import {cargarTypescript} from '../scripts/cargar-typescript.mjs';
let db,f;
before(async()=>{db=await crearBaseEnsayo();});after(async()=>{await db?.close();});
beforeEach(async()=>{
    f=Object.fromEntries(['clinica','otra','auth','perfil','paciente','lectura'].map(k=>[k,randomUUID()]));
    await db.exec('begin');
    await db.query("insert into clinicas(id,nombre,fecha_vencimiento) values($1,'B04','2099-01-01'),($2,'Otra','2099-01-01')",[f.clinica,f.otra]);
    await db.query("insert into auth.users(id,email) values($1,'b04@example.invalid')",[f.auth]);
    await db.query("insert into usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,$3,'Autor B04','b04','b04@example.invalid','ADMIN')",[f.perfil,f.auth,f.clinica]);
    await db.query("insert into pacientes(id,clinica_id,nombre,alergias) values($1,$2,'Paciente','Confidencial')",[f.paciente,f.clinica]);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[f.auth]);await db.exec('set local role authenticated');
});
afterEach(async()=>{await db.exec('reset role;rollback');});
async function admin(q,a=[]){await db.exec('reset role');try{return await db.query(q,a);}finally{await db.exec('set local role authenticated');}}
async function rpc(accion='preparar',tipo='exportaciones',id=f.lectura,desde=null,hasta=null,cursor=0){
    await db.exec('savepoint lectura');try{const r=await db.query('select gestionar_lectura_reporte($1,$2,$3,$4,$5,$6) r',[accion,id,tipo,desde,hasta,cursor]);await db.exec('release savepoint lectura');return r.rows[0].r;}
    catch(e){await db.exec('rollback to savepoint lectura;release savepoint lectura');throw e;}
}
async function paginas(meta,tipo='exportaciones',desde=null,hasta=null){const filas=[];let cursor=0;while(cursor<meta.totalFilas){const p=await rpc('pagina',tipo,meta.id,desde,hasta,cursor);assert.ok(p.length>0&&p.length<=500);for(const fila of p)assert.equal(fila.orden,++cursor);filas.push(...p);}return filas;}
async function venta(clinica=f.clinica,fecha='2026-12-03',total=1.01){return admin("insert into ventas(clinica_id,fecha,concepto,total,efectivo) values($1,$2,'B04',$3,$3) returning id",[clinica,fecha,total]);}
test('B04: más de diez mil ventas, totales exactos y páginas sin truncar',async()=>{
    await admin("insert into ventas(clinica_id,fecha,concepto,total,efectivo) select $1,'2026-12-03','B04',1.01,1.01 from generate_series(1,10005)",[f.clinica]);
    const meta=await rpc();assert.equal(meta.tablas.find(t=>t.tabla==='ventas').registros,10005);assert.equal(meta.totales.ventasBrutas,10105.05);
    const filas=await paginas(meta);assert.equal(filas.filter(r=>r.tabla==='ventas').length,10005);assert.equal(new Set(filas.map(r=>r.tabla+r.datos.id)).size,meta.totalFilas);
});
test('B04: actualizaciones, altas y bajas durante la paginación no cambian la captura',async()=>{
    await venta();const meta=await rpc();const antes=await paginas(meta);
    await admin('delete from ventas where clinica_id=$1',[f.clinica]);await venta(f.clinica,'2026-12-03',99);
    await admin("update pacientes set nombre='Nombre posterior' where id=$1",[f.paciente]);
    assert.deepEqual(await paginas(meta),antes);assert.deepEqual(await rpc(),meta);
});
test('B04: una nueva lectura incluye los cambios confirmados después de la anterior',async()=>{
    await venta();const a=await rpc();await venta();const b=await rpc('preparar','exportaciones',randomUUID());assert.equal(a.totales.ventasBrutas,1.01);assert.equal(b.totales.ventasBrutas,2.02);
});
test('B04: período inclusivo sin incluir días externos, clínica ajena ni anulaciones en sumas',async()=>{
    await venta(f.clinica,'2026-11-30',99);await venta(f.clinica,'2026-12-01',10);await venta(f.clinica,'2026-12-31',20);await venta(f.clinica,'2027-01-01',99);await venta(f.otra,'2026-12-02',99);
    await admin("insert into ventas(clinica_id,fecha,total,efectivo,estado) values($1,'2026-12-03',99,99,'Anulada')",[f.clinica]);
    const meta=await rpc('preparar','reportes',f.lectura,'2026-12-01','2026-12-31');assert.equal(meta.totales.ventasBrutas,30);
    assert.equal(meta.tablas.find(t=>t.tabla==='ventas').registros,3);assert.ok((await paginas(meta,'reportes','2026-12-01','2026-12-31')).every(r=>r.datos.clinica_id===f.clinica));
});
test('B04: abonos cuentan como cobros y no vuelven a inflar ventas',async()=>{
    await venta(f.clinica,'2026-12-03',100);await admin("insert into ventas(clinica_id,fecha,total,efectivo,tipo_cobro) values($1,'2026-12-03',20,20,'Abono a cuenta')",[f.clinica]);
    await admin("insert into gastos(clinica_id,fecha,monto,estado) values($1,'2026-12-03',3.15,'Activo'),($1,'2026-12-03',50,'Anulado')",[f.clinica]);
    const m=await rpc();assert.equal(m.totales.ventasBrutas,100);assert.equal(m.totales.efectivo,120);assert.equal(m.totales.gastos,3.15);
});
test('B04: saldo y detalle de abonos se capturan juntos sin N+1',async()=>{
    const cuenta=(await admin("insert into cuentas_cobrar(clinica_id,total,abonado,saldo) values($1,100,30,70) returning id",[f.clinica])).rows[0].id;
    await admin("insert into abonos_cuentas_cobrar(clinica_id,cuenta_id,monto,efectivo) select $1,$2,0.01,0.01 from generate_series(1,1205)",[f.clinica,cuenta]);
    const m=await rpc('preparar','creditos');assert.equal(m.totales.saldoCobrar,70);assert.equal((await paginas(m,'creditos')).filter(r=>r.tabla==='abonos_cuentas_cobrar').length,1205);
});
for(const rol of ['ADMIN','DOCTOR','RECEPCION','CAJA'])test(`B04: resumen de ${rol} conserva su alcance`,async()=>{
    await admin('update usuarios_perfiles set rol=$1 where id=$2',[rol,f.perfil]);
    await admin("insert into citas(clinica_id,paciente_id,paciente_nombre,fecha,hora,observaciones) values($1,$2,'Paciente','2026-12-03','09:00','Clínico confidencial')",[f.clinica,f.paciente]);
    const m=await rpc('preparar','resumen',f.lectura,'2026-12-03','2026-12-03');const filas=await paginas(m,'resumen','2026-12-03','2026-12-03');
    assert.equal(m.tablas.some(t=>t.tabla==='pacientes'),rol!=='CAJA');
    if(rol==='CAJA'){assert.equal(filas.find(r=>r.tabla==='citas').datos.observaciones,undefined);assert.equal(JSON.stringify(filas).includes('Confidencial'),false);}
});
for(const rol of ['DOCTOR','RECEPCION','CAJA','SUPER_ADMIN'])test(`B04: ${rol} no abre reportes financieros ni exportaciones de ADMIN`,async()=>{
    await admin('update usuarios_perfiles set rol=$1 where id=$2',[rol,f.perfil]);for(const tipo of ['reportes','exportaciones','dashboard'])await assert.rejects(rpc('preparar',tipo,f.lectura,'2026-12-01','2026-12-31'),{code:'42501'});
});
for(const rol of ['ADMIN','RECEPCION','CAJA'])test(`B04: ${rol} puede consultar créditos sin ampliar acceso clínico`,async()=>{
    await admin('update usuarios_perfiles set rol=$1 where id=$2',[rol,f.perfil]);const meta=await rpc('preparar','creditos');assert.equal(meta.tablas.some(t=>t.tabla==='pacientes'),rol!=='CAJA');
});
test('B04: DOCTOR no obtiene el reporte completo de créditos',async()=>{
    await admin("update usuarios_perfiles set rol='DOCTOR' where id=$1",[f.perfil]);await assert.rejects(rpc('preparar','creditos'),{code:'42501'});
});
for(const cambio of ["update usuarios_perfiles set estado='Inactivo'","update clinicas set estado='Suspendida'","update clinicas set fecha_vencimiento='2000-01-01'"])test(`B04: acceso revocado también bloquea páginas ya preparadas: ${cambio}`,async()=>{
    await rpc();await admin(cambio);await assert.rejects(rpc('pagina'),{code:'42501'});
});
test('B04: cambiar rol o clínica impide descargar una captura anterior',async()=>{
    await rpc();await admin("update usuarios_perfiles set rol='CAJA' where id=$1",[f.perfil]);await assert.rejects(rpc('pagina'),{code:'42501'});
    await admin("update usuarios_perfiles set rol='ADMIN',clinica_id=$1 where id=$2",[f.otra,f.perfil]);await assert.rejects(rpc('pagina'),{code:'42501'});
});
test('B04: otro perfil de la misma clínica no lee ni libera la captura ajena',async()=>{
    await rpc();const auth=randomUUID();await admin("insert into auth.users(id,email) values($1,'otro@example.invalid')",[auth]);await admin("insert into usuarios_perfiles(auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,'Otro','otro','otro@example.invalid','ADMIN')",[auth,f.clinica]);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[auth]);await assert.rejects(rpc('pagina'),{code:'42501'});await assert.rejects(rpc('liberar'),{code:'42501'});
});
test('B04: período inválido, alcance distinto y cursor inválido no se aceptan',async()=>{
    for(const [tipo,desde,hasta]of [['reportes',null,null],['reportes','2026-12-02','2026-12-01'],['reportes','2026-12-01',null],['exportaciones','2026-12-01','2026-12-31']])await assert.rejects(rpc('preparar',tipo,f.lectura,desde,hasta),{code:'22023'});
    await rpc();await assert.rejects(rpc('pagina','dashboard',f.lectura,'2026-12-01','2026-12-31'),{code:'PT409'});await assert.rejects(rpc('pagina','exportaciones',f.lectura,null,null,-1),{code:'22023'});
});
test('B04: expiración y tope de capturas impiden acumular copias indefinidas',async()=>{
    await rpc();await rpc('preparar','exportaciones',randomUUID());await rpc('preparar','exportaciones',randomUUID());await assert.rejects(rpc('preparar','exportaciones',randomUUID()),{code:'PT409'});
    await admin("update clinica_privada.lecturas_sesiones set vence_en='2000-01-01'");await assert.rejects(rpc('pagina'),{code:'PT409'});await rpc('preparar','exportaciones',randomUUID());
    assert.equal((await admin('select count(*)::int n from clinica_privada.lecturas_sesiones')).rows[0].n,1);
});
test('B04: liberar es idempotente y sigue permitido con licencia suspendida',async()=>{
    await rpc();await admin("update clinicas set estado='Suspendida'");assert.equal((await rpc('liberar')).liberado,true);assert.equal((await rpc('liberar')).liberado,true);assert.equal((await admin('select count(*)::int n from clinica_privada.lecturas_filas')).rows[0].n,0);
});
test('B04: un fallo al capturar revierte filas y sesión y permite el mismo reintento',async()=>{
    await venta();await admin("create function pg_temp.fallar_lectura() returns trigger language plpgsql as $$ begin if new.orden=2 then raise exception 'Fallo de captura'; end if;return new;end;$$");
    await admin('create trigger fallo before insert on clinica_privada.lecturas_filas for each row execute function pg_temp.fallar_lectura()');
    await assert.rejects(rpc(),/Fallo de captura/);assert.equal((await admin('select count(*)::int n from clinica_privada.lecturas_sesiones')).rows[0].n,0);
    assert.equal((await admin('select count(*)::int n from clinica_privada.lecturas_filas')).rows[0].n,0);
    await admin('drop trigger fallo on clinica_privada.lecturas_filas');assert.equal((await rpc()).totalFilas,2);
});
test('B04: anónimos, servicio, sesión ausente y lectura privada directa rechazados',async()=>{
    await db.exec('savepoint privado');await assert.rejects(db.query('select * from clinica_privada.lecturas_filas'),{code:'42501'});await db.exec('rollback to savepoint privado;release savepoint privado');
    await db.query("select set_config('request.jwt.claim.sub','',true)");await assert.rejects(rpc(),{code:'42501'});
    for(const rol of ['anon','service_role']){await db.exec(`set local role ${rol}`);await assert.rejects(rpc(),{code:'42501'});}
});

test('B04: el auxiliar del navegador recorre la captura real y coteja importes sin consultas por tabla',async()=>{
    await admin("insert into ventas(clinica_id,fecha,total,efectivo) select $1,'2026-12-03',1.01,1.01 from generate_series(1,1205)",[f.clinica]);
    const cliente={rpc:async(_,p)=>{try{return {data:await rpc(p.p_accion,p.p_tipo,p.p_solicitud,p.p_desde,p.p_hasta,p.p_cursor),error:null};}catch(e){return {error:{message:e.message}};}}};
    const lib=cargarTypescript('src/lib/supabase/lecturasReportes.ts',{'@/lib/supabase/client':{crearClienteSupabase:()=>cliente}});
    const r=await lib.cargarLecturaCompleta('exportaciones');assert.equal(r.ventas.length,1205);assert.equal(r.totales.ventasBrutas,1217.05);
    assert.equal((await admin('select count(*)::int n from clinica_privada.lecturas_sesiones')).rows[0].n,0);
});
