-- B02: pago, renovación, auditoría e identidad de reintento se confirman juntos.
create function clinica_privada.registrar_pago_suscripcion(datos jsonb,solicitud uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.usuarios_perfiles%rowtype; c public.clinicas%rowtype; s public.suscripciones%rowtype;
    pago public.pagos_suscripcion%rowtype; previo clinica_privada.solicitudes_operacion%rowtype;
    objetivo uuid; monto numeric; meses_num numeric; meses integer; moneda text; metodo text; referencia text; notas text;
    hoy date := (statement_timestamp() at time zone 'America/Guatemala')::date;
    anterior date; vencimiento date; canon jsonb; resultado jsonb; antes jsonb;
begin
    if auth.uid() is null or solicitud is null or jsonb_typeof(datos) is distinct from 'object' then
        raise exception 'Solicitud o sesión inválida.' using errcode='42501';
    end if;
    select * into p from public.usuarios_perfiles where auth_user_id=auth.uid() and estado='Activo';
    if not found or p.rol<>'SUPER_ADMIN' then raise exception 'No tenés permiso para registrar pagos.' using errcode='42501'; end if;
    objetivo := nullif(datos->>'clinicaId','')::uuid;
    monto := (datos->>'monto')::numeric;
    meses_num := coalesce((datos->>'meses')::numeric,1);
    moneda := upper(coalesce(nullif(btrim(datos->>'moneda'),''),'USD'));
    metodo := coalesce(nullif(btrim(datos->>'metodoPago'),''),'Transferencia');
    referencia := coalesce(btrim(datos->>'referencia'),''); notas := coalesce(btrim(datos->>'notas'),'');
    if objetivo is null or monto is null or monto::text in ('NaN','Infinity','-Infinity') or monto<=0 or monto>9999999999.99
        or monto<>round(monto,2) or meses_num::text in ('NaN','Infinity','-Infinity') or meses_num not between 1 and 120
        or meses_num<>trunc(meses_num) or moneda !~ '^[A-Z]{3}$' or length(metodo)>80 or length(referencia)>255 or length(notas)>4000 then
        raise exception 'Indicá clínica, monto positivo con hasta dos decimales, moneda y entre 1 y 120 meses enteros.' using errcode='22023';
    end if;
    meses:=meses_num::integer;
    canon:=jsonb_build_object('clinicaId',objetivo,'monto',monto,'moneda',moneda,'metodoPago',metodo,'referencia',referencia,'meses',meses,'notas',notas);
    -- La misma solicitud no puede reutilizarse con otra clínica ni otro autor.
    perform pg_advisory_xact_lock(hashtextextended('solicitud-pago:'||solicitud,0));
    perform pg_advisory_xact_lock(hashtextextended('operacion-clinica:'||objetivo,0));
    select * into previo from clinica_privada.solicitudes_operacion where solicitud_id=solicitud and operacion='suscripcion.registrar_pago';
    if found then
        if previo.perfil_id<>p.id then raise exception 'La solicitud pertenece a otro autor.' using errcode='42501'; end if;
        if previo.datos<>canon then raise exception 'El identificador de reintento ya se usó con otros datos.' using errcode='22023'; end if;
        return previo.resultado;
    end if;
    select * into c from public.clinicas where id=objetivo for update;
    if not found then raise exception 'No se encontró la clínica.' using errcode='PT404'; end if;
    select * into s from public.suscripciones where clinica_id=objetivo order by creada_en desc,id desc limit 1 for update;
    if not found then raise exception 'La clínica no tiene suscripción registrada.' using errcode='PT404'; end if;
    antes:=jsonb_build_object('clinica',to_jsonb(c),'suscripcion',to_jsonb(s));
    anterior:=greatest(s.fecha_vencimiento,c.fecha_vencimiento);
    vencimiento:=(greatest(anterior,hoy)+make_interval(months=>meses))::date;
    insert into public.pagos_suscripcion(clinica_id,suscripcion_id,fecha_pago,monto,moneda,metodo_pago,referencia,estado,registrado_por,notas)
    values(objetivo,s.id,hoy,monto,moneda,metodo,referencia,'Pagado',p.id,coalesce(nullif(notas,''),'Pago registrado desde SUPER_ADMIN. Extiende '||meses||' mes(es).')) returning * into pago;
    update public.suscripciones set estado='Activa',fecha_vencimiento=vencimiento,ultimo_pago=hoy,
        notas='Último pago registrado el '||hoy||'. Próximo vencimiento '||vencimiento||'.' where id=s.id returning * into s;
    update public.clinicas set estado='Activa',fecha_vencimiento=vencimiento,plan=s.plan where id=objetivo returning * into c;
    resultado:=jsonb_build_object('ok',true,'mensaje','Pago registrado correctamente. Nueva fecha de vencimiento: '||vencimiento||'.',
        'pago',to_jsonb(pago),'clinica',to_jsonb(c),'suscripcion',to_jsonb(s),'vencimientoAnterior',anterior,'nuevaFechaVencimiento',vencimiento);
    insert into public.auditoria(clinica_id,modulo,accion,detalle,referencia_id,datos_anteriores,datos_nuevos,nivel)
    values(objetivo,'SUPER_ADMIN','Pago de suscripción registrado','Pago de '||moneda||' '||monto||' para '||c.nombre||'. Vencimiento: '||anterior||' → '||vencimiento,
        pago.id::text,antes,resultado,'Éxito');
    insert into clinica_privada.solicitudes_operacion(clinica_id,solicitud_id,perfil_id,operacion,datos,resultado)
    values(objetivo,solicitud,p.id,'suscripcion.registrar_pago',canon,resultado);
    return resultado;
end; $$;
revoke all on function clinica_privada.registrar_pago_suscripcion(jsonb,uuid) from public,anon,service_role;
grant execute on function clinica_privada.registrar_pago_suscripcion(jsonb,uuid) to authenticated;
create unique index segunda2_pago_solicitud on clinica_privada.solicitudes_operacion(solicitud_id) where operacion='suscripcion.registrar_pago';
create function public.registrar_pago_suscripcion(p_datos jsonb,p_solicitud uuid) returns jsonb
language sql security invoker set search_path='' as $$ select clinica_privada.registrar_pago_suscripcion(p_datos,p_solicitud); $$;
revoke all on function public.registrar_pago_suscripcion(jsonb,uuid) from public,anon,service_role;
grant execute on function public.registrar_pago_suscripcion(jsonb,uuid) to authenticated;
revoke insert,update,delete,truncate on public.pagos_suscripcion from anon,authenticated,service_role;

-- B05: secuencia financiera asignada bajo el bloqueo de la cuenta. Los abonos
-- anteriores conservan NULL: no se inventa su orden ni se reescriben importes.
alter table public.abonos_cuentas_cobrar add column orden_cobro integer check (orden_cobro>0);
create unique index segunda2_abono_orden on public.abonos_cuentas_cobrar(cuenta_id,orden_cobro);
create function clinica_privada.ordenar_abono() returns trigger language plpgsql set search_path='' as $$
begin
    if tg_op='UPDATE' then
        if new.orden_cobro is distinct from old.orden_cobro then
            raise exception 'El orden del abono no se puede modificar.' using errcode='42501';
        end if;
        return new;
    end if;
    perform 1 from public.cuentas_cobrar where id=new.cuenta_id and clinica_id=new.clinica_id for update;
    if not found then raise exception 'La cuenta del abono no pertenece a la clínica.' using errcode='42501'; end if;
    select coalesce(max(orden_cobro),0)+1 into new.orden_cobro from public.abonos_cuentas_cobrar where cuenta_id=new.cuenta_id;
    return new;
end; $$;
revoke all on function clinica_privada.ordenar_abono() from public,anon,authenticated,service_role;
create trigger segunda2_orden_abono before insert or update on public.abonos_cuentas_cobrar for each row execute function clinica_privada.ordenar_abono();

-- Una sola instantánea con todos los abonos de la cuenta, sin búsquedas globales
-- ni truncamiento de filas del API. SECURITY INVOKER mantiene RLS y licencia.
create function public.obtener_recibo_abono(p_abono_id uuid) returns jsonb language sql stable security invoker set search_path='' as $$
    select jsonb_build_object('abono',to_jsonb(a),'cuenta',to_jsonb(c),'abonosCuenta',
        (select coalesce(jsonb_agg(to_jsonb(h) order by h.orden_cobro nulls first,h.fecha,h.hora,h.creado_en,h.id),'[]'::jsonb)
            from public.abonos_cuentas_cobrar h where h.cuenta_id=c.id and h.clinica_id=c.clinica_id))
    from public.abonos_cuentas_cobrar a join public.cuentas_cobrar c on c.id=a.cuenta_id and c.clinica_id=a.clinica_id
    where a.id=p_abono_id and a.clinica_id=public.mi_clinica_id();
$$;
revoke all on function public.obtener_recibo_abono(uuid) from public,anon,service_role;
grant execute on function public.obtener_recibo_abono(uuid) to authenticated;
