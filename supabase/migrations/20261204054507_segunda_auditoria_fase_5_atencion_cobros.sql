-- B07: preservar el dato previo sin inventar cobros ni asignaciones históricas.
alter table public.tratamientos add column abonado_historico numeric(12,2) not null default 0;
-- Solo se pausa el sello de fecha durante esta copia de columna; los montos y
-- fechas de edición anteriores quedan intactos y el trigger se restablece aquí.
alter table public.tratamientos disable trigger trg_tratamientos_actualizado_en;
update public.tratamientos set abonado_historico=abonado;
alter table public.tratamientos enable trigger trg_tratamientos_actualizado_en;
alter table public.tratamientos add constraint segunda5_historico_valido check (
    abonado_historico::text not in ('NaN','Infinity','-Infinity') and abonado_historico>=0 and abonado_historico<=total);
create unique index segunda5_tratamiento_clinica on public.tratamientos(id,clinica_id);
alter table public.ventas add column tratamiento_id uuid,
    add constraint segunda5_venta_tratamiento_fk foreign key(tratamiento_id,clinica_id) references public.tratamientos(id,clinica_id);
create index segunda5_ventas_tratamiento on public.ventas(tratamiento_id,clinica_id);
revoke insert,update,delete,truncate on public.tratamientos from anon,authenticated;

-- VOLATILE: los triggers deben ver los cambios de la sentencia que los dispara.
create function clinica_privada.importes_tratamiento(objetivo uuid)
returns table(facturado numeric,pagado numeric) language sql set search_path='' as $$
    select coalesce(sum(v.total),0),coalesce(sum(case when c.id is not null then c.abonado else v.efectivo+v.tarjeta+v.transferencia end),0)
    from public.ventas v left join public.cuentas_cobrar c on c.venta_id=v.id and c.clinica_id=v.clinica_id
    where v.tratamiento_id=objetivo and v.estado<>'Anulada';
$$;
revoke all on function clinica_privada.importes_tratamiento(uuid) from public,anon,authenticated,service_role;

create function clinica_privada.validar_importes_tratamiento() returns trigger language plpgsql set search_path='' as $$
declare importes record;
begin
    if tg_op='INSERT' then
        if new.abonado<>0 or new.abonado_historico<>0 then raise exception 'Registrá los pagos del tratamiento desde Caja.' using errcode='22023'; end if;
        return new;
    end if;
    if new.abonado_historico<>old.abonado_historico then raise exception 'El importe histórico no se modifica desde el tratamiento.' using errcode='42501'; end if;
    if (new.id,new.clinica_id,new.paciente_id) is distinct from (old.id,old.clinica_id,old.paciente_id)
        and exists(select 1 from public.ventas where tratamiento_id=old.id) then
        raise exception 'No se puede reasignar un tratamiento con movimientos financieros.' using errcode='42501'; end if;
    select * into importes from clinica_privada.importes_tratamiento(old.id);
    if new.total<new.abonado_historico+importes.facturado or new.abonado<>new.abonado_historico+importes.pagado then
        raise exception 'Los importes del tratamiento deben coincidir con sus movimientos de Caja.' using errcode='22023'; end if;
    return new;
end; $$;
revoke all on function clinica_privada.validar_importes_tratamiento() from public,anon,authenticated,service_role;
create trigger segunda5_importes_tratamiento before insert or update on public.tratamientos for each row execute function clinica_privada.validar_importes_tratamiento();

