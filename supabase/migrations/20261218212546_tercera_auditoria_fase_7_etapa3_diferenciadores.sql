-- Etapa 3: Laboratorio dental, sillones/consultorios y bloqueos de horario,
-- periodontograma, consumo automático de insumos por servicio y límites por plan SaaS.

-- ============================================================================
-- 0. Utilidad común de timestamp actualizado_en
-- ============================================================================
create or replace function clinica_privada.etapa3_touch_actualizado_en()
returns trigger language plpgsql set search_path='' as $$
begin
    new.actualizado_en := now();
    return new;
end; $$;
revoke all on function clinica_privada.etapa3_touch_actualizado_en() from public, anon, authenticated, service_role;

-- ============================================================================
-- 1. Sillones / consultorios y bloqueos de horario en agenda
-- ============================================================================
create table if not exists public.sillones_clinica (
    id uuid primary key default gen_random_uuid(),
    clinica_id uuid not null references public.clinicas(id) on delete cascade,
    nombre text not null check (btrim(nombre) <> ''),
    ubicacion text not null default '',
    color text not null default '#0d9488',
    estado public.estado_registro_clinico not null default 'Activo',
    creado_por uuid,
    creado_en timestamptz not null default now(),
    actualizado_en timestamptz not null default now()
);

create unique index if not exists etapa3_sillones_clinica_nombre_unico
    on public.sillones_clinica (clinica_id, lower(btrim(nombre)));
create index if not exists etapa3_sillones_clinica_estado
    on public.sillones_clinica (clinica_id, estado);

create trigger trg_sillones_clinica_actualizado_en
    before update on public.sillones_clinica
    for each row execute function clinica_privada.etapa3_touch_actualizado_en();

alter table public.sillones_clinica enable row level security;
revoke all on table public.sillones_clinica from public, anon;
revoke truncate on table public.sillones_clinica from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.sillones_clinica to authenticated;

create policy etapa3_licencia on public.sillones_clinica
    as restrictive for all to authenticated
    using ((select clinica_privada.acceso_permitido()))
    with check ((select clinica_privada.acceso_permitido()));

create policy etapa3_select on public.sillones_clinica
    for select to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR', 'RECEPCION')
        )
    );

create policy etapa3_insert on public.sillones_clinica
    for insert to authenticated
    with check (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text = 'ADMIN'
        )
    );

create policy etapa3_update on public.sillones_clinica
    for update to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text = 'ADMIN'
        )
    )
    with check (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text = 'ADMIN'
        )
    );

create policy etapa3_delete on public.sillones_clinica
    for delete to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text = 'ADMIN'
        )
    );

-- Bloqueos de horario
create table if not exists public.bloqueos_agenda (
    id uuid primary key default gen_random_uuid(),
    clinica_id uuid not null references public.clinicas(id) on delete cascade,
    doctor_id uuid references public.doctores(id) on delete set null,
    sillon_id uuid references public.sillones_clinica(id) on delete set null,
    fecha date not null,
    hora_inicio time without time zone not null,
    hora_fin time without time zone not null,
    motivo text not null default '',
    estado text not null default 'Activo' check (estado in ('Activo', 'Cancelado')),
    creado_por uuid,
    creado_en timestamptz not null default now(),
    actualizado_en timestamptz not null default now(),
    check (hora_fin > hora_inicio)
);

create index if not exists etapa3_bloqueos_clinica_fecha
    on public.bloqueos_agenda (clinica_id, fecha) where estado = 'Activo';

create function clinica_privada.etapa3_validar_bloqueo_clinica()
returns trigger language plpgsql set search_path='' as $$
begin
    if new.doctor_id is not null and not exists (
        select 1 from public.doctores d where d.id = new.doctor_id and d.clinica_id = new.clinica_id
    ) then
        raise exception 'El doctor seleccionado no pertenece a esta clínica.' using errcode='42501';
    end if;
    if new.sillon_id is not null and not exists (
        select 1 from public.sillones_clinica s where s.id = new.sillon_id and s.clinica_id = new.clinica_id
    ) then
        raise exception 'El sillón seleccionado no pertenece a esta clínica.' using errcode='42501';
    end if;
    return new;
end; $$;
revoke all on function clinica_privada.etapa3_validar_bloqueo_clinica() from public, anon, authenticated, service_role;

create trigger trg_bloqueos_agenda_validar
    before insert or update on public.bloqueos_agenda
    for each row execute function clinica_privada.etapa3_validar_bloqueo_clinica();

create trigger trg_bloqueos_agenda_actualizado_en
    before update on public.bloqueos_agenda
    for each row execute function clinica_privada.etapa3_touch_actualizado_en();

alter table public.bloqueos_agenda enable row level security;
revoke all on table public.bloqueos_agenda from public, anon;
revoke truncate on table public.bloqueos_agenda from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.bloqueos_agenda to authenticated;

create policy etapa3_licencia on public.bloqueos_agenda
    as restrictive for all to authenticated
    using ((select clinica_privada.acceso_permitido()))
    with check ((select clinica_privada.acceso_permitido()));

create policy etapa3_select on public.bloqueos_agenda
    for select to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR', 'RECEPCION')
        )
    );

create policy etapa3_insert on public.bloqueos_agenda
    for insert to authenticated
    with check (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR', 'RECEPCION')
        )
    );

create policy etapa3_update on public.bloqueos_agenda
    for update to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR', 'RECEPCION')
        )
    )
    with check (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR', 'RECEPCION')
        )
    );

create policy etapa3_delete on public.bloqueos_agenda
    for delete to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR', 'RECEPCION')
        )
    );

-- Columnas nuevas en citas: sillón asignado y marca de insumos descontados
alter table public.citas
    add column if not exists sillon_id uuid references public.sillones_clinica(id) on delete set null,
    add column if not exists insumos_descontados_en timestamptz;

