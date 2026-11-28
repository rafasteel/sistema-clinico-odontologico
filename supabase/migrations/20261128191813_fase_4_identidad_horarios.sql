-- Comparar identificadores cuando existen; nombres solo para registros históricos sin referencia.
create or replace function clinica_privada.fase4_validar_horario() returns trigger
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
       and ((c.doctor_id=new.doctor_id or ((c.doctor_id is null or new.doctor_id is null) and btrim(new.doctor_nombre)<>'' and lower(btrim(c.doctor_nombre))=lower(btrim(new.doctor_nombre))))
         or (c.paciente_id=new.paciente_id or ((c.paciente_id is null or new.paciente_id is null) and btrim(new.paciente_nombre)<>'' and lower(btrim(c.paciente_nombre))=lower(btrim(new.paciente_nombre)))))) then
        raise exception 'El doctor o el paciente ya tiene una cita en ese horario. Actualizá la agenda.' using errcode='PT409';
    end if;
    return new;
end; $$;
