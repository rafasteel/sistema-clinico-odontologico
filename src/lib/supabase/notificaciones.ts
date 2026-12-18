import { cargarListasOperativas } from "@/lib/supabase/listasOperativas";
import { crearClienteSupabase } from "@/lib/supabase/client";
import { listarCitasSupabase, type CitaSupabase } from "@/lib/supabase/citas";
import { type CuentaCobrarSupabase } from "@/lib/supabase/finanzas";
import {
    listarProductosInventarioSupabase,
    type ProductoInventarioSupabase,
} from "@/lib/supabase/inventario";
import {
    listarCuentasPagarSupabase,
    type CuentaPagarSupabase,
} from "@/lib/supabase/proveedores";
import { listarGastosSupabase, type GastoSupabase } from "@/lib/supabase/gastos";
import {
    listarCierresCajaSupabase,
    type CierreCajaSupabase,
} from "@/lib/supabase/cierresCaja";
import {
    listarOrdenesLaboratorioSupabase,
    type OrdenLaboratorioSupabase,
} from "@/lib/supabase/laboratorio";
import { consultarSegunRol, puedeAccederRuta } from "@/lib/permisos";
import {
    fechaHoyClinica,
    fechaMasDiasClinica,
    horaActualClinica,
    mesActualClinica,
} from "@/lib/fechas";

export const NOTIFICACIONES_EVENTO_ACTUALIZADAS = "notificaciones_clinica_actualizadas";

export type PrioridadNotificacion = "Urgente" | "Alta" | "Media" | "Baja";

export type TipoNotificacion =
    | "Cita"
    | "Caja"
    | "Cobranza"
    | "Proveedor"
    | "Inventario"
    | "Laboratorio"
    | "Respaldo"
    | "Presupuesto"
    | "Sistema";

export type NotificacionInterna = {
    id: string;
    tipo: TipoNotificacion;
    modulo: string;
    titulo: string;
    descripcion: string;
    prioridad: PrioridadNotificacion;
    fecha: string;
    href: string;
};

export const PRIORIDADES_NOTIFICACION: PrioridadNotificacion[] = [
    "Urgente",
    "Alta",
    "Media",
    "Baja",
];

function diferenciaDias(fechaBase: string, fechaComparar: string) {
    if (!fechaBase || !fechaComparar) return 0;

    const [yearA, monthA, dayA] = fechaBase.split("-").map(Number);
    const [yearB, monthB, dayB] = fechaComparar.split("-").map(Number);

    const a = Date.UTC(yearA, monthA - 1, dayA);
    const b = Date.UTC(yearB, monthB - 1, dayB);

    if (Number.isNaN(a) || Number.isNaN(b)) return 0;

    return Math.ceil((b - a) / (1000 * 60 * 60 * 24));
}

function numero(valor: unknown) {
    const convertido = Number(valor || 0);
    return Number.isNaN(convertido) ? 0 : convertido;
}

function estadoVisualCuenta(fechaVencimiento: string | null, estado: string, hoy: string) {
    if (estado === "Pagada" || estado === "Anulada") return estado;
    if (fechaVencimiento && fechaVencimiento < hoy) return "Vencida";
    return estado;
}

