-- Ejecutar COMPLETO como postgres. Solo fixtures aislados, todo con ROLLBACK.
begin;
create temporary table b2_ids(nombre text primary key,id uuid default gen_random_uuid());
create temporary table b2_datos(nombre text primary key,datos jsonb);
create temporary table b2_resultados(nombre text);
grant select on b2_ids to authenticated;
grant all on b2_datos,b2_resultados to authenticated;
create function pg_temp.id(text) returns uuid language sql stable as $$ select id from pg_temp.b2_ids where nombre=$1; $$;
create function pg_temp.dato(text) returns jsonb language sql stable as $$ select datos from pg_temp.b2_datos where nombre=$1; $$;
create function pg_temp.operar(text,jsonb,uuid default gen_random_uuid()) returns jsonb language sql as
$$ select public.ejecutar_operacion_clinica($1,$2,$3); $$;
create function pg_temp.comprobar(ok boolean,nombre text) returns void language plpgsql as $$
begin
    if ok is distinct from true then raise exception 'FALLO: %',nombre; end if;
    insert into pg_temp.b2_resultados values(nombre);
end; $$;
create function pg_temp.denegado(consulta text,codigo text,nombre text) returns void language plpgsql as $$
declare rechazado boolean := false;
begin
    begin execute consulta;
    exception when others then if sqlstate<>codigo then raise; end if; rechazado:=true; end;
    perform pg_temp.comprobar(rechazado,nombre);
end; $$;
insert into b2_ids(nombre) select unnest(array['clinica','otra','auth','perfil','paciente','ajeno','producto','proveedor','pos','solicitud']);
insert into public.clinicas(id,nombre,fecha_vencimiento)
values(pg_temp.id('clinica'),'Fixture B02/B05','2099-01-01'),(pg_temp.id('otra'),'Fixture B02/B05 ajena','2099-01-01');
insert into auth.users(id,email) values(pg_temp.id('auth'),pg_temp.id('auth')||'@fase2.invalid');
insert into public.usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol)
values(pg_temp.id('perfil'),pg_temp.id('auth'),pg_temp.id('clinica'),'Autor B02/B05','fase2',pg_temp.id('auth')||'@fase2.invalid','ADMIN');
insert into public.pacientes(id,clinica_id,nombre) values
(pg_temp.id('paciente'),pg_temp.id('clinica'),'Paciente B02/B05'),(pg_temp.id('ajeno'),pg_temp.id('otra'),'Paciente ajeno');
insert into public.productos_inventario(id,clinica_id,nombre,categoria,unidad,stock,costo_compra)
values(pg_temp.id('producto'),pg_temp.id('clinica'),'Producto B02/B05','Prueba','Unidad',10,5);
insert into public.proveedores(id,clinica_id,nombre) values(pg_temp.id('proveedor'),pg_temp.id('clinica'),'Proveedor B02/B05');
insert into public.pos_clinica(id,clinica_id,codigo,nombre,comision) values(pg_temp.id('pos'),pg_temp.id('clinica'),'POS-FASE2','POS',4);
select set_config('request.jwt.claim.sub',pg_temp.id('auth')::text,true);
set local role authenticated;

reset role;
create function pg_temp.pagar(d jsonb default '{}',solicitud uuid default gen_random_uuid()) returns jsonb language sql as $$
    select public.registrar_pago_suscripcion(jsonb_build_object('clinicaId',pg_temp.id('clinica'),'monto',25)||d,solicitud);
