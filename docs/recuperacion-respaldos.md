# Recuperación de datos, documentos y accesos

Esta guía acompaña la versión `3.0-supabase` del módulo Respaldo. El archivo de una clínica contiene sus 33 tablas públicas, los reintentos confirmados de operaciones y los bytes de sus documentos en el bucket privado `documentos-pacientes`. **No contiene contraseñas, sesiones, factores MFA ni configuración del proveedor Auth.**

## Generar y conservar una copia

1. Ingresar como ADMIN activo y abrir Respaldo. Los conteos iniciales no generan una copia ni descargan todos los documentos.
2. Descargar el JSON. La aplicación crea una instantánea fija, recorre sus páginas y descarga los documentos. Si falla una tabla, una página, una huella o un archivo, no informa una copia completa.
3. Seleccionar el archivo descargado en Verificar respaldo. Se comprueban versión, clínica, tablas, IDs, conteos, documentos y huellas SHA-256. La comprobación es local; no importa ni sobrescribe datos.
4. Conservar el archivo fuera del repositorio y con acceso restringido: incluye datos clínicos y financieros en texto y documentos en base64. SHA-256 detecta cambios accidentales; no cifra el archivo ni demuestra quién lo generó.

El límite del módulo es 100 MiB contando el JSON y los documentos codificados. Para un volumen mayor corresponde el respaldo integral del proyecto. La base y el cliente rechazan copias demasiado grandes; no las recortan silenciosamente.

Las filas se capturan en una sola sentencia con la misma instantánea MVCC. Storage se copia después: si falta un archivo o cambió su tamaño, el proceso falla. No existe una transacción conjunta entre PostgreSQL y el servicio de objetos; durante una copia se deben conservar los archivos originales. Las rutas nuevas del sistema son únicas y la generación no modifica los originales.

## Ensayar una restauración sin tocar Supabase

Desde esta versión del repositorio, con sus dependencias instaladas:

```powershell
npm run respaldo:ensayar -- "C:\copias\respaldo-clinica-2026-11-28T19-38-44-292Z.json"
```

El comando no lee `.env.local`, no abre conexiones a Supabase y no escribe en la base de producción. Crea una base PostgreSQL PGlite en memoria con el esquema de prueba y las migraciones actuales, verifica el JSON y restaura sus tablas conservando IDs, fechas, saldos y autoría.

Para cargar ciclos como compra/cuenta y conservar registros inmutables se desactivan los triggers **solo en esa base en memoria** durante la carga. Después se comprueban explícitamente todas las claves foráneas, los conteos y la igualdad de cada fila; las restricciones CHECK y los índices únicos también deben cumplirse. Los documentos se extraen a una carpeta temporal con rutas controladas, se vuelven a leer y se comprueban sus huellas. La base y los archivos temporales se eliminan al terminar, incluso si hay un error.

Auth se simula únicamente con IDs y correos para comprobar referencias. **Un ensayo correcto no significa que se hayan recuperado contraseñas o probado un inicio de sesión contra un proyecto restaurado.** Una referencia a un perfil global que no pertenece a la clínica puede exigir el respaldo integral del proyecto; el ensayo informa esa dependencia y no la inventa ni la borra.

Para repetir las pruebas automáticas con datos ficticios:

```powershell
npm run test:respaldo
npm run test:integridad
npm run test:seguridad
```

## Recuperación integral del proyecto

