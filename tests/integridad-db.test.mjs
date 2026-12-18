import { test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { cargarTypescript } from "../scripts/cargar-typescript.mjs";

const { resumirVentas, calcularSaldosAbono } = cargarTypescript("src/lib/resumenFinanciero.ts");

let db;
let f;
const sql = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
before(async () => {
    db = await PGlite.create();
    await db.exec(sql("./fixtures/esquema-antes-fase2.sql"));
    await db.exec(sql("../supabase/migrations/20261124003536_fase_2_integridad_transacciones.sql"));
    await db.exec(sql("../supabase/migrations/20261124004018_fase_2_conflictos_version.sql"));
    await db.exec(sql("../supabase/migrations/20261124004329_fase_2_cita_cobro_unico.sql"));
    await db.exec(sql("../supabase/migrations/20261124010453_fase_3_coherencia_financiera.sql"));
    await db.exec(sql("../supabase/migrations/20261124011213_fase_3_validacion_solicitud.sql"));
    await db.exec(sql("../supabase/migrations/20261128191055_fase_4_roles_agenda.sql"));
    await db.exec(sql("../supabase/migrations/20261128191813_fase_4_identidad_horarios.sql"));
    await db.exec(sql("../supabase/migrations/20261128193554_fase_5_respaldo_rendimiento.sql"));
    await db.exec(sql("../supabase/migrations/20261128193724_fase_5_indices_copias.sql"));
    await db.exec(sql("../supabase/migrations/20261129022948_segunda_auditoria_fase_1_permisos_inventario.sql"));
    await db.exec(sql("../supabase/migrations/20261129031555_segunda_auditoria_fase_2_pagos_recibos.sql"));
    await db.exec(sql("../supabase/migrations/20261204043516_segunda_auditoria_fase_3_documentos.sql"));
    await db.exec(sql("../supabase/migrations/20261204045654_segunda_auditoria_fase_4_reportes.sql"));
    await db.exec(sql("../supabase/migrations/20261204054507_segunda_auditoria_fase_5_atencion_cobros.sql"));
    await db.exec(sql("../supabase/migrations/20261206005818_tercera_auditoria_fase_1_seguridad_permisos.sql"));
    await db.exec(sql("../supabase/migrations/20261206012113_tercera_auditoria_fase_2_listas_completas.sql"));
    await db.exec(sql("../supabase/migrations/20261206013416_tercera_auditoria_fase_2_busquedas_historial.sql"));
    await db.exec(sql("../supabase/migrations/20261218204054_tercera_auditoria_fase_3_4_5_etapa1.sql"));
    await db.exec(sql("../supabase/migrations/20261218204353_tercera_auditoria_fase_5_consolidar_logos_storage.sql"));
    await db.exec(sql("../supabase/migrations/20261218205239_tercera_auditoria_fase_3_fix_editar_clinica.sql"));
    await db.exec(sql("../supabase/migrations/20261218205435_tercera_auditoria_fase_3_cast_estado_suscripcion.sql"));
    await db.exec(sql("../supabase/migrations/20261218210357_tercera_auditoria_fase_6_etapa2_clinica.sql"));
    await db.exec(sql("../supabase/migrations/20261218212546_tercera_auditoria_fase_7_etapa3_diferenciadores.sql"));
});
after(async () => { await db?.close(); });
beforeEach(async () => {
    f = Object.fromEntries(["clinica", "otra", "auth", "perfil", "paciente", "pacienteAjeno", "producto", "proveedor", "pos"]
        .map((key) => [key, randomUUID()]));
    await db.exec("begin");
    f.hoy = (await db.query("select (statement_timestamp() at time zone 'America/Guatemala')::date::text as hoy")).rows[0].hoy;
    await db.query("insert into public.clinicas(id,nombre,fecha_vencimiento) values ($1,'Prueba','2099-01-01'),($2,'Otra','2099-01-01')", [f.clinica, f.otra]);
    await db.query("insert into auth.users(id,email) values ($1,'prueba@example.invalid')", [f.auth]);
    await db.query("insert into public.usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,$3,'Admin prueba','prueba','prueba@example.invalid','ADMIN')", [f.perfil,f.auth,f.clinica]);
    await db.query("insert into public.pacientes(id,clinica_id,nombre) values($1,$2,'Paciente'),($3,$4,'Ajeno')", [f.paciente,f.clinica,f.pacienteAjeno,f.otra]);
    await db.query("insert into public.productos_inventario(id,clinica_id,nombre,categoria,unidad,stock,costo_compra) values($1,$2,'Producto','Prueba','Unidad',10,5)", [f.producto,f.clinica]);
    await db.query("insert into public.proveedores(id,clinica_id,nombre) values($1,$2,'Proveedor')", [f.proveedor,f.clinica]);
    await db.query("insert into public.pos_clinica(id,clinica_id,codigo,nombre,comision) values($1,$2,'POS-PRUEBA','POS',4)", [f.pos,f.clinica]);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)", [f.auth]);
    await db.exec("set local role authenticated");
});
afterEach(async () => { await db.exec("reset role; rollback"); });

async function cita(datos = {}) {
    if (!f.doctor) {
        f.doctor = randomUUID(); f.servicio = randomUUID();
        await adminQuery("insert into public.doctores(id,clinica_id,nombre) values($1,$2,'Doctor')",[f.doctor,f.clinica]);
        await adminQuery("insert into public.servicios(id,clinica_id,nombre) values($1,$2,'Servicio')",[f.servicio,f.clinica]);
    }
    return {paciente_id:f.paciente,doctor_id:f.doctor,servicio_id:f.servicio,fecha:"2028-01-31",hora:"09:00",duracion_minutos:30,costo:100,...datos};
}

