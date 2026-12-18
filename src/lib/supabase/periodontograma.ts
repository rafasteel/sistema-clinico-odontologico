import { crearClienteSupabase } from "@/lib/supabase/client";
import { obtenerPerfilActual } from "@/lib/supabase/perfil";

export type SitiosSondaje = {
    mv: number;
    v: number;
    dv: number;
    ml: number;
    l: number;
    dl: number;
};

export type RegistroPiezaPeriodontal = {
    ausente?: boolean;
    sondaje: SitiosSondaje;
    sangrado: boolean;
    placa: boolean;
    movilidad: 0 | 1 | 2 | 3;
    recesion: number;
    furcacion: 0 | 1 | 2 | 3;
    nota?: string;
};

export type ResumenPeriodontograma = {
    piezasEvaluadas: number;
    piezasAusentes: number;
    profundidadPromedioMm: number;
    profundidadMaximaMm: number;
    sitiosBolsas4a5: number;
    sitiosBolsas6Mas: number;
    porcentajeSangrado: number;
    porcentajePlaca: number;
    piezasMovilidad: number;
};

export type PeriodontogramaSupabase = {
    id: string;
    clinica_id: string;
    paciente_id: string;
    fecha: string;
    doctor_nombre: string;
    resumen: ResumenPeriodontograma;
    piezas: Record<string, RegistroPiezaPeriodontal>;
    observaciones: string;
    creado_por: string | null;
    creado_en: string;
    actualizado_en: string;
};

export const PIEZAS_SUPERIORES_FDI = [
    "18", "17", "16", "15", "14", "13", "12", "11",
    "21", "22", "23", "24", "25", "26", "27", "28",
] as const;

export const PIEZAS_INFERIORES_FDI = [
    "48", "47", "46", "45", "44", "43", "42", "41",
    "31", "32", "33", "34", "35", "36", "37", "38",
] as const;

export const TODAS_PIEZAS_FDI = [...PIEZAS_SUPERIORES_FDI, ...PIEZAS_INFERIORES_FDI] as const;

export function crearPiezaPeriodontalBase(): RegistroPiezaPeriodontal {
    return {
        ausente: false,
        sondaje: { mv: 2, v: 2, dv: 2, ml: 2, l: 2, dl: 2 },
        sangrado: false,
        placa: false,
        movilidad: 0,
        recesion: 0,
        furcacion: 0,
        nota: "",
    };
}

export function crearMapaPeriodontogramaInicial(): Record<string, RegistroPiezaPeriodontal> {
    const mapa: Record<string, RegistroPiezaPeriodontal> = {};
    for (const pieza of TODAS_PIEZAS_FDI) {
        mapa[pieza] = crearPiezaPeriodontalBase();
    }
    return mapa;
}

export function calcularResumenPeriodontograma(
    piezas: Record<string, RegistroPiezaPeriodontal>
): ResumenPeriodontograma {
    let piezasEvaluadas = 0;
    let piezasAusentes = 0;
    let sumaSondaje = 0;
    let totalSitios = 0;
    let profundidadMaximaMm = 0;
    let sitiosBolsas4a5 = 0;
    let sitiosBolsas6Mas = 0;
    let piezasConSangrado = 0;
    let piezasConPlaca = 0;
    let piezasMovilidad = 0;

    for (const codigo of TODAS_PIEZAS_FDI) {
        const reg = piezas[codigo];
        if (!reg) continue;
        if (reg.ausente) {
            piezasAusentes += 1;
            continue;
        }
        piezasEvaluadas += 1;
        const valores = [
            reg.sondaje.mv,
            reg.sondaje.v,
            reg.sondaje.dv,
            reg.sondaje.ml,
            reg.sondaje.l,
            reg.sondaje.dl,
        ];
        for (const mm of valores) {
            const val = Math.max(0, Math.min(15, Number(mm) || 0));
            sumaSondaje += val;
            totalSitios += 1;
            if (val > profundidadMaximaMm) profundidadMaximaMm = val;
            if (val >= 6) sitiosBolsas6Mas += 1;
            else if (val >= 4) sitiosBolsas4a5 += 1;
        }
        if (reg.sangrado) piezasConSangrado += 1;
        if (reg.placa) piezasConPlaca += 1;
        if ((reg.movilidad || 0) > 0) piezasMovilidad += 1;
    }

    return {
        piezasEvaluadas,
        piezasAusentes,
        profundidadPromedioMm:
            totalSitios > 0 ? Math.round((sumaSondaje / totalSitios) * 100) / 100 : 0,
        profundidadMaximaMm,
        sitiosBolsas4a5,
        sitiosBolsas6Mas,
        porcentajeSangrado:
            piezasEvaluadas > 0
                ? Math.round((piezasConSangrado / piezasEvaluadas) * 100)
                : 0,
        porcentajePlaca:
            piezasEvaluadas > 0
                ? Math.round((piezasConPlaca / piezasEvaluadas) * 100)
                : 0,
        piezasMovilidad,
    };
}

async function obtenerContextoClinica() {
    const { perfil, error } = await obtenerPerfilActual();
    if (error || !perfil || !perfil.clinica_id) {
        throw new Error("No se encontró una clínica activa en tu sesión.");
    }
    return { perfil, clinicaId: perfil.clinica_id };
}

export async function listarPeriodontogramasPacienteSupabase(
    pacienteId: string
): Promise<PeriodontogramaSupabase[]> {
    const supabase = crearClienteSupabase();
    const { clinicaId } = await obtenerContextoClinica();

    const { data, error } = await supabase
        .from("periodontogramas")
        .select("*")
        .eq("clinica_id", clinicaId)
        .eq("paciente_id", pacienteId)
        .order("fecha", { ascending: false })
        .order("creado_en", { ascending: false });

    if (error) throw new Error(error.message);
    return (data || []) as PeriodontogramaSupabase[];
}

export async function guardarPeriodontogramaSupabase(datos: {
    paciente_id: string;
    fecha?: string;
    doctor_nombre: string;
    piezas: Record<string, RegistroPiezaPeriodontal>;
    observaciones?: string;
}): Promise<PeriodontogramaSupabase> {
    const supabase = crearClienteSupabase();
    const { perfil, clinicaId } = await obtenerContextoClinica();
    const resumen = calcularResumenPeriodontograma(datos.piezas);

    const { data, error } = await supabase
        .from("periodontogramas")
        .insert({
            clinica_id: clinicaId,
            paciente_id: datos.paciente_id,
            fecha: datos.fecha || undefined,
            doctor_nombre: datos.doctor_nombre.trim() || perfil.nombre || "Doctor",
            resumen,
            piezas: datos.piezas,
            observaciones: (datos.observaciones || "").trim(),
            creado_por: perfil.id,
        })
        .select("*")
        .single();

    if (error) throw new Error(error.message);
    return data as PeriodontogramaSupabase;
}