-- B06 y B07 también protegen las escrituras privilegiadas de mantenimiento.
create function clinica_privada.validar_venta_atencion() returns trigger language plpgsql set search_path='' as $$
declare c public.citas%rowtype; t public.tratamientos%rowtype; reservado numeric;
begin
    if tg_op='UPDATE' and old.tratamiento_id is not null and
        (new.tratamiento_id,new.clinica_id,new.paciente_id) is distinct from (old.tratamiento_id,old.clinica_id,old.paciente_id) then
        raise exception 'No se puede reasignar un cobro vinculado a tratamiento.' using errcode='42501'; end if;
    if new.estado='Anulada' then return new; end if;
    if new.cita_id is not null then
        select * into c from public.citas where id=new.cita_id and clinica_id=new.clinica_id for update;
        if found and c.estado in ('Cancelada','No asistió') then
            raise exception 'No se puede cobrar una cita cancelada o marcada como No asistió.' using errcode='22023'; end if;
    end if;
    if new.tratamiento_id is not null then
        select * into t from public.tratamientos where id=new.tratamiento_id and clinica_id=new.clinica_id for update;
        if not found or t.paciente_id is distinct from new.paciente_id then
            raise exception 'El tratamiento y el paciente del cobro no coinciden en tu clínica.' using errcode='42501'; end if;
        if new.tipo_cobro='Abono a cuenta' then raise exception 'El abono se vincula al tratamiento mediante su cuenta.' using errcode='22023'; end if;
        select coalesce(sum(total),0) into reservado from public.ventas where tratamiento_id=t.id and estado<>'Anulada' and id<>new.id;
        if new.total>t.total-t.abonado_historico-reservado then
            raise exception 'El cobro supera el importe pendiente de facturar del tratamiento. Usá la cuenta existente para sus abonos.' using errcode='22023'; end if;
    end if;
    return new;
end; $$;
revoke all on function clinica_privada.validar_venta_atencion() from public,anon,authenticated,service_role;
create trigger segunda5_venta_atencion before insert or update on public.ventas for each row execute function clinica_privada.validar_venta_atencion();

create function clinica_privada.sincronizar_atencion_cobro() returns trigger language plpgsql set search_path='' as $$
declare objetivo uuid; cita uuid; activa boolean; pagado numeric;
begin
    if tg_table_name='ventas' then objetivo:=new.tratamiento_id;
    else
        select v.tratamiento_id,v.cita_id,v.estado<>'Anulada' into objetivo,cita,activa from public.ventas v where v.id=new.venta_id and v.clinica_id=new.clinica_id;
        if cita is not null and activa and new.estado<>'Anulada' then
            update public.citas set estado=case when new.saldo=0 then 'Cobrada'::public.estado_cita_medica else 'Atendida'::public.estado_cita_medica end
                where id=cita and estado not in ('Cancelada','No asistió');
        end if;
    end if;
    if objetivo is not null then
        perform 1 from public.tratamientos where id=objetivo for update;
        select i.pagado into pagado from clinica_privada.importes_tratamiento(objetivo) i;
        update public.tratamientos set abonado=abonado_historico+pagado where id=objetivo;
    end if;
    return new;
end; $$;
revoke all on function clinica_privada.sincronizar_atencion_cobro() from public,anon,authenticated,service_role;
create trigger segunda5_venta_sincroniza after insert or update on public.ventas for each row execute function clinica_privada.sincronizar_atencion_cobro();
create trigger segunda5_cuenta_sincroniza after insert or update on public.cuentas_cobrar for each row execute function clinica_privada.sincronizar_atencion_cobro();

create function clinica_privada.validar_cita_con_cobro() returns trigger language plpgsql set search_path='' as $$
begin
    if new.estado in ('Cancelada','No asistió') and exists(select 1 from public.ventas where cita_id=new.id and estado<>'Anulada') then
        raise exception 'Anulá primero el cobro activo antes de cancelar la cita o marcar No asistió.' using errcode='22023'; end if;
    return new;
end; $$;
revoke all on function clinica_privada.validar_cita_con_cobro() from public,anon,authenticated,service_role;
create trigger segunda5_cita_cobro before update of estado on public.citas for each row execute function clinica_privada.validar_cita_con_cobro();
create function clinica_privada.validar_abono_atencion() returns trigger language plpgsql set search_path='' as $$
begin
    if exists(select 1 from public.cuentas_cobrar c join public.ventas v on v.id=c.venta_id and v.clinica_id=c.clinica_id
        join public.citas a on a.id=v.cita_id and a.clinica_id=v.clinica_id where c.id=new.cuenta_id and c.clinica_id=new.clinica_id and a.estado in ('Cancelada','No asistió')) then
        raise exception 'No se puede cobrar una cita cancelada o marcada como No asistió.' using errcode='22023'; end if;
    return new;
end; $$;
revoke all on function clinica_privada.validar_abono_atencion() from public,anon,authenticated,service_role;
create trigger segunda5_abono_atencion before insert on public.abonos_cuentas_cobrar for each row execute function clinica_privada.validar_abono_atencion();

