import { test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { crearBaseEnsayo } from "../scripts/ensayar-restauracion.mjs";
import { cargarTypescript } from "../scripts/cargar-typescript.mjs";

const fechas = cargarTypescript("src/lib/fechas.ts");

let db;
let f;

before(async () => {
    db = await crearBaseEnsayo();
});

after(async () => {
    await db?.close();
});

beforeEach(async () => {
    f = Object.fromEntries(
        ["clinica", "otra", "authSuper", "perfilSuper", "authAdmin", "perfilAdmin", "pacienteA", "pacienteB", "pacienteOtro", "doctor", "servicio"]
            .map((k) => [k, randomUUID()])
    );
    await db.exec("begin");
    await db.query(
        "insert into public.clinicas(id,nombre,fecha_vencimiento) values($1,'Clinica Uno','2099-01-01'),($2,'Clinica Dos','2099-01-01')",
        [f.clinica, f.otra]
    );
    await db.query(
        "insert into auth.users(id,email) values($1,'super@example.invalid'),($2,'admin@example.invalid')",
        [f.authSuper, f.authAdmin]
    );
    await db.query(
        "insert into public.usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,null,'Super Admin','superadmin','super@example.invalid','SUPER_ADMIN'),($3,$4,$5,'Admin Uno','admin1','admin@example.invalid','ADMIN')",
        [f.perfilSuper, f.authSuper, f.perfilAdmin, f.authAdmin, f.clinica]
    );
    await db.query(
        "insert into public.pacientes(id,clinica_id,nombre) values($1,$2,'Paciente A'),($3,$2,'Paciente B'),($4,$5,'Paciente Otro')",
        [f.pacienteA, f.clinica, f.pacienteB, f.pacienteOtro, f.otra]
    );
    await db.query(
        "insert into public.doctores(id,clinica_id,nombre) values($1,$2,'Dr. Prueba')",
        [f.doctor, f.clinica]
    );
    await db.query(
        "insert into public.servicios(id,clinica_id,nombre,precio) values($1,$2,'Consulta',500)",
        [f.servicio, f.clinica]
    );
});

afterEach(async () => {
    await db.exec("rollback");
});

async function comoUsuario(authId) {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [authId]);
    await db.exec("set local role authenticated");
}

test("C06: fechas clínicas en America/Guatemala no saltan al día siguiente cerca de medianoche UTC", () => {
    const medianocheUtc = new Date("2026-12-19T02:30:00Z"); // 20:30 en Guatemala el 18 de dic
    assert.equal(fechas.fechaHoyClinica(medianocheUtc), "2026-12-18");
    assert.equal(fechas.horaActualClinica(medianocheUtc), "20:30");
    assert.equal(fechas.fechaMasDiasClinica(1, medianocheUtc), "2026-12-19");
    assert.equal(fechas.mesActualClinica(medianocheUtc), "2026-12");
});