async function respaldo(accion, id, cursor=0) {
    await db.exec("savepoint respaldo");
    try { const r=(await db.query("select public.gestionar_respaldo_clinica($1,$2,$3) as r",[accion,id,cursor])).rows[0].r; await db.exec("release savepoint respaldo"); return r; }
    catch(e) { await db.exec("rollback to savepoint respaldo; release savepoint respaldo"); throw e; }
}
test("Fase 5: copia fija y paginada conserva más de mil filas y excluye otra clínica",async()=>{
    await adminQuery("insert into pacientes(clinica_id,nombre) select $1,'Paciente '||i from generate_series(1,1205) i",[f.clinica]);
    const id=randomUUID();const meta=await respaldo("preparar",id);assert.equal(meta.tablas.find(t=>t.tabla==='pacientes').registros,1206);
    await adminQuery("insert into pacientes(clinica_id,nombre) values($1,'Después de la instantánea')",[f.clinica]);
    const filas=[];let cursor=0;
    while(cursor<meta.totalFilas){ const pagina=await respaldo("pagina",id,cursor);assert.ok(pagina.length>0&&pagina.length<=500);filas.push(...pagina);cursor=pagina.at(-1).orden; }
    assert.equal(filas.length,meta.totalFilas);assert.equal(new Set(filas.map(r=>r.orden)).size,filas.length);
    assert.equal(filas.filter(r=>r.tabla==='pacientes').length,1206);
    assert.ok(filas.every(r=>r.tabla==='clinicas'?r.datos.id===f.clinica:r.datos.clinica_id===f.clinica));
    await respaldo("liberar",id);assert.equal(await count("clinica_privada.respaldo_filas"),0);
});
test("Fase 5: consultar el estado no crea copias temporales",async()=>{
    const estado=await respaldo("estado",randomUUID());assert.equal(estado.length,34);assert.equal(estado.find(t=>t.tabla==='pacientes').registros,1);
    assert.equal(await count("clinica_privada.respaldo_sesiones"),0);
});
test("Fase 5: reintentar la preparación usa la misma instantánea",async()=>{
    const id=randomUUID();assert.deepEqual(await respaldo("preparar",id),await respaldo("preparar",id));assert.equal(await count("clinica_privada.respaldo_sesiones"),1);
});
for(const rol of ['DOCTOR','RECEPCION','CAJA']) test(`Fase 5: ${rol} no puede exportar ni leer copias`,async()=>{
    const id=randomUUID();await respaldo("preparar",id);await adminQuery("update usuarios_perfiles set rol=$1 where id=$2",[rol,f.perfil]);
    await assert.rejects(respaldo("preparar",randomUUID()),{code:"42501"});await assert.rejects(respaldo("pagina",id),{code:"42501"});
});
test("Fase 5: una copia vencida no se descarga y se depura al preparar otra",async()=>{
    const id=randomUUID();await respaldo("preparar",id);await adminQuery("update clinica_privada.respaldo_sesiones set vence_en='2000-01-01' where id=$1",[id]);
    await assert.rejects(respaldo("pagina",id),{code:"PT409"});await respaldo("preparar",randomUUID());assert.equal(await count("clinica_privada.respaldo_sesiones"),1);
});
test("Fase 5: otro administrador de la misma clínica no lee la copia ajena",async()=>{
    const id=randomUUID(),otro=randomUUID();await respaldo("preparar",id);
    await adminQuery("insert into auth.users(id,email) values($1,'otro@example.invalid')",[otro]);
    await adminQuery("insert into usuarios_perfiles(auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,'Otro','otro','otro@example.invalid','ADMIN')",[otro,f.clinica]);
    await db.query("select set_config('request.jwt.claim.sub',$1,true)",[otro]);
    await assert.rejects(respaldo("pagina",id),{code:"42501"});await assert.rejects(respaldo("liberar",id),{code:"42501"});
});
test("Fase 5: mover el perfil a otra clínica no concede acceso a la copia anterior",async()=>{
    const id=randomUUID();await respaldo("preparar",id);await adminQuery("update usuarios_perfiles set clinica_id=$1 where id=$2",[f.otra,f.perfil]);
    await assert.rejects(respaldo("pagina",id),{code:"42501"});
});
test("Fase 5: suspender bloquea la descarga pero permite liberar la copia propia",async()=>{
    const id=randomUUID();await respaldo("preparar",id);await adminQuery("update clinicas set estado='Suspendida' where id=$1",[f.clinica]);
    await assert.rejects(respaldo("pagina",id),{code:"42501"});assert.equal((await respaldo("liberar",id)).liberado,true);
});
test("Fase 5: se limita a dos instantáneas simultáneas por clínica",async()=>{
    await respaldo("preparar",randomUUID());await respaldo("preparar",randomUUID());await assert.rejects(respaldo("preparar",randomUUID()),{code:"PT409"});
});
test("Fase 5: copias y RPC no son accesibles por anónimos ni mediante tablas privadas",async()=>{
    await assert.rejects(rpc("desconocida",{}));
    await db.exec("savepoint privado");await assert.rejects(db.query("select * from clinica_privada.respaldo_filas"),{code:"42501"});await db.exec("rollback to savepoint privado; release savepoint privado");
    await db.exec("set local role anon");await assert.rejects(respaldo("estado",randomUUID()),{code:"42501"});
});
test("Fase 5: la consolidación no deja políticas permisivas repetidas",async()=>{
    const r=await adminQuery(`select count(*) as n from (select schemaname,tablename,accion from pg_policies cross join lateral unnest(array['SELECT','INSERT','UPDATE','DELETE']) accion where schemaname in ('public','storage') and permissive='PERMISSIVE' and cmd in ('ALL',accion) group by schemaname,tablename,accion having count(*)>1) repetidas`);
    assert.equal(Number(r.rows[0].n),0);
});

test("Fase 4: mensual conserva el ancla 31 y contempla febrero bisiesto", async()=>{
    const filas=await rpc("cita.crear",await cita({recurrencia:"Mensual",cantidad_repeticiones:4}));
    assert.deepEqual(filas.map(c=>c.fecha),["2028-01-31","2028-02-29","2028-03-31","2028-04-30"]);
    assert.equal(filas[0].cita_origen_id,null); assert.equal(filas[3].cita_origen_id,filas[0].id);
    assert.equal(filas[0].paciente_nombre,"Paciente");
});
test("Fase 4: febrero no bisiesto se ajusta al 28 sin desplazar marzo",async()=>{
    const filas=await rpc("cita.crear",await cita({fecha:"2027-01-30",recurrencia:"Mensual",cantidad_repeticiones:3}));
    assert.deepEqual(filas.map(c=>c.fecha),["2027-01-30","2027-02-28","2027-03-30"]);
});
for(const [recurrencia,fechas] of [["Semanal",["2028-01-31","2028-02-07","2028-02-14"]],["Quincenal",["2028-01-31","2028-02-14","2028-02-28"]]]) {
    test(`Fase 4: ${recurrencia} cruza el mes correctamente`,async()=>{
        const filas=await rpc("cita.crear",await cita({recurrencia,cantidad_repeticiones:3}));assert.deepEqual(filas.map(c=>c.fecha),fechas);
    });
}
test("Fase 4: solapamiento parcial rechaza y horarios contiguos se permiten",async()=>{
    await rpc("cita.crear",await cita());
    await assert.rejects(rpc("cita.crear",await cita({hora:"09:29"})),{code:"PT409"});
    await rpc("cita.crear",await cita({hora:"09:30"}));assert.equal(await count("public.citas"),2);
});
test("Fase 4: el mismo paciente no reserva dos doctores simultáneos",async()=>{
    await rpc("cita.crear",await cita());const otro=randomUUID();
    await adminQuery("insert into doctores(id,clinica_id,nombre) values($1,$2,'Otro doctor')",[otro,f.clinica]);
    await assert.rejects(rpc("cita.crear",await cita({doctor_id:otro})),{code:"PT409"});
});
test("Fase 4: personas con igual nombre y distintos identificadores pueden coincidir",async()=>{
    await rpc("cita.crear",await cita());const otroDoctor=randomUUID(),otroPaciente=randomUUID();
    await adminQuery("insert into doctores(id,clinica_id,nombre) values($1,$2,'Doctor')",[otroDoctor,f.clinica]);
    await adminQuery("insert into pacientes(id,clinica_id,nombre) values($1,$2,'Paciente')",[otroPaciente,f.clinica]);
    await rpc("cita.crear",await cita({doctor_id:otroDoctor,paciente_id:otroPaciente}));
    assert.equal(await count("public.citas"),2);
});
test("Fase 4: registros históricos sin referencia comprueban el nombre del doctor",async()=>{
    await cita();await adminQuery("insert into citas(clinica_id,doctor_nombre,fecha,hora) values($1,'Doctor','2028-01-31','09:00')",[f.clinica]);
    await assert.rejects(rpc("cita.crear",await cita()),{code:"PT409"});
});
test("Fase 4: un conflicto tardío revierte toda la serie y su solicitud",async()=>{
    await rpc("cita.crear",await cita({fecha:"2028-03-31"}));
    await assert.rejects(rpc("cita.crear",await cita({recurrencia:"Mensual",cantidad_repeticiones:4})),{code:"PT409"});
    assert.equal(await count("public.citas"),1);assert.equal(await count("clinica_privada.solicitudes_operacion"),1);
});
test("Fase 4: cancelar libera el horario y reactivar vuelve a comprobarlo",async()=>{
    const [c]=await rpc("cita.crear",await cita());
    await rpc("cita.actualizar",{id:c.id,estado:"Cancelada"});await rpc("cita.crear",await cita());
    await assert.rejects(rpc("cita.actualizar",{id:c.id,estado:"Confirmada"}),{code:"PT409"});
});
test("Fase 4: reagendar comprueba el nuevo intervalo",async()=>{
    const [c]=await rpc("cita.crear",await cita());await rpc("cita.crear",await cita({hora:"10:00"}));
    await assert.rejects(rpc("cita.actualizar",{id:c.id,hora:"09:50"}),{code:"PT409"});
    assert.equal((await rpc("cita.actualizar",{id:c.id,hora:"11:00"})).hora,"11:00:00");
});
test("Fase 4: reintentar una serie no duplica sus citas",async()=>{
    const d=await cita({recurrencia:"Mensual",cantidad_repeticiones:3}),id=randomUUID();
    assert.deepEqual(await rpc("cita.crear",d,id),await rpc("cita.crear",d,id));assert.equal(await count("public.citas"),3);
});
test("Fase 4: cita inexistente o ajena produce error sin éxito vacío",async()=>{
    await assert.rejects(rpc("cita.actualizar",{id:randomUUID(),estado:"Cancelada"}),{code:"42501"});
    await assert.rejects(rpc("cita.crear",await cita({paciente_id:f.pacienteAjeno})),{code:"42501"});
});
test("Fase 4: una versión anterior no pisa los cambios de la cita",async()=>{
    const [c]=await rpc("cita.crear",await cita());
    await assert.rejects(rpc("cita.actualizar",{id:c.id,version_esperada:"2000-01-01T00:00:00Z",hora:"11:00"}),{code:"PT409"});
});
for(const cambio of [{duracion_minutos:0},{duracion_minutos:-1},{hora:"23:50",duracion_minutos:30},{fecha:"2027-02-30"},{costo:-1},{estado:"Cobrada"},{recurrencia:"Mensual",cantidad_repeticiones:61}]) {
    test(`Fase 4: rechaza cita inválida ${JSON.stringify(cambio)}`,async()=>{
        await assert.rejects(rpc("cita.crear",await cita(cambio)));assert.equal(await count("public.citas"),0);
    });
}
for(const rol of ["DOCTOR","RECEPCION"]) test(`Fase 4: ${rol} crea y confirma citas`,async()=>{
    const d=await cita();await adminQuery("update usuarios_perfiles set rol=$1 where id=$2",[rol,f.perfil]);
    const [c]=await rpc("cita.crear",d);assert.equal((await rpc("cita.actualizar",{id:c.id,estado:"Confirmada"})).estado,"Confirmada");
});
test("Fase 4: CAJA consulta datos mínimos y cobra sin leer el expediente",async()=>{
    const [c]=await rpc("cita.crear",await cita({observaciones:"Dato clínico privado"}));
    await adminQuery("update usuarios_perfiles set rol='CAJA' where id=$1",[f.perfil]);
    const datos=(await db.query("select public.listar_citas_cobro() as r")).rows[0].r;
    assert.equal(datos[0].id,c.id);assert.equal(datos[0].observaciones,undefined);assert.equal(datos[0].confirmacion_token,undefined);
    assert.equal((await db.query("select * from citas")).rows.length,0);assert.equal((await db.query("select * from pacientes")).rows.length,0);
    assert.equal((await rpc("venta.registrar",venta({cita_id:c.id,paciente_id:f.paciente}))).venta.cita_id,c.id);
    await assert.rejects(rpc("cita.crear",await cita()),{code:"42501"});
});
test("Fase 4: cambiar a CAJA tampoco permite repetir una creación anterior",async()=>{
    const d=await cita(),id=randomUUID();await rpc("cita.crear",d,id);
    await adminQuery("update usuarios_perfiles set rol='CAJA' where id=$1",[f.perfil]);
    await assert.rejects(rpc("cita.crear",d,id),{code:"42501"});
});
test("Fase 4: una cita con cobro activo solo cambia después de anularlo",async()=>{
    const [c]=await rpc("cita.crear",await cita());const r=await rpc("venta.registrar",venta({cita_id:c.id,paciente_id:f.paciente}));
    await assert.rejects(rpc("cita.actualizar",{id:c.id,estado:"Cancelada"}),{code:"PT409"});
    await rpc("venta.anular",{id:r.venta.id});assert.equal((await rpc("cita.actualizar",{id:c.id,estado:"Cancelada"})).estado,"Cancelada");
});