-- El motor vigente conserva POS, cierres, existencias, deudas e idempotencia.
alter function clinica_privada.fase2_venta(public.usuarios_perfiles,jsonb,boolean) rename to venta_antes_segunda5;
revoke all on function clinica_privada.venta_antes_segunda5(public.usuarios_perfiles,jsonb,boolean) from public,anon,authenticated,service_role;
create function clinica_privada.fase2_venta(p public.usuarios_perfiles,d jsonb,es_abono boolean default false)
returns jsonb language plpgsql set search_path='' as $$
declare c public.citas%rowtype; t public.tratamientos%rowtype; objetivo uuid:=nullif(d->>'tratamiento_id','')::uuid; r jsonb; v public.ventas%rowtype;
begin
    if not es_abono and nullif(d->>'cita_id','') is not null then
        select * into c from public.citas where id=(d->>'cita_id')::uuid and clinica_id=p.clinica_id for update;
        if found and c.estado in ('Cancelada','No asistió') then raise exception 'No se puede cobrar una cita cancelada o marcada como No asistió.' using errcode='22023'; end if;
        if objetivo is not null and c.tratamiento_id is not null and objetivo<>c.tratamiento_id then raise exception 'La cita pertenece a otro tratamiento.' using errcode='22023'; end if;
        objetivo:=coalesce(objetivo,c.tratamiento_id);
    end if;
    if es_abono and objetivo is not null then raise exception 'Usá la cuenta para vincular el abono a su tratamiento.' using errcode='22023'; end if;
    if objetivo is not null then
        select * into t from public.tratamientos where id=objetivo and clinica_id=p.clinica_id for update;
        if not found or t.paciente_id is distinct from nullif(d->>'paciente_id','')::uuid then raise exception 'El tratamiento y el paciente no coinciden en tu clínica.' using errcode='42501'; end if;
        if d->>'tipo_cobro'='Producto' or nullif(d->>'producto_id','') is not null then raise exception 'El tratamiento se cobra separado de una venta de productos.' using errcode='22023'; end if;
    end if;
    r:=clinica_privada.venta_antes_segunda5(p,d,es_abono);
    if objetivo is not null then
        update public.ventas set tratamiento_id=objetivo where id=(r->'venta'->>'id')::uuid returning * into v;
        r:=jsonb_set(r,'{venta}',to_jsonb(v));
    end if;
    return r;
end; $$;
revoke all on function clinica_privada.fase2_venta(public.usuarios_perfiles,jsonb,boolean) from public,anon,authenticated,service_role;