test("C02: rechaza cita vinculada a tratamiento o presupuesto de otro paciente y permite vínculo válido", async () => {
    const tratId = randomUUID();
    const presId = randomUUID();
    await db.query(
        "insert into public.tratamientos(id,clinica_id,paciente_id,nombre,total) values($1,$2,$3,'Endodoncia',2500)",
        [tratId, f.clinica, f.pacienteA]
    );
    await db.query(
        "insert into public.presupuestos(id,clinica_id,paciente_id,paciente_nombre,subtotal,descuento,total) values($1,$2,$3,'Paciente A',2500,0,2500)",
        [presId, f.clinica, f.pacienteA]
    );

    // Vínculo válido funciona
    const citaValidaId = randomUUID();
    await db.query(
        "insert into public.citas(id,clinica_id,paciente_id,doctor_id,servicio_id,paciente_nombre,doctor_nombre,servicio_nombre,fecha,hora,tratamiento_id,presupuesto_id) values($1,$2,$3,$4,$5,'Paciente A','Dr. Prueba','Consulta','2026-12-20','09:00',$6,$7)",
        [citaValidaId, f.clinica, f.pacienteA, f.doctor, f.servicio, tratId, presId]
    );

    // Vínculo con otro paciente se rechaza
    await db.exec("savepoint sp_trat");
    await assert.rejects(
        db.query(
            "insert into public.citas(clinica_id,paciente_id,doctor_id,servicio_id,paciente_nombre,doctor_nombre,servicio_nombre,fecha,hora,tratamiento_id) values($1,$2,$3,$4,'Paciente B','Dr. Prueba','Consulta','2026-12-20','10:00',$5)",
            [f.clinica, f.pacienteB, f.doctor, f.servicio, tratId]
        ),
        /tratamiento vinculado no corresponde/
    );
    await db.exec("rollback to savepoint sp_trat");

    await db.exec("savepoint sp_pres");
    await assert.rejects(
        db.query(
            "insert into public.citas(clinica_id,paciente_id,doctor_id,servicio_id,paciente_nombre,doctor_nombre,servicio_nombre,fecha,hora,presupuesto_id) values($1,$2,$3,$4,'Paciente B','Dr. Prueba','Consulta','2026-12-20','11:00',$5)",
            [f.clinica, f.pacienteB, f.doctor, f.servicio, presId]
        ),
        /presupuesto vinculado no corresponde/
    );
    await db.exec("rollback to savepoint sp_pres");

    // No se puede cambiar el paciente de un tratamiento con citas vinculadas
    await db.exec("savepoint sp_reasignar");
    await assert.rejects(
        db.query("update public.tratamientos set paciente_id=$1 where id=$2", [f.pacienteB, tratId]),
        /citas vinculadas/
    );
    await db.exec("rollback to savepoint sp_reasignar");
});

test("Correlativos secuenciales REC-/ABO- son únicos por clínica e inmutables", async () => {
    const v1 = (await db.query(
        "insert into public.ventas(clinica_id,cliente_nombre,concepto,total,efectivo) values($1,'Cliente 1','Limpieza',500,500) returning id, numero_recibo",
        [f.clinica]
    )).rows[0];
    const v2 = (await db.query(
        "insert into public.ventas(clinica_id,cliente_nombre,concepto,total,efectivo) values($1,'Cliente 2','Resina',800,800) returning id, numero_recibo",
        [f.clinica]
    )).rows[0];
    const vOtra = (await db.query(
        "insert into public.ventas(clinica_id,cliente_nombre,concepto,total,efectivo) values($1,'Otro','Consulta',400,400) returning id, numero_recibo",
        [f.otra]
    )).rows[0];

    assert.equal(v1.numero_recibo, "REC-000001");
    assert.equal(v2.numero_recibo, "REC-000002");
    assert.equal(vOtra.numero_recibo, "REC-000001");

    await db.exec("savepoint sp_inmutable");
    await assert.rejects(
        db.query("update public.ventas set numero_recibo='REC-999999' where id=$1", [v1.id]),
        /número correlativo del recibo no se puede modificar/
    );
    await db.exec("rollback to savepoint sp_inmutable");

    const cuentaId = randomUUID();
    await db.query(
        "insert into public.cuentas_cobrar(id,clinica_id,venta_id,paciente_id,paciente_nombre,concepto,total,saldo) values($1,$2,$3,$4,'Paciente A','Plan',800,800)",
        [cuentaId, f.clinica, v2.id, f.pacienteA]
    );
    const a1 = (await db.query(
        "insert into public.abonos_cuentas_cobrar(clinica_id,cuenta_id,paciente_id,venta_id,monto,efectivo,metodo) values($1,$2,$3,$4,300,300,'Efectivo') returning numero_recibo",
        [f.clinica, cuentaId, f.pacienteA, v2.id]
    )).rows[0];
    assert.equal(a1.numero_recibo, "ABO-000001");
});