async function rpc(operacion, datos, id = randomUUID()) {
    await db.exec("savepoint solicitud");
    try {
        const { rows } = await db.query("select public.ejecutar_operacion_clinica($1,$2::jsonb,$3::uuid) as resultado", [operacion,JSON.stringify(datos),id]);
        await db.exec("release savepoint solicitud");
        return rows[0].resultado;
    } catch (error) {
        await db.exec("rollback to savepoint solicitud; release savepoint solicitud");
        throw error;
    }
}
async function adminQuery(query, params = []) {
    await db.exec("reset role");
    try { return await db.query(query, params); }
    finally { await db.exec("set local role authenticated"); }
}
async function count(table) {
    return Number((await adminQuery(`select count(*) as n from ${table}`)).rows[0].n);
}
const venta = (extras = {}) => ({ cliente_nombre: "Paciente", concepto: "Tratamiento", total: 100, efectivo: 40, credito: 60, ...extras });
const compra = (extras = {}) => ({ proveedor_id:f.proveedor, producto_id:f.producto, cantidad:3, costo_unitario:5, pago_ahora:5, metodo_pago:"Efectivo", fecha_vencimiento:"2099-01-01", ...extras });
const pieza = (estado = "Caries") => ({ codigo:"11",numeroLegacy:1,nombre:"Incisivo",tipo:"Incisivo",arcada:"Superior",cuadrante:"Superior derecho",denticion:"Permanente",
    caras:{sup:estado,der:"Sano",inf:"Sano",izq:"Sano",centro:"Sano"},nota:"Prueba",actualizadoEn:"Ahora" });
const evento = (id = randomUUID()) => ({ id,piezaCodigo:"11",cara:"sup",estado:"Caries",nota:"Hallazgo",usuarioNombre:"Autor falso" });
const odontograma = (extras = {}) => ({ pacienteId:f.paciente,version:0,piezas:[pieza()],historial:[evento()],actualizadoEn:"Ahora", ...extras });

