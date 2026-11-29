-- Ejecutar COMPLETO como postgres. Solo fixtures aislados, todo con ROLLBACK.
begin;
create temporary table b01_ids(nombre text primary key,id uuid default gen_random_uuid());
create temporary table b01_datos(nombre text primary key,datos jsonb);
create temporary table b01_resultados(nombre text);
grant select on b01_ids to authenticated;
grant all on b01_datos,b01_resultados to authenticated;
create function pg_temp.id(text) returns uuid language sql stable as $$ select id from pg_temp.b01_ids where nombre=$1; $$;
create function pg_temp.dato(text) returns jsonb language sql stable as $$ select datos from pg_temp.b01_datos where nombre=$1; $$;
create function pg_temp.operar(text,jsonb,uuid default gen_random_uuid()) returns jsonb language sql as
$$ select public.ejecutar_operacion_clinica($1,$2,$3); $$;
create function pg_temp.comprobar(ok boolean,nombre text) returns void language plpgsql as $$
begin
    if ok is distinct from true then raise exception 'FALLO: %',nombre; end if;
    insert into pg_temp.b01_resultados values(nombre);
end; $$;
create function pg_temp.denegado(consulta text,codigo text,nombre text) returns void language plpgsql as $$
declare rechazado boolean := false;
begin
    begin execute consulta;
    exception when others then if sqlstate<>codigo then raise; end if; rechazado:=true; end;
    perform pg_temp.comprobar(rechazado,nombre);
end; $$;
insert into b01_ids(nombre) select unnest(array['clinica','otra','auth','perfil','paciente','ajeno','producto','proveedor','pos','solicitud']);
insert into public.clinicas(id,nombre,fecha_vencimiento)
values(pg_temp.id('clinica'),'Fixture B01','2099-01-01'),(pg_temp.id('otra'),'Fixture B01 ajena','2099-01-01');
insert into auth.users(id,email) values(pg_temp.id('auth'),pg_temp.id('auth')||'@fase2.invalid');
insert into public.usuarios_perfiles(id,auth_user_id,clinica_id,nombre,usuario,correo,rol)
values(pg_temp.id('perfil'),pg_temp.id('auth'),pg_temp.id('clinica'),'Autor B01','fase2',pg_temp.id('auth')||'@fase2.invalid','ADMIN');
insert into public.pacientes(id,clinica_id,nombre) values
(pg_temp.id('paciente'),pg_temp.id('clinica'),'Paciente B01'),(pg_temp.id('ajeno'),pg_temp.id('otra'),'Paciente ajeno');
insert into public.productos_inventario(id,clinica_id,nombre,categoria,unidad,stock,costo_compra)
values(pg_temp.id('producto'),pg_temp.id('clinica'),'Producto B01','Prueba','Unidad',10,5);
insert into public.proveedores(id,clinica_id,nombre) values(pg_temp.id('proveedor'),pg_temp.id('clinica'),'Proveedor B01');
insert into public.pos_clinica(id,clinica_id,codigo,nombre,comision) values(pg_temp.id('pos'),pg_temp.id('clinica'),'POS-FASE2','POS',4);
select set_config('request.jwt.claim.sub',pg_temp.id('auth')::text,true);
set local role authenticated;

-- La instantánea solo lee esta clínica ficticia. No concede escritura privilegiada.
reset role;
create function pg_temp.inventario_b01() returns jsonb language sql security definer set search_path='' as $$
select jsonb_build_object(
    'productos',(select jsonb_agg(to_jsonb(p) order by id) from public.productos_inventario p where clinica_id=pg_temp.id('clinica')),
    'movimientos',(select jsonb_agg(to_jsonb(m) order by id) from public.movimientos_inventario m where clinica_id=pg_temp.id('clinica')),
    'solicitudes',(select count(*) from clinica_privada.solicitudes_operacion where clinica_id=pg_temp.id('clinica')),
    'auditoria',(select count(*) from public.auditoria where clinica_id=pg_temp.id('clinica')));
