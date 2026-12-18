import { test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { crearBaseEnsayo } from "../scripts/ensayar-restauracion.mjs";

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
        ["clinica", "otra", "authAdmin", "perfilAdmin", "authCaja", "perfilCaja", "paciente", "doctor", "servicio"]
            .map((k) => [k, randomUUID()])
    );
    await db.exec("begin");
    await db.query(
        "insert into public.clinicas(id,nombre,telefono,whatsapp,fecha_vencimiento) values($1,'Clinica Dental Etapa 2','2222-3333','8888-9999','2099-01-01'),($2,'Clinica Ajena','1111-1111','7777-7777','2099-01-01')",
        [f.clinica, f.otra]
    );
    await db.query(
        "insert into auth.users(id,email) values($1,'admin2@example.invalid'),($2,'caja2@example.invalid')",
        [f.authAdmin, f.authCaja]
    );
    await db.query(
        "insert into public.usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values($1,$2,$3,'Admin Dos','admin2','admin2@example.invalid','ADMIN'),($4,$5,$3,'Caja Dos','caja2','caja2@example.invalid','CAJA')",
        [f.perfilAdmin, f.authAdmin, f.clinica, f.perfilCaja, f.authCaja]
    );
    await db.query(
        "insert into public.pacientes(id,clinica_id,nombre,alergias,cedula) values($1,$2,'Paciente Demo','Penicilina','001-010190-0001A')",
        [f.paciente, f.clinica]
    );
    await db.query(
        "insert into public.doctores(id,clinica_id,nombre,especialidad,numero_colegiado,comision_porcentaje) values($1,$2,'Dra. Elena Ruiz','Endodoncia','MINSA-9081',35)",
        [f.doctor, f.clinica]
    );
    await db.query(
        "insert into public.servicios(id,clinica_id,nombre,precio) values($1,$2,'Endodoncia',4500)",
        [f.servicio, f.clinica]
    );
});

afterEach(async () => {
    await db.exec("rollback");
});

test("Etapa 2: doctores guarda registro profesional y valida comisión 0..100", async () => {
    const doc = (await db.query(
        "select numero_colegiado, comision_porcentaje from public.doctores where id=$1",
        [f.doctor]
    )).rows[0];
    assert.equal(doc.numero_colegiado, "MINSA-9081");
    assert.equal(Number(doc.comision_porcentaje), 35);

    await db.exec("savepoint sp_comision_alta");
    await assert.rejects(
        db.query("update public.doctores set comision_porcentaje=120 where id=$1", [f.doctor]),
        /etapa2_doctor_comision_valida/
    );
    await db.exec("rollback to savepoint sp_comision_alta");

    await db.exec("savepoint sp_comision_negativa");
    await assert.rejects(
        db.query("update public.doctores set comision_porcentaje=-5 where id=$1", [f.doctor]),
        /etapa2_doctor_comision_valida/
    );
    await db.exec("rollback to savepoint sp_comision_negativa");
});

test("Etapa 2: cita genera confirmacion_token, permite consulta/confirmación pública segura y bloquea fuga de datos", async () => {
    const cita = (await db.query(
        "insert into public.citas(clinica_id,paciente_id,doctor_id,servicio_id,paciente_nombre,doctor_nombre,servicio_nombre,fecha,hora,costo) values($1,$2,$3,$4,'Paciente Demo','Dra. Elena Ruiz','Endodoncia','2026-12-22','10:30',4500) returning id, confirmacion_token",
        [f.clinica, f.paciente, f.doctor, f.servicio]
    )).rows[0];

    assert.ok(cita.confirmacion_token && cita.confirmacion_token.length >= 64);

    // Consulta anónima por token
    await db.exec("set local role anon");
    const publica = (await db.query(
        "select public.consultar_cita_publica($1) as r",
        [cita.confirmacion_token]
    )).rows[0].r;

    assert.equal(publica.ok, true);
    assert.equal(publica.clinica.nombre, "Clinica Dental Etapa 2");
    assert.equal(publica.cita.estado, "Programada");
    assert.equal(publica.cita.hora, "10:30");
    // Nunca expone datos sensibles como alergias o cédula
    assert.equal(JSON.stringify(publica).includes("Penicilina"), false);
    assert.equal(JSON.stringify(publica).includes("001-010190-0001A"), false);

    // Confirmación anónima por token
    const confirmada = (await db.query(
        "select public.confirmar_cita_publica($1, 'confirmar') as r",
        [cita.confirmacion_token]
    )).rows[0].r;
    assert.equal(confirmada.ok, true);
    assert.equal(confirmada.cita.estado, "Confirmada");
    assert.ok(confirmada.cita.confirmadaEn);

    // Solicitud de reagendamiento por token
    const reagendada = (await db.query(
        "select public.confirmar_cita_publica($1, 'solicitar_reagendar') as r",
        [cita.confirmacion_token]
    )).rows[0].r;
    assert.equal(reagendada.ok, true);
    assert.equal(reagendada.cita.estado, "Reagendada");

    // Token inválido es rechazado
    await db.exec("savepoint sp_token_invalido");
    await assert.rejects(
        db.query("select public.consultar_cita_publica('corto')"),
        /Enlace de confirmación no válido/
    );
    await db.exec("rollback to savepoint sp_token_invalido");
    await db.exec("reset role");
});

test("Etapa 2: marcar_recordatorio_cita exige rol clínico y registra envío", async () => {
    const citaId = (await db.query(
        "insert into public.citas(clinica_id,paciente_id,doctor_id,servicio_id,paciente_nombre,doctor_nombre,servicio_nombre,fecha,hora,costo) values($1,$2,$3,$4,'Paciente Demo','Dra. Elena Ruiz','Endodoncia','2026-12-23','11:00',4500) returning id",
        [f.clinica, f.paciente, f.doctor, f.servicio]
    )).rows[0].id;

    // CAJA no puede enviar recordatorios clínicos
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [f.authCaja]);
    await db.exec("set local role authenticated");
    await db.exec("savepoint sp_caja");
    await assert.rejects(
        db.query("select public.marcar_recordatorio_cita($1)", [citaId]),
        /No tenés permiso/
    );
    await db.exec("rollback to savepoint sp_caja");
    await db.exec("reset role");

    // ADMIN sí puede y estampa recordatorio_enviado_en
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [f.authAdmin]);
    await db.exec("set local role authenticated");
    const r = (await db.query("select public.marcar_recordatorio_cita($1) as r", [citaId])).rows[0].r;
    assert.equal(r.ok, true);
    assert.ok(r.confirmacion_token);
    assert.ok(r.recordatorio_enviado_en);
    await db.exec("reset role");
});