test("Venta y crédito se guardan juntos con saldo coherente", async () => {
    const r = await rpc("venta.registrar", venta({paciente_id:f.paciente}));
    assert.equal(r.venta.total,100); assert.equal(r.cuenta.saldo,60); assert.equal(r.cuenta.abonado,40);
    assert.equal(r.cuenta.venta_id,r.venta.id); assert.equal(r.venta.creado_por,f.perfil);
});
test("Una falla al crear la cuenta revierte la venta y el identificador de solicitud", async () => {
    await assert.rejects(rpc("venta.registrar",venta({fecha_vencimiento_credito:"fecha-invalida"})));
    assert.equal(await count("public.ventas"),0); assert.equal(await count("public.cuentas_cobrar"),0);
    assert.equal(await count("clinica_privada.solicitudes_operacion"),0);
});
test("Reintentar la misma solicitud devuelve los mismos registros", async () => {
    const id = randomUUID(); const datos = venta();
    const a = await rpc("venta.registrar",datos,id); const b = await rpc("venta.registrar",datos,id);
    assert.deepEqual(a,b); assert.equal(await count("public.ventas"),1); assert.equal(await count("public.cuentas_cobrar"),1);
});
test("No se reutiliza el identificador de solicitud con otros datos", async () => {
    const id = randomUUID(); await rpc("venta.registrar",venta(),id);
    await assert.rejects(rpc("venta.registrar",venta({concepto:"Otro"}),id),{code:"22023"});
    assert.equal(await count("public.ventas"),1);
});
for (const cambio of [{total:-1},{total:"NaN"},{efectivo:"Infinity"},{credito:50},{efectivo:110,credito:0},{comision_pos_porcentaje:101}]) {
    test(`Rechaza importes incoherentes: ${JSON.stringify(cambio)}`, async () => {
        await assert.rejects(rpc("venta.registrar",venta(cambio)),{code:"22023"});
        assert.equal(await count("public.ventas"),0);
    });
}
test("La comisión se obtiene del POS y se calcula en centavos", async () => {
    const r = await rpc("venta.registrar",venta({total:10.01,efectivo:0,tarjeta:10.01,credito:0,pos_id:"POS-PRUEBA",comision_pos_porcentaje:4}));
    assert.equal(r.venta.comision_pos_monto,0.4); assert.equal(r.venta.neto_tarjeta,9.61);
    await assert.rejects(rpc("venta.registrar",venta({efectivo:0,tarjeta:100,credito:0,pos_id:"POS-PRUEBA",comision_pos_porcentaje:0})),{code:"22023"});
});
test("Un producto sin stock revierte también venta y crédito", async () => {
    await assert.rejects(rpc("venta.registrar",venta({tipo_cobro:"Producto",producto_id:f.producto,cantidad_producto:11})),{code:"22023"});
    assert.equal(await count("public.ventas"),0); assert.equal(await count("public.cuentas_cobrar"),0); assert.equal(await count("public.movimientos_inventario"),0);
    assert.equal(Number((await adminQuery("select stock from public.productos_inventario where id=$1",[f.producto])).rows[0].stock),10);
});
test("Venta de producto mueve stock una vez y su anulación lo repone una vez", async () => {
    const r = await rpc("venta.registrar",venta({tipo_cobro:"Producto",producto_id:f.producto,cantidad_producto:3}));
    assert.equal(Number((await adminQuery("select stock from public.productos_inventario where id=$1",[f.producto])).rows[0].stock),7);
    await rpc("venta.anular",{id:r.venta.id}); await rpc("venta.anular",{id:r.venta.id});
    assert.equal(Number((await adminQuery("select stock from public.productos_inventario where id=$1",[f.producto])).rows[0].stock),10);
    assert.equal(await count("public.movimientos_inventario"),2);
});
test("Abono, comprobante y saldo se confirman juntos; no hay sobreabono", async () => {
    const {cuenta} = await rpc("venta.registrar",venta());
    const d = {cuenta_id:cuenta.id,efectivo:40}; const id = randomUUID();
    const a = await rpc("abono.cobrar",d,id); const b = await rpc("abono.cobrar",d,id);
    assert.deepEqual(a,b); assert.equal(a.cuenta.saldo,20); assert.equal(a.cuenta.abonado,80);
    await assert.rejects(rpc("abono.cobrar",d),{code:"22023"});
    assert.equal(await count("public.abonos_cuentas_cobrar"),1); assert.equal(await count("public.ventas"),2);
});
test("Un abono con pagos distintos del monto no escribe comprobantes", async () => {
    const {cuenta} = await rpc("venta.registrar",venta());
    await assert.rejects(rpc("abono.cobrar",{cuenta_id:cuenta.id,monto:40,efectivo:30}),{code:"22023"});
    assert.equal(await count("public.ventas"),1); assert.equal(await count("public.abonos_cuentas_cobrar"),0);
});
test("Compra, entrada, gasto y deuda se confirman juntos", async () => {
    const r = await rpc("compra.registrar",compra());
    assert.ok(r.gasto_id); assert.ok(r.cuenta_pagar_id); assert.equal(r.total,15); assert.equal(r.credito,10);
    assert.equal(await count("public.gastos"),1); assert.equal(await count("public.cuentas_pagar"),1);
    assert.equal(Number((await adminQuery("select stock from public.productos_inventario where id=$1",[f.producto])).rows[0].stock),13);
});
test("Falla tardía en una compra no deja entrada, gasto, deuda ni compra", async () => {
    await assert.rejects(rpc("compra.registrar",compra({fecha_vencimiento:"invalida"})));
    for (const t of ["compras_proveedores","movimientos_inventario","gastos","cuentas_pagar"]) assert.equal(await count("public."+t),0);
});
test("Abonos a proveedor no duplican gasto ni exceden saldo", async () => {
    const c = await rpc("compra.registrar",compra());
    const id = randomUUID(); const d = {cuenta_id:c.cuenta_pagar_id,monto:7,metodo:"Efectivo"};
    assert.deepEqual(await rpc("abono.pagar",d,id),await rpc("abono.pagar",d,id));
    await assert.rejects(rpc("abono.pagar",d),{code:"22023"});
    assert.equal(await count("public.abonos_cuentas_pagar"),1); assert.equal(await count("public.gastos"),2);
});
test("Anular compra no repite stock y cancela sus gastos vinculados", async () => {
    const c = await rpc("compra.registrar",compra());
    await rpc("abono.pagar",{cuenta_id:c.cuenta_pagar_id,monto:3,metodo:"Efectivo"});
    await rpc("compra.anular",{id:c.id}); await rpc("compra.anular",{id:c.id});
    assert.equal(Number((await adminQuery("select stock from public.productos_inventario where id=$1",[f.producto])).rows[0].stock),10);
    assert.equal(Number((await adminQuery("select count(*) as n from public.gastos where estado='Activo'")).rows[0].n),0);
});
test("Movimiento lee el stock más reciente y rechaza salida excedida", async () => {
    await rpc("inventario.movimiento",{producto_id:f.producto,tipo:"Salida",cantidad:7});
    await assert.rejects(rpc("inventario.movimiento",{producto_id:f.producto,tipo:"Salida",cantidad:7}),{code:"22023"});
    assert.equal(await count("public.movimientos_inventario"),1);
});
test("Crear producto con stock registra su movimiento dentro de la transacción", async () => {
    const r = await rpc("producto.crear",{nombre:"Nuevo",categoria:"Clínica",unidad:"Unidad",stock:5,stock_minimo:1,costo_compra:4,precio_venta:7});
    assert.equal(r.stock,5); assert.equal(await count("public.movimientos_inventario"),1);
});
test("Editar producto con una versión anterior no pisa otro movimiento", async () => {
    const original = (await adminQuery("select * from public.productos_inventario where id=$1",[f.producto])).rows[0];
    await rpc("inventario.movimiento",{producto_id:f.producto,tipo:"Salida",cantidad:1});
    await assert.rejects(rpc("producto.actualizar",{...original,actualizado_en_esperado:"2000-01-01",stock:10}),{code:"PT409"});
});
const presupuesto = () => ({paciente_id:f.paciente,items:[{nombre:"Resina",descripcion:"Prueba",cantidad:2,precio_unitario:20}],descuento:5});
test("Presupuesto e ítems se guardan juntos; convertir no duplica venta ni cuenta", async () => {
    const p = await rpc("presupuesto.crear",presupuesto()); assert.equal(p.total,35);
    const a = await rpc("presupuesto.convertir",{id:p.id}); const b = await rpc("presupuesto.convertir",{id:p.id});
    assert.deepEqual(a,b); assert.equal(await count("public.ventas"),1); assert.equal(await count("public.cuentas_cobrar"),1);
});
test("Ítem inválido revierte la cabecera de presupuesto", async () => {
    const d = presupuesto(); d.items.push({nombre:"Inválido",descripcion:"",cantidad:1,precio_unitario:5,cara:"invalida"});
    await assert.rejects(rpc("presupuesto.crear",d));
    assert.equal(await count("public.presupuestos"),0); assert.equal(await count("public.presupuesto_items"),0);
});
test("Piezas se actualizan conservando ID y el historial de más de 200 eventos", async () => {
    const h = Array.from({length:205},()=>evento());
    await rpc("odontograma.guardar",odontograma({historial:h}));
    const id = (await adminQuery("select id from public.odontograma_piezas")).rows[0].id;
    await rpc("odontograma.guardar",odontograma({version:1,piezas:[pieza("Resina")],historial:[evento()]}));
    assert.equal((await adminQuery("select id from public.odontograma_piezas")).rows[0].id,id);
    assert.equal(await count("public.odontograma_historial"),206);
    const completo = (await db.query("select public.obtener_odontograma_completo($1) as r",[f.paciente])).rows[0].r;
    assert.equal(completo.historial.length,206); assert.equal(completo.version,2);
    assert.equal(completo.historial[0].usuario_nombre,"Admin prueba");
});
test("Una versión vieja del odontograma no sobrescribe piezas ni agrega historial", async () => {
    await rpc("odontograma.guardar",odontograma());
    await assert.rejects(rpc("odontograma.guardar",odontograma({piezas:[pieza("Sano")]})),{code:"PT409"});
    assert.equal(await count("public.odontograma_historial"),1);
    assert.equal((await adminQuery("select cara_sup from public.odontograma_piezas")).rows[0].cara_sup,"Caries");
});
test("Falla al insertar historial revierte las piezas y la versión", async () => {
    await rpc("odontograma.guardar",odontograma());
    await assert.rejects(rpc("odontograma.guardar",odontograma({version:1,piezas:[pieza("Resina")],historial:[{...evento(),estado:"Inválido"}]})));
    assert.equal((await adminQuery("select version from public.odontogramas")).rows[0].version,1);
    assert.equal((await adminQuery("select cara_sup from public.odontograma_piezas")).rows[0].cara_sup,"Caries");
});
test("Un reintento de odontograma no repite eventos ni aumenta versión", async () => {
    const d = odontograma(); const id = randomUUID();
    assert.deepEqual(await rpc("odontograma.guardar",d,id),await rpc("odontograma.guardar",d,id));
    assert.equal(await count("public.odontograma_historial"),1);
});
test("No se puede registrar una venta con paciente de otra clínica", async () => {
    await assert.rejects(rpc("venta.registrar",venta({paciente_id:f.pacienteAjeno})),{code:"42501"});
});
for (const rol of ["DOCTOR","CAJA","RECEPCION"]) {
    test(`Se respetan los permisos de ${rol}`, async () => {
        await adminQuery("update public.usuarios_perfiles set rol=$1::public.rol_usuario_sistema where id=$2",[rol,f.perfil]);
        if (rol==="DOCTOR") {
            await assert.rejects(rpc("venta.registrar",venta()),{code:"42501"});
            await rpc("odontograma.guardar",odontograma());
        } else {
            await rpc("venta.registrar",venta());
            await assert.rejects(rpc("producto.crear",{nombre:"Sin permiso"}),{code:"42501"});
        }
    });
}
test("Una licencia suspendida bloquea también las funciones privilegiadas", async () => {
    await adminQuery("update public.clinicas set estado='Suspendida' where id=$1",[f.clinica]);
    await assert.rejects(rpc("venta.registrar",venta()),{code:"42501"});
});
test("La API directa no puede saltarse las transacciones", async () => {
    await db.exec("savepoint acceso");
    await assert.rejects(db.query("update public.productos_inventario set stock=999 where id=$1",[f.producto]),{code:"42501"});
    await db.exec("rollback to savepoint acceso; release savepoint acceso");
    await assert.rejects(rpc("operacion.desconocida",{}),{code:"42501"});
});

