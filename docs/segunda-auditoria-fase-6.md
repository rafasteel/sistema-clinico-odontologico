# Segunda auditoría: fase 6 — Validación y publicación

Cierre del 4 de diciembre de 2026. Se revisan juntas las correcciones B01–B07 de las fases 1–5. Esta fase añade una prueba integral e informe de cierre; no cambia el comportamiento de la aplicación ni requiere otra migración.

## Validación reproducible

```bash
npm ci
npm run validar
```

`validar` exige ESLint sin advertencias, TypeScript, todos los archivos `tests/*.test.mjs` y compilación de producción. El resultado actual es **400 pruebas aprobadas, cero fallos**, con lint, tipos y compilación correctos. Las pruebas locales usan PGlite y clientes simulados, sin credenciales de producción.

La nueva prueba `tests/segunda-auditoria-integral.test.mjs` recorre Doctor → Caja → Recepción → Administración con los RPC reales sobre el esquema actual:

1. Doctor crea un plan de 100 y no puede cobrarlo. Caja cobra la cita vinculada, recibe 20 y genera crédito de 80. El reintento devuelve la misma venta; Caja tampoco puede editar el estado clínico ni crear productos.
2. Recepción abona 30 y prepara una captura del reporte de créditos con saldo 50. Un abono posterior por transferencia completa los 100 y marca la cita Cobrada; la captura anterior permanece idéntica.
3. El recibo del segundo abono conserva su orden y muestra saldo anterior 50 y posterior cero. El auxiliar de reportes usado por el navegador concilia 100 vendidos, 50 en efectivo y 50 por transferencia.
4. Administración cierra con los medios cuadrados. La fecha cerrada impide anular. Tras reabrir con motivo y anular la transferencia, el tratamiento queda abonado 50, la cita Atendida y el reporte nuevo muestra saldo 50, sin alterar el resultado anterior. Las capturas se liberan.

Las regresiones anteriores conservan cobertura de permisos y aislamiento por clínica, solicitudes reutilizadas con datos o autor distintos, licencia y perfil revocados, restauración de respaldos actuales y anteriores, fallos tardíos de auditoría y ledger, páginas incompletas y recuperación de eliminaciones.

## Regresiones SQL

Se ejecutaron los diez archivos `supabase/tests/*.sql` sobre el esquema local actual: **431 comprobaciones**. En Supabase `ghjultubbavmgykomnye` se ejecutaron de nuevo ocho archivos completos, con fixtures en transacciones terminadas en rollback:

| Serie | Comprobaciones remotas |
|---|---:|
| Primera auditoría: integridad, finanzas y roles/agenda | 35 + 30 + 27 |
| B01: inventario | 102 |
| B02/B05: pagos de suscripción y recibos | 40 |
| B03: documentos | 27 |
| B04: reportes | 27 |
| B06/B07: atención y cobros | 31 |
| **Total** | **319** |

Los otros dos archivos, seguridad inicial y respaldo, simulan escrituras de Storage y se ejecutan exclusivamente en PGlite. No se insertan ni eliminan metadatos de Storage mediante SQL en el proyecto remoto. La interrupción transitoria del transporte del plugin se recuperó y se repitieron las series sin resultado confirmado; los ocho resultados finales fueron correctos.

El historial remoto coincide con los **16 archivos de migración** del repositorio, hasta `20261204054507_segunda_auditoria_fase_5_atencion_cobros.sql`.

## API real, concurrencia y documentos

Se creó una clínica ficticia y cinco usuarios Auth exclusivos para esta revisión. Se usaron clientes autenticados con clave pública para las operaciones del producto; la clave privilegiada se reservó para preparar y limpiar los fixtures.