El responsable de Supabase debe conservar también un respaldo del proyecto que incluya esquema, funciones, políticas, permisos, migraciones y Auth. El JSON de una clínica es una copia operativa adicional. Los [respaldos de base de Supabase](https://supabase.com/docs/guides/platform/backups) no incluyen los bytes de Storage; los documentos requieren su propia copia.

Antes de una recuperación real:

1. Elegir un proyecto de destino aislado, con versión de PostgreSQL y extensiones compatibles. Conservar el proyecto original y su última copia. No cargar el JSON sobre una clínica en uso.
2. Recuperar el esquema, los datos y Auth siguiendo el procedimiento oficial de [respaldo y restauración de Supabase](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore). La disponibilidad de backups diarios o PITR depende del plan y configuración; esta fase no habilita servicios de pago ni presupone una retención concreta. Las herramientas de Supabase/PostgreSQL y la conexión de base corresponden al operador.
3. Verificar el historial de migraciones del destino. No volver a aplicar migraciones que ya estén en el dump. Conservar las funciones y restricciones de auditoría, períodos cerrados e idempotencia; no desactivarlas en un sistema operativo para importar un archivo.
4. Recuperar cada objeto del JSON mediante el API de Storage en el bucket **privado**, usando su `ruta`, contenido `base64` y tipo `mime`. Comprobar tamaño y `sha256` después de descargarlo desde el destino. Resolver diferencias antes de habilitar acceso. Las políticas y metadatos de Storage por sí solos no recuperan un PDF.
5. Reconfigurar dominios de redirección, correo, proveedores de identidad, variables de entorno y claves del nuevo proyecto. No copiar sesiones activas ni introducir claves de servicio en el navegador o en el archivo de respaldo.
6. Comparar registros, saldos, ventas/cobros, inventario, auditoría, cierres, odontogramas y reintentos; probar documentos privados y denegaciones entre clínicas. Confirmar el inicio de sesión con cada rol en el destino antes de cambiar la aplicación hacia él.

La recuperación integral en otro proyecto requiere las credenciales y los recursos del operador. **No se ejecutó una restauración sobre producción ni se creó un proyecto facturable durante esta fase.** El ensayo implementado verifica datos y documentos en un entorno aislado.

## Recuperar acceso cuando no existe una copia de Auth

El JSON conserva `usuarios_perfiles.id` y `auth_user_id` como referencias, no como credenciales. Para recuperar acceso sin un backup de Auth:

1. Verificar los usuarios autorizados y sus correos contra el registro administrativo de la clínica. Un JSON firmado solo con una suma de comprobación no es una autorización para asignar roles.
2. Crear o invitar las identidades necesarias desde un proceso administrativo del servidor. Si Auth genera IDs nuevos, registrar un mapeo entre la identidad anterior y la nueva.
3. Actualizar únicamente la asociación `usuarios_perfiles.auth_user_id` usando ese mapeo, conservando los IDs de los perfiles y autores del historial. Mantener los roles permitidos y la separación entre clínicas; no crear SUPER_ADMIN a partir de datos importados.
4. Pedir a cada usuario establecer su nueva contraseña mediante el flujo de recuperación aprobado. No recuperar ni reutilizar contraseñas desde el JSON. Resolver MFA y proveedores externos en la configuración de Auth.
5. Verificar perfil activo, licencia y permisos con una sesión nueva. Revisar los accesos anteriores y revocarlos cuando corresponda.

Este procedimiento de reactivación y la restauración del proyecto son operaciones administrativas; no están expuestos como botón de importación en la aplicación.

## Copias temporales en PostgreSQL

Las instantáneas se guardan en `clinica_privada.respaldo_sesiones` y `respaldo_filas`, con RLS y sin permisos de lectura directa para los roles del API. Solo el ADMIN que creó una copia puede paginarla. La licencia se comprueba en cada lectura.

La aplicación libera la copia en `finally`, incluso si falla Storage. Se permiten dos copias en curso por clínica y vencen para lectura después de una hora. Si una pestaña se cierra o se pierde toda conexión, los bytes temporales pueden permanecer hasta la siguiente preparación, que elimina las copias vencidas. Para depuración operativa independiente, el operador puede ejecutar como propietario de la base:

```sql
delete from clinica_privada.respaldo_sesiones
where vence_en <= statement_timestamp();
```

La eliminación propaga únicamente a las filas de esas copias temporales. No afecta pacientes, documentos originales ni historial. Esta entrega no configura un cron o una retención externa automática; la frecuencia de copias y su almacenamiento externo deben establecerse según la operación de la clínica.
