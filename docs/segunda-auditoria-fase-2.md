# Segunda auditoría: fase 2 — Pagos de suscripción y recibos

Implementación del 28 de noviembre de 2026. Alcance: **B02 y B05**. Migración aplicada en Supabase `ghjultubbavmgykomnye`: `20261129031555_segunda_auditoria_fase_2_pagos_recibos.sql` (versión UTC del historial remoto).

## B02 — Registro único y transaccional

El registro de pago, la renovación de suscripción, la actualización de la clínica, su auditoría y el resultado del reintento se confirman en una sola transacción. Un fallo en cualquiera de esas escrituras revierte todas. Repetir la misma solicitud devuelve el mismo pago y vencimiento; no añade meses ni eventos de auditoría.

`registrar_pago_suscripcion` es un RPC público `SECURITY INVOKER`. Su implementación privada verifica `auth.uid()` y el perfil SUPER_ADMIN activo antes de consultar resultados anteriores. No recibe una identidad privilegiada desde el navegador ni usa `service_role` para registrar el pago. La autoría de auditoría se obtiene de la sesión.

El ledger existente conserva los datos normalizados, autor y resultado. Una restricción única parcial impide reutilizar el UUID de un pago de suscripción entre clínicas. Los bloqueos transaccionales coordinan la solicitud y la clínica antes de leer y modificar vencimientos. Reutilizar una solicitud con otro importe, plazo, moneda o clínica produce error; otro autor tampoco puede recuperarla.

Se exige un monto positivo, finito y con hasta dos decimales; meses enteros entre 1 y 120 y una moneda de tres letras. La fecha se calcula en Guatemala. Se amplía desde el mayor vencimiento vigente de clínica y suscripción, o desde hoy si ambos vencieron. PostgreSQL ajusta el fin de mes: 31 de enero de 2028 más un mes da 29 de febrero. Una nueva intención de pago, después de confirmar la anterior, usa otra solicitud.

El formulario usa la protección compartida de reintentos de la aplicación: conserva el UUID ante una respuesta de red incierta, incluso al recargar la pestaña, y comparte envíos simultáneos iguales. El botón evita doble envío; un error del servidor se muestra dentro del formulario conservando sus datos.

El endpoint HTTP `/api/super-admin/registrar-pago` permanece para integraciones. Verifica el token con Auth y delega al mismo RPC usando la identidad del solicitante. Requiere `solicitudId` UUID junto con `clinicaId`, `monto` y los campos opcionales `moneda`, `metodoPago`, `referencia`, `meses` y `notas`. El consumidor conserva ese UUID al reintentar. Las escrituras directas de `pagos_suscripcion` quedan revocadas para los roles de aplicación, incluida la clave de servicio; las integraciones anteriores deben actualizarse para usar el RPC. Los otros endpoints de Superadministración conservan su flujo.

## B05 — Orden financiero y recibo completo

Cada abono nuevo recibe `orden_cobro` desde el servidor bajo el bloqueo de su cuenta. El número es único por cuenta, no cambia con una anulación y no se toma del formulario. Cambiarlo después de asignado está bloqueado. Dos abonos con fecha, hora y fecha de creación idénticas mantienen su orden financiero, independientemente de los UUID.

Los registros anteriores conservan `orden_cobro: null`; no se reescriben importes ni se inventa una secuencia histórica. Se ordenan por fecha, hora completa, creación e identificador como último desempate. Se comprobó que los dos abonos existentes no tenían un empate simultáneo de los tres datos temporales. Si un histórico carece de toda distinción temporal, el identificador solo ofrece un desempate determinista; no permite recuperar una cronología que no se guardó.

El recibo obtiene su abono, cuenta y todos los abonos de esa cuenta con `obtener_recibo_abono`, en una sola instantánea SQL. Se elimina la búsqueda sucesiva por todas las cuentas y el posible truncamiento de abonos por el límite de filas del API. El RPC es `SECURITY INVOKER`, conserva RLS y licencia y no devuelve recibos de otra clínica.

La conversión conserva la hora completa para el cálculo; la presentación sigue mostrando horas y minutos. Se mantiene el criterio indicado en el documento: saldos referenciales reconstruidos con los abonos actualmente activos, incluyendo el pago inicial. Un abono anulado no vuelve a restarse. En el caso revisado en pantalla, una venta de 100 con pago inicial de 40 y abonos de 20 y 10 mostró **60 → 40** y **40 → 30**, pese a fechas idénticas y UUID inversos.

Los respaldos actuales conservan la secuencia. El ensayo de restauración admite también copias v3 anteriores sin esa columna, restaurándola como NULL y manteniendo las comprobaciones de filas y referencias.

## Evidencia

| Comprobación | Resultado |
|---|---|
| `npm run validar` | 265 pruebas aprobadas; lint sin errores ni advertencias; TypeScript y compilación correctos |
| SQL de esta fase en Supabase | 40 comprobaciones aprobadas con rollback, también en la revisión previa a aplicar |
| Regresión SQL anterior | 306 comprobaciones aprobadas con rollback |
| Fallos tardíos inyectados | Suscripción, clínica, auditoría y ledger: sin escrituras parciales y con reintento recuperable |
| Reintentos de pago | Mismo UUID tras respuesta perdida y recarga; datos distintos y cambio de autor/rol rechazados |
| Recibo de volumen | Cuenta con 1.205 abonos completa |
| Autorización del recibo | ADMIN, DOCTOR, CAJA y RECEPCION; clínica ajena y licencia suspendida bloqueadas |
| Navegador | Pago rechazado por falta de suscripción con error visible; ambos recibos conciliados; recibo revisado en móvil de 390 × 844 |

Las pruebas de pagos confirmados y de auditoría usan fixtures dentro de transacciones que se revierten completas. La comprobación del navegador usa una clínica ficticia sin suscripción, por lo que no registra pagos ni renovaciones. No se registraron pagos de suscripción reales.

La regresión de fase 1 usa una cuenta ajena sin abonos para comprobar la clave foránea: así la nueva unicidad de secuencia no oculta la comprobación de separación entre clínicas.

## Estado del cierre

La migración está aplicada y las comprobaciones locales, remotas y de pantalla están aprobadas. Tras recuperar la conexión del plugin se eliminaron la clínica ficticia, sus movimientos, el ledger de prueba, el perfil, el usuario de Auth y el archivo temporal. La consulta final confirmó cero usuarios, clínicas, ventas y abonos de prueba.

El asesor de seguridad posterior no añadió avisos: conserva los tres informativos de tablas privadas con RLS sin políticas (acceso directo denegado) y el aviso previo de [contraseñas filtradas desactivadas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), que no se modificó en esta fase. B02 y B05 quedan implementados y verificados; B03, B04, B06 y B07 siguen en las fases siguientes.
