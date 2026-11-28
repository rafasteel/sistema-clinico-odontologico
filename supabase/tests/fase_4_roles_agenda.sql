-- Ejecutar COMPLETO como postgres. Solo fixtures aislados, todo con ROLLBACK.
begin;
create temporary table fase4_ids(nombre text primary key,id uuid default gen_random_uuid());
create temporary table fase4_datos(nombre text primary key,datos jsonb);
create temporary table fase4_resultados(nombre text);
grant select on fase4_ids to authenticated;
grant all on fase4_datos,fase4_resultados to authenticated;
create function pg_temp.id(text) returns uuid language sql stable as $$ select id from pg_temp.fase4_ids where nombre=$1; $$;
create function pg_temp.dato(text) returns jsonb language sql stable as $$ select datos from pg_temp.fase4_datos where nombre=$1; $$;
create function pg_temp.operar(text,jsonb,uuid default gen_random_uuid()) returns jsonb language sql as
$$ select public.ejecutar_operacion_clinica($1,$2,$3); $$;
create function pg_temp.comprobar(ok boolean,nombre text) returns void language plpgsql as $$
begin
    if ok is distinct from true then raise exception 'FALLO: %',nombre; end if;
    insert into pg_temp.fase4_resultados values(nombre);
end; $$;
create function pg_temp.denegado(consulta text,codigo text,nombre text) returns void language plpgsql as $$
declare rechazado boolean := false;
begin
    begin execute consulta;
    exception when others then if sqlstate<>codigo then raise; end if; rechazado:=true; end;
    perform pg_temp.comprobar(rechazado,nombre);
end; $$;
insert into fase4_ids(nombre) select unnest(array['clinica','otra','auth','perfil','paciente','ajeno','producto','proveedor','pos','solicitud','doctor','servicio']);
insert into public.clinicas(id,nombre,fecha_vencimiento)
values(pg_temp.id('clinica'),'Fixture fase 4','2099-01-01'),(pg_temp.id('otra'),'Fixture fase 4 ajena','2099-01-01');
insert into auth.users(id,email) values(pg_temp.id('auth'),pg_temp.id('auth')||'@fase4.invalid');
insert into public.usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol)
values(pg_temp.id('perfil'),pg_temp.id('auth'),pg_temp.id('clinica'),'Autor fase 4','fase4',pg_temp.id('auth')||'@fase4.invalid','ADMIN');
insert into public.pacientes(id,clinica_id,nombre) values
(pg_temp.id('paciente'),pg_temp.id('clinica'),'Paciente fase 4'),(pg_temp.id('ajeno'),pg_temp.id('otra'),'Paciente ajeno');
insert into public.productos_inventario(id,clinica_id,nombre,categoria,unidad,stock,costo_compra)
values(pg_temp.id('producto'),pg_temp.id('clinica'),'Producto fase 4','Prueba','Unidad',10,5);
insert into public.proveedores(id,clinica_id,nombre) values(pg_temp.id('proveedor'),pg_temp.id('clinica'),'Proveedor fase 4');
insert into public.pos_clinica(id,clinica_id,codigo,nombre,comision) values(pg_temp.id('pos'),pg_temp.id('clinica'),'POS-FASE2','POS',4);
insert into public.doctores(id,clinica_id,nombre) values(pg_temp.id('doctor'),pg_temp.id('clinica'),'Doctor fase 4');
insert into public.servicios(id,clinica_id,nombre) values(pg_temp.id('servicio'),pg_temp.id('clinica'),'Servicio fase 4');
select set_config('request.jwt.claim.sub',pg_temp.id('auth')::text,true);
set local role authenticated;

