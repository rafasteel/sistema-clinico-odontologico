import { crearClienteSupabase } from "@/lib/supabase/client";
import { obtenerPerfilActual } from "@/lib/supabase/perfil";

export type TipoTrabajoLaboratorio =
    | "Corona"
    | "Puente"
    | "Prótesis total"
    | "Prótesis parcial"
    | "Férula"
    | "Retenedor"
    | "Carilla"
    | "Implante"
    | "Otro";

export type EstadoOrdenLaboratorio =
    | "Pendiente"
    | "Enviado"
    | "En laboratorio"
    | "Recibido"
    | "Entregado"
    | "Anulado";

export type OrdenLaboratorioSupabase = {
    id: string;
    clinica_id: string;
    paciente_id: string | null;
    paciente_nombre: string;
    doctor_id: string | null;
    doctor_nombre: string;
    tratamiento_id: string | null;
    laboratorio_nombre: string;
    tipo_trabajo: TipoTrabajoLaboratorio;
    pieza_dental: string;
    color_tono: string;
    fecha_envio: string;
    fecha_entrega_estimada: string | null;
    fecha_entrega_real: string | null;
    costo: number;
    estado: EstadoOrdenLaboratorio;
    observaciones: string;
    creado_por: string | null;
    creado_en: string;
    actualizado_en: string;
};

export type FormularioOrdenLaboratorioSupabase = {
    paciente_id?: string | null;
    paciente_nombre: string;
    doctor_id?: string | null;
    doctor_nombre: string;
    tratamiento_id?: string | null;
    laboratorio_nombre: string;
    tipo_trabajo: TipoTrabajoLaboratorio;
    pieza_dental?: string;
    color_tono?: string;
    fecha_envio?: string;
    fecha_entrega_estimada?: string | null;
    fecha_entrega_real?: string | null;
    costo?: number | string;
    estado?: EstadoOrdenLaboratorio;
    observaciones?: string;
};

async function obtenerContextoClinica() {
    const { perfil, error } = await obtenerPerfilActual();
    if (error || !perfil || !perfil.clinica_id) {
        throw new Error("No se encontró una clínica activa en tu sesión.");
    }
    return { perfil, clinicaId: perfil.clinica_id };
}

export async function listarOrdenesLaboratorioSupabase(): Promise<OrdenLaboratorioSupabase[]> {
    const supabase = crearClienteSupabase();
    const { clinicaId } = await obtenerContextoClinica();

    const { data, error } = await supabase
        .from("ordenes_laboratorio")
        .select("*")
        .eq("clinica_id", clinicaId)
        .order("fecha_envio", { ascending: false })
        .order("creado_en", { ascending: false });

    if (error) throw new Error(error.message);
    return (data || []) as OrdenLaboratorioSupabase[];
}

export async function listarOrdenesLaboratorioPacienteSupabase(
    pacienteId: string
): Promise<OrdenLaboratorioSupabase[]> {
    const supabase = crearClienteSupabase();
    const { clinicaId } = await obtenerContextoClinica();

    const { data, error } = await supabase
        .from("ordenes_laboratorio")
        .select("*")
        .eq("clinica_id", clinicaId)
        .eq("paciente_id", pacienteId)
        .order("fecha_envio", { ascending: false })
        .order("creado_en", { ascending: false });

    if (error) throw new Error(error.message);
    return (data || []) as OrdenLaboratorioSupabase[];
}

