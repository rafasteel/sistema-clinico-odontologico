# Auditoría: fase 6 — Validación integral

Revisión del 28 de noviembre de 2026. Alcance: compilación, lint, perfiles en escritorio y móvil, cobros concurrentes, fallos de guardado, recorridos entre módulos y comprobación del despliegue.

## Validación reproducible

```bash
npm ci
npm run validar
```

`validar` ejecuta ESLint con cero advertencias permitidas, TypeScript, todos los archivos `tests/*.test.mjs` y la compilación de producción, en ese orden. Se detiene ante el primer fallo y devuelve un código de salida distinto de cero. Las pruebas locales no se conectan a producción: usan PGlite en memoria, clientes simulados y fixtures ficticios.

Se cerró la deuda de **59 errores y 31 advertencias de ESLint** sin desactivar reglas. Las cargas iniciales comparten `useCargaInicial`, conservando la clave explícita del recurso (paciente, recibo, mes o fecha) y las condiciones que habilitan la consulta. Su limpieza cancela el trabajo todavía encolado; no cancela consultas de red ya iniciadas. Se comprueban remontaje de StrictMode, cambio de paciente, formulario editado antes de ejecutar y desmontaje.

Los procedimientos sugeridos del odontograma se actualizan desde los eventos de selección, con valores iniciales acordes a Caries. Se tiparon las exportaciones con los tipos de ExcelJS y las conversiones del perfil con `unknown`; se retiraron importaciones y funciones sin uso y memorizaciones que no podían conservarse.

La revisión visual detectó que Superadministración mostraba `2099-01-01` como 31 de diciembre de 2098. Las fechas sin hora se formatean como días de calendario; cuatro pruebas comprueban Guatemala, UTC, Auckland y entradas inválidas. No cambia el vencimiento almacenado ni la autorización de licencias.

## Recorridos y fallos de guardado

La prueba integral añade a las regresiones existentes este recorrido mediante las operaciones reales de la base:

1. Crear y aprobar un presupuesto de 35; convertirlo a venta y cuenta a crédito.
2. Cobrar 15 en efectivo y 20 por transferencia; anular el primer abono y cobrarlo correctamente otra vez.
3. Conciliar cuenta pagada, recibos, saldo progresivo y resumen usado por las pantallas con el resumen del servidor: **35 vendidos, 35 cobrados, una venta comercial**.
4. Cerrar con ambos medios cuadrados; comprobar que la fecha cerrada impide anular.
5. Reabrir con motivo, anular el abono de efectivo y volver a cerrar: **35 vendidos, 20 cobrados, saldo pendiente 15**, conservando las dos instantáneas.

Otra prueba falla al escribir la auditoría después de insertar el cierre. Verifica que no queden ni cierre ni solicitud confirmada y que el resumen permanezca idéntico. Al retirar el fallo, la misma solicitud puede completarse y repetirse sin duplicación. Las regresiones también cubren fallos posteriores al movimiento de stock, al comprobante, al saldo y al historial clínico, además de respuesta de red perdida y recuperación del identificador de reintento.

## Concurrencia real en Supabase

Se usó Auth real y peticiones REST paralelas con un usuario y una clínica ficticios exclusivos en `ghjultubbavmgykomnye`. Cada caso parte de una venta de 100 con 40 pagados y 60 pendientes. Se enviaron **seis peticiones de abono** con `Promise.all`, sin compartir la promesa del cliente de la aplicación:

| Peticiones simultáneas | Resultado observado |
|---|---|
| 40 + 40, solicitudes distintas | Una confirmada, otra rechazada con `22023`; saldo 20 |
| 40 + 40, misma solicitud | Ambas devuelven el mismo abono; saldo 20 |
| 30 + 30, solicitudes distintas | Dos abonos distintos; saldo 0 y cuenta Pagada |

Es una comprobación de colisiones concretas, no una prueba de carga ni una estimación de capacidad. La serie SQL de las fases 1–5 se volvió a ejecutar en la base real: **93 + 35 + 30 + 27 + 19 = 204 comprobaciones**, con fixtures dentro de transacciones terminadas en rollback.

