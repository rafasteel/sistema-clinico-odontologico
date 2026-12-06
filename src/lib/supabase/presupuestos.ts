import { cargarListasOperativas } from "./listasOperativas";
import { ejecutarOperacionClinica } from "@/lib/supabase/operaciones";

export type CaraDentalSupabase = "sup" | "der" | "inf" | "izq" | "centro";
export type EstadoDentalSupabase = "Sano" | "Caries" | "Resina" | "Corona" | "Ausente" | "Extracción" | "Endodoncia" | "Implante" | "Fractura" | "Sellante" | "Observación";
export type EstadoPresupuestoSupabase = "Pendiente" | "Aprobado" | "Rechazado" | "Convertido a venta";

export type ItemPresupuestoSupabase = {
    id: string;
    presupuesto_id: string;
    clinica_id: string;
    paciente_id: string;
    orden: number;
    pieza_codigo: string;
    pieza_numero: string;
    cara: CaraDentalSupabase | null;
    estado_dental: EstadoDentalSupabase | null;
    nombre: string;
    tratamiento: string;
    descripcion: string;
    cantidad: number;
    precio_unitario: number;
    precio: number;
    subtotal: number;
    total: number;
    estado: string;
    creado_en: string;
    actualizado_en: string;
};

export type PresupuestoSupabase = {
    id: string;
    clinica_id: string;
    paciente_id: string;
    paciente_nombre: string;
    fecha: string;
    hora: string;
    estado: EstadoPresupuestoSupabase;
    subtotal: number;
    descuento: number;
    total: number;
    observaciones: string;
    origen: string;
    pieza_codigo: string;
    cara: CaraDentalSupabase | null;
    estado_dental: EstadoDentalSupabase | null;
    usuario_nombre: string;
    venta_id: string | null;
    cuenta_cobrar_id: string | null;
    creado_por: string | null;
    creado_en: string;
    actualizado_en: string;
    items: ItemPresupuestoSupabase[];
};

export type FormularioItemPresupuestoSupabase = {
    pieza_codigo?: string;
    pieza_numero?: string;
    cara?: CaraDentalSupabase | "";
    estado_dental?: EstadoDentalSupabase | "";
    nombre: string;
    tratamiento?: string;
    descripcion: string;
    cantidad: number;
    precio_unitario: number;
    estado?: string;
};

export type FormularioPresupuestoSupabase = {
    paciente_id: string;
    fecha?: string;
    hora?: string;
    estado?: EstadoPresupuestoSupabase;
    descuento?: number;
    observaciones?: string;
    origen?: string;
    pieza_codigo?: string;
    cara?: CaraDentalSupabase | "";
    estado_dental?: EstadoDentalSupabase | "";
    items: FormularioItemPresupuestoSupabase[];
};

function adjuntarItems(presupuestos: PresupuestoSupabase[], items: ItemPresupuestoSupabase[]) {
    const grupos = new Map<string, ItemPresupuestoSupabase[]>();
    for (const item of items) { const grupo = grupos.get(item.presupuesto_id) || []; grupo.push(item); grupos.set(item.presupuesto_id, grupo); }
    return presupuestos.map(p => ({ ...p, items: grupos.get(p.id) || [] }));
}
export async function listarPresupuestosSupabase() {
    const r = await cargarListasOperativas(["presupuestos", "presupuesto_items"]);
    return adjuntarItems(r.presupuestos, r.presupuesto_items);
}
export async function listarPresupuestosPacienteSupabase(pacienteId: string) {
    const r = await cargarListasOperativas(["presupuestos", "presupuesto_items"], { paciente_id: pacienteId });
    return adjuntarItems(r.presupuestos, r.presupuesto_items);
}
export async function obtenerPresupuestoSupabase(id: string) {
    const r = await cargarListasOperativas(["presupuestos", "presupuesto_items"], { presupuesto_id: id });
    return adjuntarItems(r.presupuestos, r.presupuesto_items)[0] || null;
}

export async function crearPresupuestoSupabase(formulario: FormularioPresupuestoSupabase) {
    const presupuesto = await ejecutarOperacionClinica<PresupuestoSupabase>("presupuesto.crear", formulario);
    return obtenerPresupuestoSupabase(presupuesto.id);
}

export async function actualizarEstadoPresupuestoSupabase(id: string, estado: EstadoPresupuestoSupabase) {
    await ejecutarOperacionClinica<PresupuestoSupabase>("presupuesto.estado", { id, estado });
    return obtenerPresupuestoSupabase(id);
}

export async function eliminarPresupuestoSupabase(id: string) {
    await ejecutarOperacionClinica<null>("presupuesto.eliminar", { id });
}

export async function convertirPresupuestoAVentaSupabase(id: string) {
    return ejecutarOperacionClinica<{ venta_id: string; cuenta_cobrar_id: string }>("presupuesto.convertir", { id });
}