export async function crearOrdenLaboratorioSupabase(
    formulario: FormularioOrdenLaboratorioSupabase
): Promise<OrdenLaboratorioSupabase> {
    const supabase = crearClienteSupabase();
    const { perfil, clinicaId } = await obtenerContextoClinica();

    const costoNumerico = Math.max(0, Number(formulario.costo || 0));
    const payload = {
        clinica_id: clinicaId,
        paciente_id: formulario.paciente_id || null,
        paciente_nombre: formulario.paciente_nombre.trim(),
        doctor_id: formulario.doctor_id || null,
        doctor_nombre: formulario.doctor_nombre.trim(),
        tratamiento_id: formulario.tratamiento_id || null,
        laboratorio_nombre: formulario.laboratorio_nombre.trim(),
        tipo_trabajo: formulario.tipo_trabajo,
        pieza_dental: (formulario.pieza_dental || "").trim(),
        color_tono: (formulario.color_tono || "").trim(),
        fecha_envio: formulario.fecha_envio || undefined,
        fecha_entrega_estimada: formulario.fecha_entrega_estimada || null,
        fecha_entrega_real: formulario.fecha_entrega_real || null,
        costo: Number.isFinite(costoNumerico) ? costoNumerico : 0,
        estado: formulario.estado || "Pendiente",
        observaciones: (formulario.observaciones || "").trim(),
        creado_por: perfil.id,
    };

    const { data, error } = await supabase
        .from("ordenes_laboratorio")
        .insert(payload)
        .select("*")
        .single();

    if (error) throw new Error(error.message);
    return data as OrdenLaboratorioSupabase;
}

export async function actualizarOrdenLaboratorioSupabase(
    id: string,
    cambios: Partial<FormularioOrdenLaboratorioSupabase>
): Promise<OrdenLaboratorioSupabase> {
    const supabase = crearClienteSupabase();
    const { clinicaId } = await obtenerContextoClinica();

    const payload: Record<string, unknown> = {};
    if (cambios.paciente_id !== undefined) payload.paciente_id = cambios.paciente_id || null;
    if (cambios.paciente_nombre !== undefined) payload.paciente_nombre = cambios.paciente_nombre.trim();
    if (cambios.doctor_id !== undefined) payload.doctor_id = cambios.doctor_id || null;
    if (cambios.doctor_nombre !== undefined) payload.doctor_nombre = cambios.doctor_nombre.trim();
    if (cambios.tratamiento_id !== undefined) payload.tratamiento_id = cambios.tratamiento_id || null;
    if (cambios.laboratorio_nombre !== undefined) payload.laboratorio_nombre = cambios.laboratorio_nombre.trim();
    if (cambios.tipo_trabajo !== undefined) payload.tipo_trabajo = cambios.tipo_trabajo;
    if (cambios.pieza_dental !== undefined) payload.pieza_dental = (cambios.pieza_dental || "").trim();
    if (cambios.color_tono !== undefined) payload.color_tono = (cambios.color_tono || "").trim();
    if (cambios.fecha_envio !== undefined && cambios.fecha_envio) payload.fecha_envio = cambios.fecha_envio;
    if (cambios.fecha_entrega_estimada !== undefined) payload.fecha_entrega_estimada = cambios.fecha_entrega_estimada || null;
    if (cambios.fecha_entrega_real !== undefined) payload.fecha_entrega_real = cambios.fecha_entrega_real || null;
    if (cambios.costo !== undefined) {
        const c = Math.max(0, Number(cambios.costo || 0));
        payload.costo = Number.isFinite(c) ? c : 0;
    }
    if (cambios.estado !== undefined) payload.estado = cambios.estado;
    if (cambios.observaciones !== undefined) payload.observaciones = (cambios.observaciones || "").trim();

    const { data, error } = await supabase
        .from("ordenes_laboratorio")
        .update(payload)
        .eq("id", id)
        .eq("clinica_id", clinicaId)
        .select("*")
        .single();

    if (error) throw new Error(error.message);
    return data as OrdenLaboratorioSupabase;
}

export async function eliminarOrdenLaboratorioSupabase(id: string): Promise<void> {
    const supabase = crearClienteSupabase();
    const { clinicaId } = await obtenerContextoClinica();

    const { error } = await supabase
        .from("ordenes_laboratorio")
        .delete()
        .eq("id", id)
        .eq("clinica_id", clinicaId);

    if (error) throw new Error(error.message);
}