test("Falla de gasto posterior al movimiento revierte toda la compra", async () => {
    await adminQuery("create function pg_temp.fallar_gasto() returns trigger language plpgsql as $$ begin raise exception 'Falla inyectada'; end; $$");
    await adminQuery("create trigger falla_prueba before insert on public.gastos for each row execute function pg_temp.fallar_gasto()");
    await assert.rejects(rpc("compra.registrar",compra()),/Falla inyectada/);
    for (const t of ["compras_proveedores","movimientos_inventario","gastos","cuentas_pagar"]) assert.equal(await count("public."+t),0);
    assert.equal(Number((await adminQuery("select stock from public.productos_inventario where id=$1",[f.producto])).rows[0].stock),10);
});
test("Falla de saldo posterior al comprobante revierte abono y venta", async () => {
    const {cuenta} = await rpc("venta.registrar",venta());
    await adminQuery("create function pg_temp.fallar_saldo() returns trigger language plpgsql as $$ begin raise exception 'Falla inyectada'; end; $$");
    await adminQuery("create trigger falla_prueba before update on public.cuentas_cobrar for each row execute function pg_temp.fallar_saldo()");
    await assert.rejects(rpc("abono.cobrar",{cuenta_id:cuenta.id,efectivo:10}),/Falla inyectada/);
    assert.equal(await count("public.abonos_cuentas_cobrar"),0); assert.equal(await count("public.ventas"),1);
    assert.equal(Number((await adminQuery("select saldo from public.cuentas_cobrar where id=$1",[cuenta.id])).rows[0].saldo),60);
});
test("Cambiar estado de producto y editar con versión vigente funciona", async () => {
    const inactivo = await rpc("producto.estado",{id:f.producto}); assert.equal(inactivo.estado,"Inactivo");
    const activo = await rpc("producto.estado",{id:f.producto,estado:"Activo"}); assert.equal(activo.estado,"Activo");
    const actualizado = await rpc("producto.actualizar",{...activo,actualizado_en_esperado:activo.actualizado_en,nombre:"Nuevo nombre",stock:12});
    assert.equal(actualizado.nombre,"Nuevo nombre"); assert.equal(actualizado.stock,12); assert.equal(await count("public.movimientos_inventario"),1);
});
test("Cuenta manual valida total, abonado y saldo; su anulación no se reactiva", async () => {
    const datos={paciente_id:f.paciente,paciente_nombre:"Paciente",concepto:"Saldo inicial",total:100,abonado:10,saldo:90};
    const c=await rpc("cuenta.crear",datos); assert.equal(c.estado,"Parcial");
    await assert.rejects(rpc("cuenta.crear",{...datos,saldo:100}),{code:"22023"});
    assert.equal((await rpc("cuenta.anular",{id:c.id})).estado,"Anulada");
    assert.equal((await rpc("cuenta.estado",{id:c.id})).estado,"Anulada");
});
test("Presupuesto puede cambiar estado y eliminarse antes de convertirse", async () => {
    const p=await rpc("presupuesto.crear",presupuesto());
    assert.equal((await rpc("presupuesto.estado",{id:p.id,estado:"Aprobado"})).estado,"Aprobado");
    await rpc("presupuesto.eliminar",{id:p.id});
    assert.equal(await count("public.presupuestos"),0); assert.equal(await count("public.presupuesto_items"),0);
});
test("Una cita cobrada no genera una segunda venta con otra solicitud", async () => {
    const cita=randomUUID();
    await adminQuery("insert into public.citas(id,clinica_id,paciente_id,fecha,hora) values($1,$2,$3,current_date,'09:00')",[cita,f.clinica,f.paciente]);
    const d=venta({paciente_id:f.paciente,cita_id:cita,efectivo:100,credito:0});
    await rpc("venta.registrar",d);
    await assert.rejects(rpc("venta.registrar",d),{code:"22023"});
    assert.equal(await count("public.ventas"),1);
});
test("Una cita parcialmente cobrada tampoco duplica su crédito", async () => {
    const cita=randomUUID();
    await adminQuery("insert into public.citas(id,clinica_id,paciente_id,fecha,hora) values($1,$2,$3,current_date,'10:00')",[cita,f.clinica,f.paciente]);
    const d=venta({paciente_id:f.paciente,cita_id:cita});
    await rpc("venta.registrar",d);
    await assert.rejects(rpc("venta.registrar",d),{code:"22023"});
    assert.equal(await count("public.ventas"),1); assert.equal(await count("public.cuentas_cobrar"),1);
});

// Fase 3: la misma base y las mismas operaciones, con reglas de coherencia.
const cerrar = (extras={}) => rpc("cierre.crear",{fecha:f.hoy,efectivo_contado:0,tarjeta_reportada:0,transferencia_reportada:0,...extras});
const resumenCaja = async(fecha=f.hoy) => (await db.query("select public.obtener_resumen_caja($1) as r",[fecha])).rows[0].r;
const gastoManual = (extras={}) => ({fecha:f.hoy,categoria:"Prueba",descripcion:"Gasto manual",monto:10,metodo_pago:"Efectivo",...extras});

