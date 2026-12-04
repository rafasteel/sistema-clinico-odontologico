import { crearClienteSupabase } from "@/lib/supabase/client";
import type { VentaSupabase, CuentaCobrarSupabase, AbonoCuentaSupabase } from "./finanzas";
import type { PacienteSupabase } from "./pacientes";
import type { GastoSupabase } from "./gastos";
import type { CitaSupabase } from "./citas";
import type { ProductoInventarioSupabase } from "./inventario";
import type { CuentaPagarSupabase, CompraProveedorSupabase } from "./proveedores";
import type { CierreCajaSupabase } from "./cierresCaja";

export type TipoLectura = "exportaciones" | "reportes" | "dashboard" | "creditos" | "resumen";
export type TotalesReporte = { ventasBrutas: number; efectivo: number; tarjeta: number; transferencia: number; credito: number; comisionPOS: number; gastos: number; compras: number; saldoCobrar: number; saldoPagar: number };
type Registro = Record<string, unknown>;
type TablasReporte = {
    pacientes: PacienteSupabase[]; ventas: VentaSupabase[]; gastos: GastoSupabase[];
    productos_inventario: ProductoInventarioSupabase[]; proveedores: Registro[]; citas: CitaSupabase[];
    cuentas_cobrar: CuentaCobrarSupabase[]; cuentas_pagar: CuentaPagarSupabase[];
    compras_proveedores: CompraProveedorSupabase[]; cierres_caja: CierreCajaSupabase[]; abonos_cuentas_cobrar: AbonoCuentaSupabase[];
};
const tablasPorTipo: Record<TipoLectura, string[]> = {
    exportaciones: ["pacientes", "ventas", "gastos", "productos_inventario", "proveedores", "citas", "cuentas_cobrar", "cuentas_pagar", "compras_proveedores", "cierres_caja"],
    reportes: ["ventas", "gastos", "productos_inventario", "cuentas_cobrar", "cuentas_pagar", "compras_proveedores", "cierres_caja"],
    dashboard: ["pacientes", "ventas", "gastos", "citas", "productos_inventario", "cuentas_cobrar", "cuentas_pagar", "cierres_caja"],
    creditos: ["ventas", "cuentas_cobrar", "abonos_cuentas_cobrar"], resumen: ["ventas", "cuentas_cobrar", "citas"],
};
const incompleto = () => new Error("No se completó la carga del reporte. Recargá para consultar o exportar todos los datos.");
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
function centavos(n: unknown) {
    const valor = Number(n ?? 0), c = Math.round(valor * 100);
    if (!Number.isFinite(valor) || !Number.isSafeInteger(c)) throw incompleto();
    return c;
}
function verificarTotales(filas: Record<string, Registro[]>, totales: TotalesReporte) {
    const sumar = (tabla: string, campo: string, filtro: (r: Registro) => boolean) => {
        const valor = filas[tabla].filter(filtro).reduce((s, r) => s + centavos(r[campo]), 0);
        if (!Number.isSafeInteger(valor)) throw incompleto();
        return valor;
    };
    const activa = (r: Registro) => r.estado !== "Anulada";
    const esperados = {
        ventasBrutas: sumar("ventas", "total", r => activa(r) && r.tipo_cobro !== "Abono a cuenta"),
        efectivo: sumar("ventas", "efectivo", activa), tarjeta: sumar("ventas", "tarjeta", activa),
        transferencia: sumar("ventas", "transferencia", activa), credito: sumar("ventas", "credito", activa),
        comisionPOS: sumar("ventas", "comision_pos_monto", activa), gastos: sumar("gastos", "monto", r => r.estado === "Activo"),
        compras: sumar("compras_proveedores", "total", activa), saldoCobrar: sumar("cuentas_cobrar", "saldo", activa), saldoPagar: sumar("cuentas_pagar", "saldo", activa),
    };
    for (const key of Object.keys(esperados) as (keyof TotalesReporte)[]) {
        if (typeof totales?.[key] !== "number" || centavos(totales[key]) !== esperados[key]) throw incompleto();
    }
}

