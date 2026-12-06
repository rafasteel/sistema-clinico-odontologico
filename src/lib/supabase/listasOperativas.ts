import { crearClienteSupabase } from "@/lib/supabase/client";
import { obtenerPerfilActual } from "@/lib/supabase/perfil";
import type { PacienteSupabase } from "./pacientes";
import type { VentaSupabase, CuentaCobrarSupabase, AbonoCuentaSupabase } from "./finanzas";
import type { CitaSupabase } from "./citas";
import type { NotaClinicaSupabase, TratamientoSupabase, RecetaSupabase } from "./perfilPaciente";
import type { DoctorSupabase, ServicioSupabase } from "./doctoresServicios";
import type { ProductoInventarioSupabase } from "./inventario";
import type { ProveedorSupabase } from "./proveedores";
import type { PresupuestoSupabase, ItemPresupuestoSupabase } from "./presupuestos";
import type { DocumentoPacienteSupabase } from "./documentosPacientes";
import type { OrdenEstudioSupabase } from "./ordenesEstudio";

type Listas = { pacientes: PacienteSupabase[]; ventas: VentaSupabase[]; cuentas_cobrar: CuentaCobrarSupabase[]; abonos_cuentas_cobrar: AbonoCuentaSupabase[];
    citas: CitaSupabase[]; notas_clinicas: NotaClinicaSupabase[]; tratamientos: TratamientoSupabase[]; recetas: RecetaSupabase[];
    doctores: DoctorSupabase[]; servicios: ServicioSupabase[]; productos_inventario: ProductoInventarioSupabase[]; proveedores: ProveedorSupabase[];
    presupuestos: PresupuestoSupabase[]; presupuesto_items: ItemPresupuestoSupabase[]; documentos_pacientes: DocumentoPacienteSupabase[]; ordenes_estudio: OrdenEstudioSupabase[] };
export type TablaOperativa = keyof Listas;
export type FiltrosOperativos = { desde?: string; hasta?: string; paciente_id?: string; cuenta_id?: string; estado_documento?: "Activo" | "Eliminacion pendiente"; presupuesto_id?: string };
type Registro = Record<string, unknown>;
const tablas: TablaOperativa[] = ["pacientes", "ventas", "cuentas_cobrar", "abonos_cuentas_cobrar", "citas", "notas_clinicas", "tratamientos", "recetas", "doctores", "servicios", "productos_inventario", "proveedores", "presupuestos", "presupuesto_items", "documentos_pacientes", "ordenes_estudio"];
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const incompleto = () => new Error("No se completó la carga de las listas. Recargá para consultar todos los registros y sus totales.");
function centavos(valor: unknown) {
    const n = Number(valor ?? 0), c = Math.round(n * 100);
    if (!Number.isFinite(n) || !Number.isSafeInteger(c)) throw incompleto();
    return c;
}