$$;
create temporary table b01_acciones(orden int,nombre text,operacion text,datos jsonb,solicitud uuid default gen_random_uuid(),resultado jsonb);
grant all on b01_acciones to authenticated;
set local role authenticated;

insert into b01_datos values('venta_anulada',pg_temp.operar('venta.registrar',jsonb_build_object(
    'tipo_cobro','Producto','producto_id',pg_temp.id('producto'),'cantidad_producto',1,'cliente_nombre','Fixture B01','concepto','Fixture B01','total',10,'efectivo',10)));
select pg_temp.operar('venta.anular',jsonb_build_object('id',pg_temp.dato('venta_anulada')->'venta'->>'id'));
insert into b01_acciones(orden,nombre,operacion,datos) values
    (1,'Crear producto','producto.crear','{"nombre":"Nuevo B01","categoria":"Prueba","unidad":"Unidad","stock":2,"costo_compra":7,"precio_venta":12}'),
    (2,'Editar nombre, precios, costo y stock','producto.actualizar',(select to_jsonb(p)||jsonb_build_object('actualizado_en_esperado',actualizado_en,'nombre','Editado B01','precio_venta',12,'costo_compra',7,'stock',12) from public.productos_inventario p where id=pg_temp.id('producto'))),
    (3,'Revertir existencias','inventario.revertir',jsonb_build_object('referencia',pg_temp.dato('venta_anulada')->'venta'->>'id')),
    (4,'Entrada manual','inventario.movimiento',jsonb_build_object('producto_id',pg_temp.id('producto'),'tipo','Entrada','cantidad',1)),
    (5,'Salida manual','inventario.movimiento',jsonb_build_object('producto_id',pg_temp.id('producto'),'tipo','Salida','cantidad',1)),
    (6,'Uso clínico manual','inventario.movimiento',jsonb_build_object('producto_id',pg_temp.id('producto'),'tipo','Uso clínico','cantidad',1)),
    (7,'Pérdida manual','inventario.movimiento',jsonb_build_object('producto_id',pg_temp.id('producto'),'tipo','Pérdida','cantidad',1)),
    (8,'Ajuste manual','inventario.movimiento',jsonb_build_object('producto_id',pg_temp.id('producto'),'tipo','Ajuste','cantidad',10)),
    (9,'Cambiar estado','producto.estado',jsonb_build_object('id',pg_temp.id('producto'),'estado','Inactivo'));
do $$ declare a record; r jsonb; begin
    for a in select * from b01_acciones order by orden loop
        r:=pg_temp.operar(a.operacion,a.datos,a.solicitud);
        update b01_acciones set resultado=r where orden=a.orden;
        perform pg_temp.comprobar(r=pg_temp.operar(a.operacion,a.datos,a.solicitud),'ADMIN ejecuta y reintenta: '||a.nombre);
    end loop;
end $$;
select pg_temp.comprobar((select nombre='Editado B01' and precio_venta=12 and costo_compra=7 and stock=10 and estado='Inactivo' from public.productos_inventario where id=pg_temp.id('producto')),'ADMIN conserva edición completa y movimientos');
select pg_temp.operar('producto.estado',jsonb_build_object('id',pg_temp.id('producto'),'estado','Activo'));

-- Cada rol intenta todas las mutaciones y todos los reintentos de ADMIN.
reset role;
update public.usuarios_perfiles set rol='CAJA' where id=pg_temp.id('perfil');
set local role authenticated;
do $$ declare a record; antes jsonb:=pg_temp.inventario_b01(); begin
    for a in select * from b01_acciones order by orden loop
        perform pg_temp.denegado(format('select pg_temp.operar(%L,%L::jsonb)',a.operacion,a.datos),'42501','CAJA: '||a.nombre);
        perform pg_temp.denegado(format('select pg_temp.operar(%L,%L::jsonb,%L::uuid)',a.operacion,a.datos,a.solicitud),'42501','CAJA reintenta: '||a.nombre);
    end loop;
    perform pg_temp.comprobar(antes=pg_temp.inventario_b01(),'CAJA: rechazos sin cambios ni solicitudes');
