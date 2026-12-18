-- Etapa 2: Registro profesional y comisiones de doctores, tokens y confirmación
-- pública de citas por WhatsApp, e índices de rendimiento multi-clínica.

-- ============================================================================
-- 1. Doctores: registro profesional (colegiado/MINSA) y % de comisión
-- ============================================================================
alter table public.doctores
    add column if not exists numero_colegiado text not null default '',
    add column if not exists comision_porcentaje numeric(5,2) not null default 0;

do $$
begin
    if not exists (
        select 1 from pg_constraint where conname = 'etapa2_doctor_comision_valida'
    ) then
        alter table public.doctores
            add constraint etapa2_doctor_comision_valida
            check (comision_porcentaje >= 0 and comision_porcentaje <= 100);
    end if;
end; $$;

-- ============================================================================
-- 2. Citas: generación automática de confirmacion_token + confirmación pública
-- ============================================================================
create function clinica_privada.asignar_token_confirmacion_cita()
returns trigger language plpgsql set search_path='' as $$
begin
    if coalesce(btrim(new.confirmacion_token), '') = '' then
        new.confirmacion_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
    end if;
    return new;
end; $$;
revoke all on function clinica_privada.asignar_token_confirmacion_cita() from public, anon, authenticated, service_role;

create trigger etapa2_token_confirmacion_cita
    before insert on public.citas
    for each row execute function clinica_privada.asignar_token_confirmacion_cita();

alter table public.citas disable trigger trg_citas_actualizado_en;
alter table public.citas disable trigger fase4_horario;
update public.citas
set confirmacion_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
where coalesce(btrim(confirmacion_token), '') = '';
alter table public.citas enable trigger fase4_horario;
alter table public.citas enable trigger trg_citas_actualizado_en;

create unique index if not exists etapa2_citas_confirmacion_token_unico
    on public.citas (confirmacion_token)
    where confirmacion_token is not null;

