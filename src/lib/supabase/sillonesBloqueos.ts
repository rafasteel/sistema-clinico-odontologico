import { crearClienteSupabase } from "@/lib/supabase/client";
import { obtenerPerfilActual } from "@/lib/supabase/perfil";

export type SillonClinicaSupabase = {
    id: string;
    clinica_id: string;
    nombre: string;
    ubicacion: string;
    color: string;
    estado: "Activo" | "Inactivo";
    creado_por: string | null;
    creado_en: string;
    actualizado_en: string;
};

export type BloqueoAgendaSupabase = {
    id: string;
    clinica_id: string;
    doctor_id: string | null;
    sillon_id: string | null;
    fecha: string;
    hora_inicio: string;
    hora_fin: string;
    motivo: string;
    estado: "Activo" | "Cancelado";
    creado_por: string | null;
    creado_en: string;
    actualizado_en: string;
};

async function obtenerContextoClinica() {
    const { perfil, error } = await obtenerPerfilActual();
    if (error || !perfil || !perfil.clinica_id) {
        throw new Error("No se encontró una clínica activa en tu sesión.");
    }
    return { perfil, clinicaId: perfil.clinica_id };
}

export async function listarSillonesClinicaSupabase(): Promise<SillonClinicaSupabase[]> {
    const supabase = crearClienteSupabase();
    const { clinicaId } = await obtenerContextoClinica();

    const { data, error } = await supabase
        .from("sillones_clinica")
        .select("*")
        .eq("clinica_id", clinicaId)
        .order("nombre", { ascending: true });

    if (error) throw new Error(error.message);
    return (data || []) as SillonClinicaSupabase[];
}

export async function crearSillonClinicaSupabase(datos: {
    nombre: string;
    ubicacion?: string;
    color?: string;
}): Promise<SillonClinicaSupabase> {
    const supabase = crearClienteSupabase();
    const { perfil, clinicaId } = await obtenerContextoClinica();

    const { data, error } = await supabase
        .from("sillones_clinica")
        .insert({
            clinica_id: clinicaId,
            nombre: datos.nombre.trim(),
            ubicacion: (datos.ubicacion || "").trim(),
            color: datos.color || "#0d9488",
            estado: "Activo",
            creado_por: perfil.id,
        })
        .select("*")
        .single();

    if (error) throw new Error(error.message);
    return data as SillonClinicaSupabase;
}

export async function cambiarEstadoSillonClinicaSupabase(
    id: string,
    estado: "Activo" | "Inactivo"
): Promise<SillonClinicaSupabase> {
    const supabase = crearClienteSupabase();
    const { clinicaId } = await obtenerContextoClinica();

    const { data, error } = await supabase
        .from("sillones_clinica")
        .update({ estado })
        .eq("id", id)
        .eq("clinica_id", clinicaId)
        .select("*")
        .single();

    if (error) throw new Error(error.message);
    return data as SillonClinicaSupabase;
}

export async function listarBloqueosAgendaSupabase(
    fechaDesde?: string,
    fechaHasta?: string
): Promise<BloqueoAgendaSupabase[]> {
    const supabase = crearClienteSupabase();
    const { clinicaId } = await obtenerContextoClinica();

    let query = supabase
        .from("bloqueos_agenda")
        .select("*")
        .eq("clinica_id", clinicaId)
        .eq("estado", "Activo")
        .order("fecha", { ascending: true })
        .order("hora_inicio", { ascending: true });

    if (fechaDesde) query = query.gte("fecha", fechaDesde);
    if (fechaHasta) query = query.lte("fecha", fechaHasta);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data || []) as BloqueoAgendaSupabase[];
}

export async function crearBloqueoAgendaSupabase(datos: {
    fecha: string;
    hora_inicio: string;
    hora_fin: string;
    motivo: string;
    doctor_id?: string | null;
    sillon_id?: string | null;
}): Promise<BloqueoAgendaSupabase> {
    const supabase = crearClienteSupabase();
    const { perfil, clinicaId } = await obtenerContextoClinica();

    const { data, error } = await supabase
        .from("bloqueos_agenda")
        .insert({
            clinica_id: clinicaId,
            doctor_id: datos.doctor_id || null,
            sillon_id: datos.sillon_id || null,
            fecha: datos.fecha,
            hora_inicio: datos.hora_inicio,
            hora_fin: datos.hora_fin,
            motivo: datos.motivo.trim() || "Bloqueo de horario",
            estado: "Activo",
            creado_por: perfil.id,
        })
        .select("*")
        .single();

    if (error) throw new Error(error.message);
    return data as BloqueoAgendaSupabase;
}

export async function cancelarBloqueoAgendaSupabase(id: string): Promise<void> {
    const supabase = crearClienteSupabase();
    const { clinicaId } = await obtenerContextoClinica();

    const { error } = await supabase
        .from("bloqueos_agenda")
        .update({ estado: "Cancelado" })
        .eq("id", id)
        .eq("clinica_id", clinicaId);

    if (error) throw new Error(error.message);
}
