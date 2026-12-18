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
        [
            "clinica",
            "otra",
            "authAdmin",
            "perfilAdmin",
            "authDoctor",
            "perfilDoctor",
            "authRecepcion",
            "perfilRecepcion",
            "authCaja",
            "perfilCaja",
            "paciente1",
            "paciente2",
            "pacienteAjeno",
            "doctor1",
            "doctor2",
            "servicio",
            "producto",
        ].map((k) => [k, randomUUID()])
    );
    await db.exec("begin");
    await db.query(
        "insert into public.clinicas(id,nombre,plan,fecha_vencimiento) values($1,'Clinica Etapa 3','Profesional','2099-01-01'),($2,'Clinica Ajena','Profesional','2099-01-01')",
        [f.clinica, f.otra]
    );
    await db.query(
        "insert into auth.users(id,email) values($1,'admin3@example.invalid'),($2,'doc3@example.invalid'),($3,'rec3@example.invalid'),($4,'caja3@example.invalid')",
        [f.authAdmin, f.authDoctor, f.authRecepcion, f.authCaja]
    );
    await db.query(
        `insert into public.usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values
         ($1,$2,$3,'Admin Tres','admin3','admin3@example.invalid','ADMIN'),
         ($4,$5,$3,'Doctor Tres','doc3','doc3@example.invalid','DOCTOR'),
         ($6,$7,$3,'Recepcion Tres','rec3','rec3@example.invalid','RECEPCION'),
         ($8,$9,$3,'Caja Tres','caja3','caja3@example.invalid','CAJA')`,
        [
            f.perfilAdmin,
            f.authAdmin,
            f.clinica,
            f.perfilDoctor,
            f.authDoctor,
            f.perfilRecepcion,
            f.authRecepcion,
            f.perfilCaja,
            f.authCaja,
        ]
    );
    await db.query(
        "insert into public.pacientes(id,clinica_id,nombre) values($1,$3,'Paciente Uno'),($2,$3,'Paciente Dos'),($4,$5,'Paciente Ajeno')",
        [f.paciente1, f.paciente2, f.clinica, f.pacienteAjeno, f.otra]
    );
    await db.query(
        "insert into public.doctores(id,clinica_id,nombre) values($1,$3,'Dr. Uno'),($2,$3,'Dra. Dos')",
        [f.doctor1, f.doctor2, f.clinica]
    );
    await db.query(
        "insert into public.servicios(id,clinica_id,nombre,duracion_minutos,precio) values($1,$2,'Resina Simple',30,1200)",
        [f.servicio, f.clinica]
    );
    await db.query(
        "insert into public.productos_inventario(id,clinica_id,nombre,categoria,unidad,stock,costo_compra) values($1,$2,'Resina A2 Jeringa','Materiales','Dosis',10,120)",
        [f.producto, f.clinica]
    );
});

afterEach(async () => {
    await db.exec("reset role; rollback");
});

async function como(authId) {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [authId]);
    await db.exec("set local role authenticated");
}

test("Etapa 3: laboratorio dental aplica RLS clínica, valida FK y bloquea a CAJA", async () => {
    await como(f.authDoctor);
    const creada = (
        await db.query(
            `insert into public.ordenes_laboratorio(
                clinica_id, paciente_id, paciente_nombre, doctor_id, doctor_nombre,
                laboratorio_nombre, tipo_trabajo, pieza_dental, color_tono, costo
             ) values($1,$2,'Paciente Uno',$3,'Dr. Uno','Lab ProDental','Corona','11','A2',1800)
             returning id, estado`,
            [f.clinica, f.paciente1, f.doctor1]
        )
    ).rows[0];
    assert.equal(creada.estado, "Pendiente");

    // No permite vincular paciente de otra clínica
    await db.exec("savepoint sp_lab_ajeno");
    await assert.rejects(
        db.query(
            `insert into public.ordenes_laboratorio(clinica_id, paciente_id, paciente_nombre, laboratorio_nombre, tipo_trabajo)
             values($1,$2,'Ajeno','Lab X','Corona')`,
            [f.clinica, f.pacienteAjeno]
        ),
        { code: "42501" }
    );
    await db.exec("rollback to savepoint sp_lab_ajeno");

    // CAJA no puede ver ni insertar órdenes de laboratorio
    await como(f.authCaja);
    const visiblesCaja = (await db.query("select id from public.ordenes_laboratorio")).rows;
    assert.equal(visiblesCaja.length, 0);

    await db.exec("savepoint sp_lab_caja");
    await assert.rejects(
        db.query(
            `insert into public.ordenes_laboratorio(clinica_id, paciente_nombre, laboratorio_nombre, tipo_trabajo)
             values($1,'Paciente Uno','Lab X','Corona')`,
            [f.clinica]
        ),
        { code: "42501" }
    );
    await db.exec("rollback to savepoint sp_lab_caja");
});

