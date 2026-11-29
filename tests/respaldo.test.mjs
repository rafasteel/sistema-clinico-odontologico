import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { cargarTypescript } from "../scripts/cargar-typescript.mjs";
import { crearBaseEnsayo, ensayarRestauracion } from "../scripts/ensayar-restauracion.mjs";

const formato = cargarTypescript(resolve("src/lib/respaldo/formato.ts"));
const catalogo = cargarTypescript(resolve("src/lib/respaldo/catalogo.ts"));
let db, copia;
const clinica = randomUUID(), perfil = randomUUID(), auth = randomUUID(), paciente = randomUUID();
const documento = new TextEncoder().encode("%PDF-1.4\nDocumento ficticio de ensayo\n%%EOF");
function cliente(fallarDocumento = false) {
    const cadena = { select: () => cadena, eq: () => cadena, order: () => cadena, limit: async () => ({ data: [], error: null }) };
    return { from: () => cadena,
        rpc: async (_, p) => {
            try { return { data: (await db.query("select public.gestionar_respaldo_clinica($1,$2,$3) as r", [p.p_accion, p.p_solicitud, p.p_cursor])).rows[0].r, error: null }; }
            catch (e) { return { data: null, error: { message: e.message } }; }
        },
        storage: { from: () => ({ download: async () => fallarDocumento ? { data: null, error: { message: "Fallo inyectado" } } : { data: new Blob([documento], { type: "application/pdf" }), error: null } }) },
    };
}
function auxiliar(fallarDocumento = false) {
    return cargarTypescript(resolve("src/lib/supabase/respaldo.ts"), {
        "@/lib/supabase/client": { crearClienteSupabase: () => cliente(fallarDocumento) },
        "@/lib/supabase/perfil": { obtenerPerfilActual: async () => ({ perfil: { id: perfil, nombre: "Autor ficticio", clinica_id: clinica, rol: "ADMIN", estado: "Activo" } }) },
        "@/lib/respaldo/catalogo": catalogo, "@/lib/respaldo/formato": formato,
    });
}
before(async () => {
    db = await crearBaseEnsayo();
    await db.query("insert into clinicas(id,nombre,fecha_vencimiento) values($1,'Clínica ficticia','2099-01-01')", [clinica]);
    await db.query("insert into auth.users(id,email) values($1,'ensayo@example.invalid')", [auth]);
    await db.query("insert into usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,$3,'Autor ficticio','ensayo','ensayo@example.invalid','ADMIN')", [perfil, auth, clinica]);
    await db.query("insert into pacientes(id,clinica_id,nombre) values($1,$2,'Paciente ficticio')", [paciente, clinica]);
    await db.query("insert into pacientes(clinica_id,nombre) select $1,'Paciente ficticio '||i from generate_series(1,1501) i", [clinica]);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [auth]);
    const ruta = `${clinica}/${paciente}/ensayo.pdf`;
    await db.query("insert into documentos_pacientes(clinica_id,paciente_id,nombre_archivo,tipo_archivo,tamano_bytes,storage_bucket,storage_path) values($1,$2,'ensayo.pdf','application/pdf',$3,'documentos-pacientes',$4)", [clinica, paciente, documento.length, ruta]);
    await db.query("insert into storage.objects(bucket_id,name) values('documentos-pacientes',$1)", [ruta]);
    const venta=(await db.query("select ejecutar_operacion_clinica('venta.registrar',$1::jsonb,$2) as r", [JSON.stringify({ paciente_id: paciente, cliente_nombre: "Paciente ficticio", concepto: "Prueba", total: 100, efectivo: 40, credito: 60 }), randomUUID()])).rows[0].r;
    await db.query("select ejecutar_operacion_clinica('abono.cobrar',$1::jsonb,$2)",[JSON.stringify({cuenta_id:venta.cuenta.id,efectivo:10}),randomUUID()]);
    copia = (await auxiliar().crearRespaldoSupabase("Clínica ficticia")).respaldo;
});
after(async () => { await db?.close(); });

