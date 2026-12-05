# Segunda auditoría — Plan de corrección

Plan del 28 de noviembre de 2026. Se aplica sobre las seis fases implementadas de la primera auditoría. Los identificadores B01–B07 corresponden a los hallazgos de esta segunda revisión; B05 conserva el pendiente del orden financiero de los recibos.

| Fase | Hallazgos y alcance | Estado |
|---|---|---|
| 1. Permisos reales de inventario | B01: reservar a ADMIN catálogo y ajustes manuales, conservando existencias automáticas de ventas | [Implementada y verificada](segunda-auditoria-fase-1.md) |
| 2. Pagos de suscripción y recibos | B02: reintentos de pagos y ampliación coordinada con auditoría. B05: orden estable de abonos y saldos de recibos | [Implementada y verificada](segunda-auditoria-fase-2.md) |
| 3. Eliminación segura de documentos | B03: eliminación pendiente, recuperación y reintentos entre registro y Storage | [Implementada y verificada](segunda-auditoria-fase-3.md) |
| 4. Reportes y exportaciones completos | B04: paginación comprobable y agregaciones financieras completas | [Implementada y verificada](segunda-auditoria-fase-4.md) |
| 5. Concordancia entre atención y cobros | B06: estado de citas al cobrar. B07: vincular abonados de tratamientos con los movimientos financieros | [Implementada y verificada](segunda-auditoria-fase-5.md) |
| 6. Validación y publicación | Regresiones, perfiles, `npm run validar` y revisión de la versión publicada | [Completada y verificada](segunda-auditoria-fase-6.md) |

Cada fase requiere pruebas propias y regresión de las protecciones anteriores. Aprobar las pruebas actuales no cierra los hallazgos pendientes de las siguientes fases.