// Solo entrega un resultado cuando todas las páginas, conteos e importes concilian.
export async function cargarLecturaCompleta(tipo: TipoLectura, desde: string | null = null, hasta: string | null = null): Promise<TablasReporte & { totales: TotalesReporte; capturadoEn: string }> {
    const supabase = crearClienteSupabase(), solicitud = crypto.randomUUID();
    const gestionar = async (accion: string, cursor = 0) => {
        const { data, error } = await supabase.rpc("gestionar_lectura_reporte", {
            p_accion: accion, p_solicitud: solicitud, p_tipo: tipo, p_desde: desde, p_hasta: hasta, p_cursor: cursor,
        });
        if (error) throw new Error(error.message);
        return data;
    };
    try {
        const meta = await gestionar("preparar");
        if (!meta || meta.id !== solicitud || meta.tipo !== tipo || meta.desde !== desde || meta.hasta !== hasta ||
            !uuid.test(meta.clinicaId) || !["ADMIN", "DOCTOR", "RECEPCION", "CAJA"].includes(meta.rol) ||
            !Number.isSafeInteger(meta.totalFilas) || meta.totalFilas < 0 || !Array.isArray(meta.tablas) || !Number.isFinite(Date.parse(meta.capturadoEn))) throw incompleto();
        const esperadas = [...tablasPorTipo[tipo], ...(["creditos", "resumen"].includes(tipo) && meta.rol !== "CAJA" ? ["pacientes"] : [])];
        const conteos = new Map<string, number>();
        for (const tabla of meta.tablas) {
            if (!esperadas.includes(tabla.tabla) || conteos.has(tabla.tabla) || !Number.isSafeInteger(tabla.registros) || tabla.registros < 0) throw incompleto();
            conteos.set(tabla.tabla, tabla.registros);
        }
        if (conteos.size !== esperadas.length || [...conteos.values()].reduce((a, b) => a + b, 0) !== meta.totalFilas) throw incompleto();
        const filas: Record<string, Registro[]> = Object.fromEntries([...new Set(Object.values(tablasPorTipo).flat())].map(t => [t, []]));
        const ids = new Set<string>(); let cursor = 0;
        while (cursor < meta.totalFilas) {
            const pagina = await gestionar("pagina", cursor);
            if (!Array.isArray(pagina) || pagina.length === 0 || pagina.length > 500) throw incompleto();
            for (const fila of pagina) {
                const dato = fila.datos;
                if (fila.orden !== cursor + 1 || fila.orden > meta.totalFilas || !conteos.has(fila.tabla) || !dato ||
                    typeof dato !== "object" || Array.isArray(dato) || !uuid.test(dato.id) || dato.clinica_id !== meta.clinicaId || ids.has(`${fila.tabla}:${dato.id}`)) throw incompleto();
                ids.add(`${fila.tabla}:${dato.id}`); filas[fila.tabla].push(dato); cursor = fila.orden;
            }
        }
        for (const [tabla, n] of conteos) if (filas[tabla].length !== n) throw incompleto();
        verificarTotales(filas, meta.totales);
        const texto = (r: Registro, key: string) => String(r[key] ?? "");
        for (const [tabla, registros] of Object.entries(filas)) registros.sort((a, b) => {
            if (["pacientes", "proveedores", "productos_inventario"].includes(tabla)) return texto(a, "nombre").localeCompare(texto(b, "nombre")) || texto(a, "id").localeCompare(texto(b, "id"));
            if (["cuentas_cobrar", "cuentas_pagar"].includes(tabla)) {
                const vencimiento = String(a.fecha_vencimiento || "9999").localeCompare(String(b.fecha_vencimiento || "9999"));
                if (vencimiento) return vencimiento;
            }
            const tiempo = `${texto(a, "fecha")} ${texto(a, "hora")}`.localeCompare(`${texto(b, "fecha")} ${texto(b, "hora")}`);
            return (tabla === "citas" ? tiempo : -tiempo) || texto(a, "id").localeCompare(texto(b, "id"));
        });
        return { ...(filas as unknown as TablasReporte), totales: meta.totales, capturadoEn: meta.capturadoEn };
    } finally {
        try { await gestionar("liberar"); } catch { /* Vence y se depura al preparar otra lectura. */ }
    }
}
