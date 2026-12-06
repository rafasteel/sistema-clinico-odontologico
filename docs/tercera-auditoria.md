# Tercera auditoría — Plan de corrección

Plan del 5 de diciembre de 2026, basado en la tercera revisión y el plan acordado en el chat «Auditoría del sistema clínico». Los identificadores C01–C07 son independientes de los hallazgos anteriores.

| Fase | Hallazgos y alcance | Condición de cierre | Estado |
|---|---|---|---|
| 1. Seguridad y permisos | C03: contenido clínico de órdenes de estudio. C07: TRUNCATE y permisos predeterminados | CAJA conserva sus funciones financieras sin leer órdenes clínicas; los roles de aplicación no pueden truncar tablas del producto | [Implementada y verificada](tercera-auditoria-fase-1.md) |
| 2. Listas completas y totales correctos | C01: paginación operativa de ventas, cuentas, pacientes, búsquedas e historiales | Con más de 1.000 y 10.000 registros se encuentran todos los pacientes y cuentas pendientes; no se entregan cargas incompletas silenciosas | [Implementada y verificada](tercera-auditoria-fase-2.md) |
| 3. Administración confiable | C04: usuarios, Auth, perfil y auditoría. C05: cambios de clínica y suscripción | Recuperación ante fallos intermedios, cambios SQL transaccionales, reintentos seguros y mensajes fieles a lo guardado | Pendiente |
| 4. Citas, tratamientos y presupuestos | C02: validación y restricciones de los vínculos | Rechazo al crear y editar relaciones incompatibles con paciente o clínica, conservando citas y cobros válidos | Pendiente |
| 5. Fechas y horas clínicas | C06: notas, recetas y otros defaults de fecha/hora | Día y hora de America/Guatemala correctos cerca de medianoche, conservando el instante de creación | Pendiente |
| 6. Validación integral y publicación | Regresión de C01–C07, cinco perfiles y versión desplegada | Lint, tipos, pruebas, compilación y recorridos integrados aprobados | Pendiente |

Cada fase incluye sus pruebas y conserva las protecciones anteriores. La fase 2 extiende las lecturas completas a los cargadores operativos identificados en C01, con verificaciones de conteos y totales adicionales a las capturas de reportes de la segunda auditoría.

La clasificación de documentos de pacientes que puede consultar CAJA, la protección contra contraseñas filtradas y las observaciones de rendimiento se registran como mejoras adicionales. No se amplían permisos ni se añaden índices sin una necesidad concreta.