$$;
insert into b2_ids(nombre) values('suscripcion'),('solicitud_pago');
update public.usuarios_perfiles set rol='SUPER_ADMIN',clinica_id=null where id=pg_temp.id('perfil');
update public.clinicas set fecha_vencimiento='2028-01-31',estado='Suspendida' where id=pg_temp.id('clinica');
insert into public.suscripciones(id,clinica_id,fecha_vencimiento,estado) values(pg_temp.id('suscripcion'),pg_temp.id('clinica'),'2028-01-31','Suspendida');
set local role authenticated;
insert into b2_datos values('pago',pg_temp.pagar('{}',pg_temp.id('solicitud_pago')));
select pg_temp.comprobar(pg_temp.dato('pago')->>'nuevaFechaVencimiento'='2028-02-29','B02: fin de mes bisiesto');
select pg_temp.comprobar(pg_temp.dato('pago')->'clinica'->>'estado'='Activa' and pg_temp.dato('pago')->'suscripcion'->>'fecha_vencimiento'='2028-02-29','B02: clínica y suscripción renovadas juntas');
select pg_temp.comprobar(pg_temp.pagar('{}',pg_temp.id('solicitud_pago'))=pg_temp.dato('pago'),'B02: reintento conserva pago y ampliación');
select pg_temp.comprobar(pg_temp.pagar('{"meses":1,"moneda":" usd ","referencia":"","notas":""}',pg_temp.id('solicitud_pago'))=pg_temp.dato('pago'),'B02: normalización de valores por defecto');
select pg_temp.comprobar((select count(*)=1 from public.pagos_suscripcion where clinica_id=pg_temp.id('clinica')),'B02: un solo pago');
select pg_temp.comprobar((select count(*)=1 from public.auditoria where clinica_id=pg_temp.id('clinica') and modulo='SUPER_ADMIN'),'B02: una sola auditoría');
select pg_temp.comprobar((select registrado_por=pg_temp.id('perfil') from public.pagos_suscripcion where id=(pg_temp.dato('pago')->'pago'->>'id')::uuid),'B02: autor real del pago');
select pg_temp.denegado($q$select pg_temp.pagar('{"monto":30}',pg_temp.id('solicitud_pago'))$q$,'22023','B02: no se reutiliza UUID con otro monto');
select pg_temp.denegado($q$select pg_temp.pagar('{"meses":2}',pg_temp.id('solicitud_pago'))$q$,'22023','B02: no se reutiliza UUID con otros meses');
select pg_temp.denegado($q$select pg_temp.pagar(jsonb_build_object('clinicaId',pg_temp.id('otra')),pg_temp.id('solicitud_pago'))$q$,'22023','B02: no se reutiliza UUID con otra clínica');
do $$ declare d jsonb; begin
    for d in select value from jsonb_array_elements('[{"monto":0},{"monto":-1},{"monto":"NaN"},{"monto":"Infinity"},{"monto":1.001},{"meses":0},{"meses":1.5},{"meses":121},{"meses":"Infinity"}]') loop
        perform pg_temp.denegado(format('select pg_temp.pagar(%L::jsonb)',d),'22023','B02: importe o plazo inválido '||d::text);
    end loop;
end $$;
select pg_temp.denegado($q$insert into public.pagos_suscripcion(clinica_id,monto) values(pg_temp.id('clinica'),25)$q$,'42501','B02: el pago requiere RPC incluso para SUPER_ADMIN');

reset role;
-- El fallo se produce después del pago y ambas actualizaciones. Todo se revierte.
create function pg_temp.fallar_auditoria_pago() returns trigger language plpgsql as $$begin
    if new.clinica_id=pg_temp.id('clinica') and new.modulo='SUPER_ADMIN' then raise exception 'Fallo de auditoría B02' using errcode='PT500'; end if;
    return new;
end;$$;
create trigger prueba_b02_auditoria before insert on public.auditoria for each row execute function pg_temp.fallar_auditoria_pago();
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.pagar('{}',pg_temp.id('solicitud'))$q$,'PT500','B02: auditoría fallida impide confirmar el pago');
select pg_temp.comprobar((select count(*)=1 from public.pagos_suscripcion where clinica_id=pg_temp.id('clinica')),'B02: sin pago parcial tras fallo');
select pg_temp.comprobar((select fecha_vencimiento='2028-02-29' from public.suscripciones where id=pg_temp.id('suscripcion')),'B02: sin ampliación parcial tras fallo');
reset role;
select pg_temp.comprobar(not exists(select 1 from clinica_privada.solicitudes_operacion where clinica_id=pg_temp.id('clinica') and solicitud_id=pg_temp.id('solicitud')),'B02: sin solicitud confirmada tras fallo');
drop trigger prueba_b02_auditoria on public.auditoria;
set local role authenticated;
select pg_temp.comprobar(pg_temp.pagar('{}',pg_temp.id('solicitud'))->>'nuevaFechaVencimiento'='2028-03-29','B02: mismo intento se recupera después del fallo');

reset role;
update public.usuarios_perfiles set rol='ADMIN',clinica_id=pg_temp.id('clinica') where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.pagar()$q$,'42501','B02: ADMIN no registra pagos de suscripción');
select pg_temp.denegado($q$select pg_temp.pagar('{}',pg_temp.id('solicitud_pago'))$q$,'42501','B02: ADMIN no recupera pago previo de SUPER_ADMIN');
reset role;
update public.usuarios_perfiles set rol='CAJA' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.pagar()$q$,'42501','B02: CAJA no registra pagos de suscripción');
reset role;
update public.usuarios_perfiles set rol='DOCTOR' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.pagar()$q$,'42501','B02: DOCTOR no registra pagos de suscripción');
reset role;
update public.usuarios_perfiles set rol='RECEPCION' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.pagar()$q$,'42501','B02: RECEPCION no registra pagos de suscripción');

