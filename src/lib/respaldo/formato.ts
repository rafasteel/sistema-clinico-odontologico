import { tablasRespaldoSupabase, type TablaRespaldoSupabase } from "./catalogo";

export const VERSION_RESPALDO = "3.0-supabase";
export const MAX_BYTES_RESPALDO = 100 * 1024 * 1024;
export type FilaRespaldo = Record<string, unknown>;
export type ItemRespaldoSupabase = TablaRespaldoSupabase & { datos: FilaRespaldo[]; registros: number; error?: string };
export type ArchivoRespaldo = { bucket: "documentos-pacientes"; ruta: string; mime: string; bytes: number; sha256: string; base64: string };
export type RespaldoSistemaSupabase = {
    tipo: "SISTEMA_CLINICO_RESPALDO_SUPABASE"; version: string; completo: true;
    generadoEn: string; generadoPor: string; generadoPorId: string; clinicaId: string; clinica: string;
    totalModulos: number; totalRegistros: number; items: ItemRespaldoSupabase[];
    archivos: ArchivoRespaldo[]; auth: { incluido: false; recuperacion: string }; integridad: string;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function rutaArchivoValida(ruta: string, clinicaId: string) {
    return ruta.startsWith(`${clinicaId}/`) && !/[\\\0:]/.test(ruta) && ruta.split("/").every(p => p !== "" && p !== "." && p !== "..");
}
export async function sha256(bytes: Uint8Array) {
    const copia = new Uint8Array(bytes.length); copia.set(bytes);
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", copia))).map(v => v.toString(16).padStart(2, "0")).join("");
}
export function bytesBase64(base64: string) {
    if (base64.length % 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) throw new Error("Archivo con base64 inválido.");
    const texto = atob(base64);
    return Uint8Array.from(texto, c => c.charCodeAt(0));
}
export function codificarBase64(bytes: Uint8Array) {
    let texto = "";
    for (let i = 0; i < bytes.length; i += 32768) texto += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(texto);
}
export async function sellarRespaldo(respaldo: Omit<RespaldoSistemaSupabase, "integridad">): Promise<RespaldoSistemaSupabase> {
    const contenido = JSON.stringify(respaldo);
    if (new TextEncoder().encode(contenido).length > MAX_BYTES_RESPALDO) throw new Error("El respaldo supera 100 MB. Usá el procedimiento de recuperación del proyecto para este volumen.");
    return { ...respaldo, integridad: await sha256(new TextEncoder().encode(contenido)) };
}

export async function validarArchivoRespaldoSupabase(datos: unknown): Promise<{ valido: boolean; mensaje: string; respaldo?: RespaldoSistemaSupabase }> {
    const fallo = (mensaje: string) => ({ valido: false, mensaje });
    try {
        if (!datos || typeof datos !== "object") return fallo("El archivo no contiene un respaldo JSON.");
        if (new TextEncoder().encode(JSON.stringify(datos)).length > MAX_BYTES_RESPALDO + 10000) return fallo("El archivo supera el tamaño admitido.");
        const r = datos as RespaldoSistemaSupabase;
        if (r.tipo !== "SISTEMA_CLINICO_RESPALDO_SUPABASE" || r.version !== VERSION_RESPALDO || r.completo !== true) return fallo("Se requiere un respaldo completo de versión 3. Generá uno nuevo para incluir tablas y archivos.");
        if (!uuid.test(r.clinicaId) || !uuid.test(r.generadoPorId) || !Number.isFinite(Date.parse(r.generadoEn)) || typeof r.clinica !== "string" || typeof r.generadoPor !== "string") return fallo("Identificación de respaldo inválida.");
        if (!Array.isArray(r.items) || r.items.length !== tablasRespaldoSupabase.length || !Array.isArray(r.archivos) || r.auth?.incluido !== false) return fallo("El respaldo no contiene todos los componentes requeridos.");
        const nombres = new Set(tablasRespaldoSupabase.map(t => t.tabla)); let total = 0;
        for (const item of r.items) {
            if (!nombres.delete(item.tabla) || !Array.isArray(item.datos) || item.error || item.registros !== item.datos.length) return fallo("Tablas duplicadas, faltantes o con conteos incorrectos.");
            const ids = new Set();
            for (const fila of item.datos) {
                if (!fila || typeof fila !== "object" || Array.isArray(fila) || (item.tabla === "clinicas" ? fila.id : fila.clinica_id) !== r.clinicaId) return fallo("El respaldo contiene filas de otra clínica o filas inválidas.");
                const id = item.tabla === "solicitudes_operacion" ? fila.solicitud_id : fila.id;
                if (typeof id !== "string" || !uuid.test(id) || ids.has(id)) return fallo("Identificadores de fila inválidos o duplicados.");
                ids.add(id);
            }
            total += item.registros;
        }
        if (total !== r.totalRegistros || r.totalModulos !== r.items.filter(i => i.registros > 0).length) return fallo("Los totales del respaldo no coinciden.");
        const clinica = r.items.find(i => i.tabla === "clinicas");
        if (clinica?.registros !== 1) return fallo("Falta el registro único de la clínica.");
        const rutas = new Set<string>();
        for (const archivo of r.archivos) {
            if (archivo.bucket !== "documentos-pacientes" || typeof archivo.ruta !== "string" || !rutaArchivoValida(archivo.ruta, r.clinicaId) || rutas.has(archivo.ruta) || typeof archivo.base64 !== "string" || typeof archivo.mime !== "string") return fallo("Archivo duplicado o ruta de Storage inválida.");
            const bytes = bytesBase64(archivo.base64);
            if (bytes.length !== archivo.bytes || await sha256(bytes) !== archivo.sha256) return fallo("Un documento está incompleto o su huella no coincide.");
            rutas.add(archivo.ruta);
        }
        for (const doc of r.items.find(i => i.tabla === "documentos_pacientes")!.datos) {
            const estado = doc.estado_documento ?? "Activo"; // Copias v3 anteriores a B03.
            const solicitado = typeof doc.eliminacion_solicitada_en === "string" && Number.isFinite(Date.parse(doc.eliminacion_solicitada_en));
            const eliminado = typeof doc.eliminado_en === "string" && Number.isFinite(Date.parse(doc.eliminado_en));
            if (!['Activo', 'Eliminacion pendiente', 'Eliminado'].includes(String(estado)) ||
                (estado === "Activo" && (doc.eliminacion_solicitada_en != null || doc.eliminado_en != null)) ||
                (estado === "Eliminacion pendiente" && (!solicitado || doc.eliminado_en != null)) ||
                (estado === "Eliminado" && (!solicitado || !eliminado || Date.parse(String(doc.eliminado_en)) < Date.parse(String(doc.eliminacion_solicitada_en))))) return fallo("Estado de eliminación de documento inválido.");
            if (doc.storage_bucket !== "documentos-pacientes" || typeof doc.storage_path !== "string" || !rutaArchivoValida(doc.storage_path, r.clinicaId) || doc.storage_path.split('/')[1] !== doc.paciente_id) return fallo("Ruta de documento inválida.");
            const archivo = r.archivos.find(a => a.ruta === doc.storage_path);
            if (estado === "Activo" && !archivo) return fallo("Falta el contenido de un documento referenciado.");
            if (estado === "Eliminado" && archivo) return fallo("Un documento eliminado conserva un archivo en el respaldo.");
            if (archivo && archivo.bytes !== Number(doc.tamano_bytes)) return fallo("El tamaño de un documento no coincide con sus metadatos.");
        }
        const { integridad, ...contenido } = r;
        const texto = JSON.stringify(contenido);
        if (new TextEncoder().encode(texto).length > MAX_BYTES_RESPALDO) return fallo("El archivo supera el tamaño admitido.");
        if (await sha256(new TextEncoder().encode(texto)) !== integridad) return fallo("La huella del respaldo no coincide; el archivo cambió o está incompleto.");
        return { valido: true, mensaje: "Tablas, conteos y documentos verificados. Auth requiere el procedimiento de recuperación.", respaldo: r };
    } catch { return fallo("El respaldo contiene una estructura o un archivo inválido."); }
}
