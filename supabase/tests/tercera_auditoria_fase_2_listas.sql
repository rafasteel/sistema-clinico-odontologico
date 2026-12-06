-- Ejecutar completo: fixtures ficticios y ROLLBACK, sin escrituras de Storage.
begin;
create temporary table c2_ids(nombre text primary key,id uuid default gen_random_uuid());
create temporary table c2_datos(nombre text primary key,datos jsonb);
create temporary table c2_resultados(nombre text);
grant select on c2_ids to authenticated;
grant all on c2_datos,c2_resultados to authenticated;
create function pg_temp.id(text) returns uuid language sql stable as $$select id from pg_temp.c2_ids where nombre=$1;$$;
create function pg_temp.dato(text) returns jsonb language sql stable as $$select datos from pg_temp.c2_datos where nombre=$1;$$;
create function pg_temp.comprobar(ok boolean,nombre text) returns void language plpgsql as $$begin if ok is distinct from true then raise exception 'FALLO: %',nombre;end if;insert into pg_temp.c2_resultados values(nombre);end;$$;
create function pg_temp.denegado(q text,codigo text,nombre text) returns void language plpgsql as $$declare rechazado boolean:=false;begin begin execute q;exception when others then if sqlstate<>codigo then raise;end if;rechazado:=true;end;perform pg_temp.comprobar(rechazado,nombre);end;$$;
create function pg_temp.leer(accion text default 'preparar',tablas text[] default array['pacientes','ventas','cuentas_cobrar'],filtros jsonb default '{}',cursor_fila bigint default 0,solicitud uuid default pg_temp.id('lectura')) returns jsonb language sql as $$select gestionar_lectura_operativa(accion,solicitud,tablas,filtros,cursor_fila);$$;
insert into c2_ids(nombre) select unnest(array['clinica','otra','auth','perfil','paciente','ajeno','lectura','nueva','financiera','presupuesto']);
insert into public.clinicas(id,nombre,fecha_vencimiento) values(pg_temp.id('clinica'),'Fixture C01','2099-01-01'),(pg_temp.id('otra'),'Fixture ajena','2099-01-01');
insert into auth.users(id,email) values(pg_temp.id('auth'),pg_temp.id('auth')||'@c2.invalid');
insert into public.usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol) values(pg_temp.id('perfil'),pg_temp.id('auth'),pg_temp.id('clinica'),'Autor C01','c2',pg_temp.id('auth')||'@c2.invalid','ADMIN');
insert into public.pacientes(id,clinica_id,nombre,creado_en) values(pg_temp.id('paciente'),pg_temp.id('clinica'),'Paciente antiguo','2000-01-01'),(pg_temp.id('ajeno'),pg_temp.id('otra'),'Ajeno','2000-01-01');
insert into public.pacientes(clinica_id,nombre) select pg_temp.id('clinica'),'Paciente '||i from generate_series(1,1204) i;
insert into public.ventas(clinica_id,paciente_id,fecha,total,efectivo) select pg_temp.id('clinica'),pg_temp.id('paciente'),'2026-12-05',1.01,1.01 from generate_series(1,1205);
insert into public.ventas(clinica_id,paciente_id,fecha,total,efectivo) values(pg_temp.id('otra'),pg_temp.id('ajeno'),'2026-12-05',99,99);
insert into public.cuentas_cobrar(clinica_id,paciente_id,fecha,total,abonado,saldo,estado) select pg_temp.id('clinica'),pg_temp.id('paciente'),case when i=1205 then '2000-01-01'::date else '2026-12-05'::date end,250,case when i=1205 then 0 else 250 end,case when i=1205 then 250 else 0 end,case when i=1205 then 'Pendiente'::public.estado_cuenta_cobrar else 'Pagada'::public.estado_cuenta_cobrar end from generate_series(1,1205) i;
insert into public.presupuestos(id,clinica_id,paciente_id,subtotal,total) values(pg_temp.id('presupuesto'),pg_temp.id('clinica'),pg_temp.id('paciente'),1205,1205);
insert into public.presupuesto_items(clinica_id,paciente_id,presupuesto_id,orden,nombre,cantidad,precio_unitario,precio,subtotal,total) select pg_temp.id('clinica'),pg_temp.id('paciente'),pg_temp.id('presupuesto'),i,'Ítem '||i,1,1,1,1,1 from generate_series(1,1205) i;
insert into public.documentos_pacientes(clinica_id,paciente_id,nombre_archivo,storage_path,estado_documento,eliminacion_solicitada_en,eliminado_en) values
(pg_temp.id('clinica'),pg_temp.id('paciente'),'Activo',pg_temp.id('clinica')||'/'||pg_temp.id('paciente')||'/a','Activo',null,null),
(pg_temp.id('clinica'),pg_temp.id('paciente'),'Pendiente',pg_temp.id('clinica')||'/'||pg_temp.id('paciente')||'/p','Eliminacion pendiente',now(),null),
(pg_temp.id('clinica'),pg_temp.id('paciente'),'Eliminado',pg_temp.id('clinica')||'/'||pg_temp.id('paciente')||'/e','Eliminado',now(),now());
create function pg_temp.probar(tablas text[],filtros jsonb default '{}') returns jsonb language plpgsql as $$declare m jsonb;id uuid:=gen_random_uuid();begin m:=public.gestionar_lectura_operativa('preparar',id,tablas,filtros,0);perform public.gestionar_lectura_operativa('liberar',id,tablas,filtros,0);return m;end;$$;
select set_config('request.jwt.claim.sub',pg_temp.id('auth')::text,true);
set local role authenticated;
insert into c2_datos values('meta',pg_temp.leer());
select pg_temp.comprobar((pg_temp.dato('meta')->>'totalFilas')::int=3615,'C01: tres listas completas superan el límite de mil');
select pg_temp.comprobar((select bool_and((x->>'registros')::int=1205) from jsonb_array_elements(pg_temp.dato('meta')->'tablas') x),'C01: conteos completos por tabla');
select pg_temp.comprobar((pg_temp.dato('meta')->'totales'->>'ventasBrutas')::numeric=1217.05,'C01: total exacto de ventas');
select pg_temp.comprobar((pg_temp.dato('meta')->'totales'->>'saldoCobrar')::numeric=250,'C01: incluye deuda antigua de 250');
select pg_temp.comprobar(jsonb_array_length(pg_temp.leer('pagina'))=500,'C01: página acotada');
insert into c2_datos values('primera',pg_temp.leer('pagina'));
select pg_temp.comprobar(pg_temp.leer()=pg_temp.dato('meta'),'C01: reintentar conserva manifiesto');
do $$declare cursor_fila bigint:=0;p jsonb;filas jsonb:='[]';begin
    while cursor_fila<(pg_temp.dato('meta')->>'totalFilas')::bigint loop
        p:=pg_temp.leer('pagina',cursor_fila=>cursor_fila);if jsonb_array_length(p)=0 then raise exception 'Página faltante';end if;
        filas:=filas||p;cursor_fila:=(p->(jsonb_array_length(p)-1)->>'orden')::bigint;
    end loop;
    perform pg_temp.comprobar(jsonb_array_length(filas)=3615,'C01: todas las páginas alcanzan el conteo');
    perform pg_temp.comprobar((select count(distinct x->>'orden')=3615 from jsonb_array_elements(filas) x),'C01: secuencia sin duplicación');
    perform pg_temp.comprobar((select bool_and(x->'datos'->>'clinica_id'=pg_temp.id('clinica')::text) from jsonb_array_elements(filas) x),'C01: todas las filas pertenecen a la clínica');
    perform pg_temp.comprobar((select count(*)=1 from jsonb_array_elements(filas) x where x->>'tabla'='cuentas_cobrar' and (x->'datos'->>'saldo')::numeric=250),'C01: deuda visible en los datos descargados');
