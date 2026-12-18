-- Cast explícito de estado_clinica a estado_suscripcion en gestionar_clinica_super_admin
create or replace function clinica_privada.gestionar_clinica_super_admin(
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
    v_hoy date := public.fecha_clinica_actual();
    v_objetivo uuid;
    v_auth_uid uuid;
    v_nombre_clinica text;
    v_telefono text;
    v_whatsapp text;
    v_correo_clinica text;
    v_direccion text;
    v_ruc text;
    v_moneda_clinica text;
    v_simbolo_moneda text;
    v_plan text;
    v_precio_mensual numeric;
    v_moneda_suscripcion text;
    v_fecha_vencimiento date;
    v_dias_gracia integer;
    v_nuevo_estado public.estado_clinica;
    v_motivo text;
    v_admin_nombre text;
    v_admin_usuario text;
    v_admin_correo text;
    v_cargar_plantilla boolean;
    v_servicios_creados integer := 0;
    v_susc_lista jsonb;
    v_usuarios_desactivados jsonb;
    v_operacion_clave text;
    v_resultado jsonb;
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

    v_operacion_clave := 'super_admin.clinica.' || accion;
    perform pg_advisory_xact_lock(hashtextextended(v_operacion_clave || ':' || solicitud, 0));

    select * into previo
    from clinica_privada.solicitudes_operacion
    where solicitud_id = solicitud and operacion = v_operacion_clave;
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
        v_nombre_clinica := btrim(coalesce(datos->>'nombreClinica', ''));
        v_telefono := btrim(coalesce(datos->>'telefono', ''));
        v_whatsapp := btrim(coalesce(datos->>'whatsapp', ''));
        v_correo_clinica := lower(btrim(coalesce(datos->>'correoClinica', '')));
        v_direccion := btrim(coalesce(datos->>'direccion', ''));
        v_ruc := coalesce(nullif(btrim(coalesce(datos->>'ruc', '')), ''), 'No registrado');
        v_moneda_clinica := coalesce(nullif(btrim(coalesce(datos->>'monedaClinica', '')), ''), 'Córdoba nicaragüense');
        v_simbolo_moneda := coalesce(nullif(btrim(coalesce(datos->>'simboloMoneda', '')), ''), 'C$');
        v_plan := coalesce(nullif(btrim(coalesce(datos->>'plan', '')), ''), 'Profesional');
        v_precio_mensual := coalesce(nullif(datos->>'precioMensual', '')::numeric, 100);
        v_moneda_suscripcion := upper(coalesce(nullif(btrim(coalesce(datos->>'monedaSuscripcion', '')), ''), 'USD'));
        v_fecha_vencimiento := coalesce(nullif(btrim(coalesce(datos->>'fechaVencimiento', '')), '')::date, v_hoy + 30);
        v_dias_gracia := greatest(0, coalesce(nullif(datos->>'diasGracia', '')::integer, 7));
        v_auth_uid := nullif(btrim(coalesce(datos->>'adminAuthUserId', '')), '')::uuid;
        v_admin_nombre := btrim(coalesce(datos->>'adminNombre', ''));
        v_admin_correo := lower(btrim(coalesce(datos->>'adminCorreo', '')));
        v_admin_usuario := coalesce(
            nullif(btrim(coalesce(datos->>'adminUsuario', '')), ''),
            replace(split_part(v_admin_correo, '@', 1), '.', '_')
        );
        v_cargar_plantilla := coalesce((datos->>'cargarPlantillaServicios')::boolean, true);

        if v_nombre_clinica = '' or v_admin_nombre = '' or v_admin_correo = '' or v_auth_uid is null or v_precio_mensual < 0 then
            raise exception 'Faltan datos obligatorios para crear la clínica.' using errcode='22023';
        end if;

        insert into public.clinicas (
            nombre, telefono, whatsapp, correo, direccion, ruc,
            moneda, simbolo_moneda, estado, plan, fecha_inicio, fecha_vencimiento, dias_gracia
        ) values (
            v_nombre_clinica, v_telefono, v_whatsapp, v_correo_clinica, v_direccion, v_ruc,
            v_moneda_clinica, v_simbolo_moneda, 'Activa', v_plan, v_hoy, v_fecha_vencimiento, v_dias_gracia
        ) returning * into c;

        insert into public.suscripciones (
            clinica_id, plan, estado, precio_mensual, moneda,
            fecha_inicio, fecha_vencimiento, dias_gracia, notas
        ) values (
            c.id, v_plan, 'Activa', v_precio_mensual, v_moneda_suscripcion,
            v_hoy, v_fecha_vencimiento, v_dias_gracia, 'Suscripción creada desde panel SUPER_ADMIN.'
        ) returning * into s;

        insert into public.usuarios_perfiles (
            auth_user_id, clinica_id, nombre, usuario, correo, rol, estado
        ) values (
            v_auth_uid, c.id, v_admin_nombre, v_admin_usuario, v_admin_correo, 'ADMIN', 'Activo'
        ) returning * into perfil_admin;

        insert into public.configuraciones_clinicas (
            clinica_id, nombre_clinica, telefono, whatsapp, correo, direccion, ruc,
            moneda, simbolo_moneda, comision_pos, mensaje_recibo, creado_por
        ) values (
            c.id, v_nombre_clinica,
            coalesce(nullif(v_telefono, ''), '0000-0000'),
            coalesce(nullif(v_whatsapp, ''), '0000-0000'),
            coalesce(nullif(v_correo_clinica, ''), v_admin_correo),
            coalesce(nullif(v_direccion, ''), 'Dirección pendiente'),
            v_ruc, v_moneda_clinica, v_simbolo_moneda, 4, 'Gracias por su preferencia.', perfil_admin.id
        ) on conflict (clinica_id) do nothing;

        insert into public.pos_clinica (
            clinica_id, codigo, nombre, banco, comision, activo, creado_por
        ) values (
            c.id, 'POS-PRINCIPAL', 'POS Principal', 'Banco principal', 4, true, perfil_admin.id
        );

        if v_cargar_plantilla then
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
            get diagnostics v_servicios_creados = row_count;
        end if;

        v_resultado := jsonb_build_object(
            'ok', true,
            'mensaje', 'Clínica, suscripción, configuración inicial y usuario ADMIN creados correctamente.',
            'clinica', to_jsonb(c),
            'suscripcion', to_jsonb(s),
            'perfilAdmin', to_jsonb(perfil_admin),
            'serviciosIniciales', v_servicios_creados
        );

        insert into public.auditoria (
            clinica_id, usuario_id, usuario_perfil_id, usuario_nombre, rol_usuario,
            modulo, accion, detalle, registro_id, referencia, referencia_id,
            datos_nuevos, nivel
        ) values (
            c.id, p.id, p.id, p.nombre, p.rol::text,
            'SUPER_ADMIN', 'Clínica creada',
            'Se creó la clínica ' || c.nombre || ' con usuario ADMIN ' || v_admin_correo || '.',
            c.id::text, c.id::text, c.id::text,
            v_resultado, 'Éxito'
        );

        insert into clinica_privada.solicitudes_operacion (clinica_id, solicitud_id, perfil_id, operacion, datos, resultado)
        values (c.id, solicitud, p.id, v_operacion_clave, datos, v_resultado);

        return v_resultado;
    end if;

    v_objetivo := nullif(btrim(coalesce(datos->>'clinicaId', '')), '')::uuid;
    if v_objetivo is null then
        raise exception 'No se recibió la clínica.' using errcode='22023';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('operacion-clinica:' || v_objetivo, 0));

    select * into c_antes from public.clinicas where id = v_objetivo for update;
    if not found then
        raise exception 'No se encontró la clínica.' using errcode='PT404';
    end if;

    if accion = 'editar' then
        v_nombre_clinica := btrim(coalesce(datos->>'nombreClinica', ''));
        v_telefono := btrim(coalesce(datos->>'telefono', ''));
        v_whatsapp := btrim(coalesce(datos->>'whatsapp', ''));
        v_correo_clinica := lower(btrim(coalesce(datos->>'correoClinica', '')));
        v_direccion := btrim(coalesce(datos->>'direccion', ''));
        v_ruc := btrim(coalesce(datos->>'ruc', ''));
        v_plan := coalesce(nullif(btrim(coalesce(datos->>'plan', '')), ''), 'Profesional');
        v_precio_mensual := coalesce(nullif(datos->>'precioMensual', '')::numeric, 0);
        v_moneda_suscripcion := upper(coalesce(nullif(btrim(coalesce(datos->>'monedaSuscripcion', '')), ''), 'USD'));
        v_fecha_vencimiento := nullif(btrim(coalesce(datos->>'fechaVencimiento', '')), '')::date;
        v_dias_gracia := greatest(0, coalesce(nullif(datos->>'diasGracia', '')::integer, 7));

        if v_nombre_clinica = '' or v_fecha_vencimiento is null or v_precio_mensual < 0 then
            raise exception 'Verificá nombre, fecha de vencimiento y precio mensual.' using errcode='22023';
        end if;

        update public.clinicas
        set nombre = v_nombre_clinica,
            telefono = v_telefono,
            whatsapp = v_whatsapp,
            correo = v_correo_clinica,
            direccion = v_direccion,
            ruc = v_ruc,
            plan = v_plan,
            fecha_vencimiento = v_fecha_vencimiento,
            dias_gracia = v_dias_gracia
        where id = v_objetivo
        returning * into c;

        select * into s from public.suscripciones where clinica_id = v_objetivo order by creada_en desc, id desc limit 1 for update;
        if found then
            update public.suscripciones
            set plan = v_plan,
                precio_mensual = v_precio_mensual,
                moneda = v_moneda_suscripcion,
                fecha_vencimiento = v_fecha_vencimiento,
                dias_gracia = v_dias_gracia,
                notas = 'Suscripción actualizada desde panel SUPER_ADMIN.'
            where id = s.id
            returning * into s;
        else
            insert into public.suscripciones (
                clinica_id, plan, estado, precio_mensual, moneda, fecha_inicio, fecha_vencimiento, dias_gracia, notas
            ) values (
                v_objetivo, v_plan, c.estado::text::public.estado_suscripcion, v_precio_mensual, v_moneda_suscripcion, v_hoy, v_fecha_vencimiento, v_dias_gracia,
                'Suscripción creada automáticamente al editar clínica.'
            ) returning * into s;
        end if;

        update public.configuraciones_clinicas
        set nombre_clinica = v_nombre_clinica,
            telefono = case when v_telefono <> '' then v_telefono else configuraciones_clinicas.telefono end,
            whatsapp = case when v_whatsapp <> '' then v_whatsapp else configuraciones_clinicas.whatsapp end,
            correo = case when v_correo_clinica <> '' then v_correo_clinica else configuraciones_clinicas.correo end,
            direccion = case when v_direccion <> '' then v_direccion else configuraciones_clinicas.direccion end,
            ruc = case when v_ruc <> '' then v_ruc else configuraciones_clinicas.ruc end
        where clinica_id = v_objetivo;

        v_resultado := jsonb_build_object(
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
            v_objetivo, p.id, p.id, p.nombre, p.rol::text,
            'SUPER_ADMIN', 'Clínica editada',
            'Se editaron los datos y la suscripción de la clínica ' || c.nombre || '.',
            v_objetivo::text, v_objetivo::text, v_objetivo::text,
            to_jsonb(c_antes), v_resultado, 'Info'
        );

        insert into clinica_privada.solicitudes_operacion (clinica_id, solicitud_id, perfil_id, operacion, datos, resultado)
        values (v_objetivo, solicitud, p.id, v_operacion_clave, datos, v_resultado);

        return v_resultado;
    end if;

    if accion = 'cambiar_estado' then
        v_motivo := btrim(coalesce(datos->>'motivo', ''));
        begin
            v_nuevo_estado := (datos->>'estado')::public.estado_clinica;
        exception when invalid_text_representation then
            raise exception 'Estado de clínica no válido.' using errcode='22023';
        end;

        update public.clinicas
        set estado = v_nuevo_estado,
            notas = coalesce(nullif(v_motivo, ''), nullif(c_antes.notas, ''), 'Estado actualizado a ' || v_nuevo_estado::text || ' desde SUPER_ADMIN.')
        where id = v_objetivo
        returning * into c;

        with actualizadas as (
            update public.suscripciones
            set estado = v_nuevo_estado::text::public.estado_suscripcion,
                notas = coalesce(nullif(v_motivo, ''), 'Estado actualizado a ' || v_nuevo_estado::text || ' desde SUPER_ADMIN.')
            where clinica_id = v_objetivo
            returning *
        )
        select coalesce(jsonb_agg(to_jsonb(actualizadas)), '[]'::jsonb) into v_susc_lista from actualizadas;

        v_resultado := jsonb_build_object(
            'ok', true,
            'mensaje', 'Estado actualizado a ' || v_nuevo_estado::text || '.',
            'clinica', to_jsonb(c),
            'suscripciones', v_susc_lista
        );

        insert into public.auditoria (
            clinica_id, usuario_id, usuario_perfil_id, usuario_nombre, rol_usuario,
            modulo, accion, detalle, registro_id, referencia, referencia_id,
            datos_anteriores, datos_nuevos, nivel
        ) values (
            v_objetivo, p.id, p.id, p.nombre, p.rol::text,
            'SUPER_ADMIN', 'Clínica ' || lower(v_nuevo_estado::text),
            'La clínica ' || c.nombre || ' cambió de estado ' || c_antes.estado::text || ' a ' || v_nuevo_estado::text || '. ' || v_motivo,
            v_objetivo::text, v_objetivo::text, v_objetivo::text,
            to_jsonb(c_antes), v_resultado,
            case when v_nuevo_estado = 'Activa' then 'Éxito'::public.nivel_auditoria else 'Advertencia'::public.nivel_auditoria end
        );

        insert into clinica_privada.solicitudes_operacion (clinica_id, solicitud_id, perfil_id, operacion, datos, resultado)
        values (v_objetivo, solicitud, p.id, v_operacion_clave, datos, v_resultado);

        return v_resultado;
    end if;

    v_motivo := coalesce(nullif(btrim(coalesce(datos->>'motivo', '')), ''), 'Clínica cancelada desde SUPER_ADMIN.');

    update public.clinicas
    set estado = 'Cancelada',
        notas = v_motivo
    where id = v_objetivo
    returning * into c;

    with susc as (
        update public.suscripciones
        set estado = 'Cancelada',
            notas = v_motivo
        where clinica_id = v_objetivo
        returning *
    )
    select coalesce(jsonb_agg(to_jsonb(susc)), '[]'::jsonb) into v_susc_lista from susc;

    with usrs as (
        update public.usuarios_perfiles
        set estado = 'Inactivo'
        where clinica_id = v_objetivo and rol <> 'SUPER_ADMIN'
        returning id, nombre, correo, rol, estado
    )
    select coalesce(jsonb_agg(to_jsonb(usrs)), '[]'::jsonb) into v_usuarios_desactivados from usrs;

    v_resultado := jsonb_build_object(
        'ok', true,
        'mensaje', 'La clínica fue cancelada y sus usuarios fueron desactivados correctamente.',
        'clinica', to_jsonb(c),
        'suscripciones', v_susc_lista,
        'usuarios', v_usuarios_desactivados
    );

    insert into public.auditoria (
        clinica_id, usuario_id, usuario_perfil_id, usuario_nombre, rol_usuario,
        modulo, accion, detalle, registro_id, referencia, referencia_id,
        datos_anteriores, datos_nuevos, nivel
    ) values (
        v_objetivo, p.id, p.id, p.nombre, p.rol::text,
        'SUPER_ADMIN', 'Clínica eliminada/cancelada',
        'La clínica ' || c_antes.nombre || ' fue cancelada desde SUPER_ADMIN. ' || v_motivo,
        v_objetivo::text, v_objetivo::text, v_objetivo::text,
        to_jsonb(c_antes), v_resultado, 'Crítico'
    );

    insert into clinica_privada.solicitudes_operacion (clinica_id, solicitud_id, perfil_id, operacion, datos, resultado)
    values (v_objetivo, solicitud, p.id, v_operacion_clave, datos, v_resultado);

    return v_resultado;
end; $$;
