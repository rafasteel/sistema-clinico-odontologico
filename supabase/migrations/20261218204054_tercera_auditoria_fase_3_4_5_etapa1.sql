-- Etapa 1 + Tercera auditoría fases 3, 4 y 5 (C02, C04, C05, C06)
-- + logo de clínica, correlativos secuenciales de recibos y notificaciones revisadas sincronizadas.

-- ============================================================================
-- 1. C06: Fechas y horas clínicas consistentes en America/Guatemala
-- ============================================================================
create or replace function public.fecha_clinica_actual()
returns date language sql stable set search_path='' as $$
    select (statement_timestamp() at time zone 'America/Guatemala')::date;
$$;

create or replace function public.hora_clinica_actual()
returns time without time zone language sql stable set search_path='' as $$
    select (statement_timestamp() at time zone 'America/Guatemala')::time without time zone;
$$;

revoke all on function public.fecha_clinica_actual() from public, anon;
grant execute on function public.fecha_clinica_actual() to authenticated, service_role;
revoke all on function public.hora_clinica_actual() from public, anon;
grant execute on function public.hora_clinica_actual() to authenticated, service_role;

alter table public.notas_clinicas
    alter column fecha set default public.fecha_clinica_actual(),
    alter column hora set default public.hora_clinica_actual();
alter table public.recetas
    alter column fecha set default public.fecha_clinica_actual(),
    alter column hora set default public.hora_clinica_actual();
alter table public.ordenes_estudio
    alter column fecha set default public.fecha_clinica_actual(),
    alter column hora set default public.hora_clinica_actual();
alter table public.documentos_pacientes
    alter column fecha set default public.fecha_clinica_actual(),
    alter column hora set default public.hora_clinica_actual();
alter table public.presupuestos
    alter column fecha set default public.fecha_clinica_actual(),
    alter column hora set default public.hora_clinica_actual();
alter table public.tratamientos
    alter column fecha set default public.fecha_clinica_actual();
alter table public.ventas
    alter column fecha set default public.fecha_clinica_actual(),
    alter column hora set default public.hora_clinica_actual();
alter table public.cuentas_cobrar
    alter column fecha set default public.fecha_clinica_actual();
alter table public.abonos_cuentas_cobrar
    alter column fecha set default public.fecha_clinica_actual(),
    alter column hora set default public.hora_clinica_actual();
alter table public.gastos
    alter column fecha set default public.fecha_clinica_actual(),
    alter column hora set default public.hora_clinica_actual();
alter table public.cierres_caja
    alter column fecha set default public.fecha_clinica_actual(),
    alter column hora set default public.hora_clinica_actual();
alter table public.movimientos_inventario
    alter column fecha set default public.fecha_clinica_actual(),
    alter column hora set default public.hora_clinica_actual();
alter table public.compras_proveedores
    alter column fecha set default public.fecha_clinica_actual(),
    alter column hora set default public.hora_clinica_actual();
alter table public.cuentas_pagar
    alter column fecha set default public.fecha_clinica_actual();
alter table public.abonos_cuentas_pagar
    alter column fecha set default public.fecha_clinica_actual(),
    alter column hora set default public.hora_clinica_actual();
alter table public.clinicas
    alter column fecha_inicio set default public.fecha_clinica_actual(),
    alter column fecha_vencimiento set default (public.fecha_clinica_actual() + 30);
alter table public.suscripciones
    alter column fecha_inicio set default public.fecha_clinica_actual(),
    alter column fecha_vencimiento set default (public.fecha_clinica_actual() + 30);

-- ============================================================================
-- 2. C02: Validación y restricciones de vínculos entre citas, tratamientos,
--    presupuestos y ventas
-- ============================================================================
create function clinica_privada.validar_vinculos_cita()
returns trigger language plpgsql set search_path='' as $$
begin
    if new.tratamiento_id is not null then
        if new.paciente_id is null then
            raise exception 'Una cita vinculada a tratamiento debe tener un paciente asignado.' using errcode='22023';
        end if;
        if not exists (
            select 1 from public.tratamientos t
            where t.id = new.tratamiento_id
              and t.clinica_id = new.clinica_id
              and t.paciente_id = new.paciente_id
        ) then
            raise exception 'El tratamiento vinculado no corresponde al paciente ni a la clínica de la cita.' using errcode='22023';
        end if;
    end if;

    if new.presupuesto_id is not null then
        if new.paciente_id is null then
            raise exception 'Una cita vinculada a presupuesto debe tener un paciente asignado.' using errcode='22023';
        end if;
        if not exists (
            select 1 from public.presupuestos pr
            where pr.id = new.presupuesto_id
              and pr.clinica_id = new.clinica_id
              and pr.paciente_id = new.paciente_id
        ) then
            raise exception 'El presupuesto vinculado no corresponde al paciente ni a la clínica de la cita.' using errcode='22023';
        end if;
    end if;

    return new;
end; $$;
revoke all on function clinica_privada.validar_vinculos_cita() from public, anon, authenticated, service_role;

create trigger tercera4_validar_vinculos_cita
    before insert or update of clinica_id, paciente_id, tratamiento_id, presupuesto_id
    on public.citas
    for each row execute function clinica_privada.validar_vinculos_cita();

create function clinica_privada.proteger_reasignacion_vinculos_cita()
returns trigger language plpgsql set search_path='' as $$
begin
    if (new.clinica_id, new.paciente_id) is distinct from (old.clinica_id, old.paciente_id) then
        if tg_table_name = 'tratamientos' and exists (
            select 1 from public.citas c where c.tratamiento_id = old.id
        ) then
            raise exception 'No se puede cambiar el paciente o clínica de un tratamiento con citas vinculadas.' using errcode='42501';
        end if;
        if tg_table_name = 'presupuestos' and exists (
            select 1 from public.citas c where c.presupuesto_id = old.id
        ) then
            raise exception 'No se puede cambiar el paciente o clínica de un presupuesto con citas vinculadas.' using errcode='42501';
        end if;
    end if;
    return new;
end; $$;
revoke all on function clinica_privada.proteger_reasignacion_vinculos_cita() from public, anon, authenticated, service_role;