test("Anular comprobante de abono restituye deuda y conserva estado Anulado",async()=>{
    const {cuenta}=await rpc("venta.registrar",venta());
    const a=await rpc("abono.cobrar",{cuenta_id:cuenta.id,efectivo:60});
    assert.equal(a.cuenta.estado,"Pagada");
    await rpc("venta.anular",{id:a.venta.id});
    const c=(await adminQuery("select * from public.cuentas_cobrar where id=$1",[cuenta.id])).rows[0];
    assert.equal(Number(c.saldo),60);assert.equal(Number(c.abonado),40);assert.equal(c.estado,"Parcial");
    assert.equal((await adminQuery("select estado from public.abonos_cuentas_cobrar where id=$1",[a.abono.id])).rows[0].estado,"Anulado");
    await rpc("venta.anular",{id:a.venta.id});
    assert.equal(Number((await adminQuery("select saldo from public.cuentas_cobrar where id=$1",[cuenta.id])).rows[0].saldo),60);
});
test("Anular por ID de abono también anula comprobante y es idempotente",async()=>{
    const {cuenta}=await rpc("venta.registrar",venta());const a=await rpc("abono.cobrar",{cuenta_id:cuenta.id,efectivo:10});
    const id=randomUUID();const d={id:a.abono.id};
    const r=await rpc("abono.anular",d,id);assert.equal(r.estado,"Anulado");assert.deepEqual(await rpc("abono.anular",d,id),r);
    assert.equal((await adminQuery("select estado from public.ventas where id=$1",[a.venta.id])).rows[0].estado,"Anulada");
});
test("No se anula la venta original ni su cuenta con abonos activos",async()=>{
    const v=await rpc("venta.registrar",venta());const a=await rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:10});
    await assert.rejects(rpc("venta.anular",{id:v.venta.id}),{code:"22023"});
    await assert.rejects(rpc("cuenta.anular",{id:v.cuenta.id}),{code:"22023"});
    await rpc("abono.anular",{id:a.abono.id});await rpc("cuenta.anular",{id:v.cuenta.id});
    assert.equal((await adminQuery("select estado from public.ventas where id=$1",[v.venta.id])).rows[0].estado,"Anulada");
});
test("Venta 100 y abono 40 siguen siendo 100 vendidos; se cobran ambos pagos",async()=>{
    const v=await rpc("venta.registrar",venta());await rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:40});
    const r=await resumenCaja();assert.equal(r.ventas_brutas,100);assert.equal(r.abonos_cobrados,40);assert.equal(r.total_cobrado,80);
    assert.equal(r.ventas_cantidad,1);assert.equal(r.cobros_cantidad,2);assert.equal(r.credito_generado,60);
});
test("Cierre se calcula en servidor e ignora totales y estado falsificados",async()=>{
    await rpc("venta.registrar",venta());
    const c=await cerrar({efectivo_contado:40,ventas_brutas:999,efectivo_sistema:999,estado:"Con diferencia"});
    assert.equal(c.ventas_brutas,100);assert.equal(c.efectivo_sistema,40);assert.equal(c.estado,"Cuadrado");assert.equal(c.resumen_version,2);
});
test("Cierre diferencia cada medio de pago, aunque las diferencias se compensen",async()=>{
    await rpc("venta.registrar",venta({efectivo:50,transferencia:50,credito:0}));
    const c=await cerrar({efectivo_contado:60,transferencia_reportada:40});
    assert.equal(c.diferencia_efectivo,10);assert.equal(c.diferencia_transferencia,-10);assert.equal(c.estado,"Con diferencia");
});
test("Huella desactualizada no permite cerrar con un resumen viejo",async()=>{
    const r=await resumenCaja();await rpc("venta.registrar",venta());
    await assert.rejects(cerrar({resumen_esperado:r.huella}),{code:"PT409"});assert.equal(await count("public.cierres_caja"),0);
});
test("Cierre repetido con la misma solicitud devuelve la instantánea; otro ID no duplica",async()=>{
    const id=randomUUID(),d={fecha:f.hoy,efectivo_contado:0,tarjeta_reportada:0,transferencia_reportada:0};
    const c=await rpc("cierre.crear",d,id);assert.deepEqual(await rpc("cierre.crear",d,id),c);
    await assert.rejects(rpc("cierre.crear",d),{code:"PT409"});assert.equal(await count("public.cierres_caja"),1);
});
test("No se crean ni anulan ventas o abonos en una fecha cerrada",async()=>{
    const v=await rpc("venta.registrar",venta());const a=await rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:10});
    await cerrar();
    await assert.rejects(rpc("venta.registrar",venta()),{code:"PT409"});
    await assert.rejects(rpc("venta.anular",{id:a.venta.id}),{code:"PT409"});
    await assert.rejects(rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:10}),{code:"PT409"});
    assert.equal(Number((await adminQuery("select saldo from public.cuentas_cobrar where id=$1",[v.cuenta.id])).rows[0].saldo),50);
});
test("Un abono nuevo puede cobrar una deuda de una fecha anterior ya cerrada",async()=>{
    const v=await rpc("venta.registrar",venta({fecha:"2020-01-01",efectivo:0,credito:100}));
    await cerrar({fecha:"2020-01-01"});
    const a=await rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:20});assert.equal(a.cuenta.saldo,80);
    await rpc("abono.anular",{id:a.abono.id});assert.equal(Number((await adminQuery("select saldo from public.cuentas_cobrar where id=$1",[v.cuenta.id])).rows[0].saldo),100);
    await assert.rejects(rpc("venta.anular",{id:v.venta.id}),{code:"PT409"});
});
test("Gasto no puede moverse desde o hacia una fecha cerrada",async()=>{
    const viejo=await rpc("gasto.crear",gastoManual({fecha:"2020-01-01"}));const actual=await rpc("gasto.crear",gastoManual());
    await cerrar({fecha:"2020-01-01"});
    await assert.rejects(rpc("gasto.actualizar",{...gastoManual(),id:viejo.id}),{code:"PT409"});
    await assert.rejects(rpc("gasto.actualizar",{...gastoManual({fecha:"2020-01-01"}),id:actual.id}),{code:"PT409"});
    await assert.rejects(rpc("gasto.anular",{id:viejo.id}),{code:"PT409"});
});
test("Compra a crédito y anulación de compra respetan el período cerrado",async()=>{
    const c=await rpc("compra.registrar",compra());await cerrar();
    await assert.rejects(rpc("compra.anular",{id:c.id}),{code:"PT409"});
    await assert.rejects(rpc("compra.registrar",compra({pago_ahora:0})),{code:"PT409"});
    assert.equal(Number((await adminQuery("select stock from public.productos_inventario where id=$1",[f.producto])).rows[0].stock),13);
});
test("Solo ADMIN reabre con motivo y conserva instantánea al volver a cerrar",async()=>{
    await rpc("venta.registrar",venta());const c=await cerrar({efectivo_contado:40});
    await assert.rejects(rpc("cierre.reabrir",{id:c.id,motivo:""}),{code:"22023"});
    await adminQuery("update public.usuarios_perfiles set rol='CAJA' where id=$1",[f.perfil]);
    await assert.rejects(rpc("cierre.reabrir",{id:c.id,motivo:"Corregir"}),{code:"42501"});
    await adminQuery("update public.usuarios_perfiles set rol='ADMIN' where id=$1",[f.perfil]);
    const anterior=await rpc("cierre.reabrir",{id:c.id,motivo:"Corrección autorizada"});
    assert.equal(anterior.ventas_brutas,c.ventas_brutas);assert.equal(anterior.motivo_reapertura,"Corrección autorizada");
    await rpc("venta.registrar",venta({total:10,efectivo:10,credito:0}));
    const nuevo=await cerrar({efectivo_contado:50});assert.notEqual(c.id,nuevo.id);assert.equal(nuevo.ventas_brutas,110);
    assert.equal(await count("public.cierres_caja"),2);assert.equal(await count("public.auditoria"),3);
});
test("No se altera ni elimina una instantánea de cierre con SQL privilegiado",async()=>{
    const c=await cerrar();
    for(const query of ["update public.cierres_caja set ventas_brutas=999 where id=$1","delete from public.cierres_caja where id=$1"]){
        await db.exec("reset role; savepoint proteger");
        await assert.rejects(db.query(query,[c.id]),{code:"42501"});
        await db.exec("rollback to savepoint proteger; release savepoint proteger; set local role authenticated");
    }
});
test("Gasto vinculado a una compra no se anula manualmente",async()=>{
    const c=await rpc("compra.registrar",compra());await assert.rejects(rpc("gasto.anular",{id:c.gasto_id}),{code:"22023"});
});
test("Fallo posterior a revertir saldo no deja una anulación parcial",async()=>{
    const v=await rpc("venta.registrar",venta());const a=await rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:10});
    await adminQuery("create function pg_temp.fallar_anulacion() returns trigger language plpgsql as $$ begin raise exception 'Falla de comprobante'; end; $$");
    await adminQuery("create trigger falla_prueba before update on public.ventas for each row execute function pg_temp.fallar_anulacion()");
    await assert.rejects(rpc("abono.anular",{id:a.abono.id}),/Falla de comprobante/);
    assert.equal(Number((await adminQuery("select saldo from public.cuentas_cobrar where id=$1",[v.cuenta.id])).rows[0].saldo),50);
    assert.equal((await adminQuery("select estado from public.abonos_cuentas_cobrar where id=$1",[a.abono.id])).rows[0].estado,"Activo");
});
test("Una operación nula no permite saltarse el rol al recuperar una solicitud",async()=>{
    const id=randomUUID(),d=venta();await rpc("venta.registrar",d,id);
    await adminQuery("update public.usuarios_perfiles set rol='DOCTOR' where id=$1",[f.perfil]);
    await assert.rejects(rpc(null,d,id),{code:"42501"});
    await assert.rejects(rpc("venta.registrar",d,id),{code:"42501"});
});
test("Revertir un abono de una deuda vencida restituye el estado Vencida",async()=>{
    const v=await rpc("venta.registrar",venta({fecha:"2020-01-01",efectivo:0,credito:100,fecha_vencimiento_credito:"2020-02-01"}));
    const a=await rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:100});
    await rpc("abono.anular",{id:a.abono.id});
    const c=(await adminQuery("select estado,saldo from public.cuentas_cobrar where id=$1",[v.cuenta.id])).rows[0];
    assert.equal(c.estado,"Vencida");assert.equal(Number(c.saldo),100);
});