end;$$;
reset role;
insert into pacientes(clinica_id,nombre) values(pg_temp.id('clinica'),'Posterior a la captura');
update pacientes set nombre='Nombre posterior' where id=pg_temp.id('paciente');
set local role authenticated;
select pg_temp.comprobar(pg_temp.leer('pagina')=pg_temp.dato('primera'),'C01: altas y cambios no alteran la captura');
select pg_temp.comprobar((pg_temp.leer(solicitud=>pg_temp.id('nueva'))->>'totalFilas')::int=3616,'C01: otra lectura incorpora el alta');
select pg_temp.denegado($q$select pg_temp.leer('pagina',array['ventas'])$q$,'PT409','C01: no cambia tablas de una solicitud');
select pg_temp.denegado($q$select pg_temp.leer('pagina',filtros=>'{}'::jsonb,cursor_fila=>-1)$q$,'22023','C01: cursor negativo rechazado');
select pg_temp.denegado($q$select pg_temp.leer(tablas=>array['auditoria'],solicitud=>gen_random_uuid())$q$,'22023','C01: tablas fuera de lista cerrada rechazadas');
select pg_temp.denegado($q$select pg_temp.leer(tablas=>array['ventas','ventas'],solicitud=>gen_random_uuid())$q$,'22023','C01: tablas duplicadas rechazadas');
select pg_temp.denegado($q$select pg_temp.leer(filtros=>jsonb_build_object('clinica_id',pg_temp.id('otra')),solicitud=>gen_random_uuid())$q$,'22023','C01: no se elige clínica desde filtros');
select pg_temp.leer('liberar');select pg_temp.leer('liberar',solicitud=>pg_temp.id('nueva'));
select pg_temp.comprobar((pg_temp.probar(array['presupuestos','presupuesto_items'],jsonb_build_object('presupuesto_id',pg_temp.id('presupuesto')))->>'totalFilas')::int=1206,'C01: presupuesto y 1205 ítems completos');
select pg_temp.comprobar((pg_temp.probar(array['presupuestos','presupuesto_items'],jsonb_build_object('presupuesto_id',gen_random_uuid()))->>'totalFilas')::int=0,'C01: presupuesto inexistente no devuelve ítems');
select pg_temp.comprobar((pg_temp.probar(array['documentos_pacientes'],jsonb_build_object('paciente_id',pg_temp.id('paciente')))->>'totalFilas')::int=2,'C01: paciente conserva documentos activos y pendientes');
select pg_temp.comprobar((pg_temp.probar(array['documentos_pacientes'],jsonb_build_object('estado_documento','Activo'))->>'totalFilas')::int=1,'C01: búsqueda de documentos activos excluye pendientes y eliminados');
select pg_temp.denegado($q$select pg_temp.probar(array['presupuesto_items'])$q$,'22023','C01: ítems sin presupuesto rechazados');