create trigger tercera4_proteger_tratamiento_citas
    before update of clinica_id, paciente_id on public.tratamientos
    for each row execute function clinica_privada.proteger_reasignacion_vinculos_cita();

create trigger tercera4_proteger_presupuesto_citas
    before update of clinica_id, paciente_id on public.presupuestos
    for each row execute function clinica_privada.proteger_reasignacion_vinculos_cita();

create function clinica_privada.validar_vinculo_venta_cita()
returns trigger language plpgsql set search_path='' as $$
declare cita_paciente uuid;
begin
    if new.estado = 'Anulada' or new.cita_id is null then
        return new;
    end if;
    select c.paciente_id into cita_paciente
    from public.citas c
    where c.id = new.cita_id and c.clinica_id = new.clinica_id;
    if found and cita_paciente is not null and new.paciente_id is not null and cita_paciente <> new.paciente_id then
        raise exception 'La cita y el paciente del cobro no coinciden en tu clínica.' using errcode='22023';
    end if;
    return new;
end; $$;
revoke all on function clinica_privada.validar_vinculo_venta_cita() from public, anon, authenticated, service_role;

create trigger tercera4_validar_venta_cita
    before insert or update of clinica_id, cita_id, paciente_id, estado
    on public.ventas
    for each row execute function clinica_privada.validar_vinculo_venta_cita();

-- ============================================================================
-- 3. Logo de clínica en configuraciones_clinicas + bucket logos-clinicas
-- ============================================================================
alter table public.configuraciones_clinicas
    add column if not exists logo_url text not null default '',
    add column if not exists logo_path text not null default '';

do $$
begin
    if to_regclass('storage.buckets') is not null then
        insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        values (
            'logos-clinicas',
            'logos-clinicas',
            true,
            2097152,
            array['image/png', 'image/jpeg', 'image/webp']
        )
        on conflict (id) do update
        set public = excluded.public,
            file_size_limit = excluded.file_size_limit,
            allowed_mime_types = excluded.allowed_mime_types;
    end if;
end; $$;

create policy etapa1_logos_lectura on storage.objects
    for select to public
    using (bucket_id = 'logos-clinicas');

create policy etapa1_logos_escritura on storage.objects
    for insert to authenticated
    with check (
        bucket_id = 'logos-clinicas'
        and (select clinica_privada.acceso_permitido())
        and (public.es_super_admin() or (public.mi_rol()::text = 'ADMIN' and (storage.foldername(name))[1] = public.mi_clinica_id()::text))
    );

create policy etapa1_logos_actualizacion on storage.objects
    for update to authenticated
    using (
        bucket_id = 'logos-clinicas'
        and (select clinica_privada.acceso_permitido())
        and (public.es_super_admin() or (public.mi_rol()::text = 'ADMIN' and (storage.foldername(name))[1] = public.mi_clinica_id()::text))
    )
    with check (
        bucket_id = 'logos-clinicas'
        and (select clinica_privada.acceso_permitido())
        and (public.es_super_admin() or (public.mi_rol()::text = 'ADMIN' and (storage.foldername(name))[1] = public.mi_clinica_id()::text))
    );

create policy etapa1_logos_eliminacion on storage.objects
    for delete to authenticated
    using (
        bucket_id = 'logos-clinicas'
        and (select clinica_privada.acceso_permitido())
        and (public.es_super_admin() or (public.mi_rol()::text = 'ADMIN' and (storage.foldername(name))[1] = public.mi_clinica_id()::text))
    );

-- ============================================================================
-- 4. Numeración correlativa secuencial por clínica en recibos (ventas y abonos)
-- ============================================================================
create table clinica_privada.correlativos_clinica (
    clinica_id uuid primary key references public.clinicas(id) on delete cascade,
    ultimo_recibo integer not null default 0 check (ultimo_recibo >= 0),
    ultimo_abono integer not null default 0 check (ultimo_abono >= 0),
    actualizado_en timestamptz not null default now()
);
alter table clinica_privada.correlativos_clinica enable row level security;
revoke all on table clinica_privada.correlativos_clinica from public, anon, authenticated, service_role;

alter table public.ventas
    add column if not exists numero_recibo text not null default '';
alter table public.abonos_cuentas_cobrar
    add column if not exists numero_recibo text not null default '';

-- Backfill preservando timestamps y sin disparar bloqueos de períodos ya cerrados.
alter table public.ventas disable trigger trg_ventas_actualizado_en;
alter table public.ventas disable trigger fase3_ventas_periodo;
with numeradas as (
    select id, clinica_id,
           'REC-' || lpad(row_number() over (partition by clinica_id order by creado_en, id)::text, 6, '0') as codigo
    from public.ventas
    where coalesce(btrim(numero_recibo), '') = ''
)
update public.ventas v
set numero_recibo = n.codigo
from numeradas n
where v.id = n.id;
alter table public.ventas enable trigger fase3_ventas_periodo;
alter table public.ventas enable trigger trg_ventas_actualizado_en;

alter table public.abonos_cuentas_cobrar disable trigger trg_abonos_cuentas_cobrar_actualizado_en;
with numerados as (
    select id, clinica_id,
           'ABO-' || lpad(row_number() over (partition by clinica_id order by creado_en, id)::text, 6, '0') as codigo
    from public.abonos_cuentas_cobrar
    where coalesce(btrim(numero_recibo), '') = ''
)
update public.abonos_cuentas_cobrar a
set numero_recibo = n.codigo
from numerados n
where a.id = n.id;
alter table public.abonos_cuentas_cobrar enable trigger trg_abonos_cuentas_cobrar_actualizado_en;

insert into clinica_privada.correlativos_clinica (clinica_id, ultimo_recibo, ultimo_abono)
select c.id,
       coalesce((select count(*) from public.ventas v where v.clinica_id = c.id and v.numero_recibo <> ''), 0),
       coalesce((select count(*) from public.abonos_cuentas_cobrar a where a.clinica_id = c.id and a.numero_recibo <> ''), 0)