create index if not exists etapa3_citas_clinica_sillon_fecha
    on public.citas (clinica_id, sillon_id, fecha)
    where sillon_id is not null;

-- Actualizar validación de horario en citas para contemplar sillones y bloqueos
create or replace function clinica_privada.fase4_validar_horario() returns trigger
language plpgsql security definer set search_path='' as $$
declare
    v_rango tsrange;
    v_motivo_bloqueo text;
begin
    perform pg_advisory_xact_lock(hashtextextended('operacion-clinica:'||new.clinica_id,0));
    if new.duracion_minutos not between 1 and 1440 or new.costo<0 or new.costo::text in ('NaN','Infinity','-Infinity')
       or new.fecha+new.hora+new.duracion_minutos*interval '1 minute'>new.fecha+interval '1 day' then
        raise exception 'Duración, costo u horario inválido. La cita debe terminar dentro del día.' using errcode='22023';
    end if;
    if tg_op='UPDATE' then
        if (new.clinica_id,new.fecha,new.hora,new.duracion_minutos,new.doctor_id,new.doctor_nombre,new.paciente_id,new.paciente_nombre,new.estado,new.sillon_id)
           is not distinct from (old.clinica_id,old.fecha,old.hora,old.duracion_minutos,old.doctor_id,old.doctor_nombre,old.paciente_id,old.paciente_nombre,old.estado,old.sillon_id) then return new; end if;
    end if;
    if new.estado::text in ('Cancelada','No asistió') then return new; end if;

    v_rango := tsrange(new.fecha+new.hora,new.fecha+new.hora+new.duracion_minutos*interval '1 minute','[)');

    if exists(select 1 from public.citas c where c.clinica_id=new.clinica_id and c.id<>new.id
       and c.estado::text not in ('Cancelada','No asistió')
       and tsrange(c.fecha+c.hora,c.fecha+c.hora+c.duracion_minutos*interval '1 minute','[)') && v_rango
       and ((c.doctor_id=new.doctor_id or ((c.doctor_id is null or new.doctor_id is null) and btrim(new.doctor_nombre)<>'' and lower(btrim(c.doctor_nombre))=lower(btrim(new.doctor_nombre))))
         or (c.paciente_id=new.paciente_id or ((c.paciente_id is null or new.paciente_id is null) and btrim(new.paciente_nombre)<>'' and lower(btrim(c.paciente_nombre))=lower(btrim(new.paciente_nombre)))))) then
        raise exception 'El doctor o el paciente ya tiene una cita en ese horario. Actualizá la agenda.' using errcode='PT409';
    end if;

    if new.sillon_id is not null and exists(
        select 1 from public.citas c
        where c.clinica_id = new.clinica_id
          and c.id <> new.id
          and c.sillon_id = new.sillon_id
          and c.estado::text not in ('Cancelada', 'No asistió')
          and tsrange(c.fecha+c.hora, c.fecha+c.hora+c.duracion_minutos*interval '1 minute', '[)') && v_rango
    ) then
        raise exception 'El sillón o consultorio ya está ocupado en ese horario.' using errcode='PT409';
    end if;

    select b.motivo into v_motivo_bloqueo
    from public.bloqueos_agenda b
    where b.clinica_id = new.clinica_id
      and b.estado = 'Activo'
      and b.fecha = new.fecha
      and tsrange(b.fecha + b.hora_inicio, b.fecha + b.hora_fin, '[)') && v_rango
      and (
          (b.doctor_id is null and b.sillon_id is null)
          or (b.doctor_id is not null and new.doctor_id is not null and b.doctor_id = new.doctor_id)
          or (b.sillon_id is not null and new.sillon_id is not null and b.sillon_id = new.sillon_id)
      )
    limit 1;

    if found then
        raise exception 'Horario bloqueado en agenda: %.', coalesce(nullif(btrim(v_motivo_bloqueo), ''), 'Bloqueo administrativo') using errcode='PT409';
    end if;

    return new;
end; $$;

