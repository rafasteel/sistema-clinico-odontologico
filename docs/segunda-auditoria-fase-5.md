# Segunda auditoría: fase 5 — Concordancia entre atención y cobros

Implementación del 3 de diciembre de 2026. Alcance: **B06 y B07**. Migración aplicada en Supabase `ghjultubbavmgykomnye`: `20261204054507_segunda_auditoria_fase_5_atencion_cobros.sql` (versión UTC del historial remoto).

## Citas y estado financiero

El servidor rechaza cobros de citas Cancelada o No asistió antes de registrar dinero. También rechaza abonos sobre cuentas antiguas cuyo origen tenga esos estados. El rechazo no crea ventas, cuentas ni solicitudes confirmadas ni cambia el estado de la cita.

Una cita con crédito pendiente permanece Atendida. Al completar su cuenta pasa a Cobrada; anular el último abono restaura Atendida. Para cancelar o marcar ausente una cita con venta activa se debe anular primero el cobro. Anular una venta histórica de una cita ya cancelada o ausente conserva ese estado. Los controles se aplican en RPC y triggers, y mantienen las reglas anteriores de licencia, roles, cierres, POS, inventario e idempotencia.

## Pagos de tratamientos

Las ventas pueden vincularse expresamente con un tratamiento del mismo paciente y clínica. Si una cita tiene tratamiento, el servidor toma ese vínculo y rechaza uno contradictorio. Caja permite elegir el plan, completa paciente y concepto y propone el importe aún sin facturar. Las ventas de productos se registran por separado.

El abonado del tratamiento se calcula como **importe histórico + pagos de sus ventas activas**. Las ventas a crédito usan el abonado de su cuenta; sus abonos no se vuelven a contar como ventas del plan. El importe de tarjeta se reconoce antes de comisión POS. Ventas, abonos y anulaciones actualizan el tratamiento en la misma transacción. Un fallo posterior revierte todos los cambios.

La suma de ventas activas y el importe histórico no puede superar el total del tratamiento, aunque parte de esas ventas siga a crédito. Por ejemplo, un plan de 100 con una venta de 100 y pago inicial de 40 tiene abonado 40 y pendiente 60, pero pendiente de facturar 0: los siguientes 60 se pagan mediante **Abonar** en la cuenta existente. Los bloqueos del servidor impiden que dos solicitudes simultáneas facturen de más.

Los tratamientos nuevos se crean con abonado cero mediante el RPC compartido, con autoría y clínica del perfil autenticado. Se retira la entrada manual de abonado en el expediente y se revocan las escrituras directas sobre tratamientos. ADMIN, DOCTOR y RECEPCION conservan creación y cambio de estado clínico; CAJA utiliza solo la selección financiera junto con ADMIN y RECEPCION. Esta selección no devuelve descripciones clínicas, revalida licencia y rol y entrega el conjunto completo mediante JSON, sin truncamiento por límite de filas.

## Datos anteriores y respaldos

La migración copia el abonado existente a `abonado_historico`, conservando total, abonado y fecha de edición. Ese importe queda protegido contra modificaciones. No se inventan movimientos de Caja ni se relacionan ventas antiguas por coincidencia de nombre. Una venta sin vínculo explícito sigue sin modificar un tratamiento. La etiqueta genérica de cobro Tratamiento mantiene compatibilidad con las citas que no tienen un plan registrado.

El formato imprimible identifica el componente histórico cuando existe. El ensayo de restauración admite respaldos v3 anteriores sin las nuevas columnas: recupera el abonado previo como histórico y deja las ventas antiguas sin asociación inferida. Los respaldos nuevos conservan las referencias y los importes derivados.

## Evidencia y cierre

| Comprobación | Resultado |
|---|---|
| `npm run validar` | 399 pruebas aprobadas; lint sin advertencias, TypeScript y compilación correctos |
| Integridad con la nueva migración explícita | 126 pruebas aprobadas |
| Regresión SQL local | Diez archivos, 431 comprobaciones sobre el esquema actual; Storage simulado localmente |
| SQL B06/B07 en Supabase | 31 comprobaciones con rollback antes y después de aplicar la migración |
| Regresión SQL remota anterior | 288 comprobaciones con rollback; total remoto 319 |
| Concurrencia con API real y dos sesiones | Dos cobros de 80 sobre plan de 100: uno confirmado, otro rechazado; abonado 80 y disponible 20 |
| Reintento con API real | Misma solicitud devuelve la misma venta; un solo cobro vinculado |
| Crédito y abono con API real | Venta 100, pago inicial 40 y abono 20: tratamiento abonado 60, cuenta con saldo 40 |
| Navegador con compilación de producción local | Caja propone 20 aún sin facturar; expediente muestra abonados 80 y 60; impresión muestra pendiente 40; sin errores de consola y sesión cerrada |
| Migración histórica y restauración | Importe previo 30 y fecha de edición preservados; respaldo anterior recuperable sin asociaciones inventadas |
| Limpieza | Cero fixtures clínicos o financieros; usuario Auth y credenciales temporales eliminados; auditoría inmutable sin desactivar |

Las pruebas cubren también aislamiento entre clínicas, roles y licencia revocados, pagos mixtos, comisión POS, intentos de edición directa, anulaciones y recuperación tras fallos de auditoría o del registro de solicitudes. Las pruebas SQL de las fases 1 y 5 de la primera auditoría que simulan Storage se ejecutan solo localmente.

Las revisiones de seguridad, rendimiento y salud de Supabase terminaron completas, sin advertencias nuevas. Se conserva el aviso previo de [protección contra contraseñas filtradas desactivada](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), fuera del alcance de esta fase. La fase 6 de validación y publicación de la segunda auditoría sigue pendiente.
