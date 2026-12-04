-- Ejecutar completo. Fixtures aislados y ROLLBACK; Storage solo se consulta.
-- Archivos reales, fallo de remove y RLS de Storage se prueban con su API.
begin;
create temporary table b3_ids(nombre text primary key,id uuid default gen_random_uuid());
create temporary table b3_resultados(nombre text);
create temporary table b3_datos(datos jsonb);
grant select on b3_ids to authenticated;
grant all on b3_resultados,b3_datos to authenticated;
create function pg_temp.id(text) returns uuid language sql stable as $$select id from pg_temp.b3_ids where nombre=$1;$$;
create function pg_temp.comprobar(ok boolean,nombre text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FALLO: %',nombre; end if; insert into pg_temp.b3_resultados values(nombre); end; $$;
create function pg_temp.denegado(consulta text,codigo text,nombre text) returns void language plpgsql as $$
declare rechazo boolean:=false;
begin begin execute consulta; exception when others then if sqlstate<>codigo then raise; end if; rechazo:=true; end;
perform pg_temp.comprobar(rechazo,nombre); end; $$;
create function pg_temp.operar(accion text default 'solicitar',nombre text default 'doc') returns jsonb language sql as $$
select public.gestionar_eliminacion_documento(pg_temp.id(nombre),accion); $$;
insert into b3_ids(nombre) select unnest(array['clinica','otra','auth','perfil','paciente','ajeno','doc','docAjeno','noExiste']);
insert into public.clinicas(id,nombre,fecha_vencimiento) values(pg_temp.id('clinica'),'Fixture B03','2099-01-01'),(pg_temp.id('otra'),'Fixture B03 ajena','2099-01-01');
insert into auth.users(id,email) values(pg_temp.id('auth'),pg_temp.id('auth')||'@b03.invalid');
insert into public.usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol)
values(pg_temp.id('perfil'),pg_temp.id('auth'),pg_temp.id('clinica'),'Autor B03','b03',pg_temp.id('auth')||'@b03.invalid','ADMIN');
insert into public.pacientes(id,clinica_id,nombre) values(pg_temp.id('paciente'),pg_temp.id('clinica'),'Fixture B03'),(pg_temp.id('ajeno'),pg_temp.id('otra'),'Ajeno');
insert into public.documentos_pacientes(id,clinica_id,paciente_id,storage_path) values
(pg_temp.id('doc'),pg_temp.id('clinica'),pg_temp.id('paciente'),pg_temp.id('clinica')||'/'||pg_temp.id('paciente')||'/sin-archivo.pdf'),
(pg_temp.id('docAjeno'),pg_temp.id('otra'),pg_temp.id('ajeno'),pg_temp.id('otra')||'/'||pg_temp.id('ajeno')||'/sin-archivo.pdf');
select set_config('request.jwt.claim.sub',pg_temp.id('auth')::text,true);
set local role authenticated;
select pg_temp.comprobar((select estado_documento='Activo' from documentos_pacientes where id=pg_temp.id('doc')),'Inicial activo');
select pg_temp.denegado($q$select pg_temp.operar('finalizar')$q$,'PT409','Cierre sin solicitud bloqueado');
select pg_temp.denegado($q$select pg_temp.operar('otra')$q$,'22023','Acción inválida');
select pg_temp.denegado($q$select pg_temp.operar(null)$q$,'22023','Acción nula');
select pg_temp.denegado($q$select pg_temp.operar('solicitar','docAjeno')$q$,'PT404','Clínica ajena bloqueada');
select pg_temp.denegado($q$select pg_temp.operar('solicitar','noExiste')$q$,'PT404','Documento inexistente');
select pg_temp.denegado($q$delete from documentos_pacientes where id=pg_temp.id('doc')$q$,'42501','DELETE directo bloqueado');
select pg_temp.denegado($q$update documentos_pacientes set storage_path='otra' where id=pg_temp.id('doc')$q$,'42501','Ruta inmutable para aplicación');
select pg_temp.denegado($q$update documentos_pacientes set estado_documento='Eliminado' where id=pg_temp.id('doc')$q$,'42501','Estado directo bloqueado');
insert into b3_datos select pg_temp.operar();
select pg_temp.comprobar(pg_temp.operar()=(select datos from b3_datos),'Reintento de solicitud estable');
select pg_temp.comprobar((select estado_documento='Eliminacion pendiente' and eliminacion_solicitada_en is not null and eliminado_en is null from documentos_pacientes where id=pg_temp.id('doc')),'Pendiente persiste con fecha');
select pg_temp.comprobar(clinica_privada.permite_operacion_archivo('documentos-pacientes',pg_temp.id('clinica')||'/'||pg_temp.id('paciente')||'/sin-archivo.pdf',true),'Archivo pendiente admite eliminación');
select pg_temp.comprobar(not clinica_privada.permite_operacion_archivo('documentos-pacientes',pg_temp.id('clinica')||'/'||pg_temp.id('paciente')||'/sin-archivo.pdf',false),'Ruta pendiente no se reemplaza');
reset role;
update usuarios_perfiles set rol='CAJA' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.operar()$q$,'42501','CAJA no solicita');
select pg_temp.denegado($q$select pg_temp.operar('finalizar')$q$,'42501','CAJA no cierra');
reset role;
update usuarios_perfiles set rol='DOCTOR',estado='Inactivo' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.operar()$q$,'42501','Perfil inactivo no retoma');
reset role;
update usuarios_perfiles set estado='Activo' where id=pg_temp.id('perfil');
update clinicas set estado='Suspendida' where id=pg_temp.id('clinica');
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.operar()$q$,'42501','Licencia suspendida no retoma');
reset role;
update clinicas set estado='Activa' where id=pg_temp.id('clinica');
set local role authenticated;
select pg_temp.comprobar(pg_temp.operar('finalizar')->>'estado_documento'='Eliminado','DOCTOR cierra un objeto ausente');
select pg_temp.comprobar(pg_temp.operar()->>'estado_documento'='Eliminado','Reintento después de cerrar');
select pg_temp.comprobar(pg_temp.operar('finalizar')->>'estado_documento'='Eliminado','Cierre repetido');
select pg_temp.comprobar((select eliminado_en is not null and eliminado_en>=eliminacion_solicitada_en from documentos_pacientes where id=pg_temp.id('doc')),'Constancia de cierre persistida');
select pg_temp.comprobar(not clinica_privada.permite_operacion_archivo('documentos-pacientes',pg_temp.id('clinica')||'/'||pg_temp.id('paciente')||'/sin-archivo.pdf',false),'Ruta cerrada no se reutiliza');
reset role;
update usuarios_perfiles set rol='RECEPCION' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.comprobar(pg_temp.operar()->>'estado_documento'='Eliminado','RECEPCION retoma estado cerrado');
reset role;
update usuarios_perfiles set rol='SUPER_ADMIN',clinica_id=null where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.comprobar(pg_temp.operar('solicitar','docAjeno')->>'estado_documento'='Eliminacion pendiente','SUPER_ADMIN mantiene alcance global');
select set_config('request.jwt.claim.sub','',true);
select pg_temp.denegado($q$select pg_temp.operar()$q$,'42501','Sesión ausente');
reset role;
select pg_temp.comprobar(not has_function_privilege('anon','public.gestionar_eliminacion_documento(uuid,text)','execute'),'Anónimo sin RPC');
select pg_temp.comprobar(not has_function_privilege('service_role','public.gestionar_eliminacion_documento(uuid,text)','execute'),'RPC exige identidad de usuario');
select count(*) as pruebas_correctas from b3_resultados;
rollback;
