import { crearClienteSupabase } from "@/lib/supabase/client";

export type UsoPlanClinica = {
    clinicaId: string;
    plan: string;
    limites: {
        usuarios: number;
        doctores: number;
        storageMb: number;
        personalizado: boolean;
    };
    uso: {
        usuarios: number;
        doctores: number;
        storageBytes: number;
        storageMb?: number;
    };
};

export async function obtenerUsoPlanClinicaSupabase(
    clinicaId?: string | null
): Promise<UsoPlanClinica> {
    const { data, error } = await crearClienteSupabase().rpc("obtener_uso_plan_clinica", {
        p_clinica_id: clinicaId ?? null,
    });
    if (error) throw new Error(error.message);
    if (!data || typeof data !== "object" || !("limites" in data)) {
        throw new Error("No se pudo obtener el uso del plan.");
    }
    return data as UsoPlanClinica;
}

export async function obtenerUsoPlanesTodasClinicasSupabase(): Promise<UsoPlanClinica[]> {
    const { data, error } = await crearClienteSupabase().rpc("obtener_uso_plan_clinica", {
        p_clinica_id: null,
    });
    if (error) throw new Error(error.message);
    if (!data || !Array.isArray((data as { clinicas?: unknown }).clinicas)) {
        return [];
    }
    return (data as { clinicas: UsoPlanClinica[] }).clinicas;
}