from public.clinicas c
on conflict (clinica_id) do update
set ultimo_recibo = greatest(clinica_privada.correlativos_clinica.ultimo_recibo, excluded.ultimo_recibo),
    ultimo_abono = greatest(clinica_privada.correlativos_clinica.ultimo_abono, excluded.ultimo_abono);

create unique index etapa1_ventas_numero_recibo_unico
    on public.ventas (clinica_id, numero_recibo)
    where numero_recibo <> '';
create unique index etapa1_abonos_numero_recibo_unico
    on public.abonos_cuentas_cobrar (clinica_id, numero_recibo)
    where numero_recibo <> '';

create function clinica_privada.asignar_numero_recibo()
returns trigger language plpgsql security definer set search_path='' as $$
declare siguiente integer;
begin
    if tg_op = 'UPDATE' then
        if old.numero_recibo <> '' and new.numero_recibo is distinct from old.numero_recibo then
            raise exception 'El número correlativo del recibo no se puede modificar.' using errcode='42501';
        end if;
        return new;
    end if;

    if coalesce(btrim(new.numero_recibo), '') <> '' then
        return new;
    end if;

    if tg_table_name = 'ventas' then
        insert into clinica_privada.correlativos_clinica (clinica_id, ultimo_recibo, ultimo_abono, actualizado_en)
        values (new.clinica_id, 1, 0, clock_timestamp())
        on conflict (clinica_id) do update
        set ultimo_recibo = clinica_privada.correlativos_clinica.ultimo_recibo + 1,
            actualizado_en = clock_timestamp()
        returning ultimo_recibo into siguiente;
        new.numero_recibo := 'REC-' || lpad(siguiente::text, 6, '0');
    else
        insert into clinica_privada.correlativos_clinica (clinica_id, ultimo_recibo, ultimo_abono, actualizado_en)
        values (new.clinica_id, 0, 1, clock_timestamp())
        on conflict (clinica_id) do update
        set ultimo_abono = clinica_privada.correlativos_clinica.ultimo_abono + 1,
            actualizado_en = clock_timestamp()
        returning ultimo_abono into siguiente;
        new.numero_recibo := 'ABO-' || lpad(siguiente::text, 6, '0');
    end if;

    return new;
end; $$;
revoke all on function clinica_privada.asignar_numero_recibo() from public, anon, authenticated, service_role;

create trigger etapa1_correlativo_venta
    before insert or update on public.ventas
    for each row execute function clinica_privada.asignar_numero_recibo();

create trigger etapa1_correlativo_abono
    before insert or update on public.abonos_cuentas_cobrar
    for each row execute function clinica_privada.asignar_numero_recibo();

-- ============================================================================
-- 5. Notificaciones revisadas sincronizadas por usuario en usuarios_perfiles
-- ============================================================================
alter table public.usuarios_perfiles
    add column if not exists notificaciones_revisadas jsonb not null default '[]'::jsonb;