export function construirNotificacionesDesdeDatos(datos: {
    citas: CitaSupabase[];
    cuentasCobrar: CuentaCobrarSupabase[];
    cuentasPagar: CuentaPagarSupabase[];
    productos: ProductoInventarioSupabase[];
    gastos: GastoSupabase[];
    cierres: CierreCajaSupabase[];
    abonosPorCuenta: Record<string, number>;
    ordenesLaboratorio?: OrdenLaboratorioSupabase[];
}): NotificacionInterna[] {
    const hoy = fechaHoyClinica();
    const horaActual = horaActualClinica();
    const enTresDias = fechaMasDiasClinica(3);
    const mesActual = mesActualClinica();
    const notificaciones: NotificacionInterna[] = [];

    datos.citas
        .filter((cita) => cita.fecha === hoy)
        .filter(
            (cita) =>
                cita.estado !== "Atendida" &&
                cita.estado !== "Cobrada" &&
                cita.estado !== "Cancelada" &&
                cita.estado !== "No asistió"
        )
        .forEach((cita) => {
            const citaAtrasada =
                String(cita.hora || "").slice(0, 5) < horaActual &&
                cita.estado !== "Confirmada";

            notificaciones.push({
                id: `cita-hoy-${cita.id}-${cita.estado}`,
                tipo: "Cita",
                modulo: "Agenda Médica",
                titulo: citaAtrasada
                    ? "Cita pendiente posiblemente atrasada"
                    : "Cita pendiente para hoy",
                descripcion: `${cita.paciente_nombre || "Paciente"} tiene ${
                    cita.servicio_nombre || "servicio"
                } a las ${String(cita.hora || "").slice(0, 5)} con ${
                    cita.doctor_nombre || "doctor no especificado"
                }.`,
                prioridad: citaAtrasada ? "Alta" : "Media",
                fecha: cita.fecha,
                href: "/agenda",
            });
        });

    datos.citas
        .filter((cita) => cita.fecha > hoy && cita.fecha <= enTresDias)
        .filter(
            (cita) =>
                cita.estado !== "Atendida" &&
                cita.estado !== "Cobrada" &&
                cita.estado !== "Cancelada" &&
                cita.estado !== "No asistió"
        )
        .slice(0, 12)
        .forEach((cita) => {
            const dias = diferenciaDias(hoy, cita.fecha);

            notificaciones.push({
                id: `cita-proxima-${cita.id}-${cita.fecha}`,
                tipo: "Cita",
                modulo: "Agenda Médica",
                titulo: "Cita próxima",
                descripcion: `${cita.paciente_nombre || "Paciente"} tiene una cita en ${
                    dias === 1 ? "1 día" : `${dias} días`
                }: ${cita.servicio_nombre || "servicio"} a las ${String(
                    cita.hora || ""
                ).slice(0, 5)}.`,
                prioridad: "Baja",
                fecha: cita.fecha,
                href: "/agenda",
            });
        });

    datos.cuentasCobrar
        .filter(
            (cuenta) =>
                cuenta.estado !== "Pagada" &&
                cuenta.estado !== "Anulada" &&
                numero(cuenta.saldo) > 0
        )
        .forEach((cuenta) => {
            const estadoVisual = estadoVisualCuenta(
                cuenta.fecha_vencimiento,
                cuenta.estado,
                hoy
            );
            const dias = diferenciaDias(cuenta.fecha_vencimiento || hoy, hoy);
            const abonos = datos.abonosPorCuenta[cuenta.id] || 0;

            if (estadoVisual === "Vencida") {
                notificaciones.push({
                    id: `cxc-vencida-${cuenta.id}-${cuenta.saldo}`,
                    tipo: "Cobranza",
                    modulo: "Cuentas por Cobrar",
                    titulo: "Cuenta por cobrar vencida",
                    descripcion: `${
                        cuenta.paciente_nombre || "Paciente"
                    } tiene saldo pendiente de C$ ${numero(
                        cuenta.saldo
                    ).toLocaleString("es-NI")} por ${
                        cuenta.concepto || "crédito"
                    }. Vencida hace ${Math.max(dias, 1)} día(s).`,
                    prioridad: "Urgente",
                    fecha: cuenta.fecha_vencimiento || cuenta.fecha,
                    href: "/reporte-creditos",
                });
                return;
            }

            if (cuenta.fecha_vencimiento) {
                const diasParaVencer = diferenciaDias(hoy, cuenta.fecha_vencimiento);
                if (diasParaVencer >= 0 && diasParaVencer <= 3) {
                    notificaciones.push({
                        id: `cxc-proxima-${cuenta.id}-${cuenta.fecha_vencimiento}`,
                        tipo: "Cobranza",
                        modulo: "Cuentas por Cobrar",
                        titulo: "Crédito próximo a vencer",
                        descripcion: `${
                            cuenta.paciente_nombre || "Paciente"
                        } debe C$ ${numero(cuenta.saldo).toLocaleString(
                            "es-NI"
                        )} y vence en ${diasParaVencer} día(s). Abonos registrados: ${abonos}.`,
                        prioridad: "Alta",
                        fecha: cuenta.fecha_vencimiento,
                        href: "/cuentas-cobrar",
                    });
                }
            }
        });

    datos.cuentasPagar
        .filter(
            (cuenta) =>
                cuenta.estado !== "Pagada" &&
                cuenta.estado !== "Anulada" &&
                numero(cuenta.saldo) > 0
        )
        .forEach((cuenta) => {
            const estadoVisual = estadoVisualCuenta(
                cuenta.fecha_vencimiento,
                cuenta.estado,
                hoy
            );

            if (estadoVisual === "Vencida") {
                const dias = diferenciaDias(cuenta.fecha_vencimiento || hoy, hoy);
                notificaciones.push({
                    id: `cxp-vencida-${cuenta.id}-${cuenta.saldo}`,
                    tipo: "Proveedor",
                    modulo: "Proveedores",
                    titulo: "Cuenta por pagar vencida",
                    descripcion: `${
                        cuenta.proveedor_nombre || "Proveedor"
                    } tiene saldo pendiente de C$ ${numero(
                        cuenta.saldo
                    ).toLocaleString("es-NI")} por ${
                        cuenta.concepto || "compra"
                    }. Vencida hace ${Math.max(dias, 1)} día(s).`,
                    prioridad: "Urgente",
                    fecha: cuenta.fecha_vencimiento || cuenta.fecha,
                    href: "/proveedores",
                });
            }
        });

    datos.productos
        .filter((producto) => producto.estado === "Activo")
        .forEach((producto) => {
            const stock = numero(producto.stock);
            const stockMinimo = numero(producto.stock_minimo);

            if (stock <= stockMinimo) {
                notificaciones.push({
                    id: `inventario-stock-${producto.id}-${stock}`,
                    tipo: "Inventario",
                    modulo: "Almacén e Inventario",
                    titulo: "Producto bajo stock",
                    descripcion: `${producto.nombre || "Producto"} tiene stock ${stock} ${
                        producto.unidad || ""
                    }. Mínimo configurado: ${stockMinimo}.`,
                    prioridad: stock <= 0 ? "Urgente" : "Alta",
                    fecha: hoy,
                    href: "/inventario",
                });
            }

            if (producto.vencimiento) {
                const diasVencimiento = diferenciaDias(hoy, producto.vencimiento);
                if (diasVencimiento < 0) {
                    notificaciones.push({
                        id: `inventario-vencido-${producto.id}-${producto.vencimiento}`,
                        tipo: "Inventario",
                        modulo: "Almacén e Inventario",
                        titulo: "Producto vencido",
                        descripcion: `${producto.nombre || "Producto"} venció el ${
                            producto.vencimiento
                        }. Revisar antes de usar o vender.`,
                        prioridad: "Urgente",
                        fecha: producto.vencimiento,
                        href: "/inventario",
                    });
                } else if (diasVencimiento <= 30) {
                    notificaciones.push({
                        id: `inventario-vence-${producto.id}-${producto.vencimiento}`,
                        tipo: "Inventario",
                        modulo: "Almacén e Inventario",
                        titulo: "Producto próximo a vencer",
                        descripcion: `${
                            producto.nombre || "Producto"
                        } vence en ${diasVencimiento} día(s).`,
                        prioridad: "Alta",
                        fecha: producto.vencimiento,
                        href: "/inventario",
                    });
                }
            }
        });

    const cierreHoy = datos.cierres.find(
        (cierre) => cierre.fecha === hoy && cierre.estado !== "Anulado"
    );

    if (!cierreHoy) {
        notificaciones.push({
            id: `cierre-pendiente-${hoy}`,
            tipo: "Caja",
            modulo: "Cierre de Caja",
            titulo: "Cierre de caja pendiente",
            descripcion: "Todavía no hay cierre de caja registrado para el día de hoy.",
            prioridad: "Media",
            fecha: hoy,
            href: "/cierre-caja",
        });
    }

    datos.cierres
        .filter(
            (cierre) =>
                cierre.fecha.startsWith(mesActual) && cierre.estado === "Con diferencia"
        )
        .forEach((cierre) => {
            notificaciones.push({
                id: `cierre-diferencia-${cierre.id}-${cierre.fecha}`,
                tipo: "Caja",
                modulo: "Cierre de Caja",
                titulo: "Cierre con diferencia",
                descripcion: `El cierre del ${cierre.fecha} quedó con diferencia. Revisar efectivo, tarjeta o transferencia.`,
                prioridad: "Alta",
                fecha: cierre.fecha,
                href: "/cierre-caja",
            });
        });

    const gastosMes = datos.gastos.filter(
        (gasto) => gasto.estado === "Activo" && gasto.fecha.startsWith(mesActual)
    );
    const gastoMayor = gastosMes.reduce<GastoSupabase | null>((mayor, gasto) => {
        if (!mayor) return gasto;
        return numero(gasto.monto) > numero(mayor.monto) ? gasto : mayor;
    }, null);

    if (gastoMayor && numero(gastoMayor.monto) >= 5000) {
        notificaciones.push({
            id: `gasto-alto-${gastoMayor.id}-${gastoMayor.monto}`,
            tipo: "Caja",
            modulo: "Control de Gastos",
            titulo: "Gasto alto registrado",
            descripcion: `${gastoMayor.categoria || "Gasto"} por C$ ${numero(
                gastoMayor.monto
            ).toLocaleString("es-NI")} registrado el ${gastoMayor.fecha}.`,
            prioridad: "Media",
            fecha: gastoMayor.fecha,
            href: "/gastos",
        });
    }

    (datos.ordenesLaboratorio || []).forEach((orden) => {
        if (orden.estado === "Anulado" || orden.estado === "Entregado") return;

        if (orden.estado === "Recibido") {
            notificaciones.push({
                id: `lab-recibido-${orden.id}`,
                tipo: "Laboratorio",
                modulo: "Laboratorio Dental",
                titulo: "Trabajo de laboratorio listo para entregar",
                descripcion: `${orden.tipo_trabajo} de ${orden.paciente_nombre || "paciente"} (${orden.laboratorio_nombre}) ya se recibió en clínica.`,
                prioridad: "Media",
                fecha: orden.fecha_entrega_real || orden.fecha_envio || hoy,
                href: "/laboratorio",
            });
            return;
        }

        if (orden.fecha_entrega_estimada && orden.fecha_entrega_estimada < hoy) {
            notificaciones.push({
                id: `lab-atrasado-${orden.id}-${orden.fecha_entrega_estimada}`,
                tipo: "Laboratorio",
                modulo: "Laboratorio Dental",
                titulo: "Orden de laboratorio atrasada",
                descripcion: `${orden.tipo_trabajo} de ${orden.paciente_nombre || "paciente"} (${orden.laboratorio_nombre}) tenía entrega estimada el ${orden.fecha_entrega_estimada}.`,
                prioridad: "Alta",
                fecha: orden.fecha_entrega_estimada,
                href: "/laboratorio",
            });
        }
    });

    return notificaciones;
}