end $$;
reset role;
update public.usuarios_perfiles set rol='RECEPCION' where id=pg_temp.id('perfil');
set local role authenticated;
do $$ declare a record; antes jsonb:=pg_temp.inventario_b01(); begin
    for a in select * from b01_acciones order by orden loop
        perform pg_temp.denegado(format('select pg_temp.operar(%L,%L::jsonb)',a.operacion,a.datos),'42501','RECEPCION: '||a.nombre);
        perform pg_temp.denegado(format('select pg_temp.operar(%L,%L::jsonb,%L::uuid)',a.operacion,a.datos,a.solicitud),'42501','RECEPCION reintenta: '||a.nombre);
    end loop;
    perform pg_temp.comprobar(antes=pg_temp.inventario_b01(),'RECEPCION: rechazos sin cambios ni solicitudes');
end $$;
reset role;
update public.usuarios_perfiles set rol='DOCTOR' where id=pg_temp.id('perfil');
set local role authenticated;
do $$ declare a record; antes jsonb:=pg_temp.inventario_b01(); begin
    for a in select * from b01_acciones order by orden loop
        perform pg_temp.denegado(format('select pg_temp.operar(%L,%L::jsonb)',a.operacion,a.datos),'42501','DOCTOR: '||a.nombre);
        perform pg_temp.denegado(format('select pg_temp.operar(%L,%L::jsonb,%L::uuid)',a.operacion,a.datos,a.solicitud),'42501','DOCTOR reintenta: '||a.nombre);
    end loop;
    perform pg_temp.comprobar(antes=pg_temp.inventario_b01(),'DOCTOR: rechazos sin cambios ni solicitudes');
end $$;
reset role;
update public.usuarios_perfiles set rol='SUPER_ADMIN' where id=pg_temp.id('perfil');
set local role authenticated;
do $$ declare a record; antes jsonb:=pg_temp.inventario_b01(); begin
    for a in select * from b01_acciones order by orden loop
        perform pg_temp.denegado(format('select pg_temp.operar(%L,%L::jsonb)',a.operacion,a.datos),'42501','SUPER_ADMIN: '||a.nombre);
        perform pg_temp.denegado(format('select pg_temp.operar(%L,%L::jsonb,%L::uuid)',a.operacion,a.datos,a.solicitud),'42501','SUPER_ADMIN reintenta: '||a.nombre);
    end loop;
    perform pg_temp.comprobar(antes=pg_temp.inventario_b01(),'SUPER_ADMIN: rechazos sin cambios ni solicitudes');
end $$;

-- Caja y Recepción conservan el flujo comercial y la reposición por anulación.
reset role;
update public.usuarios_perfiles set rol='CAJA' where id=pg_temp.id('perfil');
set local role authenticated;
do $$ declare v jsonb; solicitud_venta uuid:=gen_random_uuid(); d jsonb; begin
    d:=jsonb_build_object('tipo_cobro','Producto','producto_id',pg_temp.id('producto'),'cantidad_producto',3,'cliente_nombre','Fixture B01','concepto','Venta B01','total',30,'efectivo',30);
    v:=pg_temp.operar('venta.registrar',d,solicitud_venta);
    perform pg_temp.comprobar((select stock=7 from public.productos_inventario where id=pg_temp.id('producto')),'CAJA vende y descuenta stock');
    perform pg_temp.comprobar(v=pg_temp.operar('venta.registrar',d,solicitud_venta),'CAJA reintenta venta sin duplicar');
    perform pg_temp.denegado(format('select pg_temp.operar(%L,%L::jsonb)','venta.registrar',d||'{"cantidad_producto":8}'),'22023','CAJA no vende stock insuficiente');
    perform pg_temp.operar('venta.anular',jsonb_build_object('id',v->'venta'->>'id'));
    perform pg_temp.operar('venta.anular',jsonb_build_object('id',v->'venta'->>'id'));
    perform pg_temp.comprobar((select stock=10 from public.productos_inventario where id=pg_temp.id('producto')),'CAJA anula y repone una vez');