-- Actualizar fase4_ejecutar para validar y persistir sillon_id en cita.crear y cita.actualizar
create or replace function clinica_privada.fase4_ejecutar(operacion text,datos jsonb,solicitud uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
<<fase4>>
declare p public.usuarios_perfiles%rowtype; anterior public.citas%rowtype; c public.citas%rowtype;
    previo clinica_privada.solicitudes_operacion%rowtype; paciente public.pacientes%rowtype;
    doctor public.doctores%rowtype; servicio public.servicios%rowtype; sillon public.sillones_clinica%rowtype;
    cambios jsonb; resultado jsonb := '[]'; primera uuid; recurrencia text; cantidad integer; i integer; inicial date;
begin
    if operacion is null or operacion not in ('cita.crear','cita.actualizar') then
        return clinica_privada.fase2_ejecutar(operacion,datos,solicitud);
    end if;
    if auth.uid() is null or solicitud is null or jsonb_typeof(datos) is distinct from 'object' then raise exception 'Solicitud inválida.' using errcode='42501'; end if;
    select * into p from public.usuarios_perfiles where auth_user_id=auth.uid() and estado='Activo';
    if not found or p.clinica_id is null or p.rol::text not in ('ADMIN','DOCTOR','RECEPCION') or not clinica_privada.acceso_permitido() then
        raise exception 'No tenés permiso para modificar la agenda.' using errcode='42501';
    end if;
    perform pg_advisory_xact_lock(hashtextextended('operacion-clinica:'||p.clinica_id,0));
    select * into previo from clinica_privada.solicitudes_operacion where clinica_id=p.clinica_id and solicitud_id=solicitud;
    if found then
        if previo.perfil_id<>p.id or previo.operacion<>operacion or previo.datos<>datos then raise exception 'Solicitud ya utilizada con otros datos.' using errcode='22023'; end if;
        return previo.resultado;
    end if;
    if operacion='cita.actualizar' then
        select * into anterior from public.citas where id=(datos->>'id')::uuid and clinica_id=p.clinica_id for update;
        if not found then raise exception 'La cita no existe o no tenés permiso para modificarla.' using errcode='42501'; end if;
        if exists(select 1 from public.ventas where cita_id=anterior.id and estado<>'Anulada') then
            raise exception 'La cita tiene un cobro activo. Anulá el cobro antes de modificarla.' using errcode='PT409';
        end if;
        if nullif(datos->>'version_esperada','') is not null and (datos->>'version_esperada')::timestamptz<>anterior.actualizado_en then
            raise exception 'La cita cambió. Actualizá la agenda antes de guardar.' using errcode='PT409';
        end if;
        cambios := to_jsonb(anterior) || (datos-'id'-'version_esperada'-'cantidad_repeticiones'-'insumos_descontados_en');
    else
        cambios := jsonb_build_object('duracion_minutos',30,'costo',0,'estado','Programada','recurrencia','No repetir','observaciones','') || (datos-'insumos_descontados_en');
    end if;
    c := jsonb_populate_record(null::public.citas,cambios);
    if c.fecha is null or c.hora is null or c.duracion_minutos is null or c.costo is null
       or c.estado is null or c.estado::text='Cobrada' then raise exception 'Fecha, hora, duración, costo o estado inválido. Caja registra el estado Cobrada.' using errcode='22023'; end if;
    if operacion='cita.crear' and (c.paciente_id is null or c.doctor_id is null or c.servicio_id is null) then
        raise exception 'Seleccioná paciente, doctor y servicio.' using errcode='22023';
    end if;
    if c.paciente_id is not null then
        select * into paciente from public.pacientes where id=c.paciente_id and clinica_id=p.clinica_id;
        if not found then raise exception 'Paciente ajeno o inexistente.' using errcode='42501'; end if;
        c.paciente_nombre := paciente.nombre;
    end if;
    if c.doctor_id is not null then
        select * into doctor from public.doctores where id=c.doctor_id and clinica_id=p.clinica_id;
        if not found then raise exception 'Doctor ajeno o inexistente.' using errcode='42501'; end if;
        c.doctor_nombre := doctor.nombre;
    end if;
    if c.servicio_id is not null then
        select * into servicio from public.servicios where id=c.servicio_id and clinica_id=p.clinica_id;
        if not found then raise exception 'Servicio ajeno o inexistente.' using errcode='42501'; end if;
        c.servicio_nombre := servicio.nombre;
    end if;
    if c.sillon_id is not null then
        select * into sillon from public.sillones_clinica where id=c.sillon_id and clinica_id=p.clinica_id;
        if not found then raise exception 'Sillón ajeno o inexistente.' using errcode='42501'; end if;
        if operacion='cita.crear' and sillon.estado::text<>'Activo' then
            raise exception 'Elegí un sillón o consultorio activo.' using errcode='22023';
        end if;
    end if;
    if operacion='cita.crear' and (paciente.estado::text<>'Activo' or doctor.estado::text<>'Activo' or servicio.estado::text<>'Activo') then
        raise exception 'Elegí paciente, doctor y servicio activos.' using errcode='22023';
    end if;
    recurrencia := coalesce(c.recurrencia,'No repetir');
    if recurrencia not in ('No repetir','Semanal','Quincenal','Mensual') then raise exception 'Recurrencia inválida.' using errcode='22023'; end if;
    if operacion='cita.crear' then
        cantidad := case when recurrencia='No repetir' then 1 else coalesce((datos->>'cantidad_repeticiones')::integer,12) end;
        if cantidad not between 1 and 60 then raise exception 'Indicá entre 1 y 60 citas.' using errcode='22023'; end if;
        inicial := c.fecha;
        for i in 0..cantidad-1 loop
            c.id := gen_random_uuid();
            c.fecha := case recurrencia when 'Mensual' then (inicial+make_interval(months=>i))::date when 'Semanal' then inicial+7*i when 'Quincenal' then inicial+14*i else inicial end;
            insert into public.citas(id,clinica_id,paciente_id,doctor_id,servicio_id,sillon_id,paciente_nombre,doctor_nombre,servicio_nombre,
                fecha,hora,duracion_minutos,costo,estado,observaciones,recurrencia,cita_origen_id,tratamiento_id,presupuesto_id,confirmacion_token,creado_por)
            values(c.id,p.clinica_id,c.paciente_id,c.doctor_id,c.servicio_id,c.sillon_id,c.paciente_nombre,c.doctor_nombre,c.servicio_nombre,
                c.fecha,c.hora,c.duracion_minutos,c.costo,c.estado,c.observaciones,recurrencia,primera,c.tratamiento_id,c.presupuesto_id,replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),p.id)
            returning * into c;
            primera := coalesce(primera,c.id);
            resultado := resultado || jsonb_build_array(to_jsonb(c));
        end loop;
    else
        update public.citas set paciente_id=c.paciente_id,doctor_id=c.doctor_id,servicio_id=c.servicio_id,sillon_id=c.sillon_id,
            paciente_nombre=c.paciente_nombre,doctor_nombre=c.doctor_nombre,servicio_nombre=c.servicio_nombre,
            fecha=c.fecha,hora=c.hora,duracion_minutos=c.duracion_minutos,costo=c.costo,estado=c.estado,
            observaciones=c.observaciones,recurrencia=fase4.recurrencia,tratamiento_id=c.tratamiento_id,presupuesto_id=c.presupuesto_id,
            confirmada_en=case when c.estado::text='Confirmada' then coalesce(anterior.confirmada_en,statement_timestamp()) else anterior.confirmada_en end
        where id=anterior.id and clinica_id=p.clinica_id returning to_jsonb(citas.*) into resultado;
        if not found then raise exception 'No se modificó ninguna cita.' using errcode='42501'; end if;
    end if;
    insert into clinica_privada.solicitudes_operacion(clinica_id,solicitud_id,perfil_id,operacion,datos,resultado)
        values(p.clinica_id,solicitud,p.id,operacion,datos,resultado);
    return resultado;
