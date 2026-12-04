-- B03: conservar la intención y el cierre permite retomar una eliminación
-- interrumpida. El archivo se elimina exclusivamente mediante Storage API.
alter table public.documentos_pacientes
    add column estado_documento text not null default 'Activo',
    add column eliminacion_solicitada_en timestamptz,
    add column eliminado_en timestamptz,
    add constraint segunda3_estado_documento check (
        (estado_documento='Activo' and eliminacion_solicitada_en is null and eliminado_en is null) or
        (estado_documento='Eliminacion pendiente' and eliminacion_solicitada_en is not null and eliminado_en is null) or
        (estado_documento='Eliminado' and eliminacion_solicitada_en is not null and eliminado_en is not null and eliminado_en>=eliminacion_solicitada_en)
    );

-- Ni eliminar el registro antes del archivo ni mover su ruta durante el proceso.
-- INSERT admite solo los campos originales: el estado inicial lo fija el servidor.
revoke insert,update,delete,truncate on public.documentos_pacientes from anon,authenticated;
grant insert (id,clinica_id,paciente_id,paciente_nombre,fecha,hora,nombre_archivo,tipo_archivo,tamano_bytes,
    categoria,descripcion,storage_bucket,storage_path,usuario_nombre,creado_por,creado_en,actualizado_en)
    on public.documentos_pacientes to authenticated;

create function clinica_privada.gestionar_eliminacion_documento(documento uuid,accion text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.usuarios_perfiles%rowtype; d public.documentos_pacientes%rowtype;
begin
    if auth.uid() is null or documento is null then raise exception 'Sesión o documento inválido.' using errcode='42501'; end if;
    select * into p from public.usuarios_perfiles where auth_user_id=auth.uid() and estado='Activo';
    if not found or p.rol::text not in ('ADMIN','DOCTOR','RECEPCION','SUPER_ADMIN')
        or not clinica_privada.acceso_permitido() then
        raise exception 'No tenés permiso para eliminar documentos.' using errcode='42501';
    end if;
    if accion is null or accion not in ('solicitar','finalizar') then raise exception 'Acción no admitida.' using errcode='22023'; end if;
    select * into d from public.documentos_pacientes where id=documento
        and (p.rol='SUPER_ADMIN' or clinica_id=p.clinica_id) for update;
    if not found then raise exception 'No se encontró el documento en tu clínica.' using errcode='PT404'; end if;
    if d.estado_documento<>'Eliminado' then
        if accion='solicitar' and d.estado_documento='Activo' then
            update public.documentos_pacientes set estado_documento='Eliminacion pendiente',
                eliminacion_solicitada_en=clock_timestamp() where id=d.id returning * into d;
        elsif accion='finalizar' then
            if d.estado_documento<>'Eliminacion pendiente' then
                raise exception 'Primero solicitá la eliminación del documento.' using errcode='PT409';
            end if;
            -- Lectura de metadatos, nunca DELETE SQL sobre storage.objects.
            -- No confiar en un booleano del cliente ni en un remove() sin filas.
            if exists(select 1 from storage.objects where bucket_id=d.storage_bucket and name=d.storage_path) then
                raise exception 'El archivo todavía existe. Reintentá la eliminación.' using errcode='PT409';
            end if;
            update public.documentos_pacientes set estado_documento='Eliminado',eliminado_en=clock_timestamp()
                where id=d.id returning * into d;
        end if;
    end if;
    return jsonb_build_object('id',d.id,'estado_documento',d.estado_documento,
        'storage_bucket',d.storage_bucket,'storage_path',d.storage_path);
end; $$;
revoke all on function clinica_privada.gestionar_eliminacion_documento(uuid,text) from public,anon,service_role;
grant execute on function clinica_privada.gestionar_eliminacion_documento(uuid,text) to authenticated;
create function public.gestionar_eliminacion_documento(p_documento uuid,p_accion text) returns jsonb
language sql security invoker set search_path='' as $$ select clinica_privada.gestionar_eliminacion_documento(p_documento,p_accion); $$;
revoke all on function public.gestionar_eliminacion_documento(uuid,text) from public,anon,service_role;
grant execute on function public.gestionar_eliminacion_documento(uuid,text) to authenticated;

-- Restricciones adicionales a las políticas de clínica, rol y licencia vigentes.
-- Las rutas registradas no se reemplazan ni reutilizan, incluso tras el cierre.
-- El borrado de una carga sin registro sigue permitido como compensación.
create function clinica_privada.permite_operacion_archivo(bucket text,ruta text,borrado boolean)
returns boolean language sql stable security definer set search_path='' as $$
    select auth.uid() is not null and not exists(select 1 from public.documentos_pacientes d
        where d.storage_bucket=bucket and d.storage_path=ruta
        and (not borrado or d.estado_documento<>'Eliminacion pendiente'));
$$;
revoke all on function clinica_privada.permite_operacion_archivo(text,text,boolean) from public,anon,service_role;
grant execute on function clinica_privada.permite_operacion_archivo(text,text,boolean) to authenticated;
create policy segunda3_archivo_insert on storage.objects as restrictive for insert to authenticated
    with check (bucket_id<>'documentos-pacientes' or clinica_privada.permite_operacion_archivo(bucket_id,name,false));
create policy segunda3_archivo_update on storage.objects as restrictive for update to authenticated
    using (bucket_id<>'documentos-pacientes' or clinica_privada.permite_operacion_archivo(bucket_id,name,false))
    with check (bucket_id<>'documentos-pacientes' or clinica_privada.permite_operacion_archivo(bucket_id,name,false));
create policy segunda3_archivo_delete on storage.objects as restrictive for delete to authenticated
    using (bucket_id<>'documentos-pacientes' or clinica_privada.permite_operacion_archivo(bucket_id,name,true));