create function clinica_privada.actualizar_notificaciones_revisadas(ids jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.usuarios_perfiles%rowtype; limpio jsonb;
begin
    if auth.uid() is null then
        raise exception 'Sesión inválida.' using errcode='42501';
    end if;
    select * into p from public.usuarios_perfiles where auth_user_id = auth.uid() and estado = 'Activo';
    if not found or not clinica_privada.acceso_permitido() then
        raise exception 'No tenés permiso para actualizar notificaciones.' using errcode='42501';
    end if;
    if ids is null or jsonb_typeof(ids) <> 'array' then
        raise exception 'La lista de notificaciones revisadas debe ser un arreglo.' using errcode='22023';
    end if;
    if jsonb_array_length(ids) > 500 then
        raise exception 'Demasiadas notificaciones revisadas en una sola solicitud.' using errcode='22023';
    end if;
    select coalesce(jsonb_agg(distinct val), '[]'::jsonb) into limpio
    from (
        select btrim(elem) as val
        from jsonb_array_elements_text(ids) as elem
        where btrim(elem) <> '' and length(elem) <= 180
        limit 500
    ) s;
    update public.usuarios_perfiles
    set notificaciones_revisadas = limpio
    where id = p.id;
    return limpio;
end; $$;
revoke all on function clinica_privada.actualizar_notificaciones_revisadas(jsonb) from public, anon, service_role;
grant execute on function clinica_privada.actualizar_notificaciones_revisadas(jsonb) to authenticated;

create function public.actualizar_notificaciones_revisadas(p_ids jsonb)
returns jsonb language sql security invoker set search_path='' as $$
    select clinica_privada.actualizar_notificaciones_revisadas(p_ids);
$$;
revoke all on function public.actualizar_notificaciones_revisadas(jsonb) from public, anon, service_role;
grant execute on function public.actualizar_notificaciones_revisadas(jsonb) to authenticated;

-- ============================================================================
-- 6. C05: RPC transaccional para creación, edición, cambio de estado y
--    cancelación de clínicas desde SUPER_ADMIN (con idempotencia y plantilla)
-- ============================================================================
create function clinica_privada.gestionar_clinica_super_admin(
    accion text,
    datos jsonb,
    solicitud uuid
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
    p public.usuarios_perfiles%rowtype;
    previo clinica_privada.solicitudes_operacion%rowtype;
    c public.clinicas%rowtype;
    c_antes public.clinicas%rowtype;
    s public.suscripciones%rowtype;
    perfil_admin public.usuarios_perfiles%rowtype;
    hoy date := public.fecha_clinica_actual();
    objetivo uuid;
    auth_uid uuid;
    nombre_clinica text;
    telefono text;
    whatsapp text;
    correo_clinica text;
    direccion text;
    ruc text;
    moneda_clinica text;
    simbolo_moneda text;
    plan text;
    precio_mensual numeric;
    moneda_suscripcion text;
    fecha_vencimiento date;
    dias_gracia integer;
    nuevo_estado public.estado_clinica;
    motivo text;
    admin_nombre text;
    admin_usuario text;
    admin_correo text;
    cargar_plantilla boolean;
    servicios_creados integer := 0;
    susc_lista jsonb;
    usuarios_desactivados jsonb;
    operacion_clave text;
    resultado jsonb;
begin
    if auth.uid() is null or solicitud is null or jsonb_typeof(datos) is distinct from 'object' then
        raise exception 'Solicitud o sesión inválida.' using errcode='42501';
    end if;
    select * into p from public.usuarios_perfiles where auth_user_id = auth.uid() and estado = 'Activo';
    if not found or p.rol <> 'SUPER_ADMIN' then
        raise exception 'No tenés permiso para administrar clínicas.' using errcode='42501';
    end if;
    if accion not in ('crear', 'editar', 'cambiar_estado', 'cancelar') then
        raise exception 'Acción de clínica no reconocida.' using errcode='22023';
    end if;

    operacion_clave := 'super_admin.clinica.' || accion;
    perform pg_advisory_xact_lock(hashtextextended(operacion_clave || ':' || solicitud, 0));

    select * into previo
    from clinica_privada.solicitudes_operacion
    where solicitud_id = solicitud and operacion = operacion_clave;
    if found then
        if previo.perfil_id <> p.id then
            raise exception 'La solicitud pertenece a otro autor.' using errcode='42501';
        end if;
        if previo.datos <> datos then
            raise exception 'El identificador de reintento ya se usó con otros datos.' using errcode='22023';
        end if;
        return previo.resultado;
    end if;

    if accion = 'crear' then
        nombre_clinica := btrim(coalesce(datos->>'nombreClinica', ''));
        telefono := btrim(coalesce(datos->>'telefono', ''));
        whatsapp := btrim(coalesce(datos->>'whatsapp', ''));
        correo_clinica := lower(btrim(coalesce(datos->>'correoClinica', '')));
        direccion := btrim(coalesce(datos->>'direccion', ''));
        ruc := coalesce(nullif(btrim(coalesce(datos->>'ruc', '')), ''), 'No registrado');
        moneda_clinica := coalesce(nullif(btrim(coalesce(datos->>'monedaClinica', '')), ''), 'Córdoba nicaragüense');
        simbolo_moneda := coalesce(nullif(btrim(coalesce(datos->>'simboloMoneda', '')), ''), 'C$');
        plan := coalesce(nullif(btrim(coalesce(datos->>'plan', '')), ''), 'Profesional');
        precio_mensual := coalesce(nullif(datos->>'precioMensual', '')::numeric, 100);
        moneda_suscripcion := upper(coalesce(nullif(btrim(coalesce(datos->>'monedaSuscripcion', '')), ''), 'USD'));
        fecha_vencimiento := coalesce(nullif(btrim(coalesce(datos->>'fechaVencimiento', '')), '')::date, hoy + 30);
        dias_gracia := greatest(0, coalesce(nullif(datos->>'diasGracia', '')::integer, 7));
        auth_uid := nullif(btrim(coalesce(datos->>'adminAuthUserId', '')), '')::uuid;
        admin_nombre := btrim(coalesce(datos->>'adminNombre', ''));
        admin_correo := lower(btrim(coalesce(datos->>'adminCorreo', '')));
        admin_usuario := coalesce(
            nullif(btrim(coalesce(datos->>'adminUsuario', '')), ''),
            replace(split_part(admin_correo, '@', 1), '.', '_')
        );
        cargar_plantilla := coalesce((datos->>'cargarPlantillaServicios')::boolean, true);

        if nombre_clinica = '' or admin_nombre = '' or admin_correo = '' or auth_uid is null or precio_mensual < 0 then
            raise exception 'Faltan datos obligatorios para crear la clínica.' using errcode='22023';
        end if;

        insert into public.clinicas (
            nombre, telefono, whatsapp, correo, direccion, ruc,
            moneda, simbolo_moneda, estado, plan, fecha_inicio, fecha_vencimiento, dias_gracia
        ) values (
            nombre_clinica, telefono, whatsapp, correo_clinica, direccion, ruc,
            moneda_clinica, simbolo_moneda, 'Activa', plan, hoy, fecha_vencimiento, dias_gracia
        ) returning * into c;

        insert into public.suscripciones (
            clinica_id, plan, estado, precio_mensual, moneda,
            fecha_inicio, fecha_vencimiento, dias_gracia, notas
        ) values (
            c.id, plan, 'Activa', precio_mensual, moneda_suscripcion,
            hoy, fecha_vencimiento, dias_gracia, 'Suscripción creada desde panel SUPER_ADMIN.'
        ) returning * into s;

        insert into public.usuarios_perfiles (
            auth_user_id, clinica_id, nombre, usuario, correo, rol, estado
        ) values (
            auth_uid, c.id, admin_nombre, admin_usuario, admin_correo, 'ADMIN', 'Activo'
        ) returning * into perfil_admin;

        insert into public.configuraciones_clinicas (
            clinica_id, nombre_clinica, telefono, whatsapp, correo, direccion, ruc,
            moneda, simbolo_moneda, comision_pos, mensaje_recibo, creado_por
        ) values (
            c.id, nombre_clinica,
            coalesce(nullif(telefono, ''), '0000-0000'),
            coalesce(nullif(whatsapp, ''), '0000-0000'),
            coalesce(nullif(correo_clinica, ''), admin_correo),
            coalesce(nullif(direccion, ''), 'Dirección pendiente'),
            ruc, moneda_clinica, simbolo_moneda, 4, 'Gracias por su preferencia.', perfil_admin.id
        ) on conflict (clinica_id) do nothing;

        insert into public.pos_clinica (
            clinica_id, codigo, nombre, banco, comision, activo, creado_por
        ) values (
            c.id, 'POS-PRINCIPAL', 'POS Principal', 'Banco principal', 4, true, perfil_admin.id
        );

        if cargar_plantilla then
            insert into public.servicios (clinica_id, nombre, categoria, descripcion, duracion_minutos, precio, estado, creado_por)
            values
                (c.id, 'Consulta y evaluación odontológica', 'Diagnóstico', 'Valoración clínica general y plan de tratamiento.', 30, 500, 'Activo', perfil_admin.id),
                (c.id, 'Limpieza dental (Profilaxis)', 'Prevención', 'Limpieza ultrasónica y pulido dental.', 45, 900, 'Activo', perfil_admin.id),
                (c.id, 'Restauración con resina simple', 'Operatoria', 'Obturación estética con resina fotocurable.', 45, 1200, 'Activo', perfil_admin.id),
                (c.id, 'Extracción dental simple', 'Cirugía', 'Exodoncia simple bajo anestesia local.', 45, 1500, 'Activo', perfil_admin.id),
                (c.id, 'Radiografía periapical', 'Diagnóstico', 'Toma radiográfica intraoral de diagnóstico.', 15, 350, 'Activo', perfil_admin.id),
                (c.id, 'Sellante dental', 'Prevención', 'Aplicación de sellante preventivo en pieza dental.', 30, 700, 'Activo', perfil_admin.id),
                (c.id, 'Endodoncia unirradicular', 'Endodoncia', 'Tratamiento de conducto en pieza unirradicular.', 60, 4500, 'Activo', perfil_admin.id),
                (c.id, 'Blanqueamiento dental en consultorio', 'Estética', 'Sesión de aclaramiento dental clínico.', 60, 3500, 'Activo', perfil_admin.id);
            get diagnostics servicios_creados = row_count;
        end if;

        resultado := jsonb_build_object(
            'ok', true,
            'mensaje', 'Clínica, suscripción, configuración inicial y usuario ADMIN creados correctamente.',
            'clinica', to_jsonb(c),
            'suscripcion', to_jsonb(s),
            'perfilAdmin', to_jsonb(perfil_admin),
            'serviciosIniciales', servicios_creados
        );

        insert into public.auditoria (
            clinica_id, usuario_id, usuario_perfil_id, usuario_nombre, rol_usuario,
            modulo, accion, detalle, registro_id, referencia, referencia_id,
            datos_nuevos, nivel
        ) values (
            c.id, p.id, p.id, p.nombre, p.rol::text,
            'SUPER_ADMIN', 'Clínica creada',
            'Se creó la clínica ' || c.nombre || ' con usuario ADMIN ' || admin_correo || '.',
            c.id::text, c.id::text, c.id::text,
            resultado, 'Éxito'
        );

        insert into clinica_privada.solicitudes_operacion (clinica_id, solicitud_id, perfil_id, operacion, datos, resultado)
        values (c.id, solicitud, p.id, operacion_clave, datos, resultado);

        return resultado;
    end if;

    objetivo := nullif(btrim(coalesce(datos->>'clinicaId', '')), '')::uuid;
    if objetivo is null then
        raise exception 'No se recibió la clínica.' using errcode='22023';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('operacion-clinica:' || objetivo, 0));

    select * into c_antes from public.clinicas where id = objetivo for update;
    if not found then
        raise exception 'No se encontró la clínica.' using errcode='PT404';
    end if;

    if accion = 'editar' then
        nombre_clinica := btrim(coalesce(datos->>'nombreClinica', ''));
        telefono := btrim(coalesce(datos->>'telefono', ''));
        whatsapp := btrim(coalesce(datos->>'whatsapp', ''));
        correo_clinica := lower(btrim(coalesce(datos->>'correoClinica', '')));
        direccion := btrim(coalesce(datos->>'direccion', ''));
        ruc := btrim(coalesce(datos->>'ruc', ''));
        plan := coalesce(nullif(btrim(coalesce(datos->>'plan', '')), ''), 'Profesional');
        precio_mensual := coalesce(nullif(datos->>'precioMensual', '')::numeric, 0);
        moneda_suscripcion := upper(coalesce(nullif(btrim(coalesce(datos->>'monedaSuscripcion', '')), ''), 'USD'));
        fecha_vencimiento := nullif(btrim(coalesce(datos->>'fechaVencimiento', '')), '')::date;
        dias_gracia := greatest(0, coalesce(nullif(datos->>'diasGracia', '')::integer, 7));

        if nombre_clinica = '' or fecha_vencimiento is null or precio_mensual < 0 then
            raise exception 'Verificá nombre, fecha de vencimiento y precio mensual.' using errcode='22023';
        end if;

        update public.clinicas
        set nombre = nombre_clinica,
            telefono = telefono,
            whatsapp = whatsapp,
            correo = correo_clinica,
            direccion = direccion,
            ruc = ruc,
            plan = plan,
            fecha_vencimiento = fecha_vencimiento,
            dias_gracia = dias_gracia
        where id = objetivo
        returning * into c;

        select * into s from public.suscripciones where clinica_id = objetivo order by creada_en desc, id desc limit 1 for update;
        if found then
            update public.suscripciones
            set plan = plan,
                precio_mensual = precio_mensual,
                moneda = moneda_suscripcion,
                fecha_vencimiento = fecha_vencimiento,
                dias_gracia = dias_gracia,
                notas = 'Suscripción actualizada desde panel SUPER_ADMIN.'
            where id = s.id
            returning * into s;
        else
            insert into public.suscripciones (
                clinica_id, plan, estado, precio_mensual, moneda, fecha_inicio, fecha_vencimiento, dias_gracia, notas
            ) values (
                objetivo, plan, c.estado, precio_mensual, moneda_suscripcion, hoy, fecha_vencimiento, dias_gracia,
                'Suscripción creada automáticamente al editar clínica.'
            ) returning * into s;
        end if;

        update public.configuraciones_clinicas
        set nombre_clinica = nombre_clinica,
            telefono = case when telefono <> '' then telefono else configuraciones_clinicas.telefono end,
            whatsapp = case when whatsapp <> '' then whatsapp else configuraciones_clinicas.whatsapp end,
            correo = case when correo_clinica <> '' then correo_clinica else configuraciones_clinicas.correo end,
            direccion = case when direccion <> '' then direccion else configuraciones_clinicas.direccion end,
            ruc = case when ruc <> '' then ruc else configuraciones_clinicas.ruc end
        where clinica_id = objetivo;

        resultado := jsonb_build_object(
            'ok', true,
            'mensaje', 'Clínica actualizada correctamente.',
            'clinica', to_jsonb(c),
            'suscripcion', to_jsonb(s)
        );

        insert into public.auditoria (
            clinica_id, usuario_id, usuario_perfil_id, usuario_nombre, rol_usuario,
            modulo, accion, detalle, registro_id, referencia, referencia_id,
            datos_anteriores, datos_nuevos, nivel
        ) values (
            objetivo, p.id, p.id, p.nombre, p.rol::text,
            'SUPER_ADMIN', 'Clínica editada',
            'Se editaron los datos y la suscripción de la clínica ' || c.nombre || '.',
            objetivo::text, objetivo::text, objetivo::text,
            to_jsonb(c_antes), resultado, 'Info'
        );

        insert into clinica_privada.solicitudes_operacion (clinica_id, solicitud_id, perfil_id, operacion, datos, resultado)
        values (objetivo, solicitud, p.id, operacion_clave, datos, resultado);

        return resultado;
    end if;

    if accion = 'cambiar_estado' then
        motivo := btrim(coalesce(datos->>'motivo', ''));
        begin
            nuevo_estado := (datos->>'estado')::public.estado_clinica;
        exception when invalid_text_representation then
            raise exception 'Estado de clínica no válido.' using errcode='22023';
        end;

        update public.clinicas
        set estado = nuevo_estado,
            notas = coalesce(nullif(motivo, ''), nullif(c_antes.notas, ''), 'Estado actualizado a ' || nuevo_estado::text || ' desde SUPER_ADMIN.')
        where id = objetivo
        returning * into c;

        with actualizadas as (
            update public.suscripciones
            set estado = nuevo_estado,
                notas = coalesce(nullif(motivo, ''), 'Estado actualizado a ' || nuevo_estado::text || ' desde SUPER_ADMIN.')
            where clinica_id = objetivo
            returning *
        )
        select coalesce(jsonb_agg(to_jsonb(actualizadas)), '[]'::jsonb) into susc_lista from actualizadas;

        resultado := jsonb_build_object(
            'ok', true,
            'mensaje', 'Estado actualizado a ' || nuevo_estado::text || '.',
            'clinica', to_jsonb(c),
            'suscripciones', susc_lista
        );

        insert into public.auditoria (
            clinica_id, usuario_id, usuario_perfil_id, usuario_nombre, rol_usuario,
            modulo, accion, detalle, registro_id, referencia, referencia_id,
            datos_anteriores, datos_nuevos, nivel
        ) values (
            objetivo, p.id, p.id, p.nombre, p.rol::text,
            'SUPER_ADMIN', 'Clínica ' || lower(nuevo_estado::text),
            'La clínica ' || c.nombre || ' cambió de estado ' || c_antes.estado::text || ' a ' || nuevo_estado::text || '. ' || motivo,
            objetivo::text, objetivo::text, objetivo::text,
            to_jsonb(c_antes), resultado,
            case when nuevo_estado = 'Activa' then 'Éxito'::public.nivel_auditoria else 'Advertencia'::public.nivel_auditoria end
        );

        insert into clinica_privada.solicitudes_operacion (clinica_id, solicitud_id, perfil_id, operacion, datos, resultado)
        values (objetivo, solicitud, p.id, operacion_clave, datos, resultado);

        return resultado;
    end if;

    -- accion = 'cancelar'
    motivo := coalesce(nullif(btrim(coalesce(datos->>'motivo', '')), ''), 'Clínica cancelada desde SUPER_ADMIN.');

    update public.clinicas
    set estado = 'Cancelada',
        notas = motivo
    where id = objetivo
    returning * into c;

    with susc as (
        update public.suscripciones
        set estado = 'Cancelada',
            notas = motivo
        where clinica_id = objetivo
        returning *
    )
    select coalesce(jsonb_agg(to_jsonb(susc)), '[]'::jsonb) into susc_lista from susc;

    with usrs as (
        update public.usuarios_perfiles
        set estado = 'Inactivo'
        where clinica_id = objetivo and rol <> 'SUPER_ADMIN'
        returning id, nombre, correo, rol, estado
    )
    select coalesce(jsonb_agg(to_jsonb(usrs)), '[]'::jsonb) into usuarios_desactivados from usrs;

    resultado := jsonb_build_object(
        'ok', true,
        'mensaje', 'La clínica fue cancelada y sus usuarios fueron desactivados correctamente.',
        'clinica', to_jsonb(c),
        'suscripciones', susc_lista,
        'usuarios', usuarios_desactivados
    );

    insert into public.auditoria (
        clinica_id, usuario_id, usuario_perfil_id, usuario_nombre, rol_usuario,
        modulo, accion, detalle, registro_id, referencia, referencia_id,
        datos_anteriores, datos_nuevos, nivel
    ) values (
        objetivo, p.id, p.id, p.nombre, p.rol::text,
        'SUPER_ADMIN', 'Clínica eliminada/cancelada',
        'La clínica ' || c_antes.nombre || ' fue cancelada desde SUPER_ADMIN. ' || motivo,
        objetivo::text, objetivo::text, objetivo::text,
        to_jsonb(c_antes), resultado, 'Crítico'
    );

    insert into clinica_privada.solicitudes_operacion (clinica_id, solicitud_id, perfil_id, operacion, datos, resultado)
    values (objetivo, solicitud, p.id, operacion_clave, datos, resultado);

    return resultado;
end; $$;
revoke all on function clinica_privada.gestionar_clinica_super_admin(text, jsonb, uuid) from public, anon, service_role;
grant execute on function clinica_privada.gestionar_clinica_super_admin(text, jsonb, uuid) to authenticated;

create function public.gestionar_clinica_super_admin(
    p_accion text,
    p_datos jsonb,
    p_solicitud uuid
)
returns jsonb language sql security invoker set search_path='' as $$
    select clinica_privada.gestionar_clinica_super_admin(p_accion, p_datos, p_solicitud);
$$;
revoke all on function public.gestionar_clinica_super_admin(text, jsonb, uuid) from public, anon, service_role;
grant execute on function public.gestionar_clinica_super_admin(text, jsonb, uuid) to authenticated;

-- ============================================================================
-- 7. C04: RPC transaccional para persistir perfil de usuario + auditoría
--    en la administración de usuarios de una clínica
-- ============================================================================
create function clinica_privada.gestionar_usuario_clinica(
    accion text,
    datos jsonb,
    solicitud uuid
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
    admin_perfil public.usuarios_perfiles%rowtype;
    objetivo public.usuarios_perfiles%rowtype;
    guardado public.usuarios_perfiles%rowtype;
    previo clinica_privada.solicitudes_operacion%rowtype;
    operacion_clave text;
    objetivo_id uuid;
    auth_uid uuid;
    v_usuario text;
    v_correo text;
    v_nombre text;
    v_rol public.rol_usuario_sistema;
    v_estado public.estado_usuario_sistema;
    resultado jsonb;
begin
    if auth.uid() is null or solicitud is null or jsonb_typeof(datos) is distinct from 'object' then
        raise exception 'Solicitud o sesión inválida.' using errcode='42501';
    end if;
    select * into admin_perfil
    from public.usuarios_perfiles
    where auth_user_id = auth.uid() and estado = 'Activo';
    if not found or admin_perfil.rol <> 'ADMIN' or admin_perfil.clinica_id is null or not clinica_privada.acceso_permitido() then
        raise exception 'Solo un usuario ADMIN activo puede administrar usuarios.' using errcode='42501';
    end if;
    if accion not in ('crear', 'actualizar', 'cambiar_estado', 'auditar_password') then
        raise exception 'Acción no reconocida.' using errcode='22023';
    end if;

    operacion_clave := 'admin.usuario.' || accion;
    perform pg_advisory_xact_lock(hashtextextended(operacion_clave || ':' || solicitud, 0));
    perform pg_advisory_xact_lock(hashtextextended('admin-usuarios:' || admin_perfil.clinica_id, 0));

    select * into previo
    from clinica_privada.solicitudes_operacion
    where solicitud_id = solicitud and operacion = operacion_clave and clinica_id = admin_perfil.clinica_id;
    if found then
        if previo.perfil_id <> admin_perfil.id then
            raise exception 'La solicitud pertenece a otro autor.' using errcode='42501';
        end if;
        if previo.datos <> datos then
            raise exception 'El identificador de reintento ya se usó con otros datos.' using errcode='22023';
        end if;
        return previo.resultado;
    end if;

    if accion = 'crear' then
        auth_uid := nullif(btrim(coalesce(datos->>'auth_user_id', '')), '')::uuid;
        v_usuario := lower(btrim(coalesce(datos->>'usuario', '')));
        v_correo := lower(btrim(coalesce(datos->>'correo', '')));
        v_nombre := btrim(coalesce(datos->>'nombre', ''));
        v_rol := (datos->>'rol')::public.rol_usuario_sistema;
        v_estado := coalesce(nullif(btrim(coalesce(datos->>'estado', '')), ''), 'Activo')::public.estado_usuario_sistema;

        if auth_uid is null or v_usuario = '' or v_correo = '' or v_nombre = '' or v_rol = 'SUPER_ADMIN' then
            raise exception 'Datos inválidos para crear el usuario.' using errcode='22023';
        end if;
        if exists (select 1 from public.usuarios_perfiles where clinica_id = admin_perfil.clinica_id and usuario = v_usuario) then
            raise exception 'Ya existe un usuario con ese nombre de acceso.' using errcode='23505';
        end if;
        if exists (select 1 from public.usuarios_perfiles where clinica_id = admin_perfil.clinica_id and lower(correo) = v_correo) then
            raise exception 'Ya existe un usuario con ese correo.' using errcode='23505';
        end if;

        insert into public.usuarios_perfiles (
            auth_user_id, clinica_id, nombre, usuario, correo, rol, estado
        ) values (
            auth_uid, admin_perfil.clinica_id, v_nombre, v_usuario, v_correo, v_rol, v_estado
        ) returning * into guardado;

        insert into public.auditoria (
            clinica_id, usuario_id, usuario_perfil_id, usuario_nombre, rol_usuario,
            modulo, accion, detalle, nivel, referencia, referencia_id, registro_id, monto, metadata
        ) values (
            admin_perfil.clinica_id, admin_perfil.id, admin_perfil.id,
            coalesce(nullif(admin_perfil.nombre, ''), 'Administrador'), admin_perfil.rol::text,
            'Administración', 'Usuario creado',
            v_nombre || ' · ' || v_correo || ' · Rol ' || v_rol::text,
            'Éxito', guardado.id::text, guardado.id::text, guardado.id::text, 0, '{}'::jsonb
        );

        resultado := jsonb_build_object(
            'id', guardado.id, 'auth_user_id', guardado.auth_user_id, 'clinica_id', guardado.clinica_id,
            'usuario', guardado.usuario, 'correo', guardado.correo, 'nombre', guardado.nombre,
            'rol', guardado.rol, 'estado', guardado.estado, 'creado_en', guardado.creado_en,
            'actualizado_en', guardado.actualizado_en
        );
    else
        objetivo_id := nullif(btrim(coalesce(datos->>'id', '')), '')::uuid;
        if objetivo_id is null then
            raise exception 'No se recibió el usuario.' using errcode='22023';
        end if;
        select * into objetivo
        from public.usuarios_perfiles
        where id = objetivo_id and clinica_id = admin_perfil.clinica_id
        for update;
        if not found then
            raise exception 'No se encontró el usuario seleccionado.' using errcode='PT404';
        end if;
        if objetivo.rol = 'SUPER_ADMIN' then
            raise exception 'No se puede modificar un SUPER_ADMIN desde este módulo.' using errcode='42501';
        end if;

        if accion = 'actualizar' then
            v_usuario := lower(btrim(coalesce(datos->>'usuario', '')));
            v_correo := lower(btrim(coalesce(datos->>'correo', '')));
            v_nombre := btrim(coalesce(datos->>'nombre', ''));
            v_rol := (datos->>'rol')::public.rol_usuario_sistema;
            v_estado := (datos->>'estado')::public.estado_usuario_sistema;

            if v_usuario = '' or v_correo = '' or v_nombre = '' or v_rol = 'SUPER_ADMIN' then
                raise exception 'Datos inválidos para actualizar el usuario.' using errcode='22023';
            end if;
            if objetivo.id = admin_perfil.id and (v_estado <> 'Activo' or v_rol <> 'ADMIN') then
                raise exception 'No podés desactivar ni cambiar el rol de tu propio usuario.' using errcode='22023';
            end if;
            if exists (select 1 from public.usuarios_perfiles where clinica_id = admin_perfil.clinica_id and usuario = v_usuario and id <> objetivo.id) then
                raise exception 'Ya existe un usuario con ese nombre de acceso.' using errcode='23505';
            end if;
            if exists (select 1 from public.usuarios_perfiles where clinica_id = admin_perfil.clinica_id and lower(correo) = v_correo and id <> objetivo.id) then
                raise exception 'Ya existe un usuario con ese correo.' using errcode='23505';
            end if;

            update public.usuarios_perfiles
            set usuario = v_usuario,
                correo = v_correo,
                nombre = v_nombre,
                rol = v_rol,
                estado = v_estado
            where id = objetivo.id and clinica_id = admin_perfil.clinica_id
            returning * into guardado;

            insert into public.auditoria (
                clinica_id, usuario_id, usuario_perfil_id, usuario_nombre, rol_usuario,
                modulo, accion, detalle, nivel, referencia, referencia_id, registro_id, monto, metadata
            ) values (
                admin_perfil.clinica_id, admin_perfil.id, admin_perfil.id,
                coalesce(nullif(admin_perfil.nombre, ''), 'Administrador'), admin_perfil.rol::text,
                'Administración', 'Usuario actualizado',
                v_nombre || ' · ' || v_correo || ' · Rol ' || v_rol::text || ' · Estado ' || v_estado::text,
                'Info', guardado.id::text, guardado.id::text, guardado.id::text, 0, '{}'::jsonb
            );

            resultado := jsonb_build_object(
                'id', guardado.id, 'auth_user_id', guardado.auth_user_id, 'clinica_id', guardado.clinica_id,
                'usuario', guardado.usuario, 'correo', guardado.correo, 'nombre', guardado.nombre,
                'rol', guardado.rol, 'estado', guardado.estado, 'creado_en', guardado.creado_en,
                'actualizado_en', guardado.actualizado_en
            );
        elsif accion = 'cambiar_estado' then
            v_estado := (datos->>'estado')::public.estado_usuario_sistema;
            if objetivo.id = admin_perfil.id and v_estado = 'Inactivo' then
                raise exception 'No podés desactivar tu propio usuario mientras estás conectado.' using errcode='22023';
            end if;

            update public.usuarios_perfiles
            set estado = v_estado
            where id = objetivo.id and clinica_id = admin_perfil.clinica_id
            returning * into guardado;

            insert into public.auditoria (
                clinica_id, usuario_id, usuario_perfil_id, usuario_nombre, rol_usuario,
                modulo, accion, detalle, nivel, referencia, referencia_id, registro_id, monto, metadata
            ) values (
                admin_perfil.clinica_id, admin_perfil.id, admin_perfil.id,
                coalesce(nullif(admin_perfil.nombre, ''), 'Administrador'), admin_perfil.rol::text,
                'Administración',
                case when v_estado = 'Activo' then 'Usuario activado' else 'Usuario desactivado' end,
                objetivo.nombre || ' · ' || objetivo.correo,
                case when v_estado = 'Activo' then 'Éxito'::public.nivel_auditoria else 'Advertencia'::public.nivel_auditoria end,
                guardado.id::text, guardado.id::text, guardado.id::text, 0, '{}'::jsonb
            );

            resultado := jsonb_build_object(
                'id', guardado.id, 'auth_user_id', guardado.auth_user_id, 'clinica_id', guardado.clinica_id,
                'usuario', guardado.usuario, 'correo', guardado.correo, 'nombre', guardado.nombre,
                'rol', guardado.rol, 'estado', guardado.estado, 'creado_en', guardado.creado_en,
                'actualizado_en', guardado.actualizado_en
            );
        else
            -- auditar_password
            insert into public.auditoria (
                clinica_id, usuario_id, usuario_perfil_id, usuario_nombre, rol_usuario,
                modulo, accion, detalle, nivel, referencia, referencia_id, registro_id, monto, metadata
            ) values (
                admin_perfil.clinica_id, admin_perfil.id, admin_perfil.id,
                coalesce(nullif(admin_perfil.nombre, ''), 'Administrador'), admin_perfil.rol::text,
                'Administración', 'Contraseña temporal generada',
                objetivo.nombre || ' · ' || objetivo.correo,
                'Advertencia', objetivo.id::text, objetivo.id::text, objetivo.id::text, 0, '{}'::jsonb
            );
            resultado := jsonb_build_object('ok', true, 'id', objetivo.id);
        end if;
    end if;

    insert into clinica_privada.solicitudes_operacion (clinica_id, solicitud_id, perfil_id, operacion, datos, resultado)
    values (admin_perfil.clinica_id, solicitud, admin_perfil.id, operacion_clave, datos, resultado);

    return resultado;
end; $$;
revoke all on function clinica_privada.gestionar_usuario_clinica(text, jsonb, uuid) from public, anon, service_role;
grant execute on function clinica_privada.gestionar_usuario_clinica(text, jsonb, uuid) to authenticated;

create function public.gestionar_usuario_clinica(
    p_accion text,
    p_datos jsonb,
    p_solicitud uuid
)
returns jsonb language sql security invoker set search_path='' as $$
    select clinica_privada.gestionar_usuario_clinica(p_accion, p_datos, p_solicitud);
$$;
revoke all on function public.gestionar_usuario_clinica(text, jsonb, uuid) from public, anon, service_role;
grant execute on function public.gestionar_usuario_clinica(text, jsonb, uuid) to authenticated;

-- Garantizar C07: cero TRUNCATE para roles de aplicación en tablas nuevas
revoke truncate on table clinica_privada.correlativos_clinica from public, anon, authenticated, service_role;