test("Fase 6: presupuesto, crédito, cobro, reversión, estado de cuenta y cierre concilian", async () => {
    const p = await rpc("presupuesto.crear", presupuesto());
    await rpc("presupuesto.estado", { id:p.id, estado:"Aprobado" });
    const conversion = await rpc("presupuesto.convertir", { id:p.id });
    const cuentaId = conversion.cuenta_cobrar_id;
    const primero = await rpc("abono.cobrar", { cuenta_id:cuentaId, efectivo:15 });
    const segundo = await rpc("abono.cobrar", { cuenta_id:cuentaId, transferencia:20 });
    assert.equal(segundo.cuenta.estado, "Pagada");
    await rpc("abono.anular", { id:primero.abono.id });
    const corregido = await rpc("abono.cobrar", { cuenta_id:cuentaId, efectivo:15 });
    assert.equal(corregido.cuenta.saldo, 0);
    assert.equal(corregido.cuenta.abonado, 35);
    assert.equal(corregido.cuenta.estado, "Pagada");
    const abonos = (await db.query("select id,monto::float,estado,fecha::text,hora::text,creado_en::text as \"creadoEn\",orden_cobro as \"ordenCobro\" from abonos_cuentas_cobrar where cuenta_id=$1",[cuentaId])).rows;
    const saldo = calcularSaldosAbono(corregido.cuenta, abonos.find(a=>a.id===corregido.abono.id), abonos);
    assert.equal(saldo.saldoAntes,15); assert.equal(saldo.saldoDespues,0); assert.equal(saldo.abonadoTotal,35);
    const ventas = (await db.query("select tipo_cobro,estado,total::float,efectivo::float,tarjeta::float,transferencia::float,credito::float from ventas")).rows;
    const pantalla = resumirVentas(ventas), servidor = await resumenCaja();
    assert.equal(pantalla.ventasBrutas,35); assert.equal(pantalla.totalCobrado,35);
    assert.equal(pantalla.ventasCantidad,1); assert.equal(pantalla.abonosCobrados,35);
    assert.equal(pantalla.ventasBrutas,servidor.ventas_brutas);
    assert.equal(pantalla.totalCobrado,servidor.total_cobrado);
    const cierre = await cerrar({ efectivo_contado:15, transferencia_reportada:20, resumen_esperado:servidor.huella });
    assert.equal(cierre.estado,"Cuadrado"); assert.equal(cierre.ventas_brutas,35);
    assert.equal(cierre.total_cobrado,35); assert.equal(cierre.abonos_cobrados,35);
    await assert.rejects(rpc("abono.anular",{ id:corregido.abono.id }),{code:"PT409"});
    await rpc("cierre.reabrir",{ id:cierre.id, motivo:"Corrección de prueba integral" });
    await rpc("abono.anular",{ id:corregido.abono.id });
    const final = await cerrar({ transferencia_reportada:20 });
    assert.equal(final.estado,"Cuadrado"); assert.equal(final.ventas_brutas,35); assert.equal(final.total_cobrado,20);
    assert.equal((await db.query("select saldo::float from cuentas_cobrar where id=$1",[cuentaId])).rows[0].saldo,15);
    assert.equal((await db.query("select estado from presupuestos where id=$1",[p.id])).rows[0].estado,"Convertido a venta");
    assert.equal(await count("public.cierres_caja"),2);
});

test("Fase 6: falla de auditoría revierte cierre y solicitud; el mismo intento puede recuperarse", async () => {
    const p=await rpc("presupuesto.crear",presupuesto());
    const c=await rpc("presupuesto.convertir",{id:p.id});
    await rpc("abono.cobrar",{cuenta_id:c.cuenta_cobrar_id,efectivo:35});
    const solicitudes=await count("clinica_privada.solicitudes_operacion");
    const antes=await resumenCaja();
    await adminQuery("create function pg_temp.fallar_auditoria() returns trigger language plpgsql as $$ begin raise exception 'Falla de auditoría integral'; end; $$");
    await adminQuery("create trigger falla_integral before insert on public.auditoria for each row execute function pg_temp.fallar_auditoria()");
    const id=randomUUID(), datos={fecha:f.hoy,efectivo_contado:35,tarjeta_reportada:0,transferencia_reportada:0,resumen_esperado:antes.huella};
    await assert.rejects(rpc("cierre.crear",datos,id),/Falla de auditoría integral/);
    assert.equal(await count("public.cierres_caja"),0);
    assert.equal(await count("clinica_privada.solicitudes_operacion"),solicitudes);
    assert.deepEqual(await resumenCaja(),antes);
    await adminQuery("drop trigger falla_integral on public.auditoria");
    const cierre=await rpc("cierre.crear",datos,id);
    assert.equal(cierre.estado,"Cuadrado"); assert.equal(cierre.total_cobrado,35);
    assert.deepEqual(await rpc("cierre.crear",datos,id),cierre);
    assert.equal(await count("public.cierres_caja"),1);
});