## Navegador por perfil

Se revisó la compilación de producción local, conectada a Supabase, en escritorio y a **390 × 844**. El mismo perfil ficticio se verificó de nuevo tras cada cambio de rol; las pruebas locales y SQL cubren además las autorizaciones de cada solicitud.

| Perfil | Comprobación observada |
|---|---|
| ADMIN | Inicio, pacientes, odontograma y selección de procedimiento; datos de la clínica ficticia |
| DOCTOR | Odontograma accesible; navegación financiera oculta y acceso directo a Caja rechazado |
| RECEPCION | Caja accesible y abono móvil; Reportes rechazado |
| CAJA | Resumen y formulario de cierre accesibles; Pacientes rechazado |
| SUPER_ADMIN | Panel global accesible en ambos tamaños; Caja rechazado |

En el formulario móvil se intentó abonar 30 sobre un saldo de 20: el sistema mostró el rechazo y conservó el formulario sin registrar el cobro. La pantalla de cierre mostró 300 vendidos, 140 en abonos y 260 cobrados, coincidiendo con los movimientos ficticios de concurrencia. Se revisaron el menú adaptado y los formularios sin desbordamiento horizontal del documento.

Las escrituras del recorrido financiero completo y de sus fallos se validan automáticamente en PGlite y mediante la regresión SQL. La revisión manual de pantallas no equivale a una automatización E2E de todos los formularios ni a una certificación de accesibilidad.

## Versión y estado operativo

`GET /api/version` devuelve únicamente el SHA de Git servido, obtenido de `VERCEL_GIT_COMMIT_SHA`, sin caché. Devuelve `revision: null` si el entorno no proporciona una revisión válida; nunca sustituye ese dato por el HEAD local ni afirma que el despliegue esté actualizado. Tres pruebas verifican el contrato, ausencia de secretos y cabecera `no-store`. Vercel documenta la [variable de revisión y su disponibilidad](https://vercel.com/docs/environment-variables/system-environment-variables#vercel_git_commit_sha).

Se comprobó el dominio público [sistema-clinico-odontologico-nine.vercel.app](https://sistema-clinico-odontologico-nine.vercel.app). `/api/version` respondió **HTTP 200**, `Cache-Control: no-store` y la revisión `736b48daa588b7c0c286a0c2caa02f554ba72ca3`, idéntica al [commit de implementación de esta fase](https://github.com/rafasteel/sistema-clinico-odontologico/commit/736b48daa588b7c0c286a0c2caa02f554ba72ca3). GitHub también registró su despliegue Vercel como exitoso. La pantalla pública de inicio de sesión respondió correctamente. La publicación tardó brevemente en propagarse al dominio después de pasar el estado de Vercel a exitoso; se esperó a que el dominio informara la revisión correcta.

Supabase respondió `ACTIVE_HEALTHY` y su historial contiene las once migraciones de fases 1–5. Esta fase no añade migraciones. Los asesores conservan el aviso de [protección de contraseñas filtradas desactivada](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) y notas informativas de índices y tablas privadas con RLS sin acceso directo. La decisión de activar esa protección de Auth sigue pendiente; no se presenta como resuelta por estas pruebas.

## Resultado local

| Comprobación | Resultado |
|---|---|
| ESLint con `--max-warnings=0` | 0 errores, 0 advertencias |
| TypeScript y compilación de producción | Aprobados |
| Pruebas automatizadas | 187 aprobadas |
| Regresión SQL real | 204 comprobaciones aprobadas con rollback |
| Colisiones REST reales | 3 escenarios aprobados |
| Escritorio y móvil | 5 perfiles revisados |

Se eliminaron los fixtures persistidos de concurrencia, su ledger privado, el usuario Auth temporal y el archivo temporal de credenciales. Se verificaron cero filas restantes de la clínica ficticia. No se usaron expedientes reales para escrituras ni se incluyen credenciales en el repositorio.