test("Etapa 3: sillones impiden traslape físico y bloqueos de agenda rechazan reservas", async () => {
    await como(f.authAdmin);
    const sillon = (
        await db.query(
            "insert into public.sillones_clinica(clinica_id, nombre, ubicacion) values($1, 'Sillón 1', 'Cubículo A') returning id",
            [f.clinica]
        )
    ).rows[0];

    // Primera cita en Sillón 1 con Doctor 1 y Paciente 1
    await db.query("select public.ejecutar_operacion_clinica('cita.crear', $1::jsonb, $2)", [
        JSON.stringify({
            paciente_id: f.paciente1,
            doctor_id: f.doctor1,
            servicio_id: f.servicio,
            sillon_id: sillon.id,
            fecha: "2028-05-10",
            hora: "09:00",
            duracion_minutos: 30,
            costo: 1200,
        }),
        randomUUID(),
    ]);

    // Segunda cita simultánea con OTRO doctor y OTRO paciente pero el MISMO sillón -> rechazada
    await db.exec("savepoint sp_sillon_choque");
    await assert.rejects(
        db.query("select public.ejecutar_operacion_clinica('cita.crear', $1::jsonb, $2)", [
            JSON.stringify({
                paciente_id: f.paciente2,
                doctor_id: f.doctor2,
                servicio_id: f.servicio,
                sillon_id: sillon.id,
                fecha: "2028-05-10",
                hora: "09:15",
                duracion_minutos: 30,
                costo: 1200,
            }),
            randomUUID(),
        ]),
        { code: "PT409" }
    );
    await db.exec("rollback to savepoint sp_sillon_choque");

    // Crear bloqueo de almuerzo de 12:00 a 13:00 para toda la clínica
    const bloqueo = (
        await db.query(
            "insert into public.bloqueos_agenda(clinica_id, fecha, hora_inicio, hora_fin, motivo) values($1, '2028-05-10', '12:00', '13:00', 'Almuerzo clínica') returning id",
            [f.clinica]
        )
    ).rows[0];

    // Intentar agendar dentro del bloqueo -> rechazado con PT409
    await db.exec("savepoint sp_bloqueo_choque");
    await assert.rejects(
        db.query("select public.ejecutar_operacion_clinica('cita.crear', $1::jsonb, $2)", [
            JSON.stringify({
                paciente_id: f.paciente2,
                doctor_id: f.doctor2,
                servicio_id: f.servicio,
                fecha: "2028-05-10",
                hora: "12:15",
                duracion_minutos: 30,
                costo: 1200,
            }),
            randomUUID(),
        ]),
        { code: "PT409" }
    );
    await db.exec("rollback to savepoint sp_bloqueo_choque");

    // Cancelar el bloqueo permite agendar en ese horario
    await db.query("update public.bloqueos_agenda set estado='Cancelado' where id=$1", [bloqueo.id]);
    const creada = (
        await db.query("select public.ejecutar_operacion_clinica('cita.crear', $1::jsonb, $2) as r", [
            JSON.stringify({
                paciente_id: f.paciente2,
                doctor_id: f.doctor2,
                servicio_id: f.servicio,
                fecha: "2028-05-10",
                hora: "12:15",
                duracion_minutos: 30,
                costo: 1200,
            }),
            randomUUID(),
        ])
    ).rows[0].r;
    assert.equal(creada.length, 1);
});

