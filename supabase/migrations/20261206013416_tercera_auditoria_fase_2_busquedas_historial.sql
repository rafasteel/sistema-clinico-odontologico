-- C01: completa también las fuentes de búsqueda e historial. Conserva C03.
create or replace function clinica_privada.gestionar_lectura_operativa(accion text,solicitud uuid,tablas text[],filtros jsonb,cursor_fila bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.usuarios_perfiles%rowtype; s clinica_privada.lecturas_sesiones%rowtype;
    permitidas text[]:=array['pacientes','ventas','cuentas_cobrar','abonos_cuentas_cobrar','citas','notas_clinicas','tratamientos','recetas','doctores','servicios','productos_inventario','proveedores','presupuestos','presupuesto_items','documentos_pacientes','ordenes_estudio'];
    ordenadas text[];t text;condicion text;union_sql text:='';respuesta jsonb;totales jsonb;
    desde date;hasta date;paciente uuid;cuenta uuid;normalizados jsonb;estado_documento text;presupuesto uuid;
begin
    if auth.uid() is null or solicitud is null then raise exception 'Sesión o solicitud inválida.' using errcode='42501';end if;
    select * into p from public.usuarios_perfiles where auth_user_id=auth.uid() and estado='Activo';
    if not found or p.clinica_id is null then raise exception 'No se encontró un perfil activo con clínica.' using errcode='42501';end if;
    if accion is null or accion not in ('preparar','pagina','liberar') or cursor_fila is null or cursor_fila<0 then raise exception 'Solicitud de lectura inválida.' using errcode='22023';end if;
    perform pg_advisory_xact_lock(hashtextextended('lectura-perfil:'||p.id,0));
    select * into s from clinica_privada.lecturas_sesiones where id=solicitud;
    if found and (s.perfil_id<>p.id or s.clinica_id<>p.clinica_id or s.tipo<>'operativa') then raise exception 'No se encontró tu lectura operativa.' using errcode='42501';end if;
    if accion='liberar' then
        delete from clinica_privada.lecturas_sesiones where id=solicitud and perfil_id=p.id;
        return jsonb_build_object('liberado',true);
    end if;
    if not clinica_privada.acceso_permitido() or p.rol::text not in ('ADMIN','DOCTOR','RECEPCION','CAJA','SUPER_ADMIN') then raise exception 'No tenés permiso para consultar estas listas.' using errcode='42501';end if;
    select array_agg(x order by x) into ordenadas from unnest(tablas) x;
    if coalesce(cardinality(tablas),0)=0 or cardinality(tablas)>16 or not tablas<@permitidas
        or exists(select 1 from unnest(tablas) x group by x having x is null or count(*)>1) then raise exception 'Tablas de lectura inválidas.' using errcode='22023';end if;
    if p.rol='CAJA' and tablas&&array['pacientes','citas','notas_clinicas','tratamientos','recetas','doctores','servicios','ordenes_estudio'] then raise exception 'Caja no puede descargar listas clínicas.' using errcode='42501';end if;
    if p.rol<>'SUPER_ADMIN' and ((p.rol::text not in ('ADMIN','CAJA','RECEPCION') and 'productos_inventario'=any(tablas)) or (p.rol::text not in ('ADMIN','CAJA') and 'proveedores'=any(tablas))) then raise exception 'No tenés permiso para estos catálogos.' using errcode='42501';end if;
    if 'presupuesto_items'=any(tablas) and not 'presupuestos'=any(tablas) then raise exception 'Los ítems se consultan con sus presupuestos.' using errcode='22023';end if;
    if jsonb_typeof(filtros) is distinct from 'object' or exists(select 1 from jsonb_object_keys(filtros) k where k not in ('desde','hasta','paciente_id','cuenta_id','estado_documento','presupuesto_id')) then raise exception 'Filtros de lectura inválidos.' using errcode='22023';end if;
    desde:=(filtros->>'desde')::date;hasta:=(filtros->>'hasta')::date;
    paciente:=(filtros->>'paciente_id')::uuid;cuenta:=(filtros->>'cuenta_id')::uuid;
    estado_documento:=filtros->>'estado_documento';presupuesto:=(filtros->>'presupuesto_id')::uuid;
    if (estado_documento is not null and (estado_documento not in ('Activo','Eliminacion pendiente') or not 'documentos_pacientes'=any(tablas)))
        or (presupuesto is not null and not tablas<@array['presupuestos','presupuesto_items'])
        or (paciente is not null and tablas&&array['doctores','servicios','productos_inventario','proveedores']) then raise exception 'Alcance de filtros inválido.' using errcode='22023';end if;
    if (desde is not null and hasta is not null and desde>hasta)
        or (cuenta is not null and ordenadas<>array['abonos_cuentas_cobrar'])
        or ((desde is not null or hasta is not null) and tablas&&array['pacientes','tratamientos','doctores','servicios','productos_inventario','proveedores','presupuesto_items']) then raise exception 'Alcance de filtros inválido.' using errcode='22023';end if;
    normalizados:=jsonb_build_object('desde',desde,'hasta',hasta,'paciente_id',paciente,'cuenta_id',cuenta,'estado_documento',estado_documento,'presupuesto_id',presupuesto);
    if s.id is not null and (s.rol<>p.rol::text or s.manifiesto->'tablasSolicitadas'<>to_jsonb(ordenadas) or (jsonb_build_object('estado_documento',null,'presupuesto_id',null)||(s.manifiesto->'filtros'))<>normalizados) then raise exception 'La solicitud ya se usó con otro alcance. Recargá las listas.' using errcode='PT409';end if;
    if s.id is not null and s.vence_en<=statement_timestamp() then raise exception 'La lectura venció. Recargá las listas.' using errcode='PT409';end if;
    if accion='pagina' then
        if s.id is null then raise exception 'No se encontró la lectura. Recargá las listas.' using errcode='PT409';end if;
        select coalesce(jsonb_agg(to_jsonb(f)-'sesion_id' order by orden),'[]') into respuesta from
            (select * from clinica_privada.lecturas_filas where sesion_id=s.id and orden>cursor_fila order by orden limit 500) f;
        return respuesta;
    end if;
    if s.id is not null then return s.manifiesto;end if;
    delete from clinica_privada.lecturas_sesiones where vence_en<=statement_timestamp();
    if (select count(*) from clinica_privada.lecturas_sesiones where perfil_id=p.id and tipo='operativa')>=8 then raise exception 'Hay varias lecturas en curso. Esperá y recargá las listas.' using errcode='PT409';end if;
    foreach t in array ordenadas loop
        condicion:='r.clinica_id=$1';
        if paciente is not null then condicion:=condicion||case when t='pacientes' then ' and r.id=$3' else ' and r.paciente_id=$3' end;end if;
        if t='documentos_pacientes' then condicion:=condicion||' and r.estado_documento<>''Eliminado'' and ($7 is null or r.estado_documento=$7)';end if;
        if presupuesto is not null then condicion:=condicion||case when t='presupuestos' then ' and r.id=$8' else ' and r.presupuesto_id=$8' end;end if;
        if cuenta is not null then condicion:=condicion||' and r.cuenta_id=$4';end if;
        if desde is not null then condicion:=condicion||' and r.fecha>=$5';end if;
        if hasta is not null then condicion:=condicion||' and r.fecha<=$6';end if;
        union_sql:=union_sql||case when union_sql='' then '' else ' union all ' end||format('select %L::text tabla,to_jsonb(r) datos from public.%I r where %s',t,t,condicion);
    end loop;
    insert into clinica_privada.lecturas_sesiones(id,clinica_id,perfil_id,rol,tipo) values(solicitud,p.clinica_id,p.id,p.rol::text,'operativa') returning * into s;
    -- Una sola sentencia y una instantánea para todas las listas relacionadas.
    execute 'insert into clinica_privada.lecturas_filas(sesion_id,orden,tabla,datos) select $2,row_number() over(order by tabla,datos->>''id''),tabla,datos from ('||union_sql||') fuente'
        using p.clinica_id,solicitud,paciente,cuenta,desde,hasta,estado_documento,presupuesto;
    if (select coalesce(sum(pg_column_size(datos)),0) from clinica_privada.lecturas_filas where sesion_id=s.id)>104857600 then raise exception 'Las listas superan 100 MB. Reducí el período o solicitá un respaldo.' using errcode='22023';end if;
    select jsonb_build_object(
        'ventasBrutas',coalesce(sum((datos->>'total')::numeric) filter(where tabla='ventas' and datos->>'estado'<>'Anulada' and datos->>'tipo_cobro'<>'Abono a cuenta'),0),
        'efectivo',coalesce(sum((datos->>'efectivo')::numeric) filter(where tabla='ventas' and datos->>'estado'<>'Anulada'),0),
        'tarjeta',coalesce(sum((datos->>'tarjeta')::numeric) filter(where tabla='ventas' and datos->>'estado'<>'Anulada'),0),
        'transferencia',coalesce(sum((datos->>'transferencia')::numeric) filter(where tabla='ventas' and datos->>'estado'<>'Anulada'),0),
        'credito',coalesce(sum((datos->>'credito')::numeric) filter(where tabla='ventas' and datos->>'estado'<>'Anulada'),0),
        'comisionPOS',coalesce(sum((datos->>'comision_pos_monto')::numeric) filter(where tabla='ventas' and datos->>'estado'<>'Anulada'),0),
        'saldoCobrar',coalesce(sum((datos->>'saldo')::numeric) filter(where tabla='cuentas_cobrar' and datos->>'estado'<>'Anulada'),0),
        'abonadoCuentas',coalesce(sum((datos->>'abonado')::numeric) filter(where tabla='cuentas_cobrar' and datos->>'estado'<>'Anulada'),0),
        'montoAbonos',coalesce(sum((datos->>'monto')::numeric) filter(where tabla='abonos_cuentas_cobrar' and datos->>'estado'<>'Anulado'),0)
    ) into totales from clinica_privada.lecturas_filas where sesion_id=s.id;
    select jsonb_build_object('id',s.id,'clinicaId',s.clinica_id,'perfilId',s.perfil_id,'rol',s.rol,'tipo','operativa','filtros',normalizados,'tablasSolicitadas',ordenadas,
        'capturadoEn',s.creado_en,'totalFilas',(select count(*) from clinica_privada.lecturas_filas where sesion_id=s.id),
        'tablas',(select jsonb_agg(jsonb_build_object('tabla',n,'registros',(select count(*) from clinica_privada.lecturas_filas where sesion_id=s.id and tabla=n)) order by n) from unnest(ordenadas) n),
        'totales',totales) into respuesta;
    update clinica_privada.lecturas_sesiones set manifiesto=respuesta where id=s.id;
    return respuesta;
end; $$;