| Escenario | Resultado observado |
|---|---|
| Dos cobros simultáneos de 80 sobre plan de 100, mismo perfil y solicitudes distintas | Uno confirmado y otro rechazado con `22023`; abonado 80 y pendiente de facturar 20 |
| Repetición del cobro confirmado | Misma venta, sin duplicación |
| UUID de abono usado por otro autor | Rechazo `22023`; no permite apropiarse del resultado |
| Dos reintentos HTTP del abono con el mismo autor y UUID | Mismo abono de 30, sin cobro adicional |
| Dos abonos de 30 con UUID distintos sobre saldo 30 | Uno confirmado y otro rechazado; cuenta Pagada y tratamiento abonado 100 |
| Reporte completo mediante el auxiliar real del navegador | 180 vendidos, 180 cobrados y saldo cero; captura liberada |
| Intentos de crear productos desde Doctor, Recepción y Caja | Rechazo `42501` |
| Cobro de cita cancelada y edición directa de abonado | Rechazados sin escrituras parciales |
| API de administración de usuarios desde los cuatro perfiles sin ADMIN | HTTP 403; ninguna cuenta creada o modificada |

Estas colisiones comprueban casos concretos; no representan una prueba de carga ni una estimación de capacidad.

Se cargó un PDF ficticio mediante Storage API y se registró su autoría. Solicitar su eliminación conservó la intención; intentar finalizar mientras existía el archivo devolvió `PT409`. Después de borrarlo mediante Storage API, finalizar y repetir finalizar devolvieron Eliminado. No quedó ningún objeto de ese fixture.

Los pagos de suscripción y las anulaciones con auditoría se comprueban mediante transacciones con rollback y pruebas locales. No se registran pagos de suscripción reales para hacer la revisión visual.

## Aplicación publicada por perfil

Se revisó directamente el [dominio publicado](https://sistema-clinico-odontologico-nine.vercel.app), con la versión funcional `e797e8f0616ccd6b1636608b74b542f7e18d4de7`, en escritorio y con un viewport de **390 × 844**.

| Perfil | Evidencia observada |
|---|---|
| ADMIN | Reportes muestra ingresos, ventas brutas y efectivo por 180; saldo cero y producto ficticio en inventario financiero |
| DOCTOR | Expediente y planes con abonados 80 y 100; sin entrada manual de abonado; acceso directo a Caja rechazado |
| RECEPCION | Caja concilia 180 cobrados; selector móvil propone 20 pendientes de facturar; acceso directo a Reportes rechazado |
| CAJA | Cierre muestra 180 vendidos, 60 en abonos y 180 cobrados; acceso directo a Pacientes rechazado |
| SUPER_ADMIN | Panel global accesible, vencimiento del fixture como 01 ene 2099; acceso directo a Caja rechazado |

Los documentos revisados no presentaron desbordamiento horizontal y la consola del navegador no registró errores ni advertencias durante el recorrido. Se cerró cada sesión y se restableció el viewport. No se enviaron cobros ni cierres desde los formularios visuales: las escrituras ficticias y sus colisiones se comprobaron por API y en pruebas transaccionales.

Esta revisión cubre los recorridos indicados; no equivale a una certificación de accesibilidad ni a automatización visual de todos los formularios.

## Limpieza, estado operativo y publicación

Se inactivaron los cinco perfiles ficticios y se revocaron globalmente sus sesiones antes de eliminar sus usuarios Auth. Se retiraron clínica, paciente, citas, planes, ventas, cuentas, abonos, producto, documento, ledger y capturas temporales. La auditoría inmutable permaneció habilitada y no requirió borrar eventos. Se verificaron cero filas y objetos restantes de los fixtures; el archivo temporal de credenciales fue eliminado.

Las comprobaciones de seguridad, rendimiento y salud de Supabase terminaron completas. Se mantiene el aviso previo de [protección contra contraseñas filtradas desactivada](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection); es una configuración de Auth pendiente y no se presenta como resuelta por las pruebas de B01–B07.

El cierre se entrega en `main`. La comprobación de publicación coteja el estado exitoso de Vercel y el SHA devuelto por `GET /api/version` con el commit del cierre, además de verificar HTTP 200 y `Cache-Control: no-store`. El commit de cierre solo añade esta evidencia, el enlace del plan y la prueba integral; la aplicación revisada conserva su comportamiento.
