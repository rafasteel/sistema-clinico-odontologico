import {test,before,after,beforeEach,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {crearBaseEnsayo} from '../scripts/ensayar-restauracion.mjs';

let db,f;
before(async()=>{db=await crearBaseEnsayo();});after(async()=>{await db?.close();});
beforeEach(async()=>{
    f=Object.fromEntries(['clinica','otra','auth','perfil','paciente','ajeno','orden','ordenAjena'].map(k=>[k,randomUUID()]));
    await db.exec('begin');
    await db.query("insert into clinicas(id,nombre,fecha_vencimiento) values($1,'C03 C07','2099-01-01'),($2,'Ajena','2099-01-01')",[f.clinica,f.otra]);
    await db.query("insert into auth.users(id,email) values($1,'c03@example.invalid')",[f.auth]);
    await db.query("insert into usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,$3,'Autor C03','c03','c03@example.invalid','ADMIN')",[f.perfil,f.auth,f.clinica]);
    await db.query("insert into pacientes(id,clinica_id,nombre) values($1,$2,'Ficticio'),($3,$4,'Ajeno')",[f.paciente,f.clinica,f.ajeno,f.otra]);
    await db.query("insert into ordenes_estudio(id,clinica_id,paciente_id,motivo,indicaciones) values($1,$2,$3,'Motivo confidencial','Indicación confidencial'),($4,$5,$6,'Motivo ajeno','Indicación ajena')",[f.orden,f.clinica,f.paciente,f.ordenAjena,f.otra,f.ajeno]);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[f.auth]);await db.exec('set local role authenticated');
});
afterEach(async()=>{await db.exec('reset role;rollback');});
async function propietario(q,a=[]){await db.exec('reset role');try{return await db.query(q,a);}finally{await db.exec('set local role authenticated');}}
async function intentar(q,a=[]){await db.exec('savepoint peticion');try{const r=await db.query(q,a);await db.exec('release savepoint peticion');return r;}catch(e){await db.exec('rollback to savepoint peticion;release savepoint peticion');throw e;}}
const rol=r=>propietario('update usuarios_perfiles set rol=$1 where id=$2',[r,f.perfil]);
const operar=async(op,d,id=randomUUID())=>(await intentar('select ejecutar_operacion_clinica($1,$2,$3) r',[op,d,id])).rows[0].r;

test('C03: Caja no lee órdenes completas ni columnas clínicas por consulta directa o ID',async()=>{
    await rol('CAJA');
    assert.equal((await intentar('select * from ordenes_estudio')).rows.length,0);
    assert.equal((await intentar('select motivo,indicaciones from ordenes_estudio where id=$1',[f.orden])).rows.length,0);
    assert.equal((await intentar('update ordenes_estudio set motivo=motivo where id=$1 returning id',[f.orden])).rows.length,0);
    assert.equal((await intentar('delete from ordenes_estudio where id=$1 returning id',[f.orden])).rows.length,0);
    await assert.rejects(intentar("insert into ordenes_estudio(clinica_id,paciente_id,creado_por) values($1,$2,$3)",[f.clinica,f.paciente,f.perfil]),{code:'42501'});
    assert.equal((await propietario('select count(*)::int n from ordenes_estudio')).rows[0].n,2);
});
for(const r of ['ADMIN','DOCTOR','RECEPCION'])test(`C03: ${r} conserva lectura y creación clínica sin ver otra clínica`,async()=>{
    await rol(r);const filas=(await intentar('select id,motivo,indicaciones from ordenes_estudio')).rows;
    assert.equal(filas.length,1);assert.equal(filas[0].id,f.orden);assert.equal(filas[0].motivo,'Motivo confidencial');assert.equal(filas[0].indicaciones,'Indicación confidencial');
    const nueva=(await intentar("insert into ordenes_estudio(clinica_id,paciente_id,creado_por,motivo) values($1,$2,$3,'Nueva') returning id",[f.clinica,f.paciente,f.perfil])).rows[0];assert.ok(nueva.id);
    assert.equal((await intentar("update ordenes_estudio set indicaciones='Actualizada' where id=$1 returning indicaciones",[nueva.id])).rows[0].indicaciones,'Actualizada');
});
test('C03: SUPER_ADMIN conserva lectura global y no obtiene operaciones de Caja',async()=>{
    await rol('SUPER_ADMIN');assert.equal((await intentar('select id from ordenes_estudio')).rows.length,2);
    await assert.rejects(operar('venta.registrar',{total:1,efectivo:1}),{code:'42501'});
});
for(const cambio of ["update usuarios_perfiles set estado='Inactivo'","update clinicas set estado='Suspendida'","update clinicas set fecha_vencimiento='2000-01-01'"])test(`C03: la lectura sigue bloqueada tras revocar acceso: ${cambio}`,async()=>{
    await propietario(cambio);assert.equal((await intentar('select motivo,indicaciones from ordenes_estudio')).rows.length,0);
});
test('C03: cambio de rol vigente bloquea una lectura antes permitida',async()=>{
    assert.equal((await intentar('select motivo from ordenes_estudio')).rows.length,1);await rol('CAJA');assert.equal((await intentar('select motivo from ordenes_estudio')).rows.length,0);
});
test('C03: Caja conserva venta, crédito, abono, recibo y selección de tratamientos',async()=>{
    const plan=await operar('tratamiento.crear',{paciente_id:f.paciente,nombre:'Plan',total:100});await rol('CAJA');
    const v=await operar('venta.registrar',{paciente_id:f.paciente,tratamiento_id:plan.id,cliente_nombre:'Ficticio',total:100,efectivo:40,credito:60,concepto:'Prueba'});
    const a=await operar('abono.cobrar',{cuenta_id:v.cuenta.id,efectivo:60});
    assert.equal(a.cuenta.saldo,0);assert.equal((await intentar('select obtener_recibo_abono($1) r',[a.abono.id])).rows[0].r.cuenta.abonado,100);
    assert.equal((await intentar('select listar_tratamientos_cobro() r')).rows[0].r[0].abonado,100);
    assert.equal((await intentar('select motivo from ordenes_estudio')).rows.length,0);
});

