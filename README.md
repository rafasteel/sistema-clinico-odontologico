This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Auditoría y seguridad

La implementación, las migraciones aplicadas y las pruebas de la primera fase están documentadas en [docs/auditoria-fase-1.md](docs/auditoria-fase-1.md).

```bash
npm run test:seguridad
```

La [fase 2 de integridad de datos](docs/auditoria-fase-2.md) incorpora transacciones, reintentos seguros e historial clínico acumulativo.

```bash
npm run test:integridad
```

La [fase 3 de coherencia financiera](docs/auditoria-fase-3.md) incorpora reversión de abonos, separación de ventas y cobros, cierres calculados por el servidor y reapertura administrativa con historial.

La [fase 4 de funcionalidad por rol y agenda](docs/auditoria-fase-4.md) alinea rutas, acciones y consultas con cada perfil, permite a Caja consultar las citas de cobro y protege las recurrencias y los horarios de la agenda.

La [fase 5 de respaldo y rendimiento](docs/auditoria-fase-5.md) añade copias paginadas desde una instantánea, documentos de Storage, verificación de integridad y consolidación de políticas. Consultar la [guía de recuperación y Auth](docs/recuperacion-respaldos.md).

```bash
npm run test:respaldo
npm run respaldo:ensayar -- "C:\copias\respaldo.json"
```

La [fase 6 de validación integral](docs/auditoria-fase-6.md) cierra el lint pendiente y comprueba recorridos financieros, fallos de guardado, concurrencia y pantallas por rol en escritorio y móvil.

```bash
npm run validar
```

Este comando exige lint sin advertencias, verifica TypeScript, ejecuta todas las pruebas locales y compila para producción. La revisión servida por Vercel puede consultarse en `/api/version` y compararse con el commit publicado; si el entorno no la informa, devuelve `revision: null`.

El [plan de la segunda auditoría](docs/segunda-auditoria.md) reúne los hallazgos B01–B07. Su [fase 1 de permisos reales de inventario](docs/segunda-auditoria-fase-1.md) reserva a ADMIN el catálogo y los ajustes manuales en el servidor, manteniendo los movimientos automáticos de ventas y anulaciones de Caja y Recepción.

La [fase 2 de pagos de suscripción y recibos](docs/segunda-auditoria-fase-2.md) registra pago, renovación y auditoría en una transacción con reintentos seguros, y asigna un orden financiero a los abonos para calcular sus recibos con la cuenta completa.

La [fase 3 de eliminación segura de documentos](docs/segunda-auditoria-fase-3.md) conserva las eliminaciones pendientes, permite retomarlas tras fallos o recargas y confirma el cierre solo cuando el archivo ya no existe en Storage.

La [fase 4 de reportes y exportaciones completos](docs/segunda-auditoria-fase-4.md) usa capturas consistentes, páginas con conteos verificados y totales financieros completos, y bloquea las descargas cuando falla la lectura.

La [fase 5 de concordancia entre atención y cobros](docs/segunda-auditoria-fase-5.md) impide cobrar citas canceladas o ausentes y mantiene el abonado de cada tratamiento a partir de sus ventas, abonos y anulaciones en Caja, conservando los importes históricos.

La [fase 6 de validación y publicación](docs/segunda-auditoria-fase-6.md) cierra la segunda auditoría con 400 pruebas automatizadas, regresiones SQL, comprobaciones de concurrencia y Storage por API y revisión de los cinco perfiles en la aplicación publicada.

El [plan de la tercera auditoría](docs/tercera-auditoria.md) sigue los hallazgos C01–C07. Su [fase 1 de seguridad y permisos](docs/tercera-auditoria-fase-1.md) restringe las órdenes de estudio a los perfiles autorizados y retira `TRUNCATE` de los roles de aplicación en las tablas actuales y los defaults de las migraciones.

La [fase 2 de listas completas y totales correctos](docs/tercera-auditoria-fase-2.md) corrige C01 mediante capturas operativas paginadas, conteos y totales verificados, búsquedas e historiales completos y reintentos explícitos ante errores de carga.
