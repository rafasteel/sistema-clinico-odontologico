-- C03: la lectura de órdenes sigue la matriz clínica, también por Data API.
-- Se conserva el acceso global de SUPER_ADMIN y la restricción de licencia.
alter policy fase5_select on public.ordenes_estudio using (
    (select clinica_privada.es_super_admin()) or (
        clinica_id=(select clinica_privada.mi_clinica_id())
        and (select clinica_privada.mi_rol())::text in ('ADMIN','DOCTOR','RECEPCION')
    )
);

-- C07: TRUNCATE omite RLS y no forma parte de ninguna operación del producto.
-- PUBLIC también se revoca para que no vuelva a concederlo por herencia.
revoke truncate on all tables in schema public,clinica_privada
    from public,anon,authenticated,service_role;

-- postgres es el propietario de las tablas y el creador de las migraciones.
-- Los defaults por esquema se suman a los globales: se revisan ambos niveles.
-- Solo se retira TRUNCATE; los demás permisos conservan sus valores actuales.
alter default privileges for role postgres revoke truncate on tables
    from public,anon,authenticated,service_role;
alter default privileges for role postgres in schema public,clinica_privada
    revoke truncate on tables from public,anon,authenticated,service_role;
