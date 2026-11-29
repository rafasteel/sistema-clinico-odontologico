-- B01: catálogo y ajustes manuales exclusivamente para ADMIN.
-- La autorización precede al ledger: un cambio de rol también bloquea reintentos.
-- Venta y anulación conservan sus movimientos internos atómicos de existencias.
create or replace function clinica_privada.fase2_ejecutar_base(operacion text,datos jsonb,solicitud uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p public.usuarios_perfiles%rowtype; roles text[]; previo clinica_privada.solicitudes_operacion%rowtype;
    resultado jsonb; venta public.ventas%rowtype; cuenta public.cuentas_cobrar%rowtype;
    compra public.compras_proveedores%rowtype; presupuesto public.presupuestos%rowtype;
    producto public.productos_inventario%rowtype; total numeric; abonado numeric; saldo numeric; concepto text;
begin
    if auth.uid() is null or solicitud is null or jsonb_typeof(datos) is distinct from 'object' then
        raise exception 'Solicitud o sesión inválida.' using errcode='42501';
    end if;
    select * into p from public.usuarios_perfiles where auth_user_id=auth.uid() and estado='Activo';
    if not found or p.clinica_id is null or not clinica_privada.acceso_permitido() then
        raise exception 'No tenés acceso activo a esta clínica.' using errcode='42501';
    end if;
    roles := case
        when operacion in ('venta.registrar','venta.anular','cuenta.crear','cuenta.estado','cuenta.anular',
            'abono.cobrar')
            then array['ADMIN','CAJA','RECEPCION']
        when operacion in ('compra.registrar','compra.anular','abono.pagar') then array['ADMIN','CAJA']
        when operacion in ('presupuesto.crear','presupuesto.estado','odontograma.guardar') then array['ADMIN','DOCTOR','RECEPCION']
        when operacion='presupuesto.convertir' then array['ADMIN','RECEPCION']
        when operacion in ('producto.crear','producto.actualizar','producto.estado',
            'inventario.movimiento','inventario.revertir','presupuesto.eliminar') then array['ADMIN']
    end;
    if roles is null or not (p.rol::text=any(roles)) then raise exception 'No tenés permiso para esta operación.' using errcode='42501'; end if;
    -- Serializar escrituras breves por clinica evita ordenes de bloqueo
    -- contradictorios entre compras, cobros y anulaciones; otras clinicas
    -- continúan en paralelo. Los registros afectados tambien usan FOR UPDATE.
    perform pg_advisory_xact_lock(hashtextextended('operacion-clinica:'||p.clinica_id,0));
    select * into previo from clinica_privada.solicitudes_operacion where clinica_id=p.clinica_id and solicitud_id=solicitud;
    if found then
        if previo.perfil_id<>p.id or previo.operacion<>operacion or previo.datos<>datos then
            raise exception 'El identificador de reintento ya se usó con otros datos.' using errcode='22023';
        end if;
        return previo.resultado;
    end if;
    case operacion
    when 'venta.registrar' then resultado := clinica_privada.fase2_venta(p,datos);
    when 'abono.cobrar' then resultado := clinica_privada.fase2_abono_cobrar(p,datos);
    when 'inventario.movimiento' then resultado := clinica_privada.fase2_movimiento(p,datos - 'reversion_de');
    when 'inventario.revertir' then
        -- No se permite reponer existencias de una venta que sigue activa.
        select * into venta from public.ventas where id=(datos->>'referencia')::uuid and clinica_id=p.clinica_id for update;
        if not found or venta.estado<>'Anulada' then raise exception 'Solo se puede revertir stock de una venta anulada.' using errcode='22023'; end if;
        resultado := clinica_privada.fase2_revertir_stock(p,datos->>'referencia');
    when 'producto.crear' then resultado := clinica_privada.fase2_producto(p,datos,true);
    when 'producto.actualizar' then resultado := clinica_privada.fase2_producto(p,datos,false);
    when 'producto.estado' then
        select * into producto from public.productos_inventario where id=(datos->>'id')::uuid and clinica_id=p.clinica_id for update;
        if not found then raise exception 'No se encontró el producto.' using errcode='42501'; end if;
        update public.productos_inventario set estado=coalesce(nullif(datos->>'estado','')::public.estado_producto_inventario,
            case when producto.estado='Activo' then 'Inactivo'::public.estado_producto_inventario else 'Activo'::public.estado_producto_inventario end)
        where id=producto.id returning to_jsonb(productos_inventario.*) into resultado;
    when 'compra.registrar' then resultado := clinica_privada.fase2_compra(p,datos);
    when 'abono.pagar' then resultado := clinica_privada.fase2_abono_pagar(p,datos);
    when 'compra.anular' then
        select * into compra from public.compras_proveedores where id=(datos->>'id')::uuid and clinica_id=p.clinica_id for update;
        if not found then raise exception 'No se encontró la compra.' using errcode='42501'; end if;
        if compra.estado<>'Anulada' then
            if compra.producto_id is not null then
                perform clinica_privada.fase2_movimiento(p,jsonb_build_object('producto_id',compra.producto_id,
                    'tipo','Salida','cantidad',compra.cantidad,'costo_unitario',compra.costo_unitario,
                    'motivo','Anulación de compra','referencia','ANULACION-'||compra.id));
            end if;
            update public.gastos set estado='Anulado' where clinica_id=p.clinica_id and
                (id=compra.gasto_id or id in (select gasto_id from public.abonos_cuentas_pagar where cuenta_id=compra.cuenta_pagar_id and clinica_id=p.clinica_id));
            update public.abonos_cuentas_pagar set estado='Anulado' where cuenta_id=compra.cuenta_pagar_id and clinica_id=p.clinica_id;
            update public.cuentas_pagar set saldo=0,estado='Anulada' where id=compra.cuenta_pagar_id and clinica_id=p.clinica_id;
            update public.compras_proveedores set estado='Anulada' where id=compra.id returning * into compra;
        end if;
        resultado := to_jsonb(compra);
    when 'venta.anular' then
        select * into venta from public.ventas where id=(datos->>'id')::uuid and clinica_id=p.clinica_id for update;
        if not found then raise exception 'No se encontró la venta.' using errcode='42501'; end if;
        if venta.estado<>'Anulada' then
            update public.ventas set estado='Anulada' where id=venta.id returning * into venta;
            update public.cuentas_cobrar set estado='Anulada' where venta_id=venta.id and clinica_id=p.clinica_id;
            if venta.cita_id is not null then update public.citas set estado='Atendida' where id=venta.cita_id and clinica_id=p.clinica_id; end if;
            perform clinica_privada.fase2_revertir_stock(p,venta.id::text);
        end if;
        resultado := to_jsonb(venta);
    when 'cuenta.crear' then
        total := clinica_privada.fase2_numero(datos,'total'); abonado := clinica_privada.fase2_numero(datos,'abonado');
        saldo := clinica_privada.fase2_numero(datos,'saldo',total-abonado);
        if total<=0 or saldo<0 or abonado+saldo<>total or coalesce(btrim(datos->>'paciente_nombre'),'')='' or coalesce(btrim(datos->>'concepto'),'')='' then
            raise exception 'Total, abonado y saldo de la cuenta no son coherentes.' using errcode='22023';
        end if;
        if nullif(datos->>'venta_id','') is not null then
            select * into venta from public.ventas where id=(datos->>'venta_id')::uuid and clinica_id=p.clinica_id for update;
            if not found or venta.estado='Anulada' or venta.total<>total or venta.credito<>saldo then
                raise exception 'La cuenta no coincide con su venta.' using errcode='22023';
            end if;
        end if;
        resultado := clinica_privada.fase2_insertar('cuentas_cobrar',jsonb_build_object(
            'clinica_id',p.clinica_id,'venta_id',nullif(datos->>'venta_id','')::uuid,'paciente_id',nullif(datos->>'paciente_id','')::uuid,
            'paciente_nombre',btrim(datos->>'paciente_nombre'),'concepto',btrim(datos->>'concepto'),'total',total,'abonado',abonado,'saldo',saldo,
            'fecha',coalesce(nullif(datos->>'fecha','')::date,(statement_timestamp() at time zone 'America/Guatemala')::date),
            'fecha_vencimiento',nullif(datos->>'fecha_vencimiento','')::date,
            'estado',case when saldo=0 then 'Pagada' when abonado>0 then 'Parcial' else 'Pendiente' end,'creado_por',p.id));
    when 'cuenta.estado','cuenta.anular' then
        select * into cuenta from public.cuentas_cobrar where id=(datos->>'id')::uuid and clinica_id=p.clinica_id for update;
        if not found then raise exception 'No se encontró la cuenta.' using errcode='42501'; end if;
        update public.cuentas_cobrar set estado=case
            when operacion='cuenta.anular' or cuenta.estado='Anulada' then 'Anulada'::public.estado_cuenta_cobrar
            when cuenta.saldo=0 then 'Pagada'::public.estado_cuenta_cobrar
            when cuenta.abonado>0 then 'Parcial'::public.estado_cuenta_cobrar else 'Pendiente'::public.estado_cuenta_cobrar end
        where id=cuenta.id returning to_jsonb(cuentas_cobrar.*) into resultado;
    when 'presupuesto.crear' then resultado := clinica_privada.fase2_presupuesto(p,datos);
    when 'presupuesto.convertir','presupuesto.estado','presupuesto.eliminar' then
        select * into presupuesto from public.presupuestos where id=(datos->>'id')::uuid and clinica_id=p.clinica_id for update;
        if not found then raise exception 'No se encontró el presupuesto.' using errcode='42501'; end if;
        if operacion='presupuesto.convertir' then
            if presupuesto.estado::text='Rechazado' then raise exception 'No se puede convertir un presupuesto rechazado.' using errcode='22023'; end if;
            if presupuesto.estado::text<>'Convertido a venta' then
                select string_agg(nombre,', ' order by orden) into concepto from public.presupuesto_items where presupuesto_id=presupuesto.id;
                resultado := clinica_privada.fase2_venta(p,jsonb_build_object('tipo_cobro','Presupuesto convertido',
                    'paciente_id',presupuesto.paciente_id,'cliente_nombre',presupuesto.paciente_nombre,
                    'concepto',coalesce(nullif(left(concepto,180),''),'Presupuesto '||presupuesto.id),
                    'total',presupuesto.total,'credito',presupuesto.total,
                    'observaciones','Venta generada desde presupuesto '||presupuesto.id));
                update public.presupuestos set estado='Convertido a venta',venta_id=(resultado->'venta'->>'id')::uuid,
                    cuenta_cobrar_id=(resultado->'cuenta'->>'id')::uuid where id=presupuesto.id returning * into presupuesto;
            end if;
            resultado := jsonb_build_object('venta_id',presupuesto.venta_id,'cuenta_cobrar_id',presupuesto.cuenta_cobrar_id);
        else
            if presupuesto.estado::text='Convertido a venta' then raise exception 'Un presupuesto convertido conserva su vínculo con la venta.' using errcode='22023'; end if;
            if operacion='presupuesto.eliminar' then delete from public.presupuestos where id=presupuesto.id; resultado := 'null';
            else
                if coalesce(datos->>'estado','') not in ('Pendiente','Aprobado','Rechazado') then raise exception 'Estado inválido.' using errcode='22023'; end if;
                update public.presupuestos set estado=(datos->>'estado')::public.estado_presupuesto where id=presupuesto.id returning to_jsonb(presupuestos.*) into resultado;
            end if;
        end if;
    when 'odontograma.guardar' then resultado := clinica_privada.fase2_odontograma(p,datos);
    else raise exception 'Operación no admitida.' using errcode='22023';
    end case;
    insert into clinica_privada.solicitudes_operacion(clinica_id,solicitud_id,perfil_id,operacion,datos,resultado)
    values(p.clinica_id,solicitud,p.id,operacion,datos,coalesce(resultado,'null'::jsonb));
    return resultado;
end; $$;

revoke all on function clinica_privada.fase2_ejecutar_base(text,jsonb,uuid) from public,anon,authenticated,service_role;
