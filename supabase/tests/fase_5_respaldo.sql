-- Ejecutar COMPLETO como postgres. Solo fixtures aislados, todo con ROLLBACK.
begin;
create temporary table fase5_ids(nombre text primary key,id uuid default gen_random_uuid());
create temporary table fase5_datos(nombre text primary key,datos jsonb);
create temporary table fase5_resultados(nombre text);
grant select on fase5_ids to authenticated,anon;
grant all on fase5_datos,fase5_resultados to authenticated,anon;
create function pg_temp.id(text) returns uuid language sql stable as $$ select id from pg_temp.fase5_ids where nombre=$1; $$;
create function pg_temp.dato(text) returns jsonb language sql stable as $$ select datos from pg_temp.fase5_datos where nombre=$1; $$;
create function pg_temp.operar(text,jsonb,uuid default gen_random_uuid()) returns jsonb language sql as
$$ select public.ejecutar_operacion_clinica($1,$2,$3); $$;
create function pg_temp.comprobar(ok boolean,nombre text) returns void language plpgsql as $$
begin
    if ok is distinct from true then raise exception 'FALLO: %',nombre; end if;
    insert into pg_temp.fase5_resultados values(nombre);
end; $$;
create function pg_temp.denegado(consulta text,codigo text,nombre text) returns void language plpgsql as $$
declare rechazado boolean := false;
begin
    begin execute consulta;
    exception when others then if sqlstate<>codigo then raise; end if; rechazado:=true; end;
    perform pg_temp.comprobar(rechazado,nombre);
end; $$;
insert into fase5_ids(nombre) select unnest(array['clinica','otra','auth','perfil','paciente','ajeno','producto','proveedor','pos','solicitud','doctor','servicio']);
insert into public.clinicas(id,nombre,fecha_vencimiento)
values(pg_temp.id('clinica'),'Fixture fase 5','2099-01-01'),(pg_temp.id('otra'),'Fixture fase 5 ajena','2099-01-01');
insert into auth.users(id,email) values(pg_temp.id('auth'),pg_temp.id('auth')||'@fase5.invalid');
insert into public.usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol)
values(pg_temp.id('perfil'),pg_temp.id('auth'),pg_temp.id('clinica'),'Autor fase 5','fase5',pg_temp.id('auth')||'@fase5.invalid','ADMIN');
insert into public.pacientes(id,clinica_id,nombre) values
(pg_temp.id('paciente'),pg_temp.id('clinica'),'Paciente fase 5'),(pg_temp.id('ajeno'),pg_temp.id('otra'),'Paciente ajeno');
insert into public.productos_inventario(id,clinica_id,nombre,categoria,unidad,stock,costo_compra)
values(pg_temp.id('producto'),pg_temp.id('clinica'),'Producto fase 5','Prueba','Unidad',10,5);
insert into public.proveedores(id,clinica_id,nombre) values(pg_temp.id('proveedor'),pg_temp.id('clinica'),'Proveedor fase 5');
insert into public.pos_clinica(id,clinica_id,codigo,nombre,comision) values(pg_temp.id('pos'),pg_temp.id('clinica'),'POS-FASE2','POS',4);
insert into public.doctores(id,clinica_id,nombre) values(pg_temp.id('doctor'),pg_temp.id('clinica'),'Doctor fase 5');
insert into public.servicios(id,clinica_id,nombre) values(pg_temp.id('servicio'),pg_temp.id('clinica'),'Servicio fase 5');
select set_config('request.jwt.claim.sub',pg_temp.id('auth')::text,true);
set local role authenticated;