end $$;
reset role;
update public.usuarios_perfiles set rol='RECEPCION' where id=pg_temp.id('perfil');
set local role authenticated;
do $$ declare v jsonb; solicitud_venta uuid:=gen_random_uuid(); d jsonb; begin
    d:=jsonb_build_object('tipo_cobro','Producto','producto_id',pg_temp.id('producto'),'cantidad_producto',3,'cliente_nombre','Fixture B01','concepto','Venta B01','total',30,'efectivo',30);
    v:=pg_temp.operar('venta.registrar',d,solicitud_venta);
    perform pg_temp.comprobar((select stock=7 from public.productos_inventario where id=pg_temp.id('producto')),'RECEPCION vende y descuenta stock');
    perform pg_temp.comprobar(v=pg_temp.operar('venta.registrar',d,solicitud_venta),'RECEPCION reintenta venta sin duplicar');
    perform pg_temp.denegado(format('select pg_temp.operar(%L,%L::jsonb)','venta.registrar',d||'{"cantidad_producto":8}'),'22023','RECEPCION no vende stock insuficiente');
    perform pg_temp.operar('venta.anular',jsonb_build_object('id',v->'venta'->>'id'));
    perform pg_temp.operar('venta.anular',jsonb_build_object('id',v->'venta'->>'id'));
    perform pg_temp.comprobar((select stock=10 from public.productos_inventario where id=pg_temp.id('producto')),'RECEPCION anula y repone una vez');
end $$;
select pg_temp.denegado($q$select clinica_privada.fase2_ejecutar_base('producto.estado','{}',gen_random_uuid())$q$,'42501','No se invoca directamente el despachador privado');
select pg_temp.denegado($q$select clinica_privada.fase2_producto((select p from public.usuarios_perfiles p where id=pg_temp.id('perfil')),'{}',true)$q$,'42501','No se invoca directamente el auxiliar de producto');
select pg_temp.denegado($q$select clinica_privada.fase2_movimiento((select p from public.usuarios_perfiles p where id=pg_temp.id('perfil')),'{}')$q$,'42501','No se invoca directamente el auxiliar de movimiento');
select pg_temp.denegado($q$select clinica_privada.fase2_revertir_stock((select p from public.usuarios_perfiles p where id=pg_temp.id('perfil')),'prueba')$q$,'42501','No se invoca directamente el auxiliar de reversión');
select pg_temp.denegado($q$update public.productos_inventario set precio_venta=1 where id=pg_temp.id('producto')$q$,'42501','No se actualiza el catálogo por tabla');
select pg_temp.denegado($q$delete from public.movimientos_inventario where clinica_id=pg_temp.id('clinica')$q$,'42501','No se borran movimientos por tabla');
reset role;
select pg_temp.comprobar(not has_function_privilege('anon','public.ejecutar_operacion_clinica(text,jsonb,uuid)','execute'),'Un anónimo no tiene permiso de ejecutar operaciones');
update public.usuarios_perfiles set rol='ADMIN' where id=pg_temp.id('perfil');
update public.clinicas set estado='Suspendida' where id=pg_temp.id('clinica');
set local role authenticated;
select pg_temp.denegado($q$select pg_temp.operar('producto.estado',jsonb_build_object('id',pg_temp.id('producto'),'estado','Inactivo'))$q$,'42501','ADMIN requiere licencia vigente');
reset role;
select count(*) as pruebas_correctas from b01_resultados;
rollback;