test("C05: gestionar_clinica_super_admin crea clínica con plantilla inicial, edita, cambia estado y cancela en transacciones idempotentes", async () => {
    const authNuevo = randomUUID();
    await db.query("insert into auth.users(id,email) values($1,'nuevo@clinica.invalid')", [authNuevo]);

    await comoUsuario(f.authSuper);
    const solCrear = randomUUID();
    const datosCrear = {
        nombreClinica: "Clínica Piloto",
        telefono: "8888-1111",
        correoClinica: "hola@piloto.invalid",
        plan: "Profesional",
        precioMensual: 120,
        monedaSuscripcion: "USD",
        fechaVencimiento: "2027-06-01",
        diasGracia: 7,
        cargarPlantillaServicios: true,
        adminAuthUserId: authNuevo,
        adminNombre: "Dra. Piloto",
        adminCorreo: "nuevo@clinica.invalid",
    };

    const r1 = (await db.query(
        "select public.gestionar_clinica_super_admin('crear', $1::jsonb, $2) as r",
        [JSON.stringify(datosCrear), solCrear]
    )).rows[0].r;
    const r2 = (await db.query(
        "select public.gestionar_clinica_super_admin('crear', $1::jsonb, $2) as r",
        [JSON.stringify(datosCrear), solCrear]
    )).rows[0].r;

    assert.equal(r1.ok, true);
    assert.equal(r1.serviciosIniciales, 8);
    assert.equal(r1.clinica.id, r2.clinica.id);

    const rEditar = (await db.query(
        "select public.gestionar_clinica_super_admin('editar', $1::jsonb, $2) as r",
        [
            JSON.stringify({
                clinicaId: r1.clinica.id,
                nombreClinica: "Clínica Piloto Actualizada",
                plan: "Premium",
                precioMensual: 180,
                monedaSuscripcion: "USD",
                fechaVencimiento: "2027-12-01",
                diasGracia: 10,
            }),
            randomUUID(),
        ]
    )).rows[0].r;
    assert.equal(rEditar.clinica.nombre, "Clínica Piloto Actualizada");

    const rEstado = (await db.query(
        "select public.gestionar_clinica_super_admin('cambiar_estado', $1::jsonb, $2) as r",
        [JSON.stringify({ clinicaId: r1.clinica.id, estado: "Suspendida", motivo: "Prueba" }), randomUUID()]
    )).rows[0].r;
    assert.equal(rEstado.clinica.estado, "Suspendida");

    const rCancelar = (await db.query(
        "select public.gestionar_clinica_super_admin('cancelar', $1::jsonb, $2) as r",
        [JSON.stringify({ clinicaId: r1.clinica.id, motivo: "Cierre piloto" }), randomUUID()]
    )).rows[0].r;
    assert.equal(rCancelar.clinica.estado, "Cancelada");
    assert.equal(rCancelar.usuarios.length, 1);
    assert.equal(rCancelar.usuarios[0].estado, "Inactivo");
});

test("C04 y notificaciones: gestionar_usuario_clinica y actualizar_notificaciones_revisadas funcionan bajo RLS", async () => {
    const authDoc = randomUUID();
    await db.query("insert into auth.users(id,email) values($1,'doc@clinica.invalid')", [authDoc]);

    await comoUsuario(f.authAdmin);
    const sol = randomUUID();
    const creado = (await db.query(
        "select public.gestionar_usuario_clinica('crear', $1::jsonb, $2) as r",
        [
            JSON.stringify({
                auth_user_id: authDoc,
                usuario: "dr_test",
                correo: "doc@clinica.invalid",
                nombre: "Dr. Test",
                rol: "DOCTOR",
                estado: "Activo",
            }),
            sol,
        ]
    )).rows[0].r;
    assert.equal(creado.usuario, "dr_test");
    assert.equal(creado.rol, "DOCTOR");

    // Reintento idempotente devuelve mismo perfil
    const repetido = (await db.query(
        "select public.gestionar_usuario_clinica('crear', $1::jsonb, $2) as r",
        [
            JSON.stringify({
                auth_user_id: authDoc,
                usuario: "dr_test",
                correo: "doc@clinica.invalid",
                nombre: "Dr. Test",
                rol: "DOCTOR",
                estado: "Activo",
            }),
            sol,
        ]
    )).rows[0].r;
    assert.equal(repetido.id, creado.id);

    // Sincronizar notificaciones revisadas
    const rev = (await db.query(
        "select public.actualizar_notificaciones_revisadas($1::jsonb) as r",
        [JSON.stringify(["cita-hoy-1", "cierre-pendiente-2026-12-18", "cita-hoy-1"])]
    )).rows[0].r;
    assert.equal(rev.length, 2);
});