end; $$;

-- ============================================================================
-- 2. Control de laboratorio dental / prótesis
-- ============================================================================
create table if not exists public.ordenes_laboratorio (
    id uuid primary key default gen_random_uuid(),
    clinica_id uuid not null references public.clinicas(id) on delete cascade,
    paciente_id uuid references public.pacientes(id) on delete set null,
    paciente_nombre text not null default '',
    doctor_id uuid references public.doctores(id) on delete set null,
    doctor_nombre text not null default '',
    tratamiento_id uuid references public.tratamientos(id) on delete set null,
    laboratorio_nombre text not null check (btrim(laboratorio_nombre) <> ''),
    tipo_trabajo text not null default 'Corona' check (
        tipo_trabajo in ('Corona', 'Puente', 'Prótesis total', 'Prótesis parcial', 'Férula', 'Retenedor', 'Carilla', 'Implante', 'Otro')
    ),
    pieza_dental text not null default '',
    color_tono text not null default '',
    fecha_envio date not null default public.fecha_clinica_actual(),
    fecha_entrega_estimada date,
    fecha_entrega_real date,
    costo numeric(12,2) not null default 0 check (costo >= 0),
    estado text not null default 'Pendiente' check (
        estado in ('Pendiente', 'Enviado', 'En laboratorio', 'Recibido', 'Entregado', 'Anulado')
    ),
    observaciones text not null default '',
    creado_por uuid,
    creado_en timestamptz not null default now(),
    actualizado_en timestamptz not null default now()
);

create index if not exists etapa3_ordenes_lab_clinica_estado
    on public.ordenes_laboratorio (clinica_id, estado, fecha_envio desc);
create index if not exists etapa3_ordenes_lab_clinica_paciente
    on public.ordenes_laboratorio (clinica_id, paciente_id) where paciente_id is not null;

create function clinica_privada.etapa3_validar_orden_lab()
returns trigger language plpgsql set search_path='' as $$
begin
    if new.paciente_id is not null and not exists (
        select 1 from public.pacientes p where p.id = new.paciente_id and p.clinica_id = new.clinica_id
    ) then
        raise exception 'El paciente de la orden no pertenece a esta clínica.' using errcode='42501';
    end if;
    if new.doctor_id is not null and not exists (
        select 1 from public.doctores d where d.id = new.doctor_id and d.clinica_id = new.clinica_id
    ) then
        raise exception 'El doctor de la orden no pertenece a esta clínica.' using errcode='42501';
    end if;
    if new.tratamiento_id is not null and not exists (
        select 1 from public.tratamientos t where t.id = new.tratamiento_id and t.clinica_id = new.clinica_id
    ) then
        raise exception 'El tratamiento vinculado no pertenece a esta clínica.' using errcode='42501';
    end if;
    return new;
end; $$;
revoke all on function clinica_privada.etapa3_validar_orden_lab() from public, anon, authenticated, service_role;

create trigger trg_ordenes_laboratorio_validar
    before insert or update on public.ordenes_laboratorio
    for each row execute function clinica_privada.etapa3_validar_orden_lab();

create trigger trg_ordenes_laboratorio_actualizado_en
    before update on public.ordenes_laboratorio
    for each row execute function clinica_privada.etapa3_touch_actualizado_en();

alter table public.ordenes_laboratorio enable row level security;
revoke all on table public.ordenes_laboratorio from public, anon;
revoke truncate on table public.ordenes_laboratorio from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.ordenes_laboratorio to authenticated;

create policy etapa3_licencia on public.ordenes_laboratorio
    as restrictive for all to authenticated
    using ((select clinica_privada.acceso_permitido()))
    with check ((select clinica_privada.acceso_permitido()));

create policy etapa3_select on public.ordenes_laboratorio
    for select to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR', 'RECEPCION')
        )
    );

create policy etapa3_insert on public.ordenes_laboratorio
    for insert to authenticated
    with check (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR', 'RECEPCION')
        )
    );

create policy etapa3_update on public.ordenes_laboratorio
    for update to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR', 'RECEPCION')
        )
    )
    with check (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR', 'RECEPCION')
        )
    );

create policy etapa3_delete on public.ordenes_laboratorio
    for delete to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text = 'ADMIN'
        )
    );

-- ============================================================================
-- 3. Periodontograma por paciente
-- ============================================================================
create table if not exists public.periodontogramas (
    id uuid primary key default gen_random_uuid(),
    clinica_id uuid not null references public.clinicas(id) on delete cascade,
    paciente_id uuid not null references public.pacientes(id) on delete cascade,
    fecha date not null default public.fecha_clinica_actual(),
    doctor_nombre text not null default '',
    resumen jsonb not null default '{}'::jsonb,
    piezas jsonb not null default '{}'::jsonb,
    observaciones text not null default '',
    creado_por uuid,
    creado_en timestamptz not null default now(),
    actualizado_en timestamptz not null default now()
);

create index if not exists etapa3_periodontogramas_clinica_paciente
    on public.periodontogramas (clinica_id, paciente_id, fecha desc, creado_en desc);