test("Etapa 3: periodontograma permite registro por DOCTOR/ADMIN, lectura a RECEPCION y bloquea a CAJA", async () => {
    await como(f.authDoctor);
    const perio = (
        await db.query(
            `insert into public.periodontogramas(clinica_id, paciente_id, doctor_nombre, resumen, piezas, observaciones)
             values($1,$2,'Dr. Uno','{"profundidadPromedioMm":2.4,"porcentajeSangrado":12}'::jsonb,'{"16":{"sondaje":{"mv":4,"v":3,"dv":4,"ml":3,"l":2,"dl":3},"sangrado":true}}'::jsonb,'Control periodontal')
             returning id`,
            [f.clinica, f.paciente1]
        )
    ).rows[0];
    assert.ok(perio.id);

    // RECEPCION puede consultar pero no insertar
    await como(f.authRecepcion);
    const lecturaRec = (await db.query("select id from public.periodontogramas where paciente_id=$1", [f.paciente1])).rows;
    assert.equal(lecturaRec.length, 1);

    await db.exec("savepoint sp_perio_rec_insert");
    await assert.rejects(
        db.query(
            "insert into public.periodontogramas(clinica_id, paciente_id, doctor_nombre) values($1,$2,'Recep')",
            [f.clinica, f.paciente1]
        ),
        { code: "42501" }
    );
    await db.exec("rollback to savepoint sp_perio_rec_insert");

    // CAJA no puede ver periodontogramas
    await como(f.authCaja);
    const lecturaCaja = (await db.query("select id from public.periodontogramas")).rows;
    assert.equal(lecturaCaja.length, 0);
});

test("Etapa 3: consumo automático de insumos descuenta stock una sola vez al pasar cita a Atendida y valida existencias", async () => {
    await como(f.authAdmin);
    await db.query(
        "insert into public.servicio_insumos(clinica_id, servicio_id, producto_id, cantidad) values($1,$2,$3,2.5)",
        [f.clinica, f.servicio, f.producto]
    );

    const citaCreada = (
        await db.query("select public.ejecutar_operacion_clinica('cita.crear', $1::jsonb, $2) as r", [
            JSON.stringify({
                paciente_id: f.paciente1,
                doctor_id: f.doctor1,
                servicio_id: f.servicio,
                fecha: "2028-05-12",
                hora: "10:00",
                duracion_minutos: 30,
                costo: 1200,
            }),
            randomUUID(),
        ])
    ).rows[0].r[0];

    // Marcar como Atendida -> descuenta 2.5 de stock (10 -> 7.5) y crea movimiento 'Uso clínico'
    const citaAtendida = (
        await db.query("select public.ejecutar_operacion_clinica('cita.actualizar', $1::jsonb, $2) as r", [
            JSON.stringify({ id: citaCreada.id, estado: "Atendida" }),
            randomUUID(),
        ])
    ).rows[0].r;
    assert.ok(citaAtendida.insumos_descontados_en);

    await db.exec("reset role");
    let stock = Number(
        (await db.query("select stock from public.productos_inventario where id=$1", [f.producto])).rows[0].stock
    );
    assert.equal(stock, 7.5);

    let movs = (
        await db.query(
            "select tipo, cantidad, stock_anterior, stock_nuevo from public.movimientos_inventario where producto_id=$1",
            [f.producto]
        )
    ).rows;
    assert.equal(movs.length, 1);
    assert.equal(movs[0].tipo, "Uso clínico");
    assert.equal(Number(movs[0].cantidad), 2.5);
    assert.equal(Number(movs[0].stock_anterior), 10);
    assert.equal(Number(movs[0].stock_nuevo), 7.5);

    // Re-actualizar la cita ya atendida NO vuelve a descontar insumos
    await como(f.authAdmin);
    await db.query("select public.ejecutar_operacion_clinica('cita.actualizar', $1::jsonb, $2)", [
        JSON.stringify({ id: citaCreada.id, estado: "Atendida", observaciones: "Nota adicional" }),
        randomUUID(),
    ]);

    await db.exec("reset role");
    stock = Number(
        (await db.query("select stock from public.productos_inventario where id=$1", [f.producto])).rows[0].stock
    );
    assert.equal(stock, 7.5);

    // Reducir stock a 1 (< 2.5) y verificar que otra cita no puede pasar a Atendida
    await db.query("update public.productos_inventario set stock=1 where id=$1", [f.producto]);
    await como(f.authAdmin);
    const otraCita = (
        await db.query("select public.ejecutar_operacion_clinica('cita.crear', $1::jsonb, $2) as r", [
            JSON.stringify({
                paciente_id: f.paciente2,
                doctor_id: f.doctor2,
                servicio_id: f.servicio,
                fecha: "2028-05-12",
                hora: "11:00",
                duracion_minutos: 30,
                costo: 1200,
            }),
            randomUUID(),
        ])
    ).rows[0].r[0];

    await db.exec("savepoint sp_stock_insuficiente");
    await assert.rejects(
        db.query("select public.ejecutar_operacion_clinica('cita.actualizar', $1::jsonb, $2)", [
            JSON.stringify({ id: otraCita.id, estado: "Atendida" }),
            randomUUID(),
        ]),
        { code: "PT409" }
    );
    await db.exec("rollback to savepoint sp_stock_insuficiente");
});