-- La nueva referencia de venta no es una columna del abono: su vínculo se
-- conserva a través de la cuenta de origen, sin duplicar otra referencia.
create or replace function clinica_privada.fase2_abono_cobrar(p public.usuarios_perfiles,d jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare cuenta public.cuentas_cobrar%rowtype; resultado jsonb; abono jsonb; monto numeric; suma numeric;
begin
    select * into cuenta from public.cuentas_cobrar where id=(d->>'cuenta_id')::uuid and clinica_id=p.clinica_id for update;
    if not found then raise exception 'No se encontró la cuenta en tu clínica.' using errcode='42501'; end if;
    if cuenta.estado in ('Anulada','Pagada') then raise exception 'Esta cuenta está pagada o anulada.' using errcode='22023'; end if;
    suma:=clinica_privada.fase2_numero(d,'efectivo')+clinica_privada.fase2_numero(d,'tarjeta')+clinica_privada.fase2_numero(d,'transferencia');
    monto:=clinica_privada.fase2_numero(d,'monto',suma);
    if monto<=0 or monto<>suma or monto>cuenta.saldo then raise exception 'El abono debe coincidir con sus pagos y no superar el saldo.' using errcode='22023'; end if;
    resultado:=clinica_privada.fase2_venta(p,d||jsonb_build_object('tipo_cobro','Abono a cuenta','total',monto,'credito',0,
        'paciente_id',cuenta.paciente_id,'cliente_nombre',cuenta.paciente_nombre,'concepto','Abono: '||cuenta.concepto,'cita_id',null,'producto_id',null),true);
    abono:=clinica_privada.fase2_insertar('abonos_cuentas_cobrar',
        ((resultado->'venta')-array['id','tipo_cobro','cita_id','cliente_nombre','concepto','total','credito','metodo_pago','actualizado_en','tratamiento_id'])
        ||jsonb_build_object('cuenta_id',cuenta.id,'venta_id',resultado->'venta'->>'id','monto',monto,'metodo',resultado->'venta'->>'metodo_pago','estado','Activo','referencia',coalesce(d->>'referencia','')));
    update public.cuentas_cobrar set abonado=abonado+monto,saldo=saldo-monto,
        estado=case when saldo=monto then 'Pagada'::public.estado_cuenta_cobrar else 'Parcial'::public.estado_cuenta_cobrar end where id=cuenta.id returning * into cuenta;
    return jsonb_build_object('venta',resultado->'venta','abono',abono,'cuenta',to_jsonb(cuenta));
end; $$;

-- Un registro anterior cancelado no se reactiva al anular su cobro histórico.
alter function clinica_privada.fase3_anular_venta(public.usuarios_perfiles,uuid) rename to anular_venta_antes_segunda5;
revoke all on function clinica_privada.anular_venta_antes_segunda5(public.usuarios_perfiles,uuid) from public,anon,authenticated,service_role;
create function clinica_privada.fase3_anular_venta(p public.usuarios_perfiles,venta_id uuid) returns jsonb language plpgsql set search_path='' as $$
declare c public.citas%rowtype; r jsonb;
begin
    select a.* into c from public.citas a join public.ventas v on v.cita_id=a.id and v.clinica_id=a.clinica_id
        where v.id=venta_id and v.clinica_id=p.clinica_id for update of a;
    r:=clinica_privada.anular_venta_antes_segunda5(p,venta_id);
    if c.estado in ('Cancelada','No asistió') then update public.citas set estado=c.estado where id=c.id; end if;
    return r;
end; $$;
revoke all on function clinica_privada.fase3_anular_venta(public.usuarios_perfiles,uuid) from public,anon,authenticated,service_role;

create function clinica_privada.segunda5_ejecutar(operacion text,datos jsonb,solicitud uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p public.usuarios_perfiles%rowtype; previo clinica_privada.solicitudes_operacion%rowtype; t public.tratamientos%rowtype; r jsonb; total numeric;
begin
    if operacion is null or operacion not in ('tratamiento.crear','tratamiento.estado') then return clinica_privada.fase4_ejecutar(operacion,datos,solicitud); end if;
    if auth.uid() is null or solicitud is null or jsonb_typeof(datos) is distinct from 'object' then raise exception 'Solicitud o sesión inválida.' using errcode='42501'; end if;
    select * into p from public.usuarios_perfiles where auth_user_id=auth.uid() and estado='Activo';
    if not found or p.clinica_id is null or p.rol::text not in ('ADMIN','DOCTOR','RECEPCION') or not clinica_privada.acceso_permitido() then raise exception 'No tenés permiso para gestionar tratamientos.' using errcode='42501'; end if;
    perform pg_advisory_xact_lock(hashtextextended('operacion-clinica:'||p.clinica_id,0));
    select * into previo from clinica_privada.solicitudes_operacion where clinica_id=p.clinica_id and solicitud_id=solicitud;
    if found then
        if previo.perfil_id<>p.id or previo.operacion<>operacion or previo.datos<>datos then raise exception 'La solicitud ya se usó con otros datos.' using errcode='22023'; end if;
        return previo.resultado;
    end if;
    if operacion='tratamiento.crear' then
        total:=clinica_privada.fase2_numero(datos,'total');
        if clinica_privada.fase2_numero(datos,'abonado')<>0 then raise exception 'Registrá los pagos del tratamiento desde Caja.' using errcode='22023'; end if;
        if coalesce(btrim(datos->>'nombre'),'')='' then raise exception 'El nombre del tratamiento es obligatorio.' using errcode='22023'; end if;
        if not exists(select 1 from public.pacientes where id=(datos->>'paciente_id')::uuid and clinica_id=p.clinica_id) then raise exception 'El paciente no pertenece a tu clínica.' using errcode='42501'; end if;
        insert into public.tratamientos(clinica_id,paciente_id,fecha,nombre,descripcion,total,estado,creado_por)
        values(p.clinica_id,(datos->>'paciente_id')::uuid,(statement_timestamp() at time zone 'America/Guatemala')::date,btrim(datos->>'nombre'),coalesce(btrim(datos->>'descripcion'),''),total,
            coalesce(nullif(datos->>'estado',''),'Planificado')::public.estado_tratamiento,p.id) returning * into t;
    else
        update public.tratamientos set estado=(datos->>'estado')::public.estado_tratamiento where id=(datos->>'id')::uuid and clinica_id=p.clinica_id returning * into t;
        if not found then raise exception 'No se encontró el tratamiento en tu clínica.' using errcode='42501'; end if;
    end if;
    r:=to_jsonb(t);
    insert into clinica_privada.solicitudes_operacion(clinica_id,solicitud_id,perfil_id,operacion,datos,resultado) values(p.clinica_id,solicitud,p.id,operacion,datos,r);
    return r;
end; $$;
revoke all on function clinica_privada.segunda5_ejecutar(text,jsonb,uuid) from public,anon,service_role;
grant execute on function clinica_privada.segunda5_ejecutar(text,jsonb,uuid) to authenticated;
create or replace function public.ejecutar_operacion_clinica(p_operacion text,p_datos jsonb,p_solicitud uuid) returns jsonb
language sql security invoker set search_path='' as $$ select clinica_privada.segunda5_ejecutar(p_operacion,p_datos,p_solicitud); $$;

-- Solo información financiera necesaria para seleccionar el plan en Caja.
create function clinica_privada.tratamientos_cobro() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.usuarios_perfiles%rowtype; r jsonb;
begin
    select * into p from public.usuarios_perfiles where auth_user_id=auth.uid() and estado='Activo';
    if not found or p.clinica_id is null or p.rol::text not in ('ADMIN','CAJA','RECEPCION') or not clinica_privada.acceso_permitido() then raise exception 'No tenés permiso para consultar tratamientos de cobro.' using errcode='42501'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',t.id,'paciente_id',t.paciente_id,'paciente_nombre',a.nombre,'nombre',t.nombre,'total',t.total,'abonado',t.abonado,
        'abonado_historico',t.abonado_historico,'por_facturar',t.total-t.abonado_historico-coalesce(v.facturado,0)) order by a.nombre,t.nombre,t.id),'[]') into r
        from public.tratamientos t join public.pacientes a on a.id=t.paciente_id and a.clinica_id=t.clinica_id
        left join lateral(select sum(total) as facturado from public.ventas where tratamiento_id=t.id and estado<>'Anulada') v on true where t.clinica_id=p.clinica_id;
    return r;