create function clinica_privada.etapa3_validar_periodontograma()
returns trigger language plpgsql set search_path='' as $$
begin
    if not exists (
        select 1 from public.pacientes p where p.id = new.paciente_id and p.clinica_id = new.clinica_id
    ) then
        raise exception 'El paciente del periodontograma no pertenece a esta clínica.' using errcode='42501';
    end if;
    return new;
end; $$;
revoke all on function clinica_privada.etapa3_validar_periodontograma() from public, anon, authenticated, service_role;

create trigger trg_periodontogramas_validar
    before insert or update on public.periodontogramas
    for each row execute function clinica_privada.etapa3_validar_periodontograma();

create trigger trg_periodontogramas_actualizado_en
    before update on public.periodontogramas
    for each row execute function clinica_privada.etapa3_touch_actualizado_en();

alter table public.periodontogramas enable row level security;
revoke all on table public.periodontogramas from public, anon;
revoke truncate on table public.periodontogramas from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.periodontogramas to authenticated;

create policy etapa3_licencia on public.periodontogramas
    as restrictive for all to authenticated
    using ((select clinica_privada.acceso_permitido()))
    with check ((select clinica_privada.acceso_permitido()));

create policy etapa3_select on public.periodontogramas
    for select to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR', 'RECEPCION')
        )
    );

create policy etapa3_insert on public.periodontogramas
    for insert to authenticated
    with check (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR')
        )
    );

create policy etapa3_update on public.periodontogramas
    for update to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR')
        )
    )
    with check (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR')
        )
    );

create policy etapa3_delete on public.periodontogramas
    for delete to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text = 'ADMIN'
        )
    );

-- ============================================================================
-- 4. Consumo automático de insumos por servicio al atender cita
-- ============================================================================
create table if not exists public.servicio_insumos (
    id uuid primary key default gen_random_uuid(),
    clinica_id uuid not null references public.clinicas(id) on delete cascade,
    servicio_id uuid not null references public.servicios(id) on delete cascade,
    producto_id uuid not null references public.productos_inventario(id) on delete cascade,
    cantidad numeric(12,2) not null check (cantidad > 0),
    creado_por uuid,
    creado_en timestamptz not null default now(),
    actualizado_en timestamptz not null default now(),
    unique (clinica_id, servicio_id, producto_id)
);

create index if not exists etapa3_servicio_insumos_clinica_servicio
    on public.servicio_insumos (clinica_id, servicio_id);

create function clinica_privada.etapa3_validar_servicio_insumo()
returns trigger language plpgsql set search_path='' as $$
begin
    if not exists (
        select 1 from public.servicios s where s.id = new.servicio_id and s.clinica_id = new.clinica_id
    ) then
        raise exception 'El servicio seleccionado no pertenece a esta clínica.' using errcode='42501';
    end if;
    if not exists (
        select 1 from public.productos_inventario pr where pr.id = new.producto_id and pr.clinica_id = new.clinica_id
    ) then
        raise exception 'El producto de inventario no pertenece a esta clínica.' using errcode='42501';
    end if;
    return new;
end; $$;
revoke all on function clinica_privada.etapa3_validar_servicio_insumo() from public, anon, authenticated, service_role;

create trigger trg_servicio_insumos_validar
    before insert or update on public.servicio_insumos
    for each row execute function clinica_privada.etapa3_validar_servicio_insumo();

create trigger trg_servicio_insumos_actualizado_en
    before update on public.servicio_insumos
    for each row execute function clinica_privada.etapa3_touch_actualizado_en();

alter table public.servicio_insumos enable row level security;
revoke all on table public.servicio_insumos from public, anon;
revoke truncate on table public.servicio_insumos from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.servicio_insumos to authenticated;

create policy etapa3_licencia on public.servicio_insumos
    as restrictive for all to authenticated
    using ((select clinica_privada.acceso_permitido()))
    with check ((select clinica_privada.acceso_permitido()));

create policy etapa3_select on public.servicio_insumos
    for select to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text in ('ADMIN', 'DOCTOR', 'RECEPCION')
        )
    );

create policy etapa3_insert on public.servicio_insumos
    for insert to authenticated
    with check (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text = 'ADMIN'
        )
    );

create policy etapa3_update on public.servicio_insumos
    for update to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text = 'ADMIN'
        )
    )
    with check (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text = 'ADMIN'
        )
    );

create policy etapa3_delete on public.servicio_insumos
    for delete to authenticated
    using (
        (select clinica_privada.es_super_admin()) or (
            clinica_id = (select clinica_privada.mi_clinica_id())
            and (select clinica_privada.mi_rol())::text = 'ADMIN'
        )
    );

-- Descuento automático de insumos al pasar una cita a estado 'Atendida'
create function clinica_privada.etapa3_descontar_insumos_cita()
returns trigger language plpgsql security definer set search_path='' as $$
declare
    rec record;
    v_stock_anterior numeric(12,2);
    v_stock_nuevo numeric(12,2);
    v_autor_id uuid;
    v_autor_nombre text := 'Sistema clínico';
    v_descontados integer := 0;