reset role;
insert into pacientes(clinica_id,nombre) select pg_temp.id('clinica'),'Paciente ficticio '||i from generate_series(1,1503) i;
insert into storage.objects(bucket_id,name) values ('documentos-pacientes',pg_temp.id('clinica')||'/'||pg_temp.id('paciente')||'/ensayo.pdf'),('documentos-pacientes',pg_temp.id('otra')||'/'||pg_temp.id('ajeno')||'/ajeno.pdf');
create temporary table fase5_filas(orden bigint,tabla text,datos jsonb);
grant all on fase5_filas to authenticated;
set local role authenticated;
insert into fase5_datos values('estado',public.gestionar_respaldo_clinica('estado',pg_temp.id('solicitud')));
select pg_temp.comprobar(jsonb_array_length(pg_temp.dato('estado'))=34,'Conteos de todas las tablas');
select pg_temp.denegado($q$select * from clinica_privada.respaldo_sesiones$q$,'42501','Copias privadas no accesibles directamente');
insert into fase5_datos values('manifiesto',public.gestionar_respaldo_clinica('preparar',pg_temp.id('solicitud')));
select pg_temp.comprobar((pg_temp.dato('manifiesto')->>'clinicaId')::uuid=pg_temp.id('clinica'),'Instantánea de la clínica propia');
select pg_temp.comprobar(jsonb_array_length(pg_temp.dato('manifiesto')->'tablas')=35,'Tablas, idempotencia y Storage incluidos');
select pg_temp.comprobar(public.gestionar_respaldo_clinica('preparar',pg_temp.id('solicitud'))=pg_temp.dato('manifiesto'),'Preparación reintentada conserva instantánea');
reset role;
insert into pacientes(clinica_id,nombre) values(pg_temp.id('clinica'),'Paciente después de captura');
set local role authenticated;
do $$ declare pagina jsonb; cursor_actual bigint:=0; total bigint:=(pg_temp.dato('manifiesto')->>'totalFilas')::bigint; begin
    while cursor_actual<total loop
        pagina:=public.gestionar_respaldo_clinica('pagina',pg_temp.id('solicitud'),cursor_actual);
        if jsonb_array_length(pagina)=0 or jsonb_array_length(pagina)>500 then raise exception 'Página inválida'; end if;
        insert into fase5_filas select * from jsonb_to_recordset(pagina) as f(orden bigint,tabla text,datos jsonb);
        cursor_actual:=(pagina->(jsonb_array_length(pagina)-1)->>'orden')::bigint;
    end loop;
end; $$;
select pg_temp.comprobar((select count(*)=(pg_temp.dato('manifiesto')->>'totalFilas')::bigint from fase5_filas),'Más de mil filas sin truncar');
select pg_temp.comprobar((select count(*)=count(distinct orden) from fase5_filas),'Sin filas repetidas');
select pg_temp.comprobar((select count(*)=1504 from fase5_filas where tabla='pacientes'),'Cambios posteriores no alteran la captura');
select pg_temp.comprobar((select count(*)=0 from fase5_filas where tabla not in ('clinicas','storage.objects') and datos->>'clinica_id'<>pg_temp.id('clinica')::text),'Sin datos de otra clínica');
select pg_temp.comprobar((select count(*)=1 from fase5_filas where tabla='storage.objects'),'Solo archivos de la clínica propia');
select pg_temp.comprobar((select count(*)=1 from fase5_filas where tabla='clinicas'),'Registro principal de clínica incluido');
select pg_temp.denegado($q$select public.gestionar_respaldo_clinica('pagina',gen_random_uuid())$q$,'PT409','Instantánea inexistente no se descarga');
select pg_temp.comprobar((public.gestionar_respaldo_clinica('liberar',pg_temp.id('solicitud'))->>'liberado')::boolean,'Copia liberada');
reset role;
select pg_temp.comprobar((select count(*)=0 from clinica_privada.respaldo_filas),'Se eliminan filas temporales');
update usuarios_perfiles set rol='DOCTOR' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.denegado($q$select public.gestionar_respaldo_clinica('preparar',gen_random_uuid())$q$,'42501','Doctor no puede exportar');
reset role;
update usuarios_perfiles set rol='RECEPCION' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.denegado($q$select public.gestionar_respaldo_clinica('preparar',gen_random_uuid())$q$,'42501','Recepción no puede exportar');
reset role;
update usuarios_perfiles set rol='CAJA' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.denegado($q$select public.gestionar_respaldo_clinica('preparar',gen_random_uuid())$q$,'42501','Caja no puede exportar');
reset role;
set local role anon;
select pg_temp.denegado($q$select public.gestionar_respaldo_clinica('estado',gen_random_uuid())$q$,'42501','Anónimos no pueden consultar copias');
reset role;
select pg_temp.comprobar((select count(*)=0 from (select schemaname,tablename,a from pg_policies cross join lateral unnest(array['SELECT','INSERT','UPDATE','DELETE']) a where schemaname in ('public','storage') and permissive='PERMISSIVE' and cmd in ('ALL',a) group by schemaname,tablename,a having count(*)>1) repetidas),'Sin políticas permisivas repetidas');
select count(*) as pruebas_correctas from fase5_resultados;
rollback;