reset role;
update usuarios_perfiles set rol='CAJA' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.leer(solicitud=>gen_random_uuid())$q$,'42501','C01: CAJA no descarga pacientes');
select pg_temp.comprobar((pg_temp.leer(tablas=>array['ventas','cuentas_cobrar'],solicitud=>pg_temp.id('financiera'))->>'totalFilas')::int=2410,'C01: CAJA conserva listas financieras completas');
select pg_temp.denegado($q$select pg_temp.leer(tablas=>array['notas_clinicas'],solicitud=>gen_random_uuid())$q$,'42501','C01: CAJA no descarga notas clínicas');
select pg_temp.denegado($q$select pg_temp.probar(array['ordenes_estudio'])$q$,'42501','C03: CAJA tampoco obtiene órdenes por el nuevo RPC');
select pg_temp.denegado($q$select pg_temp.probar(array['doctores'])$q$,'42501','C01: CAJA no descarga directorio clínico');
select pg_temp.comprobar((pg_temp.probar(array['proveedores','productos_inventario'])->>'totalFilas')::int=0,'C01: CAJA conserva sus catálogos autorizados');

reset role;
update usuarios_perfiles set rol='DOCTOR' where id=pg_temp.id('perfil');
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.leer('pagina',array['ventas','cuentas_cobrar'],solicitud=>pg_temp.id('financiera'))$q$,'PT409','C01: cambiar rol invalida captura anterior');
select pg_temp.leer('liberar',solicitud=>pg_temp.id('financiera'));
select pg_temp.denegado($q$select pg_temp.probar(array['proveedores'])$q$,'42501','C01: DOCTOR no recibe proveedores');
select pg_temp.denegado($q$select pg_temp.probar(array['productos_inventario'])$q$,'42501','C01: DOCTOR no recibe inventario');

select pg_temp.comprobar((pg_temp.leer(tablas=>array['pacientes'],filtros=>jsonb_build_object('paciente_id',pg_temp.id('paciente')))->>'totalFilas')::int=1,'C01: filtro de paciente se aplica en servidor');
reset role;
update clinicas set estado='Suspendida' where id=pg_temp.id('clinica');
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.leer('pagina',array['pacientes'],jsonb_build_object('paciente_id',pg_temp.id('paciente')))$q$,'42501','C01: suspensión impide páginas pendientes');
select pg_temp.comprobar((pg_temp.leer('liberar')->>'liberado')::boolean,'C01: liberar sigue permitido con licencia suspendida');
reset role;
select pg_temp.comprobar(not has_function_privilege('anon','public.gestionar_lectura_operativa(text,uuid,text[],jsonb,bigint)','execute'),'C01: anónimo sin RPC');
select pg_temp.comprobar(not has_function_privilege('service_role','public.gestionar_lectura_operativa(text,uuid,text[],jsonb,bigint)','execute'),'C01: servicio sin identidad de usuario no descarga');
select count(*) as pruebas_correctas from c2_resultados;
rollback;