begin
    if new.estado::text <> 'Atendida' or new.insumos_descontados_en is not null or new.servicio_id is null then
        return new;
    end if;

    if not exists (
        select 1 from public.servicio_insumos si
        where si.clinica_id = new.clinica_id and si.servicio_id = new.servicio_id
    ) then
        return new;
    end if;

    if auth.uid() is not null then
        select u.id, coalesce(nullif(u.nombre, ''), 'Usuario clínico')
        into v_autor_id, v_autor_nombre
        from public.usuarios_perfiles u
        where u.auth_user_id = auth.uid()
        limit 1;
    end if;

    for rec in
        select si.producto_id, si.cantidad, pr.nombre as producto_nombre, pr.stock, pr.costo_compra
        from public.servicio_insumos si
        join public.productos_inventario pr on pr.id = si.producto_id and pr.clinica_id = si.clinica_id
        where si.clinica_id = new.clinica_id
          and si.servicio_id = new.servicio_id
        order by pr.id
        for update of pr
    loop
        if rec.stock < rec.cantidad then
            raise exception 'Stock insuficiente de % (disponible: %, requerido: %) para completar el servicio.',
                rec.producto_nombre, rec.stock, rec.cantidad using errcode='PT409';
        end if;

        v_stock_anterior := rec.stock;
        v_stock_nuevo := rec.stock - rec.cantidad;

        update public.productos_inventario
        set stock = v_stock_nuevo
        where id = rec.producto_id and clinica_id = new.clinica_id;

        insert into public.movimientos_inventario (
            clinica_id, producto_id, fecha, hora, producto_nombre, tipo,
            cantidad, stock_anterior, stock_nuevo, costo_unitario,
            motivo, usuario_nombre, referencia, creado_por
        ) values (
            new.clinica_id, rec.producto_id, public.fecha_clinica_actual(), public.hora_clinica_actual(),
            rec.producto_nombre, 'Uso clínico',
            rec.cantidad, v_stock_anterior, v_stock_nuevo, rec.costo_compra,
            'Consumo automático · ' || coalesce(nullif(new.servicio_nombre, ''), 'Servicio clínico'),
            v_autor_nombre,
            'CITA-' || left(new.id::text, 8),
            coalesce(v_autor_id, new.creado_por)
        );

        v_descontados := v_descontados + 1;
    end loop;

    if v_descontados > 0 then
        new.insumos_descontados_en := clock_timestamp();
    end if;

    return new;
end; $$;
revoke all on function clinica_privada.etapa3_descontar_insumos_cita() from public, anon, authenticated, service_role;

create trigger etapa3_consumo_insumos_cita
    before insert or update on public.citas
    for each row execute function clinica_privada.etapa3_descontar_insumos_cita();

-- ============================================================================
-- 5. Límites automáticos por plan SaaS (usuarios, doctores y almacenamiento)
-- ============================================================================
alter table public.clinicas
    add column if not exists limite_usuarios integer check (limite_usuarios is null or limite_usuarios > 0),
    add column if not exists limite_doctores integer check (limite_doctores is null or limite_doctores > 0),
    add column if not exists limite_storage_mb integer check (limite_storage_mb is null or limite_storage_mb > 0);

create or replace function clinica_privada.resolver_limites_plan(
    p_plan text,
    p_limite_usuarios integer default null,
    p_limite_doctores integer default null,
    p_limite_storage_mb integer default null
)
returns table (
    usuarios integer,
    doctores integer,
    storage_mb integer,
    personalizado boolean
) language plpgsql immutable set search_path='' as $$
declare
    v_plan text := lower(btrim(coalesce(p_plan, 'profesional')));
    v_def_usuarios integer := 15;
    v_def_doctores integer := 8;
    v_def_storage integer := 2048;
begin
    if v_plan in ('básico', 'basico', 'inicial', 'starter') then
        v_def_usuarios := 5;
        v_def_doctores := 3;
        v_def_storage := 500;
    elsif v_plan in ('premium', 'enterprise', 'empresarial', 'ilimitado') then
        v_def_usuarios := 50;
        v_def_doctores := 30;
        v_def_storage := 10240;
    end if;

    usuarios := coalesce(p_limite_usuarios, v_def_usuarios);
    doctores := coalesce(p_limite_doctores, v_def_doctores);
    storage_mb := coalesce(p_limite_storage_mb, v_def_storage);
    personalizado := (p_limite_usuarios is not null or p_limite_doctores is not null or p_limite_storage_mb is not null);
    return next;
end; $$;
revoke all on function clinica_privada.resolver_limites_plan(text, integer, integer, integer) from public, anon, authenticated, service_role;

-- Trigger de límite de usuarios activos por plan
create function clinica_privada.etapa3_validar_limite_usuarios()
returns trigger language plpgsql security definer set search_path='' as $$
declare
    v_clinica public.clinicas%rowtype;
    v_lim record;
    v_activos integer;
begin
    if new.clinica_id is null or new.rol::text = 'SUPER_ADMIN' or new.estado::text <> 'Activo' then
        return new;
    end if;
    if tg_op = 'UPDATE' and old.estado::text = 'Activo' and old.clinica_id = new.clinica_id and old.rol::text <> 'SUPER_ADMIN' then
        return new;
    end if;

    perform pg_advisory_xact_lock(hashtextextended('plan-limites-usuarios:' || new.clinica_id, 0));

    select * into v_clinica from public.clinicas where id = new.clinica_id;
    if not found then return new; end if;

    select * into v_lim from clinica_privada.resolver_limites_plan(
        v_clinica.plan, v_clinica.limite_usuarios, v_clinica.limite_doctores, v_clinica.limite_storage_mb
    );

    select count(*)::integer into v_activos
    from public.usuarios_perfiles u
    where u.clinica_id = new.clinica_id
      and u.rol::text <> 'SUPER_ADMIN'
      and u.estado::text = 'Activo'
      and u.id <> new.id;

    if v_activos >= v_lim.usuarios then
        raise exception 'Tu plan actual (%) permite máximo % usuarios activos. Actualizá tu plan para agregar más usuarios.',
            v_clinica.plan, v_lim.usuarios using errcode='PT409';
    end if;

    return new;
end; $$;
revoke all on function clinica_privada.etapa3_validar_limite_usuarios() from public, anon, authenticated, service_role;

create trigger etapa3_limite_usuarios_plan
    before insert or update of estado, clinica_id, rol on public.usuarios_perfiles
    for each row execute function clinica_privada.etapa3_validar_limite_usuarios();