insert into fase4_datos values('base',jsonb_build_object('paciente_id',pg_temp.id('paciente'),'doctor_id',pg_temp.id('doctor'),'servicio_id',pg_temp.id('servicio'),'fecha','2028-01-31','hora','09:00','duracion_minutos',30,'costo',100,'observaciones','Dato privado'));
insert into fase4_datos values('serie',pg_temp.operar('cita.crear',pg_temp.dato('base')||'{"recurrencia":"Mensual","cantidad_repeticiones":4}',pg_temp.id('solicitud')));
select pg_temp.comprobar(pg_temp.dato('serie')->0->>'fecha'='2028-01-31' and pg_temp.dato('serie')->1->>'fecha'='2028-02-29' and pg_temp.dato('serie')->2->>'fecha'='2028-03-31' and pg_temp.dato('serie')->3->>'fecha'='2028-04-30','Recurrencia mensual anclada y bisiesto');
select pg_temp.comprobar(pg_temp.dato('serie')->3->>'cita_origen_id'=pg_temp.dato('serie')->0->>'id','Serie vinculada atómicamente');
select pg_temp.comprobar(pg_temp.operar('cita.crear',pg_temp.dato('base')||'{"recurrencia":"Mensual","cantidad_repeticiones":4}',pg_temp.id('solicitud'))=pg_temp.dato('serie'),'Reintento sin duplicados');
select pg_temp.denegado($q$select pg_temp.operar('cita.crear',pg_temp.dato('base')||'{"hora":"09:20"}')$q$,'PT409','Solapamiento parcial rechazado');
select pg_temp.denegado($q$select pg_temp.operar('cita.crear',pg_temp.dato('base')||'{"hora":"08:50"}')$q$,'PT409','Solapamiento por inicio anterior rechazado');
insert into fase4_datos values('contigua',pg_temp.operar('cita.crear',pg_temp.dato('base')||'{"hora":"09:30"}'));
select pg_temp.comprobar(jsonb_array_length(pg_temp.dato('contigua'))=1,'Horario contiguo permitido');
select pg_temp.denegado($q$select pg_temp.operar('cita.crear',pg_temp.dato('base')||'{"fecha":"2027-12-31","recurrencia":"Mensual","cantidad_repeticiones":4}')$q$,'PT409','Conflicto tardío revierte serie');
select pg_temp.comprobar((select count(*)=5 from citas where clinica_id=pg_temp.id('clinica')),'Serie fallida no dejó citas parciales');
select pg_temp.denegado($q$select pg_temp.operar('cita.actualizar',jsonb_build_object('id',pg_temp.dato('serie')->0->>'id','version_esperada','2000-01-01','hora','11:00'))$q$,'PT409','Versión anterior rechazada');
select pg_temp.denegado($q$select pg_temp.operar('cita.actualizar',jsonb_build_object('id',gen_random_uuid(),'estado','Cancelada'))$q$,'42501','No existe éxito con cero filas');
select pg_temp.denegado($q$select pg_temp.operar('cita.crear',pg_temp.dato('base')||jsonb_build_object('paciente_id',pg_temp.id('ajeno')))$q$,'42501','Paciente ajeno rechazado');
select pg_temp.denegado($q$select pg_temp.operar('cita.crear',pg_temp.dato('base')||'{"hora":"23:55","duracion_minutos":30}')$q$,'22023','Cita fuera del día rechazada');
select pg_temp.denegado($q$select pg_temp.operar('cita.crear',pg_temp.dato('base')||'{"duracion_minutos":0}')$q$,'22023','Duración cero rechazada');
select pg_temp.denegado($q$select pg_temp.operar('cita.crear',pg_temp.dato('base')||'{"estado":"Cobrada"}')$q$,'22023','Agenda no suplanta el cobro');
select pg_temp.denegado($q$update citas set hora='11:00' where id=(pg_temp.dato('serie')->0->>'id')::uuid$q$,'42501','No se omite la transacción con escritura directa');
select pg_temp.operar('cita.actualizar',jsonb_build_object('id',pg_temp.dato('serie')->0->>'id','estado','Cancelada'));
insert into fase4_datos values('reemplazo',pg_temp.operar('cita.crear',pg_temp.dato('base')));
select pg_temp.denegado($q$select pg_temp.operar('cita.actualizar',jsonb_build_object('id',pg_temp.dato('serie')->0->>'id','estado','Confirmada'))$q$,'PT409','Reactivar verifica el horario liberado');
reset role;
update usuarios_perfiles set rol='DOCTOR' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.comprobar((pg_temp.operar('cita.actualizar',jsonb_build_object('id',pg_temp.dato('reemplazo')->0->>'id','estado','Confirmada'))->>'estado')='Confirmada','Doctor confirma');
with cambios as (update doctores set nombre='Prohibido' where id=pg_temp.id('doctor') returning id)
select pg_temp.comprobar((select count(*)=0 from cambios),'Doctor no modifica catálogos');
reset role;
update usuarios_perfiles set rol='RECEPCION' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.comprobar(jsonb_array_length(pg_temp.operar('cita.crear',pg_temp.dato('base')||'{"hora":"11:00"}'))=1,'Recepción crea citas');
reset role;
update usuarios_perfiles set rol='CAJA' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.comprobar(jsonb_array_length(public.listar_citas_cobro())=7,'Caja lee catálogo de citas de su clínica');
select pg_temp.comprobar(not (public.listar_citas_cobro()->0 ? 'observaciones') and not (public.listar_citas_cobro()->0 ? 'confirmacion_token'),'Caja no recibe información clínica ni tokens');
select pg_temp.comprobar((select count(*)=0 from pacientes) and (select count(*)=0 from citas),'Caja no accede al expediente completo');
select pg_temp.denegado($q$select pg_temp.operar('cita.crear',pg_temp.dato('base')||'{"hora":"12:00"}')$q$,'42501','Caja no modifica agenda');
select pg_temp.denegado($q$select pg_temp.operar('cita.crear',pg_temp.dato('base')||'{"recurrencia":"Mensual","cantidad_repeticiones":4}',pg_temp.id('solicitud'))$q$,'42501','Rol degradado no repite creación autorizada antes');
insert into fase4_datos values('venta',pg_temp.operar('venta.registrar',jsonb_build_object('cita_id',pg_temp.dato('reemplazo')->0->>'id','paciente_id',pg_temp.id('paciente'),'cliente_nombre','Prueba','concepto','Cita','total',100,'efectivo',100)));
select pg_temp.comprobar(pg_temp.dato('venta')->'venta'->>'cita_id'=pg_temp.dato('reemplazo')->0->>'id','Caja cobra la cita desde lectura mínima');
reset role;
update usuarios_perfiles set rol='ADMIN' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.operar('cita.actualizar',jsonb_build_object('id',pg_temp.dato('reemplazo')->0->>'id','estado','Cancelada'))$q$,'PT409','Cobro activo protege la cita');
reset role;
insert into fase4_ids(nombre) values('doctor_homonimo'),('paciente_homonimo');
insert into doctores(id,clinica_id,nombre) values(pg_temp.id('doctor_homonimo'),pg_temp.id('clinica'),'Doctor fase 4');
insert into pacientes(id,clinica_id,nombre) values(pg_temp.id('paciente_homonimo'),pg_temp.id('clinica'),'Paciente fase 4');
set local role authenticated;
select pg_temp.comprobar(jsonb_array_length(pg_temp.operar('cita.crear',pg_temp.dato('base')||jsonb_build_object('doctor_id',pg_temp.id('doctor_homonimo'),'paciente_id',pg_temp.id('paciente_homonimo'))))=1,'Personas distintas con igual nombre no producen falsos conflictos');
reset role;
select count(*) as pruebas_correctas from fase4_resultados;
rollback;