test('C03: anónimo y sesión sin identidad no leen órdenes',async()=>{
    await db.exec('set local role anon');assert.equal((await intentar('select motivo,indicaciones from ordenes_estudio')).rows.length,0);
    await db.exec('set local role authenticated');await db.query("select set_config('request.jwt.claim.sub','',true)");
    assert.equal((await intentar('select motivo,indicaciones from ordenes_estudio')).rows.length,0);
});

for(const r of ['anon','authenticated','service_role'])test(`C07: ${r} carece de TRUNCATE en todas las tablas de la aplicación y se rechaza incluso CASCADE`,async()=>{
    const tablas=(await propietario("select format('%I.%I',n.nspname,c.relname) tabla,c.oid from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','clinica_privada') and c.relkind in ('r','p')")).rows;
    assert.ok(tablas.length>=38);
    for(const t of tablas)assert.equal((await propietario("select has_table_privilege($1,$2::oid,'truncate') permitido",[r,t.oid])).rows[0].permitido,false,t.tabla);
    await db.exec(`set local role ${r}`);
    for(const t of ['recetas','ordenes_estudio','clinicas'])await assert.rejects(intentar(`truncate table public.${t} cascade`),{code:'42501'});
    await db.exec('set local role authenticated');assert.equal((await propietario('select count(*)::int n from ordenes_estudio')).rows[0].n,2);
});
test('C07: defaults globales y por esquema se corrigen y las tablas nuevas no heredan TRUNCATE',async()=>{
    await db.exec('reset role');
    // Reproduce ambos niveles de concesión que podrían volver a habilitarlo.
    await db.exec('alter default privileges for role postgres grant truncate on tables to public,anon,authenticated,service_role');
    await db.exec('alter default privileges for role postgres in schema public,clinica_privada grant truncate on tables to anon,authenticated,service_role');
    await db.exec('alter default privileges for role postgres in schema public grant select,insert on tables to authenticated');
    const archivo=readdirSync('supabase/migrations').find(n=>n.endsWith('_tercera_auditoria_fase_1_seguridad_permisos.sql'));
    await db.exec(readFileSync(`supabase/migrations/${archivo}`,'utf8'));
    await db.exec('create table public.c07_nueva(id int);create table clinica_privada.c07_nueva(id int)');
    for(const esquema of ['public','clinica_privada'])for(const r of ['anon','authenticated','service_role'])assert.equal((await db.query("select has_table_privilege($1,$2,'truncate') permitido",[r,`${esquema}.c07_nueva`])).rows[0].permitido,false);
    assert.equal((await db.query("select has_table_privilege('postgres','public.c07_nueva','truncate') permitido")).rows[0].permitido,true);
    assert.equal((await db.query("select has_table_privilege('authenticated','public.c07_nueva','select,insert') permitido")).rows[0].permitido,true);
});
test('C03/C07: respaldo administrativo conserva las órdenes clínicas completas',async()=>{
    const id=randomUUID(),meta=(await intentar("select gestionar_respaldo_clinica('preparar',$1,0) r",[id])).rows[0].r;
    const filas=[];let cursor=0;while(cursor<meta.totalFilas){const p=(await intentar("select gestionar_respaldo_clinica('pagina',$1,$2) r",[id,cursor])).rows[0].r;assert.ok(p.length);filas.push(...p);cursor=p.at(-1).orden;}
    const orden=filas.find(x=>x.tabla==='ordenes_estudio');assert.equal(orden.datos.id,f.orden);assert.equal(orden.datos.motivo,'Motivo confidencial');
    await intentar("select gestionar_respaldo_clinica('liberar',$1,0)",[id]);
});