-- Trigger de límite de doctores activos por plan
create function clinica_privada.etapa3_validar_limite_doctores()
returns trigger language plpgsql security definer set search_path='' as $$
declare
    v_clinica public.clinicas%rowtype;
    v_lim record;
    v_activos integer;
begin
    if new.clinica_id is null or new.estado::text <> 'Activo' then
        return new;
    end if;
    if tg_op = 'UPDATE' and old.estado::text = 'Activo' and old.clinica_id = new.clinica_id then
        return new;
    end if;

    perform pg_advisory_xact_lock(hashtextextended('plan-limites-doctores:' || new.clinica_id, 0));

    select * into v_clinica from public.clinicas where id = new.clinica_id;
    if not found then return new; end if;

    select * into v_lim from clinica_privada.resolver_limites_plan(
        v_clinica.plan, v_clinica.limite_usuarios, v_clinica.limite_doctores, v_clinica.limite_storage_mb
    );

    select count(*)::integer into v_activos
    from public.doctores d
    where d.clinica_id = new.clinica_id
      and d.estado::text = 'Activo'
      and d.id <> new.id;

    if v_activos >= v_lim.doctores then
        raise exception 'Tu plan actual (%) permite máximo % doctores activos. Actualizá tu plan para registrar más doctores.',
            v_clinica.plan, v_lim.doctores using errcode='PT409';
    end if;

    return new;
end; $$;
revoke all on function clinica_privada.etapa3_validar_limite_doctores() from public, anon, authenticated, service_role;

create trigger etapa3_limite_doctores_plan
    before insert or update of estado, clinica_id on public.doctores
    for each row execute function clinica_privada.etapa3_validar_limite_doctores();

-- Trigger de límite de almacenamiento en documentos clínicos por plan
create function clinica_privada.etapa3_validar_limite_storage()
returns trigger language plpgsql security definer set search_path='' as $$
declare
    v_clinica public.clinicas%rowtype;
    v_lim record;
    v_usado_bytes bigint;
    v_limite_bytes bigint;
begin
    if new.clinica_id is null or coalesce(new.estado_documento, 'Activo') = 'Eliminado' then
        return new;
    end if;

    perform pg_advisory_xact_lock(hashtextextended('plan-limites-storage:' || new.clinica_id, 0));

    select * into v_clinica from public.clinicas where id = new.clinica_id;
    if not found then return new; end if;

    select * into v_lim from clinica_privada.resolver_limites_plan(
        v_clinica.plan, v_clinica.limite_usuarios, v_clinica.limite_doctores, v_clinica.limite_storage_mb
    );

    select coalesce(sum(coalesce(d.tamano_bytes, 0)), 0)::bigint into v_usado_bytes
    from public.documentos_pacientes d
    where d.clinica_id = new.clinica_id
      and coalesce(d.estado_documento, 'Activo') <> 'Eliminado'
      and d.id <> new.id;

    v_limite_bytes := v_lim.storage_mb::bigint * 1048576;

    if v_usado_bytes + greatest(coalesce(new.tamano_bytes, 0), 0) > v_limite_bytes then
        raise exception 'Tu plan actual (%) alcanzó el límite de % MB en documentos clínicos. Actualizá tu plan para subir más archivos.',
            v_clinica.plan, v_lim.storage_mb using errcode='PT409';
    end if;

    return new;
end; $$;
revoke all on function clinica_privada.etapa3_validar_limite_storage() from public, anon, authenticated, service_role;

create trigger etapa3_limite_storage_plan
    before insert on public.documentos_pacientes
    for each row execute function clinica_privada.etapa3_validar_limite_storage();

