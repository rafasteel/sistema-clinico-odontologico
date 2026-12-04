-- B04: una captura MVCC por lectura; las páginas recorren esa captura fija.
-- Son datos temporales de transporte, no parte del respaldo de la clínica.
create table clinica_privada.lecturas_sesiones (
    id uuid primary key, clinica_id uuid not null references public.clinicas(id) on delete cascade,
    perfil_id uuid not null references public.usuarios_perfiles(id) on delete cascade,
    rol text not null, tipo text not null, desde date, hasta date,
    creado_en timestamptz not null default statement_timestamp(),
    vence_en timestamptz not null default statement_timestamp()+interval '15 minutes', manifiesto jsonb
);
create index segunda4_lecturas_vencen on clinica_privada.lecturas_sesiones(vence_en);
create index segunda4_lecturas_perfil on clinica_privada.lecturas_sesiones(perfil_id,clinica_id);
create index segunda4_lecturas_clinica on clinica_privada.lecturas_sesiones(clinica_id);
create table clinica_privada.lecturas_filas (
    sesion_id uuid not null references clinica_privada.lecturas_sesiones(id) on delete cascade,
    orden bigint not null, tabla text not null, datos jsonb not null, primary key(sesion_id,orden)
);
alter table clinica_privada.lecturas_sesiones enable row level security;
alter table clinica_privada.lecturas_filas enable row level security;
revoke all on clinica_privada.lecturas_sesiones,clinica_privada.lecturas_filas from public,anon,authenticated,service_role;