test("Etapa 3: límites automáticos por plan SaaS bloquean exceso de usuarios, doctores y almacenamiento", async () => {
    // Configurar la clínica con límites ajustados (actualmente tiene 4 usuarios activos y 2 doctores activos)
    await db.query(
        "update public.clinicas set plan='Básico', limite_usuarios=4, limite_doctores=2, limite_storage_mb=1 where id=$1",
        [f.clinica]
    );

    // Reporte de uso por RPC
    await como(f.authAdmin);
    const uso = (await db.query("select public.obtener_uso_plan_clinica() as r")).rows[0].r;
    assert.equal(uso.plan, "Básico");
    assert.equal(uso.limites.usuarios, 4);
    assert.equal(uso.uso.usuarios, 4);
    assert.equal(uso.limites.doctores, 2);
    assert.equal(uso.uso.doctores, 2);
    assert.equal(uso.limites.storageMb, 1);
    assert.equal(uso.limites.personalizado, true);

    // 5to usuario activo -> rechazado con PT409
    await db.exec("reset role");
    const extraAuth = randomUUID();
    await db.query("insert into auth.users(id,email) values($1,'extra5@example.invalid')", [extraAuth]);
    await db.exec("savepoint sp_lim_usr");
    await assert.rejects(
        db.query(
            "insert into public.usuarios_perfiles(auth_user_id,clinica_id,nombre,usuario,correo,rol,estado) values($1,$2,'Extra 5','extra5','extra5@example.invalid','RECEPCION','Activo')",
            [extraAuth, f.clinica]
        ),
        { code: "PT409" }
    );
    await db.exec("rollback to savepoint sp_lim_usr");

    // Usuario Inactivo sí se permite sin consumir cupo activo
    await db.query(
        "insert into public.usuarios_perfiles(auth_user_id,clinica_id,nombre,usuario,correo,rol,estado) values($1,$2,'Extra Inactivo','extrainact','extra5@example.invalid','RECEPCION','Inactivo')",
        [extraAuth, f.clinica]
    );

    // 3er doctor activo -> rechazado con PT409
    await db.exec("savepoint sp_lim_doc");
    await assert.rejects(
        db.query("insert into public.doctores(clinica_id,nombre,estado) values($1,'Dr. Tres','Activo')", [f.clinica]),
        { code: "PT409" }
    );
    await db.exec("rollback to savepoint sp_lim_doc");

    // Documento de 2 MB excede el límite de 1 MB -> rechazado con PT409
    await db.exec("savepoint sp_lim_storage");
    await assert.rejects(
        db.query(
            "insert into public.documentos_pacientes(clinica_id,paciente_id,paciente_nombre,nombre_archivo,tamano_bytes,storage_path) values($1,$2,'Paciente Uno','rx.png',2097152,'ruta/rx.png')",
            [f.clinica, f.paciente1]
        ),
        { code: "PT409" }
    );
    await db.exec("rollback to savepoint sp_lim_storage");
});

test("Etapa 3: tablas nuevas cumplen C07 (cero TRUNCATE) y Fase 5 (sin políticas permisivas duplicadas)", async () => {
    const trunc = (
        await db.query(`
            select count(*) as n
            from information_schema.role_table_grants
            where table_schema in ('public', 'clinica_privada')
              and privilege_type = 'TRUNCATE'
              and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
        `)
    ).rows[0].n;
    assert.equal(Number(trunc), 0);

    const repetidas = (
        await db.query(`
            select count(*) as n
            from (
                select schemaname, tablename, accion
                from pg_policies
                cross join lateral unnest(array['SELECT','INSERT','UPDATE','DELETE']) accion
                where schemaname in ('public','storage')
                  and permissive = 'PERMISSIVE'
                  and cmd in ('ALL', accion)
                group by schemaname, tablename, accion
                having count(*) > 1
            ) r
        `)
    ).rows[0].n;
    assert.equal(Number(repetidas), 0);
});
