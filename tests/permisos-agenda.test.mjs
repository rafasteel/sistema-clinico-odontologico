import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function modulo(path, dependencias = {}) {
    const codigo = ts.transpileModule(readFileSync(new URL(path, import.meta.url), "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    const m = { exports: {} };
    vm.runInNewContext(codigo, { exports: m.exports, module: m, require: nombre => {
        if (!(nombre in dependencias)) throw Error(`Dependencia no prevista: ${nombre}`);
        return dependencias[nombre];
    } });
    return m.exports;
}
const permisos = modulo("../src/lib/permisos.ts");
for (const rol of ["ADMIN", "DOCTOR", "RECEPCION", "CAJA"]) test(`${rol} accede a Inicio, Dashboard, búsqueda y notificaciones`, () => {
    for (const ruta of ["/inicio", "/dashboard", "/busqueda?q=paciente", "/notificaciones"]) assert.equal(permisos.puedeAccederRuta(rol, ruta), true);
});
test("Doctor no cobra ni modifica catálogos ni elimina presupuestos", () => {
    for (const ruta of ["/caja", "/administracion", "/configuracion", "/inventario", "/cierre-caja"]) assert.equal(permisos.puedeAccederRuta("DOCTOR", ruta), false);
    assert.equal(permisos.puedeGestionarCatalogos("DOCTOR"), false);
    assert.equal(permisos.puedeConvertirPresupuesto("DOCTOR"), false);
    assert.equal(permisos.puedeEliminarPresupuesto("DOCTOR"), false);
});
test("Recepción convierte presupuestos y cobra, sin eliminar ni reabrir cierres", () => {
    assert.equal(permisos.puedeConvertirPresupuesto("RECEPCION"), true);
    assert.equal(permisos.puedeEliminarPresupuesto("RECEPCION"), false);
    assert.equal(permisos.puedeAccederRuta("RECEPCION", "/caja"), true);
    assert.equal(permisos.puedeAccederRuta("RECEPCION", "/cierre-caja"), false);
});
test("Caja puede cobrar y consultar recibos, sin montar expedientes ni agenda", () => {
    for (const ruta of ["/caja", "/recibos/123", "/abonos/123", "/gastos", "/cierre-caja"]) assert.equal(permisos.puedeAccederRuta("CAJA", ruta), true);
    for (const ruta of ["/pacientes/123/odontograma", "/agenda", "/calendario", "/notas/123", "/expediente/123"]) assert.equal(permisos.puedeAccederRuta("CAJA", ruta), false);
});
test("Rutas desconocidas y roles falsos no heredan el permiso de Inicio", () => {
    for (const rol of ["ADMIN", "SUPER_ADMIN", "otro", undefined]) assert.equal(permisos.puedeAccederRuta(rol, "/desconocido"), false);
    assert.equal(permisos.puedeAccederRuta("SUPER_ADMIN", "/administracion"), false);
    assert.equal(permisos.puedeAccederRuta("SUPER_ADMIN", "/super-admin"), true);
    assert.equal(permisos.puedeAccederRuta("DOCTOR", "/pacientes-mal/123"), false);
});
test("Las consultas no permitidas no se envían y no se confunden con errores del servidor", async () => {
    let llamadas = 0;
    assert.equal((await permisos.consultarSegunRol("DOCTOR", "gastos", async () => { llamadas++; return [1]; })).length, 0);
    assert.equal(llamadas, 0);
    await assert.rejects(permisos.consultarSegunRol("ADMIN", "gastos", async () => { throw Error("Servidor no disponible"); }), /Servidor no disponible/);
});
test("Las lecturas compartidas conservan la matriz existente de RLS", () => {
    assert.equal(permisos.puedeConsultar("DOCTOR", "ventas"), true);
    assert.equal(permisos.puedeConsultar("DOCTOR", "productos"), false);
    assert.equal(permisos.puedeConsultar("CAJA", "pacientes"), false);
    assert.equal(permisos.puedeConsultar("RECEPCION", "cuentasPagar"), false);
});
test("La serie y los cambios de cita se envían por una única operación idempotente", async () => {
    const recibidas = [];
    const citas = modulo("../src/lib/supabase/citas.ts", {
        "./listasOperativas": { cargarListasOperativas: () => { throw Error("Una mutación no debe cargar listas"); } },
        "@/lib/supabase/client": {}, "@/lib/supabase/perfil": {},
        "@/lib/supabase/operaciones": { ejecutarOperacionClinica: async (op, datos) => { recibidas.push({ op, datos }); return []; } },
    });
    await citas.crearCitasSupabase({ fecha: "2027-01-31", recurrencia: "Mensual", cantidad_repeticiones: 12 });
    await citas.cambiarEstadoCitaSupabase("cita", "Confirmada", "version");
    assert.equal(recibidas.length, 2); assert.equal(recibidas[0].op, "cita.crear");
    assert.equal(recibidas[1].op, "cita.actualizar"); assert.equal(recibidas[1].datos.version_esperada, "version");
});
test("Una anulación que modifica cero órdenes no informa éxito", async () => {
    const cadena = { from: () => cadena, update: () => cadena, eq: () => cadena, select: () => cadena,
        single: async () => ({ data: null, error: { message: "No rows" } }) };
    const ordenes = modulo("../src/lib/supabase/ordenesEstudio.ts", {
        "./listasOperativas": { cargarListasOperativas: () => { throw Error("La anulación no debe cargar listas"); } },
        "@/lib/supabase/client": { crearClienteSupabase: () => cadena },
        "@/lib/supabase/perfil": { obtenerPerfilActual: async () => ({ perfil: { clinica_id: "clinica" } }) },
    });
    await assert.rejects(ordenes.anularOrdenEstudioSupabase("inexistente"), /No rows/);
});
for (const rol of ["DOCTOR", "RECEPCION", "CAJA", "ADMIN"]) test(`${rol} lee configuración vacía sin intentar crearla`, async () => {
    const leidas = [];
    const cadena = { from: nombre => { leidas.push(nombre); return cadena; }, select: () => cadena, eq: () => cadena,
        maybeSingle: async () => ({ data: null, error: null }), order: async () => ({ data: [], error: null }),
        insert: () => { throw Error("Una lectura no debe escribir"); } };
    const configuracion = modulo("../src/lib/supabase/configuracionClinica.ts", {
        "@/lib/supabase/client": { crearClienteSupabase: () => cadena },
        "@/lib/supabase/perfil": { obtenerPerfilActual: async () => ({ perfil: { clinica_id: "clinica", rol } }) },
        "@/lib/configuracionClinica": { CONFIGURACION_PREDETERMINADA: { nombreClinica: "Clínica", simboloMoneda: "C$", comisionPOS: 0, poses: [] }, guardarConfiguracionClinica: () => {} },
    });
    const r = await configuracion.obtenerConfiguracionClinicaSupabase();
    assert.equal(r.nombreClinica, "Clínica"); assert.deepEqual(leidas, ["configuraciones_clinicas", "pos_clinica"]);
});
