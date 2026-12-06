# Tercera auditoría: fase 2 — Listas completas y totales correctos

Implementación del 5 de diciembre de 2026. Alcance: **C01**. Las migraciones `20261206012113_tercera_auditoria_fase_2_listas_completas.sql` y `20261206013416_tercera_auditoria_fase_2_busquedas_historial.sql` están aplicadas en Supabase `ghjultubbavmgykomnye`; sus versiones corresponden al historial remoto en UTC.

## Corrección

Los cargadores operativos anteriores dependían de respuestas de PostgREST que podían terminar en el límite de filas y parecer completas. Esto ocultaba pacientes antiguos, créditos pendientes y parte de los historiales, y podía reducir los totales mostrados. Recorrer páginas sin fijar la captura tampoco garantizaba coherencia entre cuentas y abonos durante cambios concurrentes.

La nueva RPC `gestionar_lectura_operativa` captura las tablas solicitadas en una única sentencia, conserva las filas en el transporte privado existente y entrega páginas de hasta 500 registros dentro de un resultado JSON. El cliente descarga hasta el conteo exacto del manifiesto, verifica el orden, los identificadores, la clínica, los filtros y los conteos por tabla, y compara los importes financieros en centavos con los calculados en servidor. Una página vacía prematura, duplicada, ajena o fallida rechaza toda la lectura. Una página corta no se interpreta como final.

Se migran los cargadores de pacientes, ventas, cuentas por cobrar, abonos, citas, notas, tratamientos, recetas, doctores, servicios, productos, proveedores, presupuestos, ítems, documentos de pacientes y órdenes de estudio. Los presupuestos incluyen todos sus ítems en la misma captura; sus búsquedas por ID también se filtran en servidor. Se mantienen la exclusión de documentos eliminados y la firma de URL solo donde ya correspondía.

Caja captura juntas ventas y cuentas. Cuentas por Cobrar captura cuentas y abonos, junto con pacientes cuando el rol lo permite. El directorio captura pacientes y cuentas; la búsqueda y los historiales agrupan sus fuentes principales. Se eliminan las consultas de abonos por cada cuenta y las tres consultas clínicas por cada paciente de la búsqueda. Los catálogos adicionales conservan capturas completas propias. No se promete una instantánea común entre capturas independientes.

Las pantallas principales de Caja, Cuentas, Pacientes y Búsqueda muestran carga o error con reintento antes de presentar resultados. No anuncian una lista parcial como completa. Se descartan respuestas de recargas anteriores en estos módulos, el perfil y el estado de cuenta. Cuentas inicia sin filtro mensual para incluir deudas antiguas; el usuario puede elegir un mes. Su botón Recargar ya no anuncia éxito después de una consulta rechazada. CAJA no ve un conteo de pacientes porque no consulta ese recurso.

## Permisos y límites

Cada página revalida el perfil activo, su rol, su clínica y la licencia. La función privada usa `search_path` vacío y una lista cerrada de recursos y filtros; el envoltorio público conserva `SECURITY INVOKER`. Solo authenticated puede ejecutarla. La clínica se deriva de la identidad autenticada, incluso para SUPER_ADMIN con clínica asignada, como en los cargadores sustituidos. No se aceptan tablas ni clínica arbitrarias.

CAJA conserva las lecturas financieras y los catálogos autorizados, sin pacientes, citas, notas, tratamientos, recetas, doctores, servicios u órdenes de estudio. Se conserva C03 y la matriz previa de inventario y proveedores. Los presupuestos y documentos mantienen sus permisos anteriores; esta fase no redefine su clasificación. Las tablas privadas no conceden acceso directo a los roles de aplicación y se mantienen las revocaciones de TRUNCATE de C07.

Las capturas vencen a los 15 minutos, admiten ocho lecturas operativas simultáneas por perfil y un máximo de 100 MB por captura. Al superar el límite se devuelve un error explícito. El cliente libera la captura al terminar o fallar; una liberación interrumpida se recupera por caducidad y depuración al preparar otra lectura. Las capturas operativas no permiten acceder a capturas de reportes y conservan compatibilidad con manifiestos creados por la primera migración de esta fase. Este transporte temporal no es un respaldo de negocio.

## Evidencia

| Comprobación | Resultado |
|---|---|
| `npm run validar` | 468 pruebas aprobadas, cero fallos; lint, TypeScript y compilación de producción correctos |
| Pruebas nuevas específicas | 52 sobre cargadores, metadatos, páginas, totales, filtros, concurrencia, permisos, revocaciones, límites, catálogos, documentos y presupuestos |
| Volumen local | 1.001 y 10.005 pacientes, ventas y cuentas; deuda antigua de 250 localizada y totales completos |
| SQL local | 602 comprobaciones en doce archivos, con Storage simulado únicamente en el ensayo local |
| SQL remoto | 36 comprobaciones nuevas y 454 anteriores: 490 aprobadas, con datos ficticios y rollback |
| Data API real y auxiliares originales | ADMIN y CAJA recuperan 2.410 ventas, 1.205 cuentas y 1.205 abonos; presupuesto con 1.205 ítems, ordenados y completos |
| Captura estable | Una inserción posterior no aparece dentro de la captura existente y sí en la siguiente |
| Pantallas con ADMIN | Caja: 2.410 movimientos, cobrado 1.229,10 y venta bruta 1.217,05; Cuentas: 1.205 cuentas y saldo 250; Pacientes: 1.206 registros y paciente antiguo localizable; Búsqueda: paciente, deuda antigua y presupuesto localizados |
| Pantalla con CAJA | 1.205 cuentas, saldo 250 y 1.205 enlaces únicos a abonos; búsqueda de la deuda antigua correcta |
| Rechazo y recuperación en pantalla | Suspender solo la clínica ficticia y recargar muestra error con reintento, oculta los totales anteriores y no anuncia éxito; al restaurarla, el reintento recupera la cuenta y los 1.205 abonos |

Los recorridos emplean una clínica y usuarios ficticios. No se registran cobros desde las pantallas ni se modifica la auditoría inmutable. Se verificó la limpieza con cero clínicas, perfiles, pacientes, ventas, cuentas, abonos, presupuestos, ítems, capturas o archivos de esos fixtures; se revocaron las sesiones, se eliminaron ambos usuarios Auth y se retiraron las credenciales temporales. El servidor local de pruebas quedó detenido.

La revisión de seguridad, rendimiento y salud de Supabase terminó completa, sin advertencias nuevas. Continúa la advertencia previa de [protección contra contraseñas filtradas desactivada](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection), junto con las observaciones informativas existentes sobre índices y tablas privadas cerradas por diseño.

Las fases **3–6** siguen pendientes: recuperación administrativa, vínculos de citas/tratamientos/presupuestos, fechas clínicas y validación integral. Esta fase no cambia esos flujos ni los límites intencionales de vistas ajenas al alcance de C01.