insert into b2_datos values('venta',pg_temp.operar('venta.registrar',jsonb_build_object('cliente_nombre','Fixture','concepto','B05','total',100,'efectivo',40,'credito',60)));
insert into b2_datos values('a',pg_temp.operar('abono.cobrar',jsonb_build_object('cuenta_id',pg_temp.dato('venta')->'cuenta'->>'id','efectivo',10)));
insert into b2_datos values('b',pg_temp.operar('abono.cobrar',jsonb_build_object('cuenta_id',pg_temp.dato('venta')->'cuenta'->>'id','efectivo',20)));
select pg_temp.comprobar((pg_temp.dato('a')->'abono'->>'orden_cobro')::int=1 and (pg_temp.dato('b')->'abono'->>'orden_cobro')::int=2,'B05: orden del servidor');
reset role;
update public.abonos_cuentas_cobrar set fecha='2026-01-01',hora='10:00',creado_en='2026-01-01T16:00:00Z' where clinica_id=pg_temp.id('clinica');
set local role authenticated;
insert into b2_datos values('recibo',public.obtener_recibo_abono((pg_temp.dato('b')->'abono'->>'id')::uuid));
select pg_temp.comprobar(jsonb_array_length(pg_temp.dato('recibo')->'abonosCuenta')=2 and (pg_temp.dato('recibo')->'abonosCuenta'->0->>'orden_cobro')::int=1,'B05: conserva orden aun con todas las fechas iguales');
select pg_temp.comprobar((pg_temp.dato('recibo')->'cuenta'->>'saldo')::numeric=30,'B05: cuenta conciliada');
reset role;
select pg_temp.denegado($q$update public.abonos_cuentas_cobrar set orden_cobro=99 where id=(pg_temp.dato('a')->'abono'->>'id')::uuid$q$,'42501','B05: orden inmutable');
set local role authenticated;
select pg_temp.operar('abono.anular',jsonb_build_object('id',pg_temp.dato('a')->'abono'->>'id'));
insert into b2_datos values('c',pg_temp.operar('abono.cobrar',jsonb_build_object('cuenta_id',pg_temp.dato('venta')->'cuenta'->>'id','efectivo',5)));
select pg_temp.comprobar((pg_temp.dato('c')->'abono'->>'orden_cobro')::int=3,'B05: anular no reutiliza secuencia');
reset role;
update public.usuarios_perfiles set clinica_id=pg_temp.id('otra') where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.comprobar(public.obtener_recibo_abono((pg_temp.dato('b')->'abono'->>'id')::uuid) is null,'B05: no se consulta recibo de otra clínica');
reset role;
update public.usuarios_perfiles set clinica_id=pg_temp.id('clinica'),rol='ADMIN' where id=pg_temp.id('perfil');
set local role authenticated;
insert into b2_datos values('volumen',pg_temp.operar('cuenta.crear','{"paciente_nombre":"Fixture","concepto":"Volumen B05","total":5000,"abonado":0,"saldo":5000}'));
reset role;
insert into public.abonos_cuentas_cobrar(clinica_id,cuenta_id,monto,efectivo) select pg_temp.id('clinica'),(pg_temp.dato('volumen')->>'id')::uuid,1,1 from generate_series(1,1205);
update public.cuentas_cobrar set abonado=1205,saldo=3795,estado='Parcial' where id=(pg_temp.dato('volumen')->>'id')::uuid;
set local role authenticated;
select pg_temp.comprobar(jsonb_array_length(public.obtener_recibo_abono((select id from public.abonos_cuentas_cobrar where cuenta_id=(pg_temp.dato('volumen')->>'id')::uuid and orden_cobro=1205))->'abonosCuenta')=1205,'B05: recibo con más de mil abonos completo');
reset role;
update public.clinicas set estado='Suspendida' where id=pg_temp.id('clinica');
set local role authenticated;
select pg_temp.comprobar(public.obtener_recibo_abono((pg_temp.dato('b')->'abono'->>'id')::uuid) is null,'B05: licencia suspendida bloquea recibo');
reset role;
select pg_temp.comprobar(not has_function_privilege('anon','public.registrar_pago_suscripcion(jsonb,uuid)','execute'),'B02: sin ejecución anónima');
select pg_temp.comprobar(not has_function_privilege('service_role','public.registrar_pago_suscripcion(jsonb,uuid)','execute'),'B02: identidad del solicitante obligatoria');
select count(*) as pruebas_correctas from b2_resultados;
rollback;