export async function obtenerNotificacionesRevisadasSupabase(): Promise<string[]> {
    const supabase = crearClienteSupabase();
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user?.id;
    if (!userId) return [];

    const { data, error } = await supabase
        .from("usuarios_perfiles")
        .select("notificaciones_revisadas")
        .eq("auth_user_id", userId)
        .maybeSingle();

    if (error || !data || !Array.isArray(data.notificaciones_revisadas)) return [];
    return data.notificaciones_revisadas.filter(
        (item: unknown): item is string => typeof item === "string"
    );
}

export async function guardarNotificacionesRevisadasSupabase(ids: string[]): Promise<string[]> {
    const supabase = crearClienteSupabase();
    const unicos = Array.from(new Set(ids.filter((id) => typeof id === "string" && id.trim()))).slice(
        0,
        500
    );
    const { data, error } = await supabase.rpc("actualizar_notificaciones_revisadas", {
        p_ids: unicos,
    });
    if (error) throw new Error(error.message);

    const resultado = Array.isArray(data)
        ? data.filter((item: unknown): item is string => typeof item === "string")
        : unicos;

    if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(NOTIFICACIONES_EVENTO_ACTUALIZADAS));
    }

    return resultado;
}

export async function cargarNotificacionesOperativasSupabase(rol: string): Promise<{
    notificaciones: NotificacionInterna[];
    revisadas: string[];
}> {
    const hoy = fechaHoyClinica();
    const enTresDias = fechaMasDiasClinica(3);

    const [citas, listas, cuentasPagar, productos, gastos, cierres, revisadas, ordenesLaboratorio] =
        await Promise.all([
            consultarSegunRol(rol, "citas", () => listarCitasSupabase(hoy, enTresDias)),
            cargarListasOperativas(["cuentas_cobrar", "abonos_cuentas_cobrar"]),
            consultarSegunRol(rol, "cuentasPagar", () => listarCuentasPagarSupabase()),
            consultarSegunRol(rol, "productos", () => listarProductosInventarioSupabase()),
            consultarSegunRol(rol, "gastos", () => listarGastosSupabase(mesActualClinica())),
            consultarSegunRol(rol, "cierres", () => listarCierresCajaSupabase()),
            obtenerNotificacionesRevisadasSupabase(),
            puedeAccederRuta(rol, "/laboratorio")
                ? listarOrdenesLaboratorioSupabase().catch(() => [] as OrdenLaboratorioSupabase[])
                : Promise.resolve([] as OrdenLaboratorioSupabase[]),
        ]);

    const abonosPorCuenta: Record<string, number> = {};
    for (const abono of listas.abonos_cuentas_cobrar) {
        if (abono.estado !== "Anulado") {
            abonosPorCuenta[abono.cuenta_id] = (abonosPorCuenta[abono.cuenta_id] || 0) + 1;
        }
    }

    const notificaciones = construirNotificacionesDesdeDatos({
        citas,
        cuentasCobrar: listas.cuentas_cobrar,
        cuentasPagar,
        productos,
        gastos,
        cierres,
        abonosPorCuenta,
        ordenesLaboratorio,
    }).filter((n) => puedeAccederRuta(rol, n.href));

    return { notificaciones, revisadas };
}
