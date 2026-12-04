# Segunda auditoría: fase 4 — Reportes y exportaciones completos

Implementación del 3 de diciembre de 2026. Alcance: **B04**. Migración aplicada en Supabase `ghjultubbavmgykomnye`: `20261204045654_segunda_auditoria_fase_4_reportes.sql` (versión UTC del historial remoto).

## Una captura y páginas comprobables

Se sustituyen las lecturas limitadas y las consultas independientes de Reportes Financieros, Exportaciones, Reporte de Créditos, Dashboard e Inicio. Pedir `limit(10000)` no garantiza recibir diez mil filas: el límite del servidor puede ser menor. El nuevo RPC `gestionar_lectura_reporte` crea una captura temporal de todas las tablas necesarias en **una sola sentencia SQL y una misma instantánea MVCC**. Las páginas siguientes leen esa captura, sin mezclar altas, bajas o actualizaciones posteriores.

El servidor devuelve el alcance, clínica, autoría de rol, período, fecha de captura, conteos por tabla y total de filas. Cada página contiene hasta 500 registros con un orden consecutivo. El auxiliar compartido comprueba el manifiesto, las tablas esperadas, clínica e identificadores de cada fila, duplicados, continuidad, conteos finales e importes. Una página vacía antes de llegar al conteo esperado es un error; no se interpreta como fin correcto. No hay un tope silencioso de diez mil registros.

Las cifras principales se agregan con `numeric` en PostgreSQL sobre **todas las filas capturadas**, antes de dividirlas en páginas. El cliente coteja ventas nuevas, formas de pago, crédito, comisión POS, gastos activos, compras y saldos. Los abonos cuentan como cobros y no vuelven a sumarse como ventas nuevas. Los indicadores principales de Reportes y Dashboard y el resumen por rol usan esas agregaciones. Las tablas detalladas y las exportaciones se calculan con las mismas filas verificadas.

El reporte de créditos carga cuentas, ventas y todos sus abonos en conjunto, y agrupa estos últimos por cuenta en memoria. Se elimina la consulta adicional por cada cuenta. Los filtros visuales y las vistas abreviadas conservan su función; los conteos, saldos y archivos usan el conjunto completo de la captura.

## Errores y actualización

Si falta una página, cambia un conteo, se repite una fila, aparece otra clínica, no concilian importes o falla la red, se rechaza toda la carga. Los resultados y las descargas aparecen solo cuando la lectura completa ha terminado. En caso de error se ofrece Recargar; el reporte financiero permite corregir el mes. No se permite descargar un archivo parcial ni presentar cifras de una carga anterior como si pertenecieran a la nueva. Las respuestas atrasadas de cargas sustituidas se descartan.

Recargar crea otra captura e incorpora los cambios ya confirmados. Las exportaciones de mes e histórico se filtran sobre la misma captura completa, incluyendo sus directorios. No sustituyen el respaldo de recuperación del proyecto.

## Alcance y seguridad

El servidor obtiene la clínica y el perfil activo de `auth.uid()`. Reportes, exportaciones y dashboard administrativo requieren ADMIN; créditos admite ADMIN, RECEPCION y CAJA; el resumen de trabajo admite los cuatro roles operativos. SUPER_ADMIN no obtiene por este RPC una exportación global. Cada petición revalida rol, clínica y licencia, también al recuperar páginas preparadas.

CAJA no recibe filas de pacientes ni observaciones clínicas de citas. Su resumen de agenda contiene solo identificación, clínica, nombre de paciente y doctor, hora y estado. Las capturas de un operador no pueden leerse o liberarse desde otro perfil, incluso dentro de la misma clínica. Cambiar el rol, mover el perfil de clínica, desactivarlo o suspender la licencia impide seguir descargando.

El RPC público es `SECURITY INVOKER`. La implementación privada `SECURITY DEFINER` usa `search_path` vacío, listas cerradas de tablas y alcances y comprobaciones explícitas de autorización. Las dos tablas privadas temporales tienen RLS y todos los permisos directos revocados. No se envía una clave privilegiada al navegador.

Las capturas vencen a los 15 minutos, tienen un máximo de tres simultáneas por perfil y rechazan explícitamente volúmenes superiores a 100 MB. El cliente las libera al terminar o fallar; si pierde la red, vencen y se depuran al preparar otra lectura. La liberación propia sigue permitida con licencia suspendida. Estas tablas de transporte no forman parte del respaldo de datos de negocio ni modifican sus filas.

## Evidencia y cierre

| Comprobación | Resultado |
|---|---|
| `npm run validar` | 366 pruebas aprobadas; lint sin advertencias, TypeScript y compilación correctos |
| Regresión SQL local | 400 comprobaciones en los nueve archivos sobre el esquema actual |
| SQL B04 en Supabase | 27 comprobaciones con rollback, antes y después de aplicar la migración |
| Regresión SQL remota anterior | 261 comprobaciones con rollback y sin escrituras SQL de Storage |
| Volumen local | 10.005 ventas, páginas completas y total exacto de 10.105,05 |
| Aislamiento temporal | Altas, bajas y cambios durante la lectura no alteran la captura; la siguiente incorpora los cambios |
| Fallos inyectados | Página vacía, perdida, duplicada o ajena, conteos e importes incoherentes, captura fallida y liberación sin red |
| API real con fixtures | 1.205 pacientes, 1.205 ventas y 1.205 abonos completos; alta posterior a la captura excluida de esta e incluida en la siguiente |
| Navegador con compilación de producción local | Reportes y Dashboard: C$ 1.217,05; créditos: 1.205 abonos y saldo C$ 3.795,00; sesión cerrada |
| Excel descargado desde la interfaz | 11 hojas; 1.205 filas de pacientes y 1.205 de ventas, sin truncamiento; ventas suman 1.217,05 |
| Limpieza | Cero fixtures, usuarios y capturas de prueba; archivo Excel y credenciales ficticias temporales eliminados |

Las pruebas SQL de fases 1 y 5 que simulan operaciones de Storage se ejecutaron solo localmente. Las revisiones posteriores de seguridad, rendimiento y salud terminaron completas, sin advertencias nuevas. Se conserva el aviso previo de [protección contra contraseñas filtradas desactivada](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), fuera del alcance de B04. Las fases 5 y 6 de esta auditoría siguen pendientes.
