# Auditoría: fase 5 — Respaldo y rendimiento

Implementada el 28 de noviembre de 2026. Alcance del plan original: **A13 y revisión de índices, políticas repetidas y advertencias de Supabase**. Las migraciones están aplicadas en `ghjultubbavmgykomnye`.

## Respaldo comprobable

El límite `.limit(20000)` no evitaba el límite de filas impuesto por el API. Se sustituyó por una instantánea privada capturada con una sola sentencia PostgreSQL y descargada en páginas de 500 filas con cursor. Los cambios posteriores no desplazan páginas ni alteran la copia. Se verifican conteos por tabla, continuidad y total; una página vacía prematura produce error.

La versión `3.0-supabase` incluye las 33 tablas públicas de la clínica, incluidas clínica, suscripciones y pagos, y `clinica_privada.solicitudes_operacion`. Conservar este último registro evita perder el historial de reintentos confirmados al recuperar. Incluye todas las tablas aunque estén vacías. No exporta otras clínicas ni el contenido de Auth.

También captura el listado de objetos de la clínica en el bucket privado, descarga sus bytes y comprueba tamaño y SHA-256. El JSON contiene archivos, no enlaces firmados que venzan. Se rechazan documentos ausentes, datos ajenos, tablas duplicadas, filas truncadas, rutas inseguras, conteos incorrectos y huellas alteradas. La aplicación no informa una copia completa si alguna etapa falla.

La vista inicial consulta conteos e historial, sin generar ni descargar el respaldo entero. La descarga muestra progreso y registra su versión real. Un fallo al registrar el historial se comunica sin ocultar que el archivo ya se generó. La comprobación del archivo elegido es local y no restaura datos automáticamente.

Las copias temporales están en un esquema privado, vinculadas a clínica y autor, con acceso ADMIN activo y licencia verificada en cada página. Se liberan al finalizar; vencen para lectura en una hora y se depuran al preparar otra copia. El límite es de dos copias simultáneas por clínica y 100 MiB por archivo. La guía explica la limpieza operativa de copias abandonadas y el procedimiento para volúmenes mayores.

## Recuperación ensayada

La [guía de recuperación](recuperacion-respaldos.md) distingue copia de clínica, respaldo integral del proyecto, documentos y Auth. El comando `npm run respaldo:ensayar -- "C:\copias\archivo.json"` verifica y restaura el JSON en una base PGlite en memoria. Comprueba claves foráneas, conteos, igualdad de filas y documentos extraídos, sin conectarse a producción.

Se ensayó una copia generada mediante Auth y Storage reales de Supabase, con clínica, usuario y PDF ficticios aislados: **4 registros, 1 archivo y 149 referencias verificadas**. La prueba local de volumen usa más de 1.500 pacientes, una venta a crédito, su cuenta y el ledger de reintentos. Una referencia rota hace fallar el ensayo aun con conteos y huellas válidos.

Las credenciales, sesiones y MFA requieren el respaldo de Auth del proyecto o la reactivación administrativa documentada. No se recuperaron contraseñas ni se restauró un proyecto de producción. Storage se captura después de las filas; no hay transacción distribuida entre ambos servicios. Estos límites se explican en el módulo y la guía.

## Rendimiento y permisos

Se consolidaron las políticas permisivas por tabla y comando usando el mismo OR de sus condiciones; las funciones estables de identidad se evalúan como subconsultas. No se cambiaron GRANT funcionales ni las **32 políticas restrictivas** de licencia: se compararon sus expresiones antes y después y permanecen idénticas.

Se añadieron índices compuestos para agenda por clínica/fecha/hora, ventas y gastos por clínica/fecha, vencimientos de cuentas, historial odontológico y respaldos por clínica/fecha. Se cubrieron las referencias a perfiles del ledger y de las nuevas copias privadas. Se eliminó `idx_usuarios_perfiles_auth_user_id`, duplicado exacto del índice único que se conserva.

| Asesor de Supabase | Antes | Después |
|---|---:|---:|
| Políticas permisivas repetidas — WARN | 113 | 0 |
| Evaluación de identidad RLS por fila — WARN | 1 | 0 |
| Referencias sin índice de cobertura — INFO | 87 | 86 |
| Índices sin uso observado — INFO | 51 | 58 |

La base tiene tablas pequeñas y varios índices nuevos todavía no acumulan uso. No se eliminaron índices solo por ese contador ni se crearon decenas de índices para silenciar notas informativas. Las 86 referencias restantes se mantienen registradas para evaluar con carga real. No se afirma una mejora porcentual de latencia sin una medición representativa.

El asesor de seguridad conserva el aviso previo de contraseñas filtradas desactivadas. La nota RLS sin políticas pasa de una a tres tablas privadas: el ledger y las dos tablas de copias son intencionalmente inaccesibles de forma directa. Referencias oficiales: [índices de claves foráneas](https://supabase.com/docs/guides/database/database-linter?lint=0001_unindexed_foreign_keys), [índices sin uso](https://supabase.com/docs/guides/database/database-linter?lint=0005_unused_index), [RLS sin políticas](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) y [protección de contraseñas](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

## Migraciones

1. `20261128193554_fase_5_respaldo_rendimiento.sql`
2. `20261128193724_fase_5_indices_copias.sql`

Las versiones coinciden con el historial remoto. Aplicar ambas y actualizar el cliente coordinadamente en otros entornos; no volver a aplicarlas al proyecto actual. El esquema de ensayo está en `tests/fixtures/esquema-antes-fase2.sql` y no contiene datos reales ni sustituye un dump integral de producción.

## Verificación

| Comprobación | Resultado |
|---|---|
| `npm run test:integridad` | 131 pruebas aprobadas |
| `npm run test:respaldo` | 17 pruebas aprobadas |
| `npm run test:seguridad` | 26 pruebas aprobadas |
| SQL de fase 5 en Supabase | 19 comprobaciones con rollback |
| Regresión SQL de fases 1–4 con la nueva migración | 93 + 35 + 30 + 27 comprobaciones aprobadas |
| Compilación de producción y TypeScript | Correctos |
| Navegador | Descarga, historial, lectura del archivo descargado e integridad verificada |
| ESLint global | 59 errores y 31 advertencias; antes: 60 y 32; archivos de esta fase limpios |

Las pruebas y el navegador usaron únicamente fixtures ficticios para escrituras. Se eliminaron clínica, usuario Auth, PDF de Storage y archivos temporales. No se modificaron registros clínicos reales ni se desplegó el sitio. La validación integral de todos los recorridos corresponde a fase 6.
