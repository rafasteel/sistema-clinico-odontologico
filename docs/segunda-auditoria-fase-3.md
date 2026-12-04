# Segunda auditoría: fase 3 — Eliminación segura de documentos

Implementación del 3 de diciembre de 2026. Alcance: **B03**. Migración aplicada en Supabase `ghjultubbavmgykomnye`: `20261204043516_segunda_auditoria_fase_3_documentos.sql` (versión UTC del historial remoto).

## Flujo recuperable

Antes, el navegador eliminaba primero el archivo y luego el registro. Un fallo en la segunda escritura dejaba una referencia visible a un archivo inexistente. Ahora `gestionar_eliminacion_documento` conserva la transición **Activo → Eliminacion pendiente → Eliminado** en el registro original. El ID del documento identifica todos sus reintentos, incluso desde otro navegador u operador autorizado.

1. `solicitar` valida sesión, perfil activo, rol, clínica y licencia; bloquea la fila y guarda la intención con fecha del servidor. Repetirla conserva la misma intención.
2. El cliente elimina la ruta devuelta por el servidor mediante **Storage API**. No modifica las tablas de Storage con SQL.
3. `finalizar` revalida el acceso y comprueba, mediante lectura de metadatos, que el objeto ya no existe. Una respuesta vacía de `remove()` no basta para confirmar. Si todavía existe, devuelve conflicto y conserva el pendiente.
4. El cierre conserva una constancia con fecha, sin volver a ofrecer el documento en las listas habituales. Repetir cualquiera de las acciones sobre el documento cerrado devuelve ese estado, tras validar nuevamente los permisos.

No hay una transacción distribuida entre PostgreSQL y Storage. Si se pierde la conexión entre pasos, la intención sigue guardada. El usuario vuelve al paciente y pulsa **Reintentar eliminación**. El cliente comparte envíos simultáneos del mismo documento; los bloqueos de fila y las respuestas idempotentes permiten también reintentos desde clientes independientes. No se promete recuperar un archivo que ya fue eliminado: se recupera el proceso pendiente hasta completar su cierre.

## Permisos y presentación

ADMIN, DOCTOR y RECEPCION conservan la eliminación de su clínica; SUPER_ADMIN conserva su alcance autorizado. CAJA, perfiles inactivos, sesiones ausentes y clínicas sin licencia no pueden solicitar ni finalizar. El RPC público es `SECURITY INVOKER`; la implementación privada `SECURITY DEFINER` tiene `search_path` vacío y comprobaciones explícitas. No usa una clave privilegiada desde el navegador.

Se revocan las escrituras directas UPDATE, DELETE y TRUNCATE de documentos para los roles del navegador. INSERT sigue permitido en los campos originales; el estado inicial lo fija el servidor. Las políticas restrictivas de Storage se añaden a los controles de rol, clínica y licencia existentes: no se borra un archivo registrado activo, no se reemplazan archivos registrados y no se reutilizan sus rutas después del cierre. La compensación de una carga sin registro sigue permitida. Las integraciones que eliminaban directamente deben usar el nuevo flujo.

El expediente muestra los pendientes con aviso y botón de reintento. No les genera enlaces temporales y deshabilita Ver y Descargar. Los documentos cerrados se excluyen de la lista; las consultas habituales de documentos devuelven solo activos. Los enlaces temporales ya emitidos mantienen su duración normal mientras el archivo todavía exista; el estado pendiente no equivale a revocarlos.

## Respaldos

Los respaldos conservan la intención y la constancia de cierre. Un activo exige su archivo; un pendiente puede conservarlo o ya no tenerlo; un eliminado no debe incluirlo. La validación verifica estados, fechas, rutas y tamaños. Si un archivo capturado en la instantánea desaparece durante su descarga, el respaldo sigue fallando como incompleto: debe generarse otro después de terminar la eliminación.

Las copias v3 anteriores, sin las tres columnas nuevas, se restauran como documentos activos. El ensayo conserva la comparación completa de filas y referencias y añade únicamente los valores iniciales de las columnas ausentes. No se reactivan constancias de documentos eliminados.

## Evidencia y cierre

| Comprobación | Resultado |
|---|---|
| `npm run validar` | 309 pruebas aprobadas; lint sin advertencias, TypeScript y compilación correctos |
| Regresión SQL local sobre esquema actual | 373 comprobaciones en los ocho archivos, con Storage simulado local |
| SQL B03 en Supabase | 27 comprobaciones con rollback, antes y después de aplicar la migración |
| Regresión SQL remota | 234 comprobaciones anteriores con rollback, sin escrituras SQL de Storage |
| Fallos inyectados | Fallo de Storage, cierre fallido, respuesta perdida en ambos pasos, recarga y rechazo sin filas |
| Storage API real con documentos ficticios | Archivo activo protegido; cierre prematuro rechazado; eliminación y reintento confirmados; ruta no reutilizable; documento ausente cerrable |
| Concurrencia real | Dos clientes independientes completan el mismo pendiente sin estados divergentes |
| Navegador con compilación de producción local | Pendiente conservado tras recargar, Ver/Descargar deshabilitados, cerrados ocultos, sin errores de consola; sesión cerrada |
| Limpieza | Cero archivos, documentos, pacientes, perfiles, usuarios y clínicas ficticios restantes |

La regresión anterior adapta las expectativas de permisos de documentos y acepta el código equivalente de RESTRICT de PostgreSQL/PGlite, sin suprimir las comprobaciones de rechazo. Los archivos SQL de fases 1 y 5 que simulan escrituras de Storage se ejecutaron solo localmente; las operaciones reales de archivos se comprobaron con su API.

Las revisiones posteriores de seguridad, rendimiento y salud terminaron completas, sin advertencias nuevas. Sigue el aviso previo de [protección contra contraseñas filtradas desactivada](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), fuera del alcance de B03. Las fases 4, 5 y 6 de esta auditoría siguen pendientes.