-- RPC para consultar uso vs límites del plan
create function clinica_privada.obtener_uso_plan_clinica(p_clinica_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
    p public.usuarios_perfiles%rowtype;
    v_objetivo uuid;
    v_clinica public.clinicas%rowtype;
    v_lim record;
    v_usuarios integer;
    v_doctores integer;
    v_storage_bytes bigint;
    v_lista jsonb;
begin
    if auth.uid() is null then
        raise exception 'Sesión requerida.' using errcode='42501';
    end if;
    select * into p from public.usuarios_perfiles where auth_user_id = auth.uid() and estado = 'Activo';
    if not found then
        raise exception 'Perfil no encontrado o inactivo.' using errcode='42501';
    end if;

    if p.rol::text = 'SUPER_ADMIN' and p_clinica_id is null then
        select coalesce(jsonb_agg(
            jsonb_build_object(
                'clinicaId', c.id,
                'plan', c.plan,
                'limites', jsonb_build_object(
                    'usuarios', lim.usuarios,
                    'doctores', lim.doctores,
                    'storageMb', lim.storage_mb,
                    'personalizado', lim.personalizado
                ),
                'uso', jsonb_build_object(
                    'usuarios', (select count(*)::integer from public.usuarios_perfiles u where u.clinica_id = c.id and u.rol::text <> 'SUPER_ADMIN' and u.estado::text = 'Activo'),
                    'doctores', (select count(*)::integer from public.doctores d where d.clinica_id = c.id and d.estado::text = 'Activo'),
                    'storageBytes', (select coalesce(sum(coalesce(doc.tamano_bytes, 0)), 0)::bigint from public.documentos_pacientes doc where doc.clinica_id = c.id and coalesce(doc.estado_documento, 'Activo') <> 'Eliminado')
                )
            )
        ), '[]'::jsonb)
        into v_lista
        from public.clinicas c
        cross join lateral clinica_privada.resolver_limites_plan(c.plan, c.limite_usuarios, c.limite_doctores, c.limite_storage_mb) lim;

        return jsonb_build_object('clinicas', v_lista);
    end if;

    if p.rol::text = 'SUPER_ADMIN' then
        v_objetivo := p_clinica_id;
    else
        if p.clinica_id is null or not clinica_privada.acceso_permitido() then
            raise exception 'No tenés permiso para consultar el plan de esta clínica.' using errcode='42501';
        end if;
        v_objetivo := p.clinica_id;
    end if;

    select * into v_clinica from public.clinicas where id = v_objetivo;
    if not found then
        raise exception 'No se encontró la clínica.' using errcode='PT404';
    end if;

    select * into v_lim from clinica_privada.resolver_limites_plan(
        v_clinica.plan, v_clinica.limite_usuarios, v_clinica.limite_doctores, v_clinica.limite_storage_mb
    );

    select count(*)::integer into v_usuarios
    from public.usuarios_perfiles u
    where u.clinica_id = v_clinica.id and u.rol::text <> 'SUPER_ADMIN' and u.estado::text = 'Activo';

    select count(*)::integer into v_doctores
    from public.doctores d
    where d.clinica_id = v_clinica.id and d.estado::text = 'Activo';

    select coalesce(sum(coalesce(doc.tamano_bytes, 0)), 0)::bigint into v_storage_bytes
    from public.documentos_pacientes doc
    where doc.clinica_id = v_clinica.id and coalesce(doc.estado_documento, 'Activo') <> 'Eliminado';

    return jsonb_build_object(
        'clinicaId', v_clinica.id,
        'plan', v_clinica.plan,
        'limites', jsonb_build_object(
            'usuarios', v_lim.usuarios,
            'doctores', v_lim.doctores,
            'storageMb', v_lim.storage_mb,
            'personalizado', v_lim.personalizado
        ),
        'uso', jsonb_build_object(
            'usuarios', v_usuarios,
            'doctores', v_doctores,
            'storageBytes', v_storage_bytes,
            'storageMb', round((v_storage_bytes::numeric / 1048576.0), 2)
        )
    );
end; $$;
revoke all on function clinica_privada.obtener_uso_plan_clinica(uuid) from public, anon, service_role;
grant execute on function clinica_privada.obtener_uso_plan_clinica(uuid) to authenticated;

create function public.obtener_uso_plan_clinica(p_clinica_id uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$
    select clinica_privada.obtener_uso_plan_clinica(p_clinica_id);
$$;
revoke all on function public.obtener_uso_plan_clinica(uuid) from public, anon, service_role;
grant execute on function public.obtener_uso_plan_clinica(uuid) to authenticated;

-- Actualizar gestionar_clinica_super_admin para aceptar límites personalizados opcionales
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
    v_limite_usuarios integer;
    v_limite_doctores integer;
    v_limite_storage_mb integer;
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
        v_limite_usuarios := nullif(btrim(coalesce(datos->>'limiteUsuarios', '')), '')::integer;
        v_limite_doctores := nullif(btrim(coalesce(datos->>'limiteDoctores', '')), '')::integer;
        v_limite_storage_mb := nullif(btrim(coalesce(datos->>'limiteStorageMb', '')), '')::integer;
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
        if (v_limite_usuarios is not null and v_limite_usuarios <= 0)
           or (v_limite_doctores is not null and v_limite_doctores <= 0)
           or (v_limite_storage_mb is not null and v_limite_storage_mb <= 0) then
            raise exception 'Los límites personalizados del plan deben ser mayores a cero.' using errcode='22023';
        end if;

        insert into public.clinicas (
            nombre, telefono, whatsapp, correo, direccion, ruc,
            moneda, simbolo_moneda, estado, plan, fecha_inicio, fecha_vencimiento, dias_gracia,
            limite_usuarios, limite_doctores, limite_storage_mb
        ) values (
            v_nombre_clinica, v_telefono, v_whatsapp, v_correo_clinica, v_direccion, v_ruc,
            v_moneda_clinica, v_simbolo_moneda, 'Activa', v_plan, v_hoy, v_fecha_vencimiento, v_dias_gracia,
            v_limite_usuarios, v_limite_doctores, v_limite_storage_mb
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

        insert into public.sillones_clinica (clinica_id, nombre, ubicacion, color, estado, creado_por)
        values (c.id, 'Sillón 1', 'Consultorio principal', '#0d9488', 'Activo', perfil_admin.id);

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

        if datos ? 'limiteUsuarios' then
            v_limite_usuarios := nullif(btrim(coalesce(datos->>'limiteUsuarios', '')), '')::integer;
        else
            v_limite_usuarios := c_antes.limite_usuarios;
        end if;
        if datos ? 'limiteDoctores' then
            v_limite_doctores := nullif(btrim(coalesce(datos->>'limiteDoctores', '')), '')::integer;
        else
            v_limite_doctores := c_antes.limite_doctores;
        end if;
        if datos ? 'limiteStorageMb' then
            v_limite_storage_mb := nullif(btrim(coalesce(datos->>'limiteStorageMb', '')), '')::integer;
        else
            v_limite_storage_mb := c_antes.limite_storage_mb;
        end if;

        if v_nombre_clinica = '' or v_fecha_vencimiento is null or v_precio_mensual < 0 then
            raise exception 'Verificá nombre, fecha de vencimiento y precio mensual.' using errcode='22023';
        end if;
        if (v_limite_usuarios is not null and v_limite_usuarios <= 0)
           or (v_limite_doctores is not null and v_limite_doctores <= 0)
           or (v_limite_storage_mb is not null and v_limite_storage_mb <= 0) then
            raise exception 'Los límites personalizados del plan deben ser mayores a cero.' using errcode='22023';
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
            dias_gracia = v_dias_gracia,
            limite_usuarios = v_limite_usuarios,
            limite_doctores = v_limite_doctores,
            limite_storage_mb = v_limite_storage_mb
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
