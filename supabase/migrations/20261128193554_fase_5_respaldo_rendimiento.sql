-- Copia temporal privada: una única sentencia captura todas las tablas con la misma instantánea MVCC.
create table clinica_privada.respaldo_sesiones (
    id uuid primary key, clinica_id uuid not null references public.clinicas(id) on delete cascade,
    perfil_id uuid not null references public.usuarios_perfiles(id) on delete cascade,
    creado_en timestamptz not null default statement_timestamp(),
    vence_en timestamptz not null default statement_timestamp()+interval '1 hour', manifiesto jsonb
);
create index fase5_respaldo_vencimiento on clinica_privada.respaldo_sesiones(vence_en);
create table clinica_privada.respaldo_filas (
    sesion_id uuid not null references clinica_privada.respaldo_sesiones(id) on delete cascade,
    orden bigint not null, tabla text not null, datos jsonb not null, primary key(sesion_id,orden)
);
alter table clinica_privada.respaldo_sesiones enable row level security;
alter table clinica_privada.respaldo_filas enable row level security;
revoke all on clinica_privada.respaldo_sesiones,clinica_privada.respaldo_filas from public,anon,authenticated,service_role;

create function clinica_privada.fase5_respaldo(accion text,solicitud uuid,cursor_fila bigint default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.usuarios_perfiles%rowtype; s clinica_privada.respaldo_sesiones%rowtype; t text; union_sql text := ''; respuesta jsonb;
    tablas text[] := array['clinicas','configuraciones_clinicas','pos_clinica','usuarios_perfiles','pacientes','doctores','servicios','citas',
        'notas_clinicas','tratamientos','recetas','odontogramas','odontograma_piezas','odontograma_historial','presupuestos','presupuesto_items',
        'ventas','cuentas_cobrar','abonos_cuentas_cobrar','gastos','cierres_caja','productos_inventario','movimientos_inventario','proveedores',
        'compras_proveedores','cuentas_pagar','abonos_cuentas_pagar','documentos_pacientes','ordenes_estudio','auditoria','respaldos_historial',
        'suscripciones','pagos_suscripcion','solicitudes_operacion'];
begin
    if auth.uid() is null or solicitud is null or accion is null or cursor_fila is null or cursor_fila<0 then raise exception 'Solicitud inválida.' using errcode='42501'; end if;
    select * into p from public.usuarios_perfiles where auth_user_id=auth.uid() and estado='Activo';
    if not found or p.rol::text<>'ADMIN' or p.clinica_id is null then raise exception 'Solo ADMIN activo puede respaldar su clínica.' using errcode='42501'; end if;
    if accion<>'liberar' and not clinica_privada.acceso_permitido() then raise exception 'La clínica no tiene acceso activo.' using errcode='42501'; end if;
    if accion='estado' then
        foreach t in array tablas loop
            union_sql := union_sql || case when union_sql='' then '' else ' union all ' end ||
                format('select %L::text as tabla,count(*) as registros from %I.%I r where r.%I=$1',t,
                    case when t='solicitudes_operacion' then 'clinica_privada' else 'public' end,t,case when t='clinicas' then 'id' else 'clinica_id' end);
        end loop;
        execute 'select jsonb_agg(to_jsonb(r) order by tabla) from ('||union_sql||') r' into respuesta using p.clinica_id;
        return respuesta;
    end if;
    perform pg_advisory_xact_lock(hashtextextended('respaldo-clinica:'||p.clinica_id,0));
    select * into s from clinica_privada.respaldo_sesiones where id=solicitud;
    if found and (s.clinica_id<>p.clinica_id or s.perfil_id<>p.id) then raise exception 'No se encontró tu respaldo.' using errcode='42501'; end if;
    if accion='liberar' then delete from clinica_privada.respaldo_sesiones where id=solicitud and perfil_id=p.id; return jsonb_build_object('liberado',true); end if;
    if accion='preparar' then
        if s.id is not null and s.vence_en>statement_timestamp() then return s.manifiesto; end if;
        delete from clinica_privada.respaldo_sesiones where vence_en<=statement_timestamp();
        if (select count(*) from clinica_privada.respaldo_sesiones where clinica_id=p.clinica_id)>=2 then
            raise exception 'Hay dos respaldos en curso. Finalizalos o esperá su vencimiento.' using errcode='PT409'; end if;
        insert into clinica_privada.respaldo_sesiones(id,clinica_id,perfil_id) values(solicitud,p.clinica_id,p.id) returning * into s;
        foreach t in array tablas loop
            union_sql := union_sql || case when union_sql='' then '' else ' union all ' end ||
                format('select %L::text as tabla,to_jsonb(r.*) as datos from %I.%I r where r.%I=$1',t,
                    case when t='solicitudes_operacion' then 'clinica_privada' else 'public' end,t,case when t='clinicas' then 'id' else 'clinica_id' end);
        end loop;
        union_sql := union_sql || ' union all select ''storage.objects'',jsonb_build_object(''id'',id,''bucket_id'',bucket_id,''name'',name,''metadata'',to_jsonb(o)->''metadata'') from storage.objects o where bucket_id=''documentos-pacientes'' and left(name,37)=$1::text||''/''';
        execute 'insert into clinica_privada.respaldo_filas(sesion_id,orden,tabla,datos) select $2,row_number() over(order by tabla,coalesce(datos->>''id'',datos->>''solicitud_id'')),tabla,datos from ('||union_sql||') fuente' using p.clinica_id,solicitud;
        if (select coalesce(sum(pg_column_size(datos)),0) from clinica_privada.respaldo_filas where sesion_id=s.id)>104857600 then
            raise exception 'La instantánea supera 100 MB. Usá el procedimiento de recuperación del proyecto.' using errcode='22023'; end if;
        select jsonb_build_object('id',s.id,'clinicaId',p.clinica_id,'generadoPorId',p.id,'generadoPor',p.nombre,'capturadoEn',s.creado_en,'venceEn',s.vence_en,
            'totalFilas',(select count(*) from clinica_privada.respaldo_filas where sesion_id=s.id),
            'tablas',(select jsonb_agg(jsonb_build_object('tabla',n,'registros',(select count(*) from clinica_privada.respaldo_filas where sesion_id=s.id and tabla=n)) order by n) from unnest(tablas||array['storage.objects']) n)) into respuesta;
        update clinica_privada.respaldo_sesiones set manifiesto=respuesta where id=s.id;
        return respuesta;
    elsif accion='pagina' then
        if s.id is null or s.vence_en<=statement_timestamp() then raise exception 'La instantánea venció. Generá otro respaldo.' using errcode='PT409'; end if;
        select coalesce(jsonb_agg(to_jsonb(f) - 'sesion_id' order by orden),'[]') into respuesta from
            (select * from clinica_privada.respaldo_filas where sesion_id=s.id and orden>cursor_fila order by orden limit 500) f;
        return respuesta;
    else raise exception 'Operación no admitida.' using errcode='22023'; end if;
end; $$;
revoke all on function clinica_privada.fase5_respaldo(text,uuid,bigint) from public,anon,service_role;
grant execute on function clinica_privada.fase5_respaldo(text,uuid,bigint) to authenticated;
create function public.gestionar_respaldo_clinica(p_accion text,p_solicitud uuid,p_cursor bigint default 0)
returns jsonb language sql security invoker set search_path='' as $$ select clinica_privada.fase5_respaldo(p_accion,p_solicitud,p_cursor); $$;
revoke all on function public.gestionar_respaldo_clinica(text,uuid,bigint) from public,anon,service_role;
grant execute on function public.gestionar_respaldo_clinica(text,uuid,bigint) to authenticated;

-- Índices para filtros y ordenaciones reales de agenda, caja, expediente e historial.
create index fase5_citas_clinica_fecha on public.citas(clinica_id,fecha,hora,id);
create index fase5_ventas_clinica_fecha on public.ventas(clinica_id,fecha,id);
create index fase5_gastos_clinica_fecha on public.gastos(clinica_id,fecha,id);
create index fase5_cuentas_vencimiento on public.cuentas_cobrar(clinica_id,estado,fecha_vencimiento,id);
create index fase5_historial_odontograma on public.odontograma_historial(odontograma_id,fecha,creado_en,id);
create index fase5_respaldos_clinica_fecha on public.respaldos_historial(clinica_id,creado_en desc,id);
create index fase5_solicitudes_perfil on clinica_privada.solicitudes_operacion(perfil_id);
-- Duplica exactamente usuarios_perfiles_auth_user_id_key, que es único y se conserva.
drop index public.idx_usuarios_perfiles_auth_user_id;

-- OR de las mismas políticas permisivas por comando, sin tocar políticas restrictivas ni GRANT.
do $$
declare grupo record; regla record; comando text; usando text; comprobando text;
begin
    for grupo in select distinct schemaname,tablename from pg_policies where schemaname in ('public','storage') and permissive='PERMISSIVE' loop
        foreach comando in array array['SELECT','INSERT','UPDATE','DELETE'] loop
            usando := null; comprobando := null;
            for regla in select * from pg_policies where schemaname=grupo.schemaname and tablename=grupo.tablename and permissive='PERMISSIVE'
                and roles=array['authenticated']::name[] and cmd in (comando,'ALL') order by policyname loop
                usando := concat_ws(' OR ',usando,'('||coalesce(regla.qual,'true')||')');
                comprobando := concat_ws(' OR ',comprobando,'('||coalesce(regla.with_check,regla.qual,'true')||')');
            end loop;
            if usando is null then continue; end if;
            -- Funciones estables sin argumentos: una evaluación por sentencia, no por fila.
            usando := regexp_replace(usando,'(clinica_privada\.[a-z_]+\(\)|auth\.uid\(\))','(select \1)','g');
            comprobando := regexp_replace(comprobando,'(clinica_privada\.[a-z_]+\(\)|auth\.uid\(\))','(select \1)','g');
            execute format('create policy %I on %I.%I as permissive for %s to authenticated %s %s','fase5_'||lower(comando),grupo.schemaname,grupo.tablename,comando,
                case when comando='INSERT' then '' else 'using ('||usando||')' end,
                case when comando in ('INSERT','UPDATE') then 'with check ('||comprobando||')' else '' end);
        end loop;
        for regla in select policyname from pg_policies where schemaname=grupo.schemaname and tablename=grupo.tablename and permissive='PERMISSIVE'
            and roles=array['authenticated']::name[] and policyname not in ('fase5_select','fase5_insert','fase5_update','fase5_delete') loop
            execute format('drop policy %I on %I.%I',regla.policyname,grupo.schemaname,grupo.tablename);
        end loop;
    end loop;
end; $$;