end; $$;
revoke all on function clinica_privada.tratamientos_cobro() from public,anon,service_role;
grant execute on function clinica_privada.tratamientos_cobro() to authenticated;
create function public.listar_tratamientos_cobro() returns jsonb language sql stable security invoker set search_path='' as $$ select clinica_privada.tratamientos_cobro(); $$;
revoke all on function public.listar_tratamientos_cobro() from public,anon,service_role;
grant execute on function public.listar_tratamientos_cobro() to authenticated;

create or replace function clinica_privada.fase4_citas_cobro() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p public.usuarios_perfiles%rowtype; r jsonb;
begin
    select * into p from public.usuarios_perfiles where auth_user_id=auth.uid() and estado='Activo';
    if not found or p.clinica_id is null or p.rol::text not in ('ADMIN','CAJA','RECEPCION') or not clinica_privada.acceso_permitido() then raise exception 'No tenés permiso para consultar citas de cobro.' using errcode='42501'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'paciente_id',c.paciente_id,'paciente_nombre',c.paciente_nombre,
        'doctor_id',c.doctor_id,'doctor_nombre',c.doctor_nombre,'servicio_id',c.servicio_id,'servicio_nombre',c.servicio_nombre,
        'costo',c.costo,'fecha',c.fecha,'hora',c.hora,'estado',c.estado,'recurrencia',c.recurrencia,'creado_en',c.creado_en,'tratamiento_id',c.tratamiento_id)
        order by c.fecha,c.hora),'[]') into r from public.citas c where c.clinica_id=p.clinica_id;
    return r;
end; $$;