-- Consulta pública mínima por token (solo información no sensible de la cita)
create function clinica_privada.consultar_cita_publica(p_token text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
    v_token text := btrim(coalesce(p_token, ''));
    c public.citas%rowtype;
    cl public.clinicas%rowtype;
    cfg public.configuraciones_clinicas%rowtype;
begin
    if length(v_token) < 24 or length(v_token) > 128 then
        raise exception 'Enlace de confirmación no válido.' using errcode='22023';
    end if;

    select * into c from public.citas where confirmacion_token = v_token;
    if not found then
        raise exception 'No encontramos una cita asociada a este enlace.' using errcode='PT404';
    end if;

    select * into cl from public.clinicas where id = c.clinica_id;
    if not found or cl.estado in ('Suspendida', 'Cancelada') then
        raise exception 'Esta clínica no tiene confirmaciones disponibles en este momento.' using errcode='42501';
    end if;

    select * into cfg from public.configuraciones_clinicas where clinica_id = c.clinica_id;

    return jsonb_build_object(
        'ok', true,
        'clinica', jsonb_build_object(
            'nombre', coalesce(nullif(cfg.nombre_clinica, ''), cl.nombre),
            'telefono', coalesce(nullif(cfg.telefono, ''), cl.telefono, ''),
            'whatsapp', coalesce(nullif(cfg.whatsapp, ''), cl.whatsapp, ''),
            'direccion', coalesce(nullif(cfg.direccion, ''), cl.direccion, ''),
            'logoUrl', coalesce(cfg.logo_url, '')
        ),
        'cita', jsonb_build_object(
            'fecha', c.fecha,
            'hora', to_char(c.hora, 'HH24:MI'),
            'duracionMinutos', c.duracion_minutos,
            'estado', c.estado,
            'servicioNombre', c.servicio_nombre,
            'doctorNombre', c.doctor_nombre,
            'pacienteNombre', c.paciente_nombre,
            'confirmadaEn', c.confirmada_en
        )
    );
end; $$;
revoke all on function clinica_privada.consultar_cita_publica(text) from public, service_role;
grant execute on function clinica_privada.consultar_cita_publica(text) to anon, authenticated;

create function public.consultar_cita_publica(p_token text)
returns jsonb language sql security invoker set search_path='' as $$
    select clinica_privada.consultar_cita_publica(p_token);
$$;
revoke all on function public.consultar_cita_publica(text) from public, service_role;
grant execute on function public.consultar_cita_publica(text) to anon, authenticated;

-- Confirmar asistencia o solicitar reagendamiento por token público
create function clinica_privada.confirmar_cita_publica(p_token text, p_accion text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
    v_token text := btrim(coalesce(p_token, ''));
    v_accion text := lower(btrim(coalesce(p_accion, 'confirmar')));
    c public.citas%rowtype;
    cl public.clinicas%rowtype;
    v_etiqueta text := '[Paciente solicitó reagendar vía enlace]';
    v_obs text;
    v_mensaje text;
begin
    if length(v_token) < 24 or length(v_token) > 128 then
        raise exception 'Enlace de confirmación no válido.' using errcode='22023';
    end if;
    if v_accion not in ('confirmar', 'solicitar_reagendar') then
        raise exception 'Acción no reconocida.' using errcode='22023';
    end if;

    select * into c from public.citas where confirmacion_token = v_token for update;
    if not found then
        raise exception 'No encontramos una cita asociada a este enlace.' using errcode='PT404';
    end if;

    select * into cl from public.clinicas where id = c.clinica_id;
    if not found or cl.estado in ('Suspendida', 'Cancelada') then
        raise exception 'Esta clínica no tiene confirmaciones disponibles en este momento.' using errcode='42501';
    end if;

    if c.estado in ('Atendida', 'Cobrada', 'Cancelada', 'No asistió') then
        raise exception 'Esta cita ya no puede modificarse (estado actual: %).', c.estado using errcode='22023';
    end if;

    if v_accion = 'confirmar' then
        update public.citas
        set estado = case when estado in ('Programada', 'Reagendada') then 'Confirmada'::public.estado_cita_medica else estado end,
            confirmada_en = coalesce(confirmada_en, clock_timestamp())
        where id = c.id
        returning * into c;
        v_mensaje := '¡Gracias! Tu asistencia ha sido confirmada.';
    else
        v_obs := coalesce(btrim(c.observaciones), '');
        if position(v_etiqueta in v_obs) = 0 then
            v_obs := case when v_obs = '' then v_etiqueta else v_obs || E'\n' || v_etiqueta end;
        end if;
        update public.citas
        set estado = 'Reagendada'::public.estado_cita_medica,
            observaciones = v_obs
        where id = c.id
        returning * into c;
        v_mensaje := 'Registramos tu solicitud de cambio de horario. La clínica te contactará pronto.';
    end if;

    return jsonb_build_object(
        'ok', true,
        'mensaje', v_mensaje,
        'cita', jsonb_build_object(
            'fecha', c.fecha,
            'hora', to_char(c.hora, 'HH24:MI'),
            'duracionMinutos', c.duracion_minutos,
            'estado', c.estado,
            'servicioNombre', c.servicio_nombre,
            'doctorNombre', c.doctor_nombre,
            'pacienteNombre', c.paciente_nombre,
            'confirmadaEn', c.confirmada_en
        )
    );
end; $$;
revoke all on function clinica_privada.confirmar_cita_publica(text, text) from public, service_role;
grant execute on function clinica_privada.confirmar_cita_publica(text, text) to anon, authenticated;

create function public.confirmar_cita_publica(p_token text, p_accion text default 'confirmar')
returns jsonb language sql security invoker set search_path='' as $$
    select clinica_privada.confirmar_cita_publica(p_token, p_accion);
$$;
revoke all on function public.confirmar_cita_publica(text, text) from public, service_role;
grant execute on function public.confirmar_cita_publica(text, text) to anon, authenticated;

-- Marcar envío de recordatorio por personal clínico autorizado
create function clinica_privada.marcar_recordatorio_cita(p_cita_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
    p public.usuarios_perfiles%rowtype;
    c public.citas%rowtype;
begin
    if auth.uid() is null or p_cita_id is null then
        raise exception 'Sesión o cita inválida.' using errcode='42501';
    end if;
    select * into p from public.usuarios_perfiles where auth_user_id = auth.uid() and estado = 'Activo';
    if not found or p.rol::text not in ('ADMIN', 'DOCTOR', 'RECEPCION') or not clinica_privada.acceso_permitido() then
        raise exception 'No tenés permiso para enviar recordatorios de citas.' using errcode='42501';
    end if;

    select * into c from public.citas where id = p_cita_id and clinica_id = p.clinica_id for update;
    if not found then
        raise exception 'No se encontró la cita en tu clínica.' using errcode='PT404';
    end if;
    if c.estado in ('Cancelada', 'No asistió', 'Atendida', 'Cobrada') then
        raise exception 'No se envían recordatorios a citas en estado %.', c.estado using errcode='22023';
    end if;

    update public.citas
    set confirmacion_token = coalesce(nullif(btrim(confirmacion_token), ''), replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')),
        recordatorio_enviado_en = clock_timestamp()
    where id = c.id
    returning * into c;

    return jsonb_build_object(
        'ok', true,
        'id', c.id,
        'confirmacion_token', c.confirmacion_token,
        'recordatorio_enviado_en', c.recordatorio_enviado_en
    );
end; $$;
revoke all on function clinica_privada.marcar_recordatorio_cita(uuid) from public, anon, service_role;
grant execute on function clinica_privada.marcar_recordatorio_cita(uuid) to authenticated;

create function public.marcar_recordatorio_cita(p_cita_id uuid)
returns jsonb language sql security invoker set search_path='' as $$
    select clinica_privada.marcar_recordatorio_cita(p_cita_id);
$$;
revoke all on function public.marcar_recordatorio_cita(uuid) from public, anon, service_role;
grant execute on function public.marcar_recordatorio_cita(uuid) to authenticated;

-- ============================================================================
-- 3. Índices de rendimiento multi-clínica en llaves foráneas de alto tráfico
-- ============================================================================
create index if not exists etapa2_citas_clinica_doctor_fecha on public.citas (clinica_id, doctor_id, fecha);
create index if not exists etapa2_citas_clinica_paciente_fecha on public.citas (clinica_id, paciente_id, fecha);
create index if not exists etapa2_citas_tratamiento on public.citas (clinica_id, tratamiento_id) where tratamiento_id is not null;
create index if not exists etapa2_citas_presupuesto on public.citas (clinica_id, presupuesto_id) where presupuesto_id is not null;
create index if not exists etapa2_ventas_clinica_cita on public.ventas (clinica_id, cita_id) where cita_id is not null;
create index if not exists etapa2_ventas_clinica_paciente_fecha on public.ventas (clinica_id, paciente_id, fecha);
create index if not exists etapa2_cxc_clinica_venta on public.cuentas_cobrar (clinica_id, venta_id);
create index if not exists etapa2_cxc_clinica_paciente on public.cuentas_cobrar (clinica_id, paciente_id);
create index if not exists etapa2_abonos_cxc_clinica_cuenta on public.abonos_cuentas_cobrar (clinica_id, cuenta_id);
create index if not exists etapa2_abonos_cxc_clinica_paciente on public.abonos_cuentas_cobrar (clinica_id, paciente_id);
create index if not exists etapa2_tratamientos_clinica_paciente on public.tratamientos (clinica_id, paciente_id);
create index if not exists etapa2_presupuestos_clinica_paciente on public.presupuestos (clinica_id, paciente_id);
create index if not exists etapa2_presupuesto_items_clinica_pres on public.presupuesto_items (clinica_id, presupuesto_id);
create index if not exists etapa2_notas_clinica_paciente_fecha on public.notas_clinicas (clinica_id, paciente_id, fecha);
create index if not exists etapa2_recetas_clinica_paciente_fecha on public.recetas (clinica_id, paciente_id, fecha);
create index if not exists etapa2_docs_clinica_paciente on public.documentos_pacientes (clinica_id, paciente_id);
create index if not exists etapa2_ordenes_clinica_paciente on public.ordenes_estudio (clinica_id, paciente_id);
create index if not exists etapa2_movs_clinica_producto on public.movimientos_inventario (clinica_id, producto_id);
create index if not exists etapa2_compras_clinica_proveedor on public.compras_proveedores (clinica_id, proveedor_id);
create index if not exists etapa2_cxp_clinica_proveedor on public.cuentas_pagar (clinica_id, proveedor_id);
create index if not exists etapa2_abonos_cxp_clinica_cuenta on public.abonos_cuentas_pagar (clinica_id, cuenta_id);
create index if not exists etapa2_auditoria_clinica_creado on public.auditoria (clinica_id, creado_en desc);