export async function cargarListasOperativas(solicitadas: TablaOperativa[], filtros: FiltrosOperativos = {}): Promise<Listas> {
    const { perfil, error } = await obtenerPerfilActual();
    if (error || !perfil || perfil.estado !== "Activo" || !perfil.clinica_id) throw new Error("No se encontró un perfil activo con clínica.");
    const cliente = crearClienteSupabase(), solicitud = crypto.randomUUID(), seleccion = [...solicitadas].sort();
    if (!seleccion.length || new Set(seleccion).size !== seleccion.length || seleccion.some(t => !tablas.includes(t))) throw incompleto();
    const alcance = { desde: filtros.desde ?? null, hasta: filtros.hasta ?? null, paciente_id: filtros.paciente_id ?? null, cuenta_id: filtros.cuenta_id ?? null, estado_documento: filtros.estado_documento ?? null, presupuesto_id: filtros.presupuesto_id ?? null };
    const gestionar = async (accion: string, cursor = 0) => {
        const { data, error } = await cliente.rpc("gestionar_lectura_operativa", { p_accion: accion, p_solicitud: solicitud, p_tablas: seleccion, p_filtros: alcance, p_cursor: cursor });
        if (error) throw new Error(error.message);
        return data;
    };
    try {
        const meta = await gestionar("preparar");
        if (!meta || meta.id !== solicitud || meta.tipo !== "operativa" || meta.clinicaId !== perfil.clinica_id || meta.perfilId !== perfil.id || meta.rol !== perfil.rol ||
            !Number.isFinite(Date.parse(meta.capturadoEn)) || !Number.isSafeInteger(meta.totalFilas) || meta.totalFilas < 0 || !Array.isArray(meta.tablas) ||
            JSON.stringify(meta.tablasSolicitadas) !== JSON.stringify(seleccion) || Object.entries(alcance).some(([k,v]) => meta.filtros?.[k] !== v)) throw incompleto();
        const conteos = new Map<TablaOperativa, number>();
        for (const t of meta.tablas) {
            if (!seleccion.includes(t.tabla) || conteos.has(t.tabla) || !Number.isSafeInteger(t.registros) || t.registros < 0) throw incompleto();
            conteos.set(t.tabla, t.registros);
        }
        if (conteos.size !== seleccion.length || [...conteos.values()].reduce((a,b) => a+b,0) !== meta.totalFilas) throw incompleto();
        const filas = Object.fromEntries(tablas.map(t => [t, []])) as unknown as Record<TablaOperativa, Registro[]>;
        const ids = new Set<string>(); let cursor = 0;
        while (cursor < meta.totalFilas) {
            const pagina = await gestionar("pagina", cursor);
            if (!Array.isArray(pagina) || !pagina.length || pagina.length > 500) throw incompleto();
            for (const f of pagina) {
                const d = f.datos, t = f.tabla as TablaOperativa;
                if (f.orden !== cursor+1 || f.orden > meta.totalFilas || !conteos.has(t) || !d || typeof d !== "object" || Array.isArray(d) ||
                    !uuid.test(d.id) || d.clinica_id !== perfil.clinica_id || ids.has(`${t}:${d.id}`) ||
                    (alcance.paciente_id && (t === "pacientes" ? d.id : d.paciente_id) !== alcance.paciente_id) ||
                    (alcance.cuenta_id && d.cuenta_id !== alcance.cuenta_id) ||
                    (alcance.presupuesto_id && (t === "presupuestos" ? d.id : d.presupuesto_id) !== alcance.presupuesto_id) ||
                    (t === "documentos_pacientes" && (d.estado_documento === "Eliminado" || (alcance.estado_documento && d.estado_documento !== alcance.estado_documento))) ||
                    (alcance.desde && String(d.fecha) < alcance.desde) || (alcance.hasta && String(d.fecha) > alcance.hasta)) throw incompleto();
                filas[t].push(d); ids.add(`${t}:${d.id}`); cursor = f.orden;
            }
        }
        for (const [t,n] of conteos) if (filas[t].length !== n) throw incompleto();
        const presupuestos = new Set(filas.presupuestos.map(p => p.id));
        if (filas.presupuesto_items.some(i => !presupuestos.has(i.presupuesto_id))) throw incompleto();
        const sumar = (t: TablaOperativa, campo: string, activa: (r: Registro) => boolean) => {
            const n = filas[t].filter(activa).reduce((a,r) => a+centavos(r[campo]),0);
            if (!Number.isSafeInteger(n)) throw incompleto(); return n;
        };
        const activa = (r: Registro) => r.estado !== "Anulada";
        const totales = {
            ventasBrutas: sumar("ventas", "total", r => activa(r) && r.tipo_cobro !== "Abono a cuenta"),
            efectivo: sumar("ventas", "efectivo", activa), tarjeta: sumar("ventas", "tarjeta", activa), transferencia: sumar("ventas", "transferencia", activa),
            credito: sumar("ventas", "credito", activa), comisionPOS: sumar("ventas", "comision_pos_monto", activa),
            saldoCobrar: sumar("cuentas_cobrar", "saldo", activa), abonadoCuentas: sumar("cuentas_cobrar", "abonado", activa),
            montoAbonos: sumar("abonos_cuentas_cobrar", "monto", r => r.estado !== "Anulado"),
        };
        for (const [k,n] of Object.entries(totales)) if (typeof meta.totales?.[k] !== "number" || centavos(meta.totales[k]) !== n) throw incompleto();
        for (const t of tablas) filas[t].sort((a,b) => {
            if (["doctores", "servicios", "productos_inventario", "proveedores"].includes(t)) return String(a.nombre).localeCompare(String(b.nombre)) || String(a.id).localeCompare(String(b.id));
            if (t === "presupuesto_items") return Number(a.orden)-Number(b.orden) || String(a.id).localeCompare(String(b.id));
            const clave = (r: Registro) => t === "pacientes" ? String(r.creado_en ?? "") : `${r.fecha ?? ""} ${r.hora ?? ""}`;
            return clave(b).localeCompare(clave(a)) || String(b.orden_cobro ?? "").localeCompare(String(a.orden_cobro ?? ""),undefined,{numeric:true}) || String(a.id).localeCompare(String(b.id));
        });
        return filas as unknown as Listas;
    } finally {
        try { await gestionar("liberar"); } catch { /* La captura vence y se depura al preparar otra lectura. */ }
    }
}