create function clinica_privada.gestionar_lectura_reporte(accion text,solicitud uuid,tipo text,desde date,hasta date,cursor_fila bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.usuarios_perfiles%rowtype; s clinica_privada.lecturas_sesiones%rowtype;
    tablas text[]; t text; union_sql text:=''; filtro text; columnas text; respuesta jsonb; totales jsonb;
begin
    if auth.uid() is null or solicitud is null then raise exception 'Sesión o solicitud inválida.' using errcode='42501'; end if;
    select * into p from public.usuarios_perfiles where auth_user_id=auth.uid() and estado='Activo';
    if not found or p.clinica_id is null then raise exception 'No se encontró un perfil activo con clínica.' using errcode='42501'; end if;
    if accion is null or accion not in ('preparar','pagina','liberar') or cursor_fila is null or cursor_fila<0 then
        raise exception 'Solicitud de lectura inválida.' using errcode='22023'; end if;
    -- Una solicitud pertenece a un operador y una clínica, incluso al liberar.
    perform pg_advisory_xact_lock(hashtextextended('lectura-perfil:'||p.id,0));
    select * into s from clinica_privada.lecturas_sesiones where id=solicitud;
    if found and (s.perfil_id<>p.id or s.clinica_id<>p.clinica_id) then raise exception 'No se encontró tu lectura.' using errcode='42501'; end if;
    if accion='liberar' then
        delete from clinica_privada.lecturas_sesiones where id=solicitud and perfil_id=p.id;
        return jsonb_build_object('liberado',true);
    end if;
    if not clinica_privada.acceso_permitido() or
        not (coalesce(tipo in ('reportes','exportaciones','dashboard') and p.rol='ADMIN',false)
        or coalesce(tipo='creditos' and p.rol::text in ('ADMIN','RECEPCION','CAJA'),false)
        or coalesce(tipo='resumen' and p.rol::text in ('ADMIN','DOCTOR','RECEPCION','CAJA'),false)) then
        raise exception 'No tenés permiso para consultar este reporte.' using errcode='42501';
    end if;
    if (desde is null)<>(hasta is null) or (desde is not null and desde>hasta)
        or (tipo in ('reportes','dashboard','resumen') and desde is null)
        or (tipo in ('creditos','exportaciones') and desde is not null) then
        raise exception 'Período de lectura inválido.' using errcode='22023'; end if;
    if s.id is not null and (s.tipo<>tipo or s.rol<>p.rol::text or s.desde is distinct from desde or s.hasta is distinct from hasta) then
        raise exception 'La solicitud ya se usó con otro alcance. Recargá el reporte.' using errcode='PT409'; end if;
    if s.id is not null and s.vence_en<=statement_timestamp() then raise exception 'La lectura venció. Recargá el reporte.' using errcode='PT409'; end if;
    if accion='pagina' then
        if s.id is null then raise exception 'No se encontró la lectura. Recargá el reporte.' using errcode='PT409'; end if;
        select coalesce(jsonb_agg(to_jsonb(f)-'sesion_id' order by orden),'[]') into respuesta from
            (select * from clinica_privada.lecturas_filas where sesion_id=s.id and orden>cursor_fila order by orden limit 500) f;
        return respuesta;
    end if;
    if s.id is not null then return s.manifiesto; end if;
    delete from clinica_privada.lecturas_sesiones where vence_en<=statement_timestamp();
    if (select count(*) from clinica_privada.lecturas_sesiones where perfil_id=p.id)>=3 then
        raise exception 'Hay varias lecturas en curso. Esperá a que terminen o recargá más tarde.' using errcode='PT409'; end if;
    tablas:=case tipo
        when 'exportaciones' then array['pacientes','ventas','gastos','productos_inventario','proveedores','citas','cuentas_cobrar','cuentas_pagar','compras_proveedores','cierres_caja']
        when 'reportes' then array['ventas','gastos','productos_inventario','cuentas_cobrar','cuentas_pagar','compras_proveedores','cierres_caja']
        when 'dashboard' then array['pacientes','ventas','gastos','citas','productos_inventario','cuentas_cobrar','cuentas_pagar','cierres_caja']
        when 'creditos' then array['ventas','cuentas_cobrar','abonos_cuentas_cobrar']
        when 'resumen' then array['ventas','cuentas_cobrar','citas'] end;
    if tipo in ('creditos','resumen') and p.rol<>'CAJA' then tablas:=tablas||array['pacientes']; end if;
    foreach t in array tablas loop
        filtro:='r.clinica_id=$1'; columnas:='to_jsonb(r)';
        if desde is not null and t in ('ventas','gastos','citas','compras_proveedores','cierres_caja') then
            filtro:=filtro||' and r.fecha between $3 and $4'; end if;
        -- CAJA solo recibe los datos de agenda necesarios para identificar cobros.
        if tipo='resumen' and p.rol='CAJA' and t='citas' then
            columnas:='jsonb_build_object(''id'',r.id,''clinica_id'',r.clinica_id,''paciente_nombre'',r.paciente_nombre,''doctor_nombre'',r.doctor_nombre,''hora'',r.hora,''estado'',r.estado)';
        end if;
        union_sql:=union_sql||case when union_sql='' then '' else ' union all ' end||format('select %L::text as tabla,%s as datos from public.%I r where %s',t,columnas,t,filtro);
    end loop;
    insert into clinica_privada.lecturas_sesiones(id,clinica_id,perfil_id,rol,tipo,desde,hasta)
        values(solicitud,p.clinica_id,p.id,p.rol::text,tipo,desde,hasta) returning * into s;
    -- La única sentencia de captura ve todas las tablas en la misma instantánea.
    execute 'insert into clinica_privada.lecturas_filas(sesion_id,orden,tabla,datos) select $2,row_number() over(order by tabla,datos->>''id''),tabla,datos from ('||union_sql||') fuente'
        using p.clinica_id,solicitud,desde,hasta;
    if (select coalesce(sum(pg_column_size(datos)),0) from clinica_privada.lecturas_filas where sesion_id=s.id)>104857600 then
        raise exception 'El reporte supera 100 MB. Seleccioná un período menor o solicitá una exportación del proyecto.' using errcode='22023'; end if;
    -- Agregaciones exactas sobre todas las filas capturadas, nunca sobre una página.
    select jsonb_build_object(
        'ventasBrutas',coalesce(sum((datos->>'total')::numeric) filter(where tabla='ventas' and datos->>'estado'<>'Anulada' and datos->>'tipo_cobro'<>'Abono a cuenta'),0),
        'efectivo',coalesce(sum((datos->>'efectivo')::numeric) filter(where tabla='ventas' and datos->>'estado'<>'Anulada'),0),
        'tarjeta',coalesce(sum((datos->>'tarjeta')::numeric) filter(where tabla='ventas' and datos->>'estado'<>'Anulada'),0),
        'transferencia',coalesce(sum((datos->>'transferencia')::numeric) filter(where tabla='ventas' and datos->>'estado'<>'Anulada'),0),
        'credito',coalesce(sum((datos->>'credito')::numeric) filter(where tabla='ventas' and datos->>'estado'<>'Anulada'),0),
        'comisionPOS',coalesce(sum((datos->>'comision_pos_monto')::numeric) filter(where tabla='ventas' and datos->>'estado'<>'Anulada'),0),
        'gastos',coalesce(sum((datos->>'monto')::numeric) filter(where tabla='gastos' and datos->>'estado'='Activo'),0),
        'compras',coalesce(sum((datos->>'total')::numeric) filter(where tabla='compras_proveedores' and datos->>'estado'<>'Anulada'),0),
        'saldoCobrar',coalesce(sum((datos->>'saldo')::numeric) filter(where tabla='cuentas_cobrar' and datos->>'estado'<>'Anulada'),0),
        'saldoPagar',coalesce(sum((datos->>'saldo')::numeric) filter(where tabla='cuentas_pagar' and datos->>'estado'<>'Anulada'),0)
    ) into totales from clinica_privada.lecturas_filas where sesion_id=s.id;
    select jsonb_build_object('id',s.id,'clinicaId',s.clinica_id,'rol',s.rol,'tipo',s.tipo,'desde',s.desde,'hasta',s.hasta,
        'capturadoEn',s.creado_en,'totalFilas',(select count(*) from clinica_privada.lecturas_filas where sesion_id=s.id),
        'tablas',(select jsonb_agg(jsonb_build_object('tabla',n,'registros',(select count(*) from clinica_privada.lecturas_filas where sesion_id=s.id and tabla=n)) order by n) from unnest(tablas) n),
        'totales',totales) into respuesta;
    update clinica_privada.lecturas_sesiones set manifiesto=respuesta where id=s.id;
    return respuesta;
end; $$;
revoke all on function clinica_privada.gestionar_lectura_reporte(text,uuid,text,date,date,bigint) from public,anon,service_role;
grant execute on function clinica_privada.gestionar_lectura_reporte(text,uuid,text,date,date,bigint) to authenticated;
create function public.gestionar_lectura_reporte(p_accion text,p_solicitud uuid,p_tipo text,p_desde date default null,p_hasta date default null,p_cursor bigint default 0)
returns jsonb language sql security invoker set search_path='' as $$ select clinica_privada.gestionar_lectura_reporte(p_accion,p_solicitud,p_tipo,p_desde,p_hasta,p_cursor); $$;
revoke all on function public.gestionar_lectura_reporte(text,uuid,text,date,date,bigint) from public,anon,service_role;
grant execute on function public.gestionar_lectura_reporte(text,uuid,text,date,date,bigint) to authenticated;
