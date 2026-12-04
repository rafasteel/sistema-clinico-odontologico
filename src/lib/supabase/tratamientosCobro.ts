import { crearClienteSupabase } from "@/lib/supabase/client";

export type TratamientoCobro = {
    id: string; paciente_id: string; paciente_nombre: string; nombre: string;
    total: number; abonado: number; abonado_historico: number; por_facturar: number;
};
export async function listarTratamientosCobroSupabase(): Promise<TratamientoCobro[]> {
    const { data, error } = await crearClienteSupabase().rpc("listar_tratamientos_cobro");
    if (error) throw new Error(error.message);
    if (!Array.isArray(data)) throw new Error("No se pudieron consultar los tratamientos para cobrar.");
    return data as TratamientoCobro[];
}
