# Tercera auditoría: fase 1 — Seguridad y permisos

Implementación del 5 de diciembre de 2026. Alcance: **C03 y C07**. Migración aplicada en Supabase `ghjultubbavmgykomnye`: `20261206005818_tercera_auditoria_fase_1_seguridad_permisos.sql` (versión UTC del historial remoto).

## C03: órdenes de estudio

La política SELECT de `public.ordenes_estudio` permitía a CAJA leer todas las columnas de las órdenes de su clínica, incluidos motivo e indicaciones, aunque la ruta visual estuviera bloqueada. Se corrige esa política en la base: ADMIN, DOCTOR y RECEPCION conservan la lectura de su clínica, y SUPER_ADMIN conserva el alcance global existente. CAJA y el acceso anónimo no reciben filas, incluso al consultar solo las columnas clínicas o un ID conocido por la Data API.

Se conserva la política restrictiva de licencia y las autorizaciones de escritura anteriores. Desactivar el perfil o suspender/vencer la licencia sigue bloqueando la lectura. Cambiar un perfil a CAJA se aplica en la siguiente consulta con el mismo JWT; no depende de ocultar controles ni de renovar los claims.

No se añade una consulta administrativa reducida porque los cobros y recibos no necesitan datos de estas órdenes. La clasificación y los permisos generales de los archivos de pacientes son una decisión adicional, ajena al cambio de `ordenes_estudio`.

## C07: privilegio TRUNCATE

Se confirmó `TRUNCATE` efectivo para anon y authenticated en doce tablas. RLS no controla esa operación. Se revoca **solo TRUNCATE** de PUBLIC, anon, authenticated y service_role en todas las tablas de `public` y `clinica_privada`: actualmente 38 tablas. No se alteran sus filas ni los permisos de SELECT, INSERT, UPDATE o DELETE necesarios para las operaciones del producto. El propietario administrativo conserva sus privilegios.

También se retira TRUNCATE de los defaults globales y por esquema de **postgres**, propietario de todas las tablas de la aplicación y creador de sus migraciones. PostgreSQL suma los defaults por esquema a los globales; revocar únicamente uno de los dos niveles no bastaría si el otro concede el permiso. La prueba local reproduce ambas concesiones, aplica la corrección y crea tablas en ambos esquemas para comprobar el resultado, incluyendo que otros permisos predeterminados permanezcan intactos.

La inspección encontró defaults adicionales de **supabase_admin**, rol reservado de la plataforma del que postgres no es miembro. No es propietario de ninguna tabla del producto y sus defaults administrados no se modifican en esta migración. La protección de nuevas tablas comprobada aquí corresponde al flujo de migraciones con postgres; las tablas creadas en el futuro por otros roles administrativos deben revisar y declarar sus ACL. Tampoco se cambian los esquemas administrados `auth`, `storage`, `realtime`, `graphql` o `extensions`.

No se demostró una vía REST para ejecutar TRUNCATE antes de la corrección. La reproducción destructiva y los intentos con CASCADE se realizan **exclusivamente en PGlite** con datos ficticios. En Supabase se comprueban los permisos mediante catálogo, sin intentar truncar tablas reales.

Referencias: [PostgreSQL, RLS y TRUNCATE](https://www.postgresql.org/docs/current/ddl-rowsecurity.html), [defaults globales y por esquema](https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html) y [permisos de la Data API de Supabase](https://supabase.com/docs/guides/api/securing-your-api).

## Evidencia y regresión

| Comprobación | Resultado |
|---|---|
| `npm run validar` | 416 pruebas aprobadas, cero fallos; lint sin advertencias, TypeScript y compilación de producción correctos |
| Pruebas nuevas específicas | 16: roles, identidad ausente, revocaciones, clínica ajena, creación/edición clínica, finanzas, respaldo, TRUNCATE y defaults |
| SQL local | 566 comprobaciones en los once archivos, con Storage simulado solo localmente |
| SQL de esta fase en Supabase | 135 comprobaciones, fixtures ficticios y rollback |
| Regresión SQL remota anterior | 319 comprobaciones; total remoto 454 |
| Permisos efectivos en Supabase | Cero concesiones TRUNCATE para anon, authenticated o service_role en las 38 tablas del producto |
| API real y cargador original de órdenes | CAJA y anónimo: cero filas; roles clínicos: una orden propia y ninguna ajena; SUPER_ADMIN: dos órdenes ficticias autorizadas |
| Cobro real ficticio de CAJA | Venta de 100, pago inicial 40 y abono 60; recibo con abonado 100 y saldo cero, sin acceso a órdenes |
| Revocación con la misma sesión | Perfil inactivo y clínica suspendida impiden leer contenido clínico |
| Respaldo/restauración | ADMIN conserva la orden clínica completa; los ensayos incorporan la nueva migración y las copias anteriores siguen aprobando |
| Limpieza | Cero clínicas, órdenes, pacientes, tratamientos o movimientos ficticios; sesión revocada y usuario Auth y credenciales temporales eliminados |

Se mantiene la advertencia previa de Supabase sobre [protección contra contraseñas filtradas desactivada](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Las revisiones de seguridad, rendimiento y salud terminaron completas sin advertencias nuevas. No se deshabilitó la auditoría inmutable ni se utilizaron expedientes reales para escrituras.

Las fases 2–6 de la tercera auditoría siguen pendientes. La aprobación de esta fase no cierra la paginación operativa, la administración recuperable, los vínculos de agenda ni las fechas clínicas.
