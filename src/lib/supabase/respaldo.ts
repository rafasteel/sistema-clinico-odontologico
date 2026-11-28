import { crearClienteSupabase } from "@/lib/supabase/client";
import { obtenerPerfilActual } from "@/lib/supabase/perfil";
import { tablasRespaldoSupabase } from "@/lib/respaldo/catalogo";
import { VERSION_RESPALDO, MAX_BYTES_RESPALDO, codificarBase64, rutaArchivoValida, sha256, sellarRespaldo, validarArchivoRespaldoSupabase, type ArchivoRespaldo, type ItemRespaldoSupabase, type RespaldoSistemaSupabase, type FilaRespaldo } from "@/lib/respaldo/formato";
export { tablasRespaldoSupabase, validarArchivoRespaldoSupabase };
export type { ItemRespaldoSupabase, RespaldoSistemaSupabase };

export type HistorialRespaldoSupabase = {
    id: string;
    clinica_id: string;
    generado_por: string | null;
    usuario_nombre: string;
    tipo: string;
    version: string;
    nombre_archivo: string;
    total_modulos: number;
    total_registros: number;
    tamano_bytes: number;
    observaciones: string;
    creado_en: string;
};

type Manifiesto = { id: string; clinicaId: string; generadoPor: string; generadoPorId: string; capturadoEn: string; totalFilas: number; tablas: { tabla: string; registros: number }[] };
type FilaPagina = { orden: number; tabla: string; datos: FilaRespaldo };
async function obtenerContextoClinica() {
    const { perfil, error } = await obtenerPerfilActual();
    if (error || !perfil || perfil.estado !== "Activo" || perfil.rol !== "ADMIN" || !perfil.clinica_id) throw new Error("Solo ADMIN activo puede generar respaldos de su clínica.");
    return { perfil, clinicaId: perfil.clinica_id };
}
function texto(valor: unknown, respaldo = "") { return String(valor ?? "").trim() || respaldo; }
async function gestionar<T>(accion: string, solicitud: string, cursor = 0): Promise<T> {
    const { data, error } = await crearClienteSupabase().rpc("gestionar_respaldo_clinica", { p_accion: accion, p_solicitud: solicitud, p_cursor: cursor });
    if (error) throw new Error(error.message);
    if (data == null) throw new Error("No se recibió la respuesta del respaldo.");
    return data as T;
}
export function tamanoBytesObjeto(objeto: unknown) { return new Blob([JSON.stringify(objeto)]).size; }
export function nombreArchivoRespaldoSupabase() { return `respaldo-clinica-${new Date().toISOString().replace(/[:.]/g, "-")}.json`; }
export async function obtenerEstadoRespaldoSupabase() {
    await obtenerContextoClinica();
    const conteos = await gestionar<{ tabla: string; registros: number }[]>("estado", crypto.randomUUID());
    return tablasRespaldoSupabase.map(t => ({ ...t, datos: [], registros: conteos.find(c => c.tabla === t.tabla)?.registros ?? 0 }));
}
export async function crearRespaldoSupabase(clinicaNombre = "Clínica", progreso?: (mensaje: string) => void) {
    const { clinicaId } = await obtenerContextoClinica();
    const solicitud = crypto.randomUUID();
    try {
        progreso?.("Preparando instantánea de la clínica…");
        const manifiesto = await gestionar<Manifiesto>("preparar", solicitud);
        if (manifiesto.clinicaId !== clinicaId || manifiesto.id !== solicitud || !Number.isSafeInteger(manifiesto.totalFilas) || manifiesto.totalFilas < 1) throw new Error("Instantánea inválida.");
        const items: ItemRespaldoSupabase[] = tablasRespaldoSupabase.map(t => ({ ...t, datos: [], registros: 0 }));
        const porTabla = new Map(items.map(i => [i.tabla, i]));
        const objetos: FilaRespaldo[] = []; let cursor = 0; let bytesEstimados = 0;
        while (cursor < manifiesto.totalFilas) {
            const pagina = await gestionar<FilaPagina[]>("pagina", solicitud, cursor);
            if (!Array.isArray(pagina) || pagina.length === 0) throw new Error("El respaldo se interrumpió antes de completar todas las filas.");
            for (const fila of pagina) {
                if (fila.orden !== cursor + 1) throw new Error("La paginación del respaldo está incompleta o duplicada.");
                cursor = fila.orden;
                bytesEstimados += new TextEncoder().encode(JSON.stringify(fila.datos)).length;
                if (bytesEstimados > MAX_BYTES_RESPALDO) throw new Error("El respaldo supera 100 MB. Usá el procedimiento de recuperación del proyecto.");
                if (fila.tabla === "storage.objects") objetos.push(fila.datos);
                else { const item = porTabla.get(fila.tabla); if (!item) throw new Error("Se recibió una tabla desconocida."); item.datos.push(fila.datos); item.registros++; }
            }
            progreso?.(`Copiando registros: ${cursor} de ${manifiesto.totalFilas}`);
        }
        if (cursor !== manifiesto.totalFilas || manifiesto.tablas.length !== items.length + 1) throw new Error("El total de filas no coincide con la instantánea.");
        const conteos = new Map(manifiesto.tablas.map(t => [t.tabla, t.registros]));
        if (items.some(i => conteos.get(i.tabla) !== i.registros) || conteos.get("storage.objects") !== objetos.length) throw new Error("Faltan filas del respaldo.");
        const archivos: ArchivoRespaldo[] = [];
        for (const objeto of objetos) {
            const ruta = String(objeto.name || "");
            if (objeto.bucket_id !== "documentos-pacientes" || !rutaArchivoValida(ruta, clinicaId)) throw new Error("Ruta de documento inválida.");
            const { data, error } = await crearClienteSupabase().storage.from("documentos-pacientes").download(ruta);
            if (error || !data) throw new Error(`No se pudo respaldar el documento ${ruta}. No se generó un respaldo completo.`);
            const metadata = objeto.metadata as { size?: number } | null;
            if (metadata?.size != null && Number(metadata.size) !== data.size) throw new Error("Un archivo cambió después de la instantánea. Generá otro respaldo.");
            bytesEstimados += Math.ceil(data.size / 3) * 4;
            if (bytesEstimados > MAX_BYTES_RESPALDO) throw new Error("Los documentos superan el límite de 100 MB. Usá el procedimiento de recuperación del proyecto.");
            const bytes = new Uint8Array(await data.arrayBuffer());
            archivos.push({ bucket: "documentos-pacientes", ruta, bytes: bytes.length, mime: data.type || "application/octet-stream", sha256: await sha256(bytes), base64: codificarBase64(bytes) });
            progreso?.(`Copiando documentos: ${archivos.length} de ${objetos.length}`);
        }
        const respaldo = await sellarRespaldo({ tipo: "SISTEMA_CLINICO_RESPALDO_SUPABASE", version: VERSION_RESPALDO, completo: true,
            generadoEn: manifiesto.capturadoEn, generadoPor: manifiesto.generadoPor, generadoPorId: manifiesto.generadoPorId, clinicaId, clinica: clinicaNombre,
            totalModulos: items.filter(i => i.registros > 0).length, totalRegistros: items.reduce((s, i) => s + i.registros, 0), items, archivos,
            auth: { incluido: false, recuperacion: "Recuperar Auth desde el respaldo del proyecto o reactivar identidades con el procedimiento documentado. No contiene contraseñas ni sesiones." } });
        const validacion = await validarArchivoRespaldoSupabase(respaldo);
        if (!validacion.valido) throw new Error(validacion.mensaje);
        return { respaldo, historial: await listarHistorialRespaldosSupabase(), errores: [] as string[] };
    } finally {
        try { await gestionar("liberar", solicitud); } catch { /* Si se perdió la red, vence en una hora y se depura al preparar otro respaldo. */ }
    }
}
export async function listarHistorialRespaldosSupabase(): Promise<HistorialRespaldoSupabase[]> {
    const { clinicaId } = await obtenerContextoClinica();
    const { data, error } = await crearClienteSupabase().from("respaldos_historial").select("*").eq("clinica_id", clinicaId).order("creado_en", { ascending: false }).limit(25);
    if (error) throw new Error(error.message);
    return (data || []) as HistorialRespaldoSupabase[];
}

export async function registrarHistorialRespaldoSupabase({
    nombreArchivo,
    totalModulos,
    totalRegistros,
    tamanoBytes,
    observaciones,
}: {
    nombreArchivo: string;
    totalModulos: number;
    totalRegistros: number;
    tamanoBytes: number;
    observaciones?: string;
}) {
    const supabase = crearClienteSupabase();
    const { perfil, clinicaId } = await obtenerContextoClinica();

    if (!clinicaId) return null;

    const { data, error } = await supabase
        .from("respaldos_historial")
        .insert({
            clinica_id: clinicaId,
            generado_por: perfil.id,
            usuario_nombre: texto(perfil.nombre, "Usuario no identificado"),
            tipo: "JSON",
            version: VERSION_RESPALDO,
            nombre_archivo: nombreArchivo,
            total_modulos: totalModulos,
            total_registros: totalRegistros,
            tamano_bytes: tamanoBytes,
            observaciones: observaciones || "Respaldo JSON generado desde Supabase.",
        })
        .select("*")
        .single();

    if (error) {
        throw new Error(error.message);
    }

    return data as HistorialRespaldoSupabase;
}
