# Segunda auditoría: fase 1 — Permisos reales de inventario

Implementada el 28 de noviembre de 2026. Alcance: **B01**. La migración está aplicada en Supabase `ghjultubbavmgykomnye`.

## Corrección

La pantalla de Inventario ya estaba reservada a ADMIN, pero el despachador del servidor autorizaba a CAJA y RECEPCION a editar productos y registrar movimientos manuales mediante llamadas directas. Se corrigió la matriz de permisos de `clinica_privada.fase2_ejecutar_base`:

| Operación | Perfil autorizado |
|---|---|
| `producto.crear` | ADMIN |
| `producto.actualizar` — nombre, categoría, unidad, precios, costos, stock, mínimos, proveedor y vencimiento | ADMIN |
| `producto.estado` | ADMIN |
| `inventario.movimiento` — Entrada, Salida, Uso clínico, Pérdida y Ajuste manual | ADMIN |
| `inventario.revertir` — solicitud independiente de reposición | ADMIN |
| Venta de productos y anulación con movimientos internos de existencias | ADMIN, CAJA y RECEPCION |

El perfil activo, su clínica, la licencia y el rol se comprueban antes de devolver un resultado guardado en el ledger de reintentos. Si un ADMIN pasa a CAJA o RECEPCION, su solicitud anterior de edición o ajuste también queda rechazada con `42501`.

Los cobros descuentan stock dentro de la transacción de venta. Las anulaciones reponen existencias mediante auxiliares privados dentro de su propia transacción. No dependen del permiso para crear ajustes manuales. Se conservan la idempotencia, el rechazo de stock insuficiente, las versiones de edición y los límites entre clínicas.

El despachador base y los auxiliares de producto, movimiento y reversión siguen sin permiso de ejecución para `anon`, `authenticated` y `service_role`. El RPC público conserva `SECURITY INVOKER`; los despachadores privados existentes mantienen sus comprobaciones y `search_path` vacío. La migración no concede escrituras directas sobre tablas. Referencia: [seguridad y privilegios de funciones en Supabase](https://supabase.com/docs/guides/database/functions#security-definer-vs-invoker).

## Migración

`20261129022948_segunda_auditoria_fase_1_permisos_inventario.sql`

El archivo coincide con la versión registrada en Supabase. Su marca es UTC; la fecha local de esta entrega es el 28 de noviembre. Es incremental y no debe volver a aplicarse al proyecto actual.

Antes de cambiar la base se comparó el cuerpo remoto con la definición local de origen: eran idénticos. Se validó la nueva definición en PGlite y en una transacción de Supabase terminada en rollback, y después se aplicó una sola migración. El ensayo local de restauración también incluye las migraciones de la segunda auditoría para conservar estas restricciones al verificar una recuperación.

## Evidencia

Se añadieron **18 pruebas automatizadas**. Antes de la corrección fallaban diez: las mutaciones de CAJA y RECEPCION y sus reintentos de edición, estado, movimiento y reversión. Después aprobaron todas.

Se prueban los cinco perfiles, los cinco tipos de movimiento manual, edición de catálogo, creación, estado y reversión. Cada rechazo conserva productos, movimientos y número de solicitudes. Las pruebas de reintento primero confirman la operación como ADMIN y luego cambian el rol del mismo autor. También se comprueba la denegación de auxiliares privados y escrituras de tabla, productos ajenos y licencia suspendida.

CAJA y RECEPCION pueden vender tres unidades, repetir la misma solicitud sin volver a descontarlas, rechazar una venta con stock insuficiente y anular dos veces con una sola reposición. Los datos del catálogo permanecen intactos.

| Comprobación | Resultado |
|---|---|
| `npm run validar` | 205 pruebas aprobadas; lint sin errores ni advertencias; TypeScript y compilación de producción correctos |
| Pruebas B01 después de alinear el nombre de la migración | 18 aprobadas |
| `supabase/tests/segunda_auditoria_fase_1_inventario.sql` | 102 comprobaciones aprobadas en Supabase, con rollback |
| Regresión SQL de la primera auditoría | 204 comprobaciones aprobadas, con rollback |
| Privilegios de auxiliares privados tras aplicar | Sin ejecución directa para roles de aplicación |
| Asesor de seguridad | Sin avisos nuevos |

Las pruebas remotas usan exclusivamente fixtures ficticios dentro de transacciones que se revierten completas, incluidos los eventos de auditoría. No se crearon sesiones ni credenciales Auth persistentes ni se modificaron productos reales. Esta entrega no cambia pantallas; la comprobación del permiso se hace en el servidor.

Permanece el aviso previo de [protección de contraseñas filtradas desactivada](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) y las tres notas de [RLS sin políticas en tablas privadas](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), cuyo acceso directo está bloqueado. No se cambiaron estos ajustes de Auth.

Los hallazgos B02–B07 corresponden a las siguientes fases del [plan de la segunda auditoría](segunda-auditoria.md).
