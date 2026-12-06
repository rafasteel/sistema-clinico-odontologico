import {test,before,after,beforeEach,afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {crearBaseEnsayo} from '../scripts/ensayar-restauracion.mjs';
import {cargarTypescript} from '../scripts/cargar-typescript.mjs';
let db,f;
before(async()=>{db=await crearBaseEnsayo();});after(async()=>{await db?.close();});
beforeEach(async()=>{
    f=Object.fromEntries(['clinica','otra','auth','perfil','paciente','ajeno','lectura'].map(k=>[k,randomUUID()]));
    await db.exec('begin');await db.query("insert into clinicas(id,nombre,fecha_vencimiento) values($1,'C01','2099-01-01'),($2,'Ajena','2099-01-01')",[f.clinica,f.otra]);
    await db.query("insert into auth.users(id,email) values($1,'c01@example.invalid')",[f.auth]);await db.query("insert into usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,$3,'Autor','c01','c01@example.invalid','ADMIN')",[f.perfil,f.auth,f.clinica]);
    await db.query("insert into pacientes(id,clinica_id,nombre,creado_en) values($1,$2,'Paciente antiguo','2000-01-01'),($3,$4,'Ajeno','2000-01-01')",[f.paciente,f.clinica,f.ajeno,f.otra]);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[f.auth]);await db.exec('set local role authenticated');
});afterEach(async()=>{await db.exec('rollback;reset role');});
async function propietario(q,a=[]){await db.exec('reset role;savepoint propietario');try{const r=await db.query(q,a);await db.exec('release savepoint propietario');return r;}catch(e){await db.exec('rollback to savepoint propietario;release savepoint propietario');throw e;}finally{await db.exec('set local role authenticated');}}
async function consultar(q,a=[]){await db.exec('savepoint peticion');try{const r=await db.query(q,a);await db.exec('release savepoint peticion');return r;}catch(e){await db.exec('rollback to savepoint peticion;release savepoint peticion');throw e;}}
async function rpc(accion='preparar',tablas=['ventas'],filtros={},id=f.lectura,cursor=0){return (await consultar('select gestionar_lectura_operativa($1,$2,$3,$4,$5) r',[accion,id,tablas,filtros,cursor])).rows[0].r;}
async function paginas(meta,tablas=['ventas'],filtros={}){let cursor=0;const filas=[];while(cursor<meta.totalFilas){const p=await rpc('pagina',tablas,filtros,meta.id,cursor);assert.ok(p.length&&p.length<=500);for(const x of p)assert.equal(x.orden,++cursor);filas.push(...p);}return filas;}
async function venta(clinica=f.clinica,paciente=f.paciente,fecha='2026-12-05'){return propietario("insert into ventas(clinica_id,paciente_id,fecha,total,efectivo) values($1,$2,$3,1.01,1.01) returning id",[clinica,paciente,fecha]);}
test('C01: 10.005 pacientes, ventas y cuentas, una deuda antigua de 250 y el auxiliar real concilian sin truncar',async()=>{
    await propietario("insert into pacientes(clinica_id,nombre) select $1,'Paciente '||i from generate_series(1,10004) i",[f.clinica]);
    await propietario("insert into ventas(clinica_id,paciente_id,fecha,total,efectivo) select $1,$2,'2026-12-05',1.01,1.01 from generate_series(1,10005)",[f.clinica,f.paciente]);
    await propietario("insert into cuentas_cobrar(clinica_id,paciente_id,fecha,total,abonado,saldo,estado) select $1,$2,case when i=10005 then '2000-01-01'::date else '2026-12-05'::date end,250,case when i=10005 then 0 else 250 end,case when i=10005 then 250 else 0 end,case when i=10005 then 'Pendiente'::estado_cuenta_cobrar else 'Pagada'::estado_cuenta_cobrar end from generate_series(1,10005) i",[f.clinica,f.paciente]);
    await venta(f.otra,f.ajeno);
    const lib=cargarTypescript('src/lib/supabase/listasOperativas.ts',{'@/lib/supabase/perfil':{obtenerPerfilActual:async()=>({perfil:{id:f.perfil,clinica_id:f.clinica,rol:'ADMIN',estado:'Activo'},error:null})},'@/lib/supabase/client':{crearClienteSupabase:()=>({rpc:async(_,p)=>({data:await rpc(p.p_accion,p.p_tablas,p.p_filtros,p.p_solicitud,p.p_cursor),error:null})})}});
    const r=await lib.cargarListasOperativas(['pacientes','ventas','cuentas_cobrar']);
    for(const t of ['pacientes','ventas','cuentas_cobrar'])assert.equal(r[t].length,10005);
    assert.equal(r.pacientes.find(p=>p.nombre==='Paciente antiguo').id,f.paciente);assert.equal(r.cuentas_cobrar.reduce((a,c)=>a+Number(c.saldo),0),250);
    assert.equal(r.ventas.reduce((a,v)=>a+Math.round(Number(v.total)*100),0),1010505);
    assert.equal((await propietario('select count(*)::int n from clinica_privada.lecturas_sesiones')).rows[0].n,0);
});
test('C01: captura estable ante altas, bajas y actualizaciones; recargar incorpora los cambios',async()=>{
    const v=(await venta()).rows[0].id,meta=await rpc(),antes=await paginas(meta);
    await propietario('delete from ventas where id=$1',[v]);await venta();await propietario("update pacientes set nombre='Cambiado' where id=$1",[f.paciente]);
    assert.deepEqual(await paginas(meta),antes);assert.deepEqual(await rpc(),meta);
    const nueva=await rpc('preparar',['ventas'],{},randomUUID());assert.notEqual((await paginas(nueva))[0].datos.id,v);
});
test('C01: filtros inclusivos, extremos abiertos, paciente y clínica se aplican antes de capturar',async()=>{
    await venta(f.clinica,f.paciente,'2026-11-30');await venta(f.clinica,f.paciente,'2026-12-01');await venta(f.clinica,f.paciente,'2026-12-31');await venta(f.otra,f.ajeno,'2026-12-01');
    const filtros={desde:'2026-12-01',hasta:'2026-12-31',paciente_id:f.paciente};assert.equal((await rpc('preparar',['ventas'],filtros)).totalFilas,2);
    assert.equal((await rpc('preparar',['ventas'],{hasta:'2026-11-30'},randomUUID())).totalFilas,1);
    assert.equal((await rpc('preparar',['ventas'],{paciente_id:f.ajeno},randomUUID())).totalFilas,0);
});
test('C01: cuenta y abonos comparten la captura, aunque otro pago complete la cuenta durante la descarga',async()=>{
    const operar=async(op,d)=>(await consultar('select ejecutar_operacion_clinica($1,$2,$3) r',[op,d,randomUUID()])).rows[0].r;
    const v=await operar('venta.registrar',{paciente_id:f.paciente,cliente_nombre:'Ficticio',concepto:'C01',total:100,efectivo:40,credito:60});
    await operar('abono.cobrar',{cuenta_id:v.cuenta.id,efectivo:20});
    const tablas=['cuentas_cobrar','abonos_cuentas_cobrar'],meta=await rpc('preparar',tablas);
    await operar('abono.cobrar',{cuenta_id:v.cuenta.id,efectivo:40});
    const filas=await paginas(meta,tablas);assert.equal(filas.find(f=>f.tabla==='cuentas_cobrar').datos.abonado,60);assert.equal(filas.filter(f=>f.tabla==='abonos_cuentas_cobrar').length,1);
    const nuevo=await rpc('preparar',tablas,{},randomUUID());assert.equal(nuevo.totales.abonadoCuentas,100);assert.equal(nuevo.totales.montoAbonos,60);
});
for(const rol of ['ADMIN','DOCTOR','RECEPCION','CAJA','SUPER_ADMIN'])test(`C01: ${rol} conserva su lectura financiera sin ampliar su clínica`,async()=>{
    await venta();await venta(f.otra,f.ajeno);await propietario('update usuarios_perfiles set rol=$1 where id=$2',[rol,f.perfil]);assert.equal((await rpc()).totalFilas,1);
    if(rol==='CAJA')for(const tabla of ['pacientes','citas','notas_clinicas','tratamientos','recetas'])await assert.rejects(rpc('preparar',[tabla],{},randomUUID()),{code:'42501'});
});
test('C01: perfil, rol, clínica y licencia se revalidan en cada página',async()=>{
    await venta();await rpc();await propietario("update usuarios_perfiles set rol='CAJA' where id=$1",[f.perfil]);await assert.rejects(rpc('pagina'),{code:'PT409'});
    await propietario("update usuarios_perfiles set rol='ADMIN',clinica_id=$1 where id=$2",[f.otra,f.perfil]);await assert.rejects(rpc('pagina'),{code:'42501'});
    await propietario('update usuarios_perfiles set clinica_id=$1 where id=$2',[f.clinica,f.perfil]);await propietario("update clinicas set estado='Suspendida' where id=$1",[f.clinica]);await assert.rejects(rpc('pagina'),{code:'42501'});
    assert.equal((await rpc('liberar')).liberado,true);
});
test('C01: no se reutiliza una solicitud con tablas o filtros distintos',async()=>{
    await rpc();await assert.rejects(rpc('pagina',['cuentas_cobrar']),{code:'PT409'});await assert.rejects(rpc('preparar',['ventas'],{paciente_id:f.paciente}),{code:'PT409'});
});
test('C01: rechaza tablas abiertas, duplicados, filtros desconocidos y cursores inválidos',async()=>{
    for(const tablas of [[],['auditoria'],['ventas','ventas'],['ventas;drop table pacientes']])await assert.rejects(rpc('preparar',tablas),{code:'22023'});
    for(const filtros of [{clinica_id:f.otra},{desde:'2026-12-31',hasta:'2026-12-01'}])await assert.rejects(rpc('preparar',['ventas'],filtros),{code:'22023'});
    await assert.rejects(rpc('pagina',['ventas'],{},f.lectura,-1),{code:'22023'});await assert.rejects(rpc('pagina'),{code:'PT409'});
});
test('C01: otro operador de la misma clínica no descarga ni libera la captura',async()=>{
    await rpc();const auth=randomUUID();await propietario("insert into auth.users(id,email) values($1,'otro-c01@example.invalid')",[auth]);await propietario("insert into usuarios_perfiles(auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,'Otro','otro-c01','otro-c01@example.invalid','ADMIN')",[auth,f.clinica]);await db.query("select set_config('request.jwt.claim.sub',$1,true)",[auth]);
    await assert.rejects(rpc('pagina'),{code:'42501'});await assert.rejects(rpc('liberar'),{code:'42501'});
});
test('C01: límite de lecturas, vencimiento y liberación idempotente',async()=>{
    for(let i=0;i<8;i++)await rpc('preparar',['ventas'],{},randomUUID());await assert.rejects(rpc(),{code:'PT409'});
    await propietario("update clinica_privada.lecturas_sesiones set vence_en='2000-01-01'");await rpc();await rpc('liberar');assert.equal((await rpc('liberar')).liberado,true);
});
test('C01: fallo al capturar revierte sesión y filas; el mismo UUID puede recuperarse',async()=>{
    await venta();await propietario("create function pg_temp.fallo_c01() returns trigger language plpgsql as $$ begin raise exception 'Fallo de captura C01';end;$$");await propietario('create trigger fallo before insert on clinica_privada.lecturas_filas for each row execute function pg_temp.fallo_c01()');
    await assert.rejects(rpc(),/Fallo de captura C01/);assert.equal((await propietario('select count(*)::int n from clinica_privada.lecturas_sesiones')).rows[0].n,0);
    await propietario('drop trigger fallo on clinica_privada.lecturas_filas');assert.equal((await rpc()).totalFilas,1);
});
test('C01: anónimo, servicio e identidad ausente no descargan; las tablas privadas no son accesibles',async()=>{
    await assert.rejects(consultar('select * from clinica_privada.lecturas_filas'),{code:'42501'});await db.query("select set_config('request.jwt.claim.sub','',true)");await assert.rejects(rpc(),{code:'42501'});
    for(const rol of ['anon','service_role']){await db.exec(`set local role ${rol}`);await assert.rejects(rpc(),{code:'42501'});}
});
for(const [rol,permitidas,denegadas]of [
    ['ADMIN',['doctores','servicios','productos_inventario','proveedores','documentos_pacientes','ordenes_estudio'],[]],
    ['DOCTOR',['doctores','servicios','documentos_pacientes','ordenes_estudio'],['productos_inventario','proveedores']],
    ['RECEPCION',['doctores','servicios','productos_inventario','documentos_pacientes','ordenes_estudio'],['proveedores']],
    ['CAJA',['productos_inventario','proveedores','documentos_pacientes'],['doctores','servicios','ordenes_estudio']],
])test(`C01: catálogos y documentos conservan los permisos existentes de ${rol}`,async()=>{
    await propietario('update usuarios_perfiles set rol=$1 where id=$2',[rol,f.perfil]);
    for(const t of permitidas){const id=randomUUID();assert.equal((await rpc('preparar',[t],{},id)).totalFilas,0);await rpc('liberar',[t],{},id);}
    for(const t of denegadas)await assert.rejects(rpc('preparar',[t],{},randomUUID()),{code:'42501'});
});
test('C01: presupuestos y sus 1.205 ítems se capturan completos y el detalle se filtra por ID',async()=>{
    const id=(await propietario("insert into presupuestos(clinica_id,paciente_id,paciente_nombre,subtotal,total) values($1,$2,'Paciente',1205,1205) returning id",[f.clinica,f.paciente])).rows[0].id;
    await propietario("insert into presupuesto_items(clinica_id,paciente_id,presupuesto_id,orden,nombre,cantidad,precio_unitario,precio,subtotal,total) select $1,$2,$3,i,'Ítem '||i,1,1,1,1,1 from generate_series(1,1205) i",[f.clinica,f.paciente,id]);
    const tablas=['presupuestos','presupuesto_items'],filtros={presupuesto_id:id},m=await rpc('preparar',tablas,filtros);assert.equal(m.totalFilas,1206);
    assert.equal((await paginas(m,tablas,filtros)).filter(r=>r.tabla==='presupuesto_items').length,1205);
    assert.equal((await rpc('preparar',tablas,{presupuesto_id:randomUUID()},randomUUID())).totalFilas,0);
    await assert.rejects(rpc('preparar',['presupuesto_items'],{},randomUUID()),{code:'22023'});
});
test('C01: documentos activos y pendientes conservan su distinción y no reaparecen eliminados',async()=>{
    await propietario("insert into documentos_pacientes(clinica_id,paciente_id,nombre_archivo,storage_path,estado_documento,eliminacion_solicitada_en,eliminado_en) values($1,$2,'Activo',$1::uuid::text||'/'||$2::uuid::text||'/a','Activo',null,null),($1,$2,'Pendiente',$1::uuid::text||'/'||$2::uuid::text||'/p','Eliminacion pendiente',now(),null),($1,$2,'Eliminado',$1::uuid::text||'/'||$2::uuid::text||'/e','Eliminado',now(),now())",[f.clinica,f.paciente]);
    assert.equal((await rpc('preparar',['documentos_pacientes'],{paciente_id:f.paciente})).totalFilas,2);
    assert.equal((await rpc('preparar',['documentos_pacientes'],{estado_documento:'Activo'},randomUUID())).totalFilas,1);
    await assert.rejects(rpc('preparar',['documentos_pacientes'],{estado_documento:'Eliminado'},randomUUID()),{code:'22023'});
});
