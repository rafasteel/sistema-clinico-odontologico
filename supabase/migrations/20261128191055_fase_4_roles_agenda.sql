-- A09/A11: agenda transaccional, recurrencias ancladas y catálogo mínimo para Caja.
create function clinica_privada.fase4_validar_horario() returns trigger
language plpgsql security definer set search_path='' as $$
begin
    -- Comparte el orden de bloqueo de ventas, cierres y demás operaciones.
    perform pg_advisory_xact_lock(hashtextextended('operacion-clinica:'||new.clinica_id,0));
    if new.duracion_minutos not between 1 and 1440 or new.costo<0 or new.costo::text in ('NaN','Infinity','-Infinity')
       or new.fecha+new.hora+new.duracion_minutos*interval '1 minute'>new.fecha+interval '1 day' then
        raise exception 'Duración, costo u horario inválido. La cita debe terminar dentro del día.' using errcode='22023';
    end if;
    if tg_op='UPDATE' then
        if (new.clinica_id,new.fecha,new.hora,new.duracion_minutos,new.doctor_id,new.doctor_nombre,new.paciente_id,new.paciente_nombre,new.estado)
           is not distinct from (old.clinica_id,old.fecha,old.hora,old.duracion_minutos,old.doctor_id,old.doctor_nombre,old.paciente_id,old.paciente_nombre,old.estado) then return new; end if;
    end if;
    if new.estado::text in ('Cancelada','No asistió') then return new; end if;
    if exists(select 1 from public.citas c where c.clinica_id=new.clinica_id and c.id<>new.id
       and c.estado::text not in ('Cancelada','No asistió')
       and tsrange(c.fecha+c.hora,c.fecha+c.hora+c.duracion_minutos*interval '1 minute','[)')
           && tsrange(new.fecha+new.hora,new.fecha+new.hora+new.duracion_minutos*interval '1 minute','[)')
       and ((c.doctor_id=new.doctor_id or (btrim(new.doctor_nombre)<>'' and lower(btrim(c.doctor_nombre))=lower(btrim(new.doctor_nombre))))
         or (c.paciente_id=new.paciente_id or (btrim(new.paciente_nombre)<>'' and lower(btrim(c.paciente_nombre))=lower(btrim(new.paciente_nombre)))))) then
        raise exception 'El doctor o el paciente ya tiene una cita en ese horario. Actualizá la agenda.' using errcode='PT409';
    end if;
    return new;
end; $$;
create trigger fase4_horario before insert or update on public.citas for each row execute function clinica_privada.fase4_validar_horario();
revoke all on function clinica_privada.fase4_validar_horario() from public,anon,authenticated,service_role;
create index fase4_citas_intervalo on public.citas(clinica_id,fecha,hora) where estado not in ('Cancelada','No asistió');

create function clinica_privada.fase4_ejecutar(operacion text,datos jsonb,solicitud uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
<<fase4>>
declare p public.usuarios_perfiles%rowtype; anterior public.citas%rowtype; c public.citas%rowtype;
    previo clinica_privada.solicitudes_operacion%rowtype; paciente public.pacientes%rowtype;
    doctor public.doctores%rowtype; servicio public.servicios%rowtype;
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
        cambios := to_jsonb(anterior) || (datos-'id'-'version_esperada'-'cantidad_repeticiones');
    else
        cambios := jsonb_build_object('duracion_minutos',30,'costo',0,'estado','Programada','recurrencia','No repetir','observaciones','') || datos;
    end if;
    c := jsonb_populate_record(null::public.citas,cambios);
    if c.fecha is null or c.hora is null or c.duracion_minutos is null or c.costo is null
       or c.estado is null or c.estado::text='Cobrada' then raise exception 'Fecha, hora, duración, costo o estado inválido. Caja registra el estado Cobrada.' using errcode='22023'; end if;
    -- Las referencias son obligatorias en nuevas citas; una edición de estado conserva referencias históricas nulas.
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
            -- Sumar desde el día original ajusta al último día del mes sin arrastrar febrero a marzo.
            c.fecha := case recurrencia when 'Mensual' then (inicial+make_interval(months=>i))::date when 'Semanal' then inicial+7*i when 'Quincenal' then inicial+14*i else inicial end;
            insert into public.citas(id,clinica_id,paciente_id,doctor_id,servicio_id,paciente_nombre,doctor_nombre,servicio_nombre,
                fecha,hora,duracion_minutos,costo,estado,observaciones,recurrencia,cita_origen_id,tratamiento_id,presupuesto_id,confirmacion_token,creado_por)
            values(c.id,p.clinica_id,c.paciente_id,c.doctor_id,c.servicio_id,c.paciente_nombre,c.doctor_nombre,c.servicio_nombre,
                c.fecha,c.hora,c.duracion_minutos,c.costo,c.estado,c.observaciones,recurrencia,primera,c.tratamiento_id,c.presupuesto_id,gen_random_uuid()::text,p.id)
            returning * into c;
            primera := coalesce(primera,c.id);
            resultado := resultado || jsonb_build_array(to_jsonb(c));
        end loop;
    else
        update public.citas set paciente_id=c.paciente_id,doctor_id=c.doctor_id,servicio_id=c.servicio_id,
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
revoke all on function clinica_privada.fase4_ejecutar(text,jsonb,uuid) from public,anon,service_role;
grant execute on function clinica_privada.fase4_ejecutar(text,jsonb,uuid) to authenticated;
create or replace function public.ejecutar_operacion_clinica(p_operacion text,p_datos jsonb,p_solicitud uuid)
returns jsonb language sql security invoker set search_path='' as $$ select clinica_privada.fase4_ejecutar(p_operacion,p_datos,p_solicitud); $$;
revoke insert,update,delete,truncate on public.citas from anon,authenticated;

-- Caja necesita citas para cobrar, sin obtener observaciones ni expediente clínico.
create function clinica_privada.fase4_citas_cobro() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.usuarios_perfiles%rowtype; resultado jsonb;
begin
    select * into p from public.usuarios_perfiles where auth_user_id=auth.uid() and estado='Activo';
    if not found or p.clinica_id is null or p.rol::text not in ('ADMIN','CAJA','RECEPCION') or not clinica_privada.acceso_permitido() then
        raise exception 'No tenés permiso para consultar citas de cobro.' using errcode='42501'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'paciente_id',c.paciente_id,'paciente_nombre',c.paciente_nombre,
        'doctor_id',c.doctor_id,'doctor_nombre',c.doctor_nombre,'servicio_id',c.servicio_id,'servicio_nombre',c.servicio_nombre,
        'costo',c.costo,'fecha',c.fecha,'hora',c.hora,'estado',c.estado,'recurrencia',c.recurrencia,'creado_en',c.creado_en) order by c.fecha,c.hora),'[]')
    into resultado from public.citas c where c.clinica_id=p.clinica_id;
    return resultado;
end; $$;
revoke all on function clinica_privada.fase4_citas_cobro() from public,anon,service_role;
grant execute on function clinica_privada.fase4_citas_cobro() to authenticated;
create function public.listar_citas_cobro() returns jsonb language sql stable security invoker set search_path='' as $$ select clinica_privada.fase4_citas_cobro(); $$;
revoke all on function public.listar_citas_cobro() from public,anon,service_role;
grant execute on function public.listar_citas_cobro() to authenticated;
