import { cargarListasOperativas } from "./listasOperativas";
import { crearClienteSupabase } from "@/lib/supabase/client";
import { ejecutarOperacionClinica } from "@/lib/supabase/operaciones";
import { obtenerPerfilActual } from "@/lib/supabase/perfil";

export type EstadoCitaSupabase =
    | "Programada"
    | "Confirmada"
    | "En espera"
    | "En atención"
    | "Atendida"
    | "Cobrada"
    | "Reagendada"
    | "Cancelada"
    | "No asistió";

export type CitaSupabase = {
    id: string;
    clinica_id: string;

    paciente_id: string | null;
    doctor_id: string | null;
    servicio_id: string | null;
    sillon_id?: string | null;
    insumos_descontados_en?: string | null;

    paciente_nombre: string;
    doctor_nombre: string;
    servicio_nombre: string;

    fecha: string;
    hora: string;
    duracion_minutos: number;
    costo: number;

    estado: EstadoCitaSupabase;
    observaciones: string;

    recurrencia: string;
    cita_origen_id: string | null;

    tratamiento_id: string | null;
    presupuesto_id: string | null;

    confirmacion_token: string | null;
    confirmada_en: string | null;
    recordatorio_enviado_en: string | null;

    creado_por: string | null;
    creado_en: string;
    actualizado_en: string;
};

export type FormularioCitaSupabase = {
    paciente_id?: string | null;
    doctor_id?: string | null;
    servicio_id?: string | null;
    sillon_id?: string | null;

    paciente_nombre: string;
    doctor_nombre: string;
    servicio_nombre: string;

    fecha: string;
    hora: string;
    duracion_minutos?: number | string;
    costo?: number | string;

    estado?: EstadoCitaSupabase;
    observaciones?: string;

    recurrencia?: string;
    cantidad_repeticiones?: number | string;

    tratamiento_id?: string | null;
    presupuesto_id?: string | null;
};

export type ActualizarCitaSupabase = Partial<FormularioCitaSupabase> & { version_esperada?: string };

async function obtenerContextoClinica() {
    const { perfil, error } = await obtenerPerfilActual();

    if (error || !perfil) {
        throw new Error("No se encontró el perfil activo del usuario.");
    }

    if (!perfil.clinica_id) {
        throw new Error("Este usuario no tiene clínica asignada.");
    }

    return {
        perfil,
        clinicaId: perfil.clinica_id,
    };
}

export async function listarCitasSupabase(fechaInicio?: string, fechaFin?: string) {
    return (await cargarListasOperativas(["citas"], { desde: fechaInicio, hasta: fechaFin })).citas.reverse();
}

export async function listarCitasPacienteSupabase(pacienteId: string) {
    return (await cargarListasOperativas(["citas"], { paciente_id: pacienteId })).citas;
}

export async function obtenerCitaSupabase(id: string) {
    const supabase = crearClienteSupabase();
    const { clinicaId } = await obtenerContextoClinica();

    const { data, error } = await supabase
        .from("citas")
        .select("*")
        .eq("id", id)
        .eq("clinica_id", clinicaId)
        .single();

    if (error) throw new Error(error.message);

    return data as CitaSupabase;
}

export async function crearCitasSupabase(formulario: FormularioCitaSupabase) {
    return ejecutarOperacionClinica<CitaSupabase[]>("cita.crear", formulario);
}

export async function actualizarCitaSupabase(id: string, formulario: ActualizarCitaSupabase) {
    return ejecutarOperacionClinica<CitaSupabase>("cita.actualizar", { ...formulario, id });
}
export async function cambiarEstadoCitaSupabase(id: string, estado: EstadoCitaSupabase, versionEsperada?: string) {
    return actualizarCitaSupabase(id, { estado, version_esperada: versionEsperada });
}
export async function reagendarCitaSupabase(id: string, fecha: string, hora: string, observaciones?: string) {
    return actualizarCitaSupabase(id, { fecha, hora, estado: "Reagendada", observaciones });
}
export async function cancelarCitaSupabase(id: string, observaciones?: string) {
    return actualizarCitaSupabase(id, { estado: "Cancelada", observaciones });
}
export async function marcarRecordatorioCitaSupabase(id: string): Promise<{
    ok: boolean;
    id: string;
    confirmacion_token: string;
    recordatorio_enviado_en: string;
}> {
    const { data, error } = await crearClienteSupabase().rpc("marcar_recordatorio_cita", {
        p_cita_id: id,
    });
    if (error) throw new Error(error.message);
    if (!data?.confirmacion_token) {
        throw new Error("No se pudo generar el enlace de confirmación de la cita.");
    }
    return data as {
        ok: boolean;
        id: string;
        confirmacion_token: string;
        recordatorio_enviado_en: string;
    };
}
export type CitaCobroSupabase = Pick<CitaSupabase, "id" | "paciente_id" | "doctor_id" | "servicio_id" | "paciente_nombre" | "doctor_nombre" | "servicio_nombre" | "costo" | "fecha" | "hora" | "estado" | "recurrencia" | "creado_en" | "tratamiento_id">;
export async function listarCitasCobroSupabase(): Promise<CitaCobroSupabase[]> {
    const { data, error } = await crearClienteSupabase().rpc("listar_citas_cobro");
    if (error) throw new Error(error.message);
    if (!Array.isArray(data)) throw new Error("No se pudieron consultar las citas de cobro.");
    return data as CitaCobroSupabase[];
}
