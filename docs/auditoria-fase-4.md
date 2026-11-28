# Auditoría: fase 4 — Funcionalidad por rol y agenda

Implementada el 28 de noviembre de 2026. Alcance del plan original: **A09 y A11**. Las dos migraciones están aplicadas en Supabase `ghjultubbavmgykomnye`.

## Acceso y acciones por rol

Las páginas protegidas se montan después de consultar el perfil activo y la licencia en Supabase. El menú, los accesos rápidos y las rutas usan una matriz compartida en `src/lib/permisos.ts`; una URL no permitida muestra un bloqueo antes de ejecutar las consultas de la página. El rol guardado en el navegador no autoriza el acceso. La verificación se repite al navegar, cambiar la sesión, renovar el token o volver a la pestaña. RLS y los RPC siguen autorizando cada consulta y escritura en el servidor.

| Perfil | Funciones de pantalla |
|---|---|
| ADMIN | Conserva los módulos administrativos, clínicos y financieros |
| DOCTOR | Agenda, pacientes, expediente, presupuestos y catálogos en consulta; no cobra ni convierte o elimina presupuestos |
| RECEPCIÓN | Agenda, pacientes, presupuestos, conversión a venta y cobros; no elimina presupuestos ni gestiona cierres |
| CAJA | Cobros, cuentas por cobrar, recibos, gastos y cierres; sin acceso al expediente completo ni modificación de agenda |

Inicio y Dashboard muestran a DOCTOR, RECEPCIÓN y CAJA un resumen de trabajo con consultas y accesos compatibles con sus permisos. Búsqueda y Notificaciones omiten consultas y enlaces a módulos que el perfil no puede utilizar. Se conservan los permisos de lectura financiera existentes de DOCTOR; no se amplían a gastos, proveedores ni inventario.

CAJA obtiene las citas mediante `listar_citas_cobro()`, que devuelve solo identificación del paciente, doctor, servicio, fecha, hora, estado y datos de cobro de su clínica. No entrega observaciones, tokens de confirmación ni expediente. La tabla de citas y los pacientes completos mantienen su lectura clínica anterior. Los enlaces al paciente y a su estado de cuenta se omiten para CAJA cuando requieren leer el expediente.

Leer la configuración ya no intenta crear una configuración o POS desde perfiles sin permisos: devuelve valores predeterminados si faltan. La persistencia sigue en la acción administrativa de guardar. La anulación de órdenes y la eliminación de documentos comprueban la fila devuelta, para no informar éxito cuando la operación no modificó ninguna fila. Los demás auxiliares de actualización que ya usaban `.select().single()` conservan esa comprobación; las operaciones transaccionales comprueban los registros en PostgreSQL.

## Agenda consistente

Crear citas y actualizar, cancelar, confirmar o reagendar una cita pasa por `ejecutar_operacion_clinica()`. El servidor verifica perfil, clínica, licencia, referencias, duración, costo y estado. Comprueba que la cita exista y, si se envía su versión, rechaza una versión anterior. Agenda envía la versión con la que se abrió la cita. Una cita con venta activa exige anular primero el cobro; el estado Cobrada pertenece a Caja.

Las recurrencias se calculan en PostgreSQL desde la fecha original. **31 de enero de 2028 → 29 de febrero → 31 de marzo → 30 de abril**. En un año no bisiesto se usa el 28 de febrero. Semanal y quincenal suman 7 y 14 días. Se admiten entre 1 y 60 citas por solicitud; la interfaz conserva su opción de 12. Editar una cita modifica esa cita, sin regenerar toda su serie.

La serie, sus vínculos y el registro de reintento se guardan juntos. Un conflicto en la última repetición revierte toda la solicitud. Reintentar con el mismo UUID devuelve las mismas citas. Se revocó la escritura directa de citas a los roles del navegador para que no puedan omitir la transacción.

Las operaciones comparten el bloqueo transaccional por clínica de fase 2. Un trigger verifica intervalos de doctor y paciente: dos citas no pueden solaparse, aunque comiencen en horas distintas; sí pueden ser contiguas. Cancelada y No asistió liberan el horario, y reactivarlas vuelve a comprobarlo. La cita debe terminar dentro del día. Se comparan identificadores cuando existen; los nombres se usan como respaldo para registros históricos sin referencia, evitando conflictos falsos entre personas con igual nombre. El trigger también protege escrituras de mantenimiento privilegiadas. No se reprogramaron citas existentes.

## Migraciones

1. `20261128191055_fase_4_roles_agenda.sql`
2. `20261128191813_fase_4_identidad_horarios.sql`

Las versiones coinciden con el historial remoto. Son incrementales sobre las fases anteriores. Para otro entorno, aplicar ambas y actualizar el cliente de forma coordinada: las versiones antiguas que escriben citas directamente recibirán errores de permisos. No volver a aplicarlas al proyecto actual.

## Validación

| Verificación | Resultado |
|---|---|
| `npm run test:integridad` | 118 pruebas aprobadas, incluidas 42 comprobaciones nuevas de fase 4 |
| `npm run test:seguridad` | 26 pruebas aprobadas |
| `supabase/tests/fase_4_roles_agenda.sql` en Supabase | 27 comprobaciones aprobadas con rollback |
| Regresión SQL de fases 1, 2 y 3 | 93, 35 y 30 comprobaciones aprobadas |
| Dos sesiones reales reservando el mismo intervalo simultáneamente | Una reserva confirmada y un conflicto `PT409`; una sola cita persistida |
| TypeScript y compilación de producción | Correctos |
| Navegador | ADMIN, DOCTOR, RECEPCIÓN y CAJA; bloqueo por URL directa, resúmenes, catálogos de consulta, cita disponible en Caja y aviso de recurrencia |
| ESLint global | 60 errores y 32 advertencias; antes de esta fase: 62 y 33 |

La regresión de fase 1 reconoce el RPC de agenda cuando está instalada la fase 4 y mantiene la prueba anterior para entornos de fase 1. Las pruebas locales cubren fin de mes y años bisiestos, series sin guardados parciales, solapamientos, horarios contiguos, reactivación, reprogramación, homónimos, referencias ajenas, versiones anteriores, autorización antes de reintentar y lectura mínima de CAJA.

La prueba concurrente y la comprobación por rol usaron una clínica, personas y usuarios Auth ficticios aislados. Se eliminaron sus registros, solicitudes y usuarios al finalizar. La revisión en navegador no registró cobros ni modificó datos clínicos reales.

El asesor de seguridad no añadió avisos: conserva la nota informativa de la tabla privada de solicitudes con RLS sin políticas y el aviso previo de contraseñas filtradas desactivadas. Respaldo, rendimiento y validación integral corresponden a las fases 5 y 6. Esta entrega no incluye un despliegue de hosting.
