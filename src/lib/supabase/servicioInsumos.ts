import { crearClienteSupabase } from "@/lib/supabase/client";
import { obtenerPerfilActual } from "@/lib/supabase/perfil";

export type ServicioInsumoSupabase = {
    id: string;
    clinica_id: string;
    servicio_id: string;
    producto_id: string;
    cantidad: number;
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

export async function listarServicioInsumosSupabase(
    servicioId?: string
): Promise<ServicioInsumoSupabase[]> {
    const supabase = crearClienteSupabase();
    const { clinicaId } = await obtenerContextoClinica();

    let query = supabase
        .from("servicio_insumos")
        .select("*")
        .eq("clinica_id", clinicaId)
        .order("creado_en", { ascending: true });

    if (servicioId) query = query.eq("servicio_id", servicioId);

    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data || []) as ServicioInsumoSupabase[];
}

export async function guardarServicioInsumoSupabase(datos: {
    servicio_id: string;
    producto_id: string;
    cantidad: number;
}): Promise<ServicioInsumoSupabase> {
    const supabase = crearClienteSupabase();
    const { perfil, clinicaId } = await obtenerContextoClinica();

    const cantidad = Number(datos.cantidad);
    if (!Number.isFinite(cantidad) || cantidad <= 0) {
        throw new Error("La cantidad de insumo debe ser mayor a cero.");
    }

    const { data, error } = await supabase
        .from("servicio_insumos")
        .upsert(
            {
                clinica_id: clinicaId,
                servicio_id: datos.servicio_id,
                producto_id: datos.producto_id,
                cantidad,
                creado_por: perfil.id,
            },
            { onConflict: "clinica_id,servicio_id,producto_id" }
        )
        .select("*")
        .single();

    if (error) throw new Error(error.message);
    return data as ServicioInsumoSupabase;
}

export async function eliminarServicioInsumoSupabase(id: string): Promise<void> {
    const supabase = crearClienteSupabase();
    const { clinicaId } = await obtenerContextoClinica();

    const { error } = await supabase
        .from("servicio_insumos")
        .delete()
        .eq("id", id)
        .eq("clinica_id", clinicaId);

    if (error) throw new Error(error.message);
}