async function accionesInventario() {
    const v=await rpc("venta.registrar",venta({tipo_cobro:"Producto",producto_id:f.producto,cantidad_producto:1}));
    await rpc("venta.anular",{id:v.venta.id});
    const producto=(await adminQuery("select * from public.productos_inventario where id=$1",[f.producto])).rows[0];
    return [
        ["producto.crear",{nombre:"Nuevo",categoria:"Prueba",unidad:"Unidad",stock:2,costo_compra:7,precio_venta:12}],
        ["producto.actualizar",{...producto,actualizado_en_esperado:producto.actualizado_en,nombre:"Alterado",costo_compra:1,precio_venta:2,stock:50}],
        ["producto.estado",{id:f.producto,estado:"Inactivo"}],
        ...["Entrada","Salida","Uso clínico","Pérdida","Ajuste"].map(tipo=>["inventario.movimiento",{producto_id:f.producto,tipo,cantidad:1}]),
        ["inventario.revertir",{referencia:v.venta.id}],
    ];
}
async function estadoInventario() {
    return (await adminQuery(`select jsonb_build_object(
        'productos',(select jsonb_agg(to_jsonb(p) order by id) from public.productos_inventario p),
        'movimientos',(select jsonb_agg(to_jsonb(m) order by id) from public.movimientos_inventario m),
        'solicitudes',(select count(*) from clinica_privada.solicitudes_operacion)) as r`)).rows[0].r;
}
for(const rol of ["CAJA","RECEPCION","DOCTOR","SUPER_ADMIN"]) {
    test(`B01: ${rol} no modifica catálogo ni existencias mediante llamadas directas`,async()=>{
        const acciones=await accionesInventario();
        await adminQuery("update public.usuarios_perfiles set rol=$1 where id=$2",[rol,f.perfil]);
        const antes=await estadoInventario();
        for(const [op,datos] of acciones) {
            await assert.rejects(rpc(op,datos),{code:"42501"},`${rol}: ${op} ${datos.tipo||""}`);
            assert.deepEqual(await estadoInventario(),antes);
        }
    });
}
for(const rol of ["CAJA","RECEPCION"]) {
    for(const operacion of ["producto.crear","producto.actualizar","producto.estado","inventario.movimiento","inventario.revertir"]) {
        test(`B01: reintento de ${operacion} tras cambiar ADMIN a ${rol} exige permiso vigente`,async()=>{
            const [,datos]= (await accionesInventario()).find(([op])=>op===operacion);
            const id=randomUUID(); const resultado=await rpc(operacion,datos,id);
            assert.deepEqual(await rpc(operacion,datos,id),resultado);
            await adminQuery("update public.usuarios_perfiles set rol=$1 where id=$2",[rol,f.perfil]);
            const antes=await estadoInventario();
            await assert.rejects(rpc(operacion,datos,id),{code:"42501"});
            assert.deepEqual(await estadoInventario(),antes);
        });
    }
    test(`B01: ${rol} vende productos y anula con stock atómico e idempotente`,async()=>{
        await adminQuery("update public.usuarios_perfiles set rol=$1 where id=$2",[rol,f.perfil]);
        const id=randomUUID(), datos=venta({tipo_cobro:"Producto",producto_id:f.producto,cantidad_producto:3});
        const v=await rpc("venta.registrar",datos,id);
        assert.deepEqual(await rpc("venta.registrar",datos,id),v);
        const stock=async()=>Number((await adminQuery("select stock from public.productos_inventario where id=$1",[f.producto])).rows[0].stock);
        assert.equal(await stock(),7); assert.equal(await count("public.movimientos_inventario"),1);
        await assert.rejects(rpc("venta.registrar",{...datos,cantidad_producto:8}),{code:"22023"});
        assert.equal(await stock(),7); assert.equal(await count("public.ventas"),1); assert.equal(await count("public.cuentas_cobrar"),1);
        await rpc("venta.anular",{id:v.venta.id}); await rpc("venta.anular",{id:v.venta.id});
        assert.equal(await stock(),10); assert.equal(await count("public.movimientos_inventario"),2);
        const p=(await adminQuery("select nombre,costo_compra,precio_venta,estado from public.productos_inventario where id=$1",[f.producto])).rows[0];
        assert.equal(p.nombre,"Producto");assert.equal(Number(p.costo_compra),5);assert.equal(Number(p.precio_venta),0);assert.equal(p.estado,"Activo");
    });
}
test("B01: auxiliares privados y tablas no permiten omitir la autorización",async()=>{
    const perfil="(select p from public.usuarios_perfiles p where id=$1)";
    const consultas=[
        `select clinica_privada.fase2_producto(${perfil},'{}',true)`,
        `select clinica_privada.fase2_movimiento(${perfil},'{}')`,
        `select clinica_privada.fase2_revertir_stock(${perfil},'prueba')`,
        "select clinica_privada.fase2_ejecutar_base('producto.estado','{}',gen_random_uuid())",
        "update public.productos_inventario set precio_venta=1 where id=$1",
        "insert into public.movimientos_inventario(clinica_id,producto_id,producto_nombre,tipo,cantidad,stock_anterior,stock_nuevo,costo_unitario) values($1,$1,'Prueba','Entrada',1,0,1,1)",
    ];
    for(const consulta of consultas) {
        await db.exec("savepoint acceso_b01");
        await assert.rejects(db.query(consulta,consulta.includes("$1")?[f.perfil]:[]),{code:"42501"});
        await db.exec("rollback to savepoint acceso_b01; release savepoint acceso_b01");
    }
});
test("B01: ADMIN no cambia productos de otra clínica ni con licencia suspendida",async()=>{
    const otro=randomUUID();
    await adminQuery("insert into public.productos_inventario(id,clinica_id,nombre,categoria,unidad,stock) values($1,$2,'Ajeno','Prueba','Unidad',10)",[otro,f.otra]);
    await assert.rejects(rpc("producto.estado",{id:otro,estado:"Inactivo"}),{code:"42501"});
    await assert.rejects(rpc("inventario.movimiento",{producto_id:otro,tipo:"Ajuste",cantidad:1}),{code:"42501"});
    await adminQuery("update public.clinicas set estado='Suspendida' where id=$1",[f.clinica]);
    await assert.rejects(rpc("producto.estado",{id:f.producto,estado:"Inactivo"}),{code:"42501"});
});

test("B05: abonos con todas las fechas iguales tienen orden propio y estable",async()=>{
    const v=await rpc("venta.registrar",venta());
    const id=randomUUID(),d={cuenta_id:v.cuenta.id,efectivo:10};
    const a=await rpc("abono.cobrar",d,id), b=await rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:20});
    assert.equal(a.abono.orden_cobro,1);assert.equal(b.abono.orden_cobro,2);
    assert.deepEqual(await rpc("abono.cobrar",d,id),a);
    await adminQuery("update abonos_cuentas_cobrar set fecha='2026-01-01',hora='10:00',creado_en='2026-01-01T16:00:00Z'");
    const r=(await db.query("select public.obtener_recibo_abono($1) as r",[b.abono.id])).rows[0].r;
    assert.deepEqual(r.abonosCuenta.map(a=>a.orden_cobro),[1,2]);
    const saldos=calcularSaldosAbono(r.cuenta,{...r.abono,ordenCobro:r.abono.orden_cobro},r.abonosCuenta.map(a=>({...a,ordenCobro:a.orden_cobro})));
    assert.equal(saldos.saldoAntes,50);assert.equal(saldos.saldoDespues,30);
});
test("B05: la anulación conserva el orden y el recibo excluye sus importes",async()=>{
    const v=await rpc("venta.registrar",venta());
    const a=await rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:10});
    await rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:20});await rpc("abono.anular",{id:a.abono.id});
    const c=await rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:5});assert.equal(c.abono.orden_cobro,3);
    const r=(await db.query("select public.obtener_recibo_abono($1) as r",[c.abono.id])).rows[0].r;
    assert.equal(r.abonosCuenta[0].estado,"Anulado");
    const saldo=calcularSaldosAbono(r.cuenta,{...r.abono,ordenCobro:3},r.abonosCuenta.map(a=>({...a,ordenCobro:a.orden_cobro})));
    assert.equal(saldo.saldoAntes,40);assert.equal(saldo.saldoDespues,35);
});
test("B05: el recibo incluye más de mil abonos en una sola instantánea",async()=>{
    const c=await rpc("cuenta.crear",{paciente_nombre:"Fixture volumen",concepto:"Prueba",total:5000,abonado:0,saldo:5000});
    await adminQuery("insert into abonos_cuentas_cobrar(clinica_id,cuenta_id,monto,efectivo) select $1,$2,1,1 from generate_series(1,1205)",[f.clinica,c.id]);
    await adminQuery("update cuentas_cobrar set abonado=1205,saldo=3795,estado='Parcial' where id=$1",[c.id]);
    const r=(await db.query("select public.obtener_recibo_abono((select id from abonos_cuentas_cobrar where cuenta_id=$1 and orden_cobro=1205)) as r",[c.id])).rows[0].r;
    assert.equal(r.abonosCuenta.length,1205);assert.equal(r.abono.orden_cobro,1205);
    const saldo=calcularSaldosAbono(r.cuenta,{...r.abono,ordenCobro:1205},r.abonosCuenta.map(a=>({...a,ordenCobro:a.orden_cobro})));
    assert.equal(saldo.saldoAntes,3796);assert.equal(saldo.saldoDespues,3795);
});
for(const rol of ["ADMIN","DOCTOR","CAJA","RECEPCION"]) test(`B05: ${rol} solo obtiene recibos de su clínica y con licencia vigente`,async()=>{
    const v=await rpc("venta.registrar",venta()),a=await rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:10});
    await adminQuery("update usuarios_perfiles set rol=$1 where id=$2",[rol,f.perfil]);
    assert.ok((await db.query("select public.obtener_recibo_abono($1) as r",[a.abono.id])).rows[0].r);
    await adminQuery("update usuarios_perfiles set clinica_id=$1 where id=$2",[f.otra,f.perfil]);
    assert.equal((await db.query("select public.obtener_recibo_abono($1) as r",[a.abono.id])).rows[0].r,null);
    await adminQuery("update usuarios_perfiles set clinica_id=$1 where id=$2",[f.clinica,f.perfil]);
    await adminQuery("update clinicas set estado='Suspendida' where id=$1",[f.clinica]);
    assert.equal((await db.query("select public.obtener_recibo_abono($1) as r",[a.abono.id])).rows[0].r,null);
});
test("B05: una integración no cambia la secuencia ya asignada",async()=>{
    const v=await rpc("venta.registrar",venta()),a=await rpc("abono.cobrar",{cuenta_id:v.cuenta.id,efectivo:10});
    await db.exec("reset role; savepoint orden");
    await assert.rejects(db.query("update abonos_cuentas_cobrar set orden_cobro=99 where id=$1",[a.abono.id]),{code:"42501"});
    await db.exec("rollback to savepoint orden; release savepoint orden; set local role authenticated");
});