test("El respaldo real del auxiliar contiene todas las filas, el ledger y el PDF", async () => {
    assert.equal(copia.items.length, 34); assert.equal(copia.items.find(i => i.tabla === "pacientes").registros, 1502);
    assert.equal(copia.items.find(i => i.tabla === "solicitudes_operacion").registros, 2);
    assert.equal(copia.items.find(i => i.tabla === "abonos_cuentas_cobrar").datos[0].orden_cobro, 1);
    assert.equal(copia.archivos.length, 1); assert.equal(copia.archivos[0].bytes, documento.length);
    assert.equal((await formato.validarArchivoRespaldoSupabase(copia)).valido, true);
    assert.equal(Number((await db.query("select count(*) as n from clinica_privada.respaldo_sesiones")).rows[0].n), 0);
});
test("Una descarga de Storage fallida impide entregar una copia completa y libera la instantánea", async () => {
    await assert.rejects(auxiliar(true).crearRespaldoSupabase(), /No se pudo respaldar el documento/);
    assert.equal(Number((await db.query("select count(*) as n from clinica_privada.respaldo_sesiones")).rows[0].n), 0);
});
test("El ensayo restaura tablas, referencias, saldos y archivos en una base aislada", async () => {
    const resultado = await ensayarRestauracion(copia);
    assert.equal(resultado.registrosRestaurados, copia.totalRegistros); assert.equal(resultado.archivosRestaurados, 1);
    assert.ok(resultado.referenciasVerificadas > 100);
});

test("B05: una copia v3 anterior sin orden_cobro sigue siendo restaurable",async()=>{
    const r=structuredClone(copia);delete r.integridad;
    for(const a of r.items.find(i=>i.tabla==="abonos_cuentas_cobrar").datos) delete a.orden_cobro;
    for(const a of r.items.find(i=>i.tabla==="solicitudes_operacion").datos) if(a.resultado?.abono) delete a.resultado.abono.orden_cobro;
    const resultado=await ensayarRestauracion(await formato.sellarRespaldo(r));
    assert.equal(resultado.registrosRestaurados,r.totalRegistros);
});
test("Una referencia ausente falla durante la restauración aunque los conteos y las huellas sean válidos", async () => {
    const r = structuredClone(copia); const cuentas = r.items.find(i => i.tabla === "cuentas_cobrar");
    cuentas.datos[0].paciente_id = randomUUID(); delete r.integridad; const contenido = r;
    const sellado = await formato.sellarRespaldo(contenido);
    await assert.rejects(ensayarRestauracion(sellado), /Referencia faltante/);
});
for (const [nombre, cambiar] of [
    ["versión antigua", r => { r.version = "2.0-supabase"; }],
    ["incompleto", r => { r.completo = false; }],
    ["tabla faltante", r => { r.items.pop(); }],
    ["tabla duplicada", r => { r.items[1] = r.items[0]; }],
    ["total alterado", r => { r.totalRegistros++; }],
    ["otra clínica", r => { r.items.find(i => i.tabla === "pacientes").datos[0].clinica_id = randomUUID(); }],
    ["archivo faltante", r => { r.archivos = []; }],
    ["archivo truncado", r => { r.archivos[0].base64 = ""; }],
    ["huella de archivo alterada", r => { r.archivos[0].sha256 = "f".repeat(64); }],
    ["ruta traversal", r => { r.archivos[0].ruta = `${clinica}/../fuera.pdf`; }],
    ["ruta Windows", r => { r.archivos[0].ruta = `${clinica}/C:\\fuera.pdf`; }],
    ["huella global alterada", r => { r.clinica = "Otro nombre"; }],
]) test(`La verificación rechaza ${nombre}`, async () => {
    const r = structuredClone(copia); cambiar(r); assert.equal((await formato.validarArchivoRespaldoSupabase(r)).valido, false);
});
test("Una página vacía antes del total no se interpreta como final correcto", async () => {
    const c = cliente(); const original = c.rpc;
    c.rpc = async (nombre, p) => p.p_accion === "pagina" ? { data: [], error: null } : original(nombre, p);
    const lib = cargarTypescript(resolve("src/lib/supabase/respaldo.ts"), {
        "@/lib/supabase/client": { crearClienteSupabase: () => c },
        "@/lib/supabase/perfil": { obtenerPerfilActual: async () => ({ perfil: { id: perfil, clinica_id: clinica, rol: "ADMIN", estado: "Activo" } }) },
        "@/lib/respaldo/catalogo": catalogo, "@/lib/respaldo/formato": formato,
    });
    await assert.rejects(lib.crearRespaldoSupabase(), /interrumpió/);
});
