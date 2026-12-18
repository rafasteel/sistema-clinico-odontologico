import { readFile, readdir, mkdtemp, mkdir, writeFile, rm, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, dirname, join, sep } from "node:path";
import { tmpdir } from "node:os";
import { PGlite } from "@electric-sql/pglite";
import { cargarTypescript } from "./cargar-typescript.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const formato = cargarTypescript(join(raiz, "src/lib/respaldo/formato.ts"));
const identificador = s => '"' + s.replaceAll('"', '""') + '"';
// Defaults de columnas incorporadas sin alterar las copias v3 anteriores.
function filasCompatibles(item) {
    return item.datos.map(fila => {
        if (item.tabla === "abonos_cuentas_cobrar") return { orden_cobro: null, numero_recibo: "", ...fila };
        if (item.tabla === "documentos_pacientes") return { estado_documento: "Activo", eliminacion_solicitada_en: null, eliminado_en: null, ...fila };
        if (item.tabla === "ventas") return { tratamiento_id: null, numero_recibo: "", ...fila };
        if (item.tabla === "tratamientos") return { abonado_historico: fila.abonado ?? 0, ...fila };
        if (item.tabla === "configuraciones_clinicas") return { logo_url: "", logo_path: "", ...fila };
        if (item.tabla === "usuarios_perfiles") return { notificaciones_revisadas: [], ...fila };
        if (item.tabla === "doctores") return { numero_colegiado: "", comision_porcentaje: 0, ...fila };
        if (item.tabla === "citas") return { sillon_id: null, insumos_descontados_en: null, ...fila };
        if (item.tabla === "clinicas") return { limite_usuarios: null, limite_doctores: null, limite_storage_mb: null, ...fila };
        return fila;
    });
}
export async function crearBaseEnsayo() {
    const db = await PGlite.create();
    try {
        await db.exec(await readFile(join(raiz, "tests/fixtures/esquema-antes-fase2.sql"), "utf8"));
        for (const archivo of (await readdir(join(raiz, "supabase/migrations"))).filter(n => /_fase_[2345]_|_segunda_auditoria_|_tercera_auditoria_/.test(n)).sort()) {
            await db.exec(await readFile(join(raiz, "supabase/migrations", archivo), "utf8"));
        }
        return db;
    } catch (e) { await db.close(); throw e; }
}
export async function ensayarRestauracion(respaldo) {
    const v = await formato.validarArchivoRespaldoSupabase(respaldo);
    if (!v.valido) throw Error(v.mensaje);
    const db = await crearBaseEnsayo();
    const carpeta = await mkdtemp(join(tmpdir(), "ensayo-clinico-"));
    try {
        await db.exec("begin; set local session_replication_role='replica'");
        // Identidades SIN credenciales, solo para comprobar las referencias en un entorno en memoria.
        for (const p of respaldo.items.find(i => i.tabla === "usuarios_perfiles").datos) {
            if (p.auth_user_id) await db.query("insert into auth.users(id,email) values($1,$2) on conflict do nothing", [p.auth_user_id, p.correo]);
        }
        for (const item of respaldo.items) {
            const esquema = item.tabla === "solicitudes_operacion" ? "clinica_privada" : "public";
            const tabla = `${identificador(esquema)}.${identificador(item.tabla)}`;
            const columnas = (await db.query("select column_name from information_schema.columns where table_schema=$1 and table_name=$2", [esquema, item.tabla])).rows.map(r => r.column_name);
            if (item.datos.some(r => Object.keys(r).some(c => !columnas.includes(c)))) throw Error(`Esquema incompatible en ${item.tabla}. Usá el esquema del proyecto de origen.`);
            const compatibles = filasCompatibles(item);
            for (let i = 0; i < item.datos.length; i += 500) {
                await db.query(`insert into ${tabla} select * from jsonb_populate_recordset(null::${tabla},$1::jsonb)`, [JSON.stringify(compatibles.slice(i, i + 500))]);
            }
        }
        await db.exec("set local session_replication_role='origin'");
        // FK también se verifican en ciclos (compras/cuentas, presupuestos/ventas), sin modificar sus valores.
        const referencias = (await db.query(`select n.nspname as esquema,c.relname as tabla,n2.nspname as ref_esquema,c2.relname as ref_tabla,
            con.conname,array_agg(a.attname order by k.ord) as columnas,array_agg(a2.attname order by k.ord) as ref_columnas
            from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace
            join pg_class c2 on c2.oid=con.confrelid join pg_namespace n2 on n2.oid=c2.relnamespace
            cross join lateral unnest(con.conkey,con.confkey) with ordinality k(col,refcol,ord)
            join pg_attribute a on a.attrelid=c.oid and a.attnum=k.col join pg_attribute a2 on a2.attrelid=c2.oid and a2.attnum=k.refcol
            where con.contype='f' and n.nspname in ('public','clinica_privada') group by n.nspname,c.relname,n2.nspname,c2.relname,con.conname`)).rows;
        for (const fk of referencias) {
            const faltantes = await db.query(`select count(*) as n from ${identificador(fk.esquema)}.${identificador(fk.tabla)} r where ${fk.columnas.map(c => `r.${identificador(c)} is not null`).join(" and ")} and not exists(select 1 from ${identificador(fk.ref_esquema)}.${identificador(fk.ref_tabla)} p where ${fk.columnas.map((c, i) => `r.${identificador(c)}=p.${identificador(fk.ref_columnas[i])}`).join(" and ")})`);
            if (Number(faltantes.rows[0].n)) throw Error(`Referencia faltante: ${fk.conname}. Se requiere el respaldo del proyecto o resolver esa dependencia antes de recuperar.`);
        }
        let total = 0;
        for (const item of respaldo.items) {
            const esquema = item.tabla === "solicitudes_operacion" ? "clinica_privada" : "public";
            const n = Number((await db.query(`select count(*) as n from ${identificador(esquema)}.${identificador(item.tabla)}`)).rows[0].n);
            if (n !== item.registros) throw Error(`Conteo incorrecto después de restaurar ${item.tabla}.`);
            const esperados = filasCompatibles(item);
            const iguales = Number((await db.query(`select count(*) as n from ${identificador(esquema)}.${identificador(item.tabla)} r join jsonb_array_elements($1::jsonb) esperado on to_jsonb(r.*)=esperado`, [JSON.stringify(esperados)])).rows[0].n);
            if (iguales !== item.registros) throw Error(`Los valores restaurados no coinciden en ${item.tabla}.`);
            total += n;
        }
        for (const archivo of respaldo.archivos) {
            const destino = resolve(carpeta, archivo.ruta);
            if (!destino.startsWith(resolve(carpeta) + sep)) throw Error("Ruta fuera de la carpeta de ensayo.");
            await mkdir(dirname(destino), { recursive: true });
            await writeFile(destino, formato.bytesBase64(archivo.base64));
            if (await formato.sha256(new Uint8Array(await readFile(destino))) !== archivo.sha256) throw Error("El documento extraído no coincide.");
        }
        await db.exec("commit");
        return { registrosRestaurados: total, archivosRestaurados: respaldo.archivos.length, referenciasVerificadas: referencias.length,
            auth: "Identidades simuladas sin credenciales; Auth real se recupera mediante el procedimiento del proyecto.", destino: "Base aislada en memoria; documentos temporales verificados y eliminados." };
    } finally {
        await db.close();
        const absoluta = resolve(carpeta);
        if (!absoluta.startsWith(resolve(tmpdir()) + sep) || !absoluta.split(sep).at(-1).startsWith("ensayo-clinico-")) throw Error("Carpeta temporal inesperada: no se eliminó.");
        await rm(absoluta, { recursive: true, force: true });
    }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const archivo = process.argv[2];
    if (!archivo) { console.error("Uso: npm run respaldo:ensayar -- C:\\ruta\\respaldo.json"); process.exitCode = 1; }
    else {
        try {
            if ((await stat(resolve(archivo))).size > formato.MAX_BYTES_RESPALDO + 10000) throw Error("El archivo supera 100 MB.");
            console.log(JSON.stringify(await ensayarRestauracion(JSON.parse(await readFile(resolve(archivo), "utf8"))), null, 2));
        }
        catch (e) { console.error(e.message); process.exitCode = 1; }
    }
}
