-- Ejecutar completo: fixtures ficticios y ROLLBACK. Nunca se intenta TRUNCATE
-- sobre tablas reales: los intentos destructivos se prueban solo en PGlite.
begin;
create temporary table c1_ids(nombre text primary key,id uuid default gen_random_uuid());
create temporary table c1_resultados(nombre text);
create temporary table c1_datos(nombre text primary key,datos jsonb);
grant select on c1_ids to authenticated;
grant all on c1_resultados,c1_datos to authenticated;
create function pg_temp.id(text) returns uuid language sql stable as $$select id from pg_temp.c1_ids where nombre=$1;$$;
create function pg_temp.comprobar(ok boolean,nombre text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FALLO: %',nombre;end if;insert into pg_temp.c1_resultados values(nombre);end;$$;
create function pg_temp.denegado(q text,nombre text) returns void language plpgsql as $$
declare rechazo boolean:=false;begin begin execute q;exception when insufficient_privilege then rechazo:=true;end;perform pg_temp.comprobar(rechazo,nombre);end;$$;
insert into c1_ids(nombre) select unnest(array['clinica','otra','auth','perfil','paciente','ajeno','orden','ordenAjena']);
insert into public.clinicas(id,nombre,fecha_vencimiento) values(pg_temp.id('clinica'),'Fixture tercera 1','2099-01-01'),(pg_temp.id('otra'),'Fixture ajena','2099-01-01');
insert into auth.users(id,email) values(pg_temp.id('auth'),pg_temp.id('auth')||'@c1.invalid');
insert into public.usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values(pg_temp.id('perfil'),pg_temp.id('auth'),pg_temp.id('clinica'),'Autor C1','c1',pg_temp.id('auth')||'@c1.invalid','ADMIN');
insert into public.pacientes(id,clinica_id,nombre) values(pg_temp.id('paciente'),pg_temp.id('clinica'),'Paciente C1'),(pg_temp.id('ajeno'),pg_temp.id('otra'),'Ajeno');
insert into public.ordenes_estudio(id,clinica_id,paciente_id,motivo,indicaciones) values
(pg_temp.id('orden'),pg_temp.id('clinica'),pg_temp.id('paciente'),'Motivo C03','Indicación C03'),
(pg_temp.id('ordenAjena'),pg_temp.id('otra'),pg_temp.id('ajeno'),'Ajeno C03','Indicación ajena');
select set_config('request.jwt.claim.sub',pg_temp.id('auth')::text,true);
set local role authenticated;
select pg_temp.comprobar((select motivo='Motivo C03' and indicaciones='Indicación C03' from ordenes_estudio where id=pg_temp.id('orden')),'C03: ADMIN conserva contenido clínico');
select pg_temp.comprobar((select count(*)=0 from ordenes_estudio where id=pg_temp.id('ordenAjena')),'C03: ADMIN no cruza clínica');
reset role;
update usuarios_perfiles set rol='DOCTOR' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.comprobar((select motivo='Motivo C03' from ordenes_estudio where id=pg_temp.id('orden')),'C03: DOCTOR conserva lectura');
select pg_temp.comprobar((select count(*)=0 from ordenes_estudio where id=pg_temp.id('ordenAjena')),'C03: DOCTOR no cruza clínica');
reset role;
update usuarios_perfiles set rol='RECEPCION' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.comprobar((select indicaciones='Indicación C03' from ordenes_estudio where id=pg_temp.id('orden')),'C03: RECEPCION conserva lectura');
select pg_temp.comprobar((select count(*)=0 from ordenes_estudio where id=pg_temp.id('ordenAjena')),'C03: RECEPCION no cruza clínica');
reset role;
update usuarios_perfiles set rol='CAJA' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.comprobar((select count(*)=0 from ordenes_estudio),'C03: CAJA no recibe órdenes');
select pg_temp.comprobar((select count(*)=0 from (select motivo,indicaciones from ordenes_estudio where id=pg_temp.id('orden')) x),'C03: CAJA tampoco obtiene columnas por ID');
select pg_temp.denegado($q$insert into ordenes_estudio(clinica_id,paciente_id,creado_por) values(pg_temp.id('clinica'),pg_temp.id('paciente'),pg_temp.id('perfil'))$q$,'C03: CAJA no crea órdenes');
with modificadas as (update ordenes_estudio set motivo='Alterado' where id=pg_temp.id('orden') returning id) select pg_temp.comprobar((select count(*)=0 from modificadas),'C03: CAJA no actualiza órdenes');
with borradas as (delete from ordenes_estudio where id=pg_temp.id('orden') returning id) select pg_temp.comprobar((select count(*)=0 from borradas),'C03: CAJA no elimina órdenes');
insert into c1_datos values('venta',ejecutar_operacion_clinica('venta.registrar',jsonb_build_object('paciente_id',pg_temp.id('paciente'),'cliente_nombre','Fixture','concepto','C03','total',100,'efectivo',40,'credito',60),gen_random_uuid()));
insert into c1_datos values('abono',ejecutar_operacion_clinica('abono.cobrar',jsonb_build_object('cuenta_id',(select datos->'cuenta'->>'id' from c1_datos where nombre='venta'),'efectivo',60),gen_random_uuid()));
select pg_temp.comprobar((select (datos->'cuenta'->>'saldo')::numeric=0 from c1_datos where nombre='abono'),'C03: CAJA cobra y completa crédito');
select pg_temp.comprobar((public.obtener_recibo_abono((select (datos->'abono'->>'id')::uuid from c1_datos where nombre='abono'))->'cuenta'->>'abonado')::numeric=100,'C03: CAJA conserva recibo');
reset role;
update usuarios_perfiles set rol='SUPER_ADMIN' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.comprobar((select count(*)=2 from ordenes_estudio where id in (pg_temp.id('orden'),pg_temp.id('ordenAjena'))),'C03: SUPER_ADMIN conserva alcance global');
reset role;
update usuarios_perfiles set rol='ADMIN',estado='Inactivo' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.comprobar((select count(*)=0 from ordenes_estudio),'C03: perfil inactivo no lee');
reset role;
update usuarios_perfiles set estado='Activo' where id=pg_temp.id('perfil');
update clinicas set estado='Suspendida' where id=pg_temp.id('clinica');
set local role authenticated;
select pg_temp.comprobar((select count(*)=0 from ordenes_estudio),'C03: licencia suspendida no lee');
reset role;
do $$
declare t record;r text;
begin
    for t in select c.oid,format('%I.%I',n.nspname,c.relname) as nombre from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname in ('public','clinica_privada') and c.relkind in ('r','p') loop
        foreach r in array array['anon','authenticated','service_role'] loop
            perform pg_temp.comprobar(not has_table_privilege(r,t.oid,'truncate'),'C07: '||r||' sin TRUNCATE en '||t.nombre);
        end loop;
    end loop;
    foreach r in array array['anon','authenticated','service_role','PUBLIC'] loop
        perform pg_temp.comprobar(not exists(
            select 1 from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a
            where d.defaclrole='postgres'::regrole and d.defaclobjtype='r'
            and (d.defaclnamespace=0 or d.defaclnamespace in ('public'::regnamespace,'clinica_privada'::regnamespace))
            and a.privilege_type='TRUNCATE' and a.grantee=case when r='PUBLIC' then 0::oid else r::regrole::oid end
        ),'C07: defaults de postgres sin TRUNCATE para '||r);
    end loop;
end; $$;
select pg_temp.comprobar((select count(*)=2 from ordenes_estudio where id in (pg_temp.id('orden'),pg_temp.id('ordenAjena'))),'C03/C07: fixtures intactos');
select count(*) as pruebas_correctas from c1_resultados;
rollback;
