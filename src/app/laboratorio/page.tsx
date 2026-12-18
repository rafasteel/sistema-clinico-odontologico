"use client";

import { useCargaInicial } from "@/hooks/useCargaInicial";
import Link from "next/link";
import { FormEvent, useMemo, useRef, useState } from "react";
import {
    AlertTriangle,
    Calendar,
    CheckCircle2,
    Clock,
    Edit3,
    FlaskConical,
    Plus,
    RefreshCcw,
    Search,
    Stethoscope,
    Trash2,
    UserRound,
    X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { usePerfilSistema } from "@/components/AccesoSistema";
import { fechaHoyClinica } from "@/lib/fechas";
import {
    listarPacientesSupabase,
    type PacienteSupabase,
} from "@/lib/supabase/pacientes";
import {
    listarDoctoresSupabase,
    type DoctorSupabase,
} from "@/lib/supabase/doctoresServicios";
import { cargarListasOperativas } from "@/lib/supabase/listasOperativas";
import type { TratamientoSupabase } from "@/lib/supabase/perfilPaciente";
import {
    actualizarOrdenLaboratorioSupabase,
    crearOrdenLaboratorioSupabase,
    eliminarOrdenLaboratorioSupabase,
    listarOrdenesLaboratorioSupabase,
    type EstadoOrdenLaboratorio,
    type OrdenLaboratorioSupabase,
    type TipoTrabajoLaboratorio,
} from "@/lib/supabase/laboratorio";

const TIPOS_TRABAJO: TipoTrabajoLaboratorio[] = [
    "Corona",
    "Puente",
    "Prótesis total",
    "Prótesis parcial",
    "Férula",
    "Retenedor",
    "Carilla",
    "Implante",
    "Otro",
];

const ESTADOS_ORDEN: EstadoOrdenLaboratorio[] = [
    "Pendiente",
    "Enviado",
    "En laboratorio",
    "Recibido",
    "Entregado",
    "Anulado",
];

const SIGUIENTE_ESTADO: Partial<Record<EstadoOrdenLaboratorio, EstadoOrdenLaboratorio>> = {
    Pendiente: "Enviado",
    Enviado: "En laboratorio",
    "En laboratorio": "Recibido",
    Recibido: "Entregado",
};

type FormularioOrden = {
    pacienteId: string;
    pacienteNombre: string;
    doctorId: string;
    doctorNombre: string;
    tratamientoId: string;
    laboratorioNombre: string;
    tipoTrabajo: TipoTrabajoLaboratorio;
    piezaDental: string;
    colorTono: string;
    fechaEnvio: string;
    fechaEntregaEstimada: string;
    costo: string;
    estado: EstadoOrdenLaboratorio;
    observaciones: string;
};

function formularioInicial(): FormularioOrden {
    return {
        pacienteId: "",
        pacienteNombre: "",
        doctorId: "",
        doctorNombre: "",
        tratamientoId: "",
        laboratorioNombre: "",
        tipoTrabajo: "Corona",
        piezaDental: "",
        colorTono: "",
        fechaEnvio: fechaHoyClinica(),
        fechaEntregaEstimada: "",
        costo: "0",
        estado: "Pendiente",
        observaciones: "",
    };
}

function colorEstadoOrden(estado: EstadoOrdenLaboratorio) {
    if (estado === "Pendiente") return "border-slate-200 bg-slate-100 text-slate-700";
    if (estado === "Enviado") return "border-sky-200 bg-sky-50 text-sky-700";
    if (estado === "En laboratorio") return "border-amber-200 bg-amber-50 text-amber-700";
    if (estado === "Recibido") return "border-indigo-200 bg-indigo-50 text-indigo-700";
    if (estado === "Entregado") return "border-emerald-200 bg-emerald-50 text-emerald-700";
    return "border-rose-200 bg-rose-50 text-rose-700";
}

function formatoMoneda(valor: number) {
    return `C$ ${(Number(valor) || 0).toLocaleString("es-NI", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

export default function LaboratorioDentalPage() {
    const perfil = usePerfilSistema();
    const [ordenes, setOrdenes] = useState<OrdenLaboratorioSupabase[]>([]);
    const [pacientes, setPacientes] = useState<PacienteSupabase[]>([]);
    const [doctores, setDoctores] = useState<DoctorSupabase[]>([]);
    const [tratamientosPaciente, setTratamientosPaciente] = useState<TratamientoSupabase[]>([]);
    const contextoUrlAplicado = useRef(false);

    const [busqueda, setBusqueda] = useState("");
    const [filtroEstado, setFiltroEstado] = useState<EstadoOrdenLaboratorio | "Todos">("Todos");
    const [modalAbierto, setModalAbierto] = useState(false);
    const [ordenEditandoId, setOrdenEditandoId] = useState<string | null>(null);
    const [formulario, setFormulario] = useState<FormularioOrden>(formularioInicial);

    const [cargando, setCargando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState("");
    const [mensaje, setMensaje] = useState("");

    const hoy = fechaHoyClinica();
    const esAdmin = perfil?.rol === "ADMIN";

    async function cargarDatos() {
        setCargando(true);
        setError("");
        try {
            const [listaOrdenes, listaPacientes, listaDoctores] = await Promise.all([
                listarOrdenesLaboratorioSupabase(),
                listarPacientesSupabase(),
                listarDoctoresSupabase(),
            ]);
            const pacientesActivos = listaPacientes.filter((p) => p.estado === "Activo");
            setOrdenes(listaOrdenes);
            setPacientes(pacientesActivos);
            setDoctores(listaDoctores.filter((d) => d.estado === "Activo"));

            if (!contextoUrlAplicado.current && typeof window !== "undefined") {
                contextoUrlAplicado.current = true;
                const pacienteParam = new URLSearchParams(window.location.search).get("pacienteId");
                if (pacienteParam) {
                    const encontrado = pacientesActivos.find((p) => p.id === pacienteParam);
                    if (encontrado) {
                        setOrdenEditandoId(null);
                        setFormulario({
                            ...formularioInicial(),
                            pacienteId: encontrado.id,
                            pacienteNombre: encontrado.nombre,
                        });
                        setModalAbierto(true);
                        void cargarTratamientosDePaciente(encontrado.id);
                    }
                }
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo cargar el módulo de laboratorio.");
        } finally {
            setCargando(false);
        }
    }

    useCargaInicial(cargarDatos);

    const esAtrasada = (orden: OrdenLaboratorioSupabase) =>
        Boolean(
            orden.fecha_entrega_estimada &&
                orden.fecha_entrega_estimada < hoy &&
                !["Recibido", "Entregado", "Anulado"].includes(orden.estado)
        );

    const kpis = useMemo(() => {
        const activas = ordenes.filter((o) => !["Entregado", "Anulado"].includes(o.estado));
        const enLab = ordenes.filter((o) => o.estado === "Enviado" || o.estado === "En laboratorio");
        const recibidas = ordenes.filter((o) => o.estado === "Recibido");
        const atrasadas = ordenes.filter(esAtrasada);
        const costoTotal = ordenes
            .filter((o) => o.estado !== "Anulado")
            .reduce((acc, o) => acc + Number(o.costo || 0), 0);
        return {
            activas: activas.length,
            enLab: enLab.length,
            recibidas: recibidas.length,
            atrasadas: atrasadas.length,
            costoTotal,
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ordenes, hoy]);

    const ordenesFiltradas = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        return ordenes.filter((orden) => {
            if (filtroEstado !== "Todos" && orden.estado !== filtroEstado) return false;
            if (!q) return true;
            return (
                orden.paciente_nombre.toLowerCase().includes(q) ||
                orden.laboratorio_nombre.toLowerCase().includes(q) ||
                orden.tipo_trabajo.toLowerCase().includes(q) ||
                orden.pieza_dental.toLowerCase().includes(q) ||
                orden.doctor_nombre.toLowerCase().includes(q)
            );
        });
    }, [ordenes, busqueda, filtroEstado]);

    async function cargarTratamientosDePaciente(pacienteId: string) {
        if (!pacienteId) {
            setTratamientosPaciente([]);
            return;
        }
        try {
            const listas = await cargarListasOperativas(["tratamientos"], {
                paciente_id: pacienteId,
            });
            setTratamientosPaciente(listas.tratamientos);
        } catch {
            setTratamientosPaciente([]);
        }
    }

    function abrirNuevaOrden() {
        setOrdenEditandoId(null);
        setTratamientosPaciente([]);
        setFormulario(formularioInicial());
        setModalAbierto(true);
    }

    function abrirEditarOrden(orden: OrdenLaboratorioSupabase) {
        setOrdenEditandoId(orden.id);
        setFormulario({
            pacienteId: orden.paciente_id || "",
            pacienteNombre: orden.paciente_nombre || "",
            doctorId: orden.doctor_id || "",
            doctorNombre: orden.doctor_nombre || "",
            tratamientoId: orden.tratamiento_id || "",
            laboratorioNombre: orden.laboratorio_nombre || "",
            tipoTrabajo: orden.tipo_trabajo,
            piezaDental: orden.pieza_dental || "",
            colorTono: orden.color_tono || "",
            fechaEnvio: orden.fecha_envio || fechaHoyClinica(),
            fechaEntregaEstimada: orden.fecha_entrega_estimada || "",
            costo: String(orden.costo ?? 0),
            estado: orden.estado,
            observaciones: orden.observaciones || "",
        });
        setModalAbierto(true);
        if (orden.paciente_id) {
            void cargarTratamientosDePaciente(orden.paciente_id);
        } else {
            setTratamientosPaciente([]);
        }
    }

    async function guardarOrden(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");
        setMensaje("");

        const pacienteSel = pacientes.find((p) => p.id === formulario.pacienteId);
        const doctorSel = doctores.find((d) => d.id === formulario.doctorId);
        const pacienteNombre = pacienteSel?.nombre || formulario.pacienteNombre.trim();
        const doctorNombre = doctorSel?.nombre || formulario.doctorNombre.trim();

        if (!formulario.laboratorioNombre.trim()) {
            setError("Indicá el nombre del laboratorio dental.");
            return;
        }
        if (!pacienteNombre) {
            setError("Seleccioná o indicá el paciente de la orden.");
            return;
        }

        setGuardando(true);
        try {
            const payload = {
                paciente_id: formulario.pacienteId || null,
                paciente_nombre: pacienteNombre,
                doctor_id: formulario.doctorId || null,
                doctor_nombre: doctorNombre,
                tratamiento_id: formulario.tratamientoId || null,
                laboratorio_nombre: formulario.laboratorioNombre.trim(),
                tipo_trabajo: formulario.tipoTrabajo,
                pieza_dental: formulario.piezaDental.trim(),
                color_tono: formulario.colorTono.trim(),
                fecha_envio: formulario.fechaEnvio || fechaHoyClinica(),
                fecha_entrega_estimada: formulario.fechaEntregaEstimada || null,
                costo: Number(formulario.costo || 0),
                estado: formulario.estado,
                observaciones: formulario.observaciones.trim(),
            };

            if (ordenEditandoId) {
                await actualizarOrdenLaboratorioSupabase(ordenEditandoId, payload);
                setMensaje("Orden de laboratorio actualizada correctamente.");
            } else {
                await crearOrdenLaboratorioSupabase(payload);
                setMensaje("Orden de laboratorio creada correctamente.");
            }

            setModalAbierto(false);
            await cargarDatos();
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo guardar la orden de laboratorio.");
        } finally {
            setGuardando(false);
        }
    }

    async function avanzarEstado(orden: OrdenLaboratorioSupabase, nuevoEstado: EstadoOrdenLaboratorio) {
        setGuardando(true);
        setError("");
        try {
            await actualizarOrdenLaboratorioSupabase(orden.id, {
                estado: nuevoEstado,
                fecha_entrega_real:
                    nuevoEstado === "Entregado" || nuevoEstado === "Recibido"
                        ? orden.fecha_entrega_real || fechaHoyClinica()
                        : orden.fecha_entrega_real,
            });
            await cargarDatos();
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo cambiar el estado de la orden.");
        } finally {
            setGuardando(false);
        }
    }

    async function eliminarOrden(orden: OrdenLaboratorioSupabase) {
        if (!window.confirm(`¿Eliminar la orden de ${orden.tipo_trabajo} para ${orden.paciente_nombre}?`)) {
            return;
        }
        setGuardando(true);
        setError("");
        try {
            await eliminarOrdenLaboratorioSupabase(orden.id);
            await cargarDatos();
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo eliminar la orden.");
        } finally {
            setGuardando(false);
        }
    }

    return (
        <AppShell
            titulo="Laboratorio Dental y Prótesis"
            descripcion="Seguimiento de trabajos externos: coronas, puentes, prótesis, férulas y entregas"
            moduloActivo="Laboratorio Dental"
        >
            <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <div className="glass-card rounded-2xl p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Órdenes activas
                    </p>
                    <p className="mt-2 text-3xl font-black text-slate-900">{kpis.activas}</p>
                    <p className="mt-1 text-xs font-semibold text-slate-500">
                        {kpis.enLab} en proceso de laboratorio
                    </p>
                </div>

                <div className="glass-card rounded-2xl p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-500">
                        Listas en clínica
                    </p>
                    <p className="mt-2 text-3xl font-black text-indigo-700">{kpis.recibidas}</p>
                    <p className="mt-1 text-xs font-semibold text-slate-500">
                        Recibidas pendientes de entregar al paciente
                    </p>
                </div>

                <div className="glass-card rounded-2xl p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-rose-500">
                        Atrasadas
                    </p>
                    <p className="mt-2 text-3xl font-black text-rose-600">{kpis.atrasadas}</p>
                    <p className="mt-1 text-xs font-semibold text-slate-500">
                        Superaron la fecha promesa de entrega
                    </p>
                </div>

                <div className="glass-card rounded-2xl p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-teal-600">
                        Costo laboratorio acumulado
                    </p>
                    <p className="mt-2 text-2xl font-black text-slate-900">
                        {formatoMoneda(kpis.costoTotal)}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-slate-500">
                        Órdenes no anuladas
                    </p>
                </div>
            </section>

            {error && (
                <div className="mt-4 flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            {mensaje && (
                <div className="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{mensaje}</span>
                </div>
            )}

            <section className="glass-card mt-4 rounded-3xl p-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex flex-1 flex-wrap items-center gap-2">
                        <div className="relative min-w-[240px] flex-1">
                            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={busqueda}
                                onChange={(e) => setBusqueda(e.target.value)}
                                placeholder="Buscar por paciente, laboratorio, tipo o pieza..."
                                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-xs font-semibold text-slate-700 outline-none focus:border-teal-500"
                            />
                        </div>

                        <select
                            value={filtroEstado}
                            onChange={(e) =>
                                setFiltroEstado(e.target.value as EstadoOrdenLaboratorio | "Todos")
                            }
                            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 outline-none focus:border-teal-500"
                        >
                            <option value="Todos">Todos los estados</option>
                            {ESTADOS_ORDEN.map((est) => (
                                <option key={est} value={est}>
                                    {est}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => void cargarDatos()}
                            disabled={cargando}
                            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                            <RefreshCcw className={`h-3.5 w-3.5 ${cargando ? "animate-spin" : ""}`} />
                            Actualizar
                        </button>

                        <button
                            type="button"
                            onClick={abrirNuevaOrden}
                            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-teal-700"
                        >
                            <Plus className="h-4 w-4" />
                            Nueva orden
                        </button>
                    </div>
                </div>

                <div className="mt-5 space-y-3">
                    {cargando && (
                        <p className="py-8 text-center text-xs font-semibold text-slate-400">
                            Cargando órdenes de laboratorio...
                        </p>
                    )}

                    {!cargando && ordenesFiltradas.length === 0 && (
                        <div className="rounded-2xl border border-dashed border-slate-200 py-12 text-center">
                            <FlaskConical className="mx-auto h-9 w-9 text-slate-300" />
                            <p className="mt-3 text-sm font-black text-slate-700">
                                Sin órdenes de laboratorio registradas
                            </p>
                            <p className="mt-1 text-xs text-slate-400">
                                Registrá envíos de coronas, prótesis, férulas o retenedores para controlar fechas y entregas.
                            </p>
                        </div>
                    )}

                    {!cargando &&
                        ordenesFiltradas.map((orden) => {
                            const atrasada = esAtrasada(orden);
                            const siguiente = SIGUIENTE_ESTADO[orden.estado];
                            return (
                                <div
                                    key={orden.id}
                                    className={`rounded-2xl border p-4 transition ${
                                        atrasada
                                            ? "border-rose-200 bg-rose-50/40"
                                            : "border-slate-100 bg-white"
                                    }`}
                                >
                                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                                        <div className="min-w-0 space-y-1.5">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-black text-white">
                                                    {orden.tipo_trabajo}
                                                </span>
                                                <span
                                                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${colorEstadoOrden(
                                                        orden.estado
                                                    )}`}
                                                >
                                                    {orden.estado}
                                                </span>
                                                {atrasada && (
                                                    <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-black text-white">
                                                        <AlertTriangle className="h-3 w-3" />
                                                        Atrasada
                                                    </span>
                                                )}
                                                {orden.pieza_dental && (
                                                    <span className="rounded-lg bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700">
                                                        Pieza {orden.pieza_dental}
                                                    </span>
                                                )}
                                                {orden.color_tono && (
                                                    <span className="rounded-lg bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                                                        Tono {orden.color_tono}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-slate-600">
                                                <span className="inline-flex items-center gap-1.5 font-black text-slate-900">
                                                    <UserRound className="h-3.5 w-3.5 text-teal-600" />
                                                    {orden.paciente_id ? (
                                                        <Link
                                                            href={`/pacientes/${orden.paciente_id}`}
                                                            className="hover:text-teal-700 hover:underline"
                                                        >
                                                            {orden.paciente_nombre}
                                                        </Link>
                                                    ) : (
                                                        orden.paciente_nombre
                                                    )}
                                                </span>
                                                <span className="inline-flex items-center gap-1">
                                                    <FlaskConical className="h-3.5 w-3.5 text-slate-400" />
                                                    {orden.laboratorio_nombre}
                                                </span>
                                                {orden.doctor_nombre && (
                                                    <span className="inline-flex items-center gap-1">
                                                        <Stethoscope className="h-3.5 w-3.5 text-slate-400" />
                                                        {orden.doctor_nombre}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold text-slate-500">
                                                <span className="inline-flex items-center gap-1">
                                                    <Calendar className="h-3 w-3" />
                                                    Envío: {orden.fecha_envio}
                                                </span>
                                                {orden.fecha_entrega_estimada && (
                                                    <span className="inline-flex items-center gap-1">
                                                        <Clock className="h-3 w-3" />
                                                        Promesa: {orden.fecha_entrega_estimada}
                                                    </span>
                                                )}
                                                {orden.fecha_entrega_real && (
                                                    <span className="inline-flex items-center gap-1 text-emerald-700">
                                                        <CheckCircle2 className="h-3 w-3" />
                                                        Entrega real: {orden.fecha_entrega_real}
                                                    </span>
                                                )}
                                                <span className="font-bold text-slate-700">
                                                    Costo: {formatoMoneda(orden.costo)}
                                                </span>
                                            </div>

                                            {orden.observaciones && (
                                                <p className="text-[11px] text-slate-500">
                                                    {orden.observaciones}
                                                </p>
                                            )}
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2">
                                            {siguiente && (
                                                <button
                                                    type="button"
                                                    disabled={guardando}
                                                    onClick={() => void avanzarEstado(orden, siguiente)}
                                                    className="rounded-xl bg-teal-600 px-3 py-2 text-[11px] font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                                                >
                                                    Pasar a {siguiente}
                                                </button>
                                            )}

                                            <button
                                                type="button"
                                                disabled={guardando}
                                                onClick={() => abrirEditarOrden(orden)}
                                                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                                            >
                                                <Edit3 className="h-3.5 w-3.5" />
                                                Editar
                                            </button>

                                            {esAdmin && (
                                                <button
                                                    type="button"
                                                    disabled={guardando}
                                                    onClick={() => void eliminarOrden(orden)}
                                                    className="inline-flex items-center gap-1 rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                </div>
            </section>

            {modalAbierto && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
                    <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                            <div>
                                <h3 className="text-lg font-black text-slate-900">
                                    {ordenEditandoId
                                        ? "Editar orden de laboratorio"
                                        : "Nueva orden de laboratorio"}
                                </h3>
                                <p className="text-xs font-semibold text-slate-500">
                                    Registrá trabajos de prótesis, coronas o aparatología enviados a laboratorio externo.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setModalAbierto(false)}
                                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <form onSubmit={guardarOrden} className="mt-5 space-y-4">
                            <div className="grid gap-4 md:grid-cols-2">
                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">
                                        Paciente *
                                    </label>
                                    <select
                                        value={formulario.pacienteId}
                                        onChange={(e) => {
                                            const sel = pacientes.find((p) => p.id === e.target.value);
                                            setFormulario((prev) => ({
                                                ...prev,
                                                pacienteId: e.target.value,
                                                pacienteNombre: sel?.nombre || prev.pacienteNombre,
                                                tratamientoId: "",
                                            }));
                                            void cargarTratamientosDePaciente(e.target.value);
                                        }}
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                    >
                                        <option value="">Seleccionar paciente...</option>
                                        {pacientes.map((p) => (
                                            <option key={p.id} value={p.id}>
                                                {p.nombre}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">
                                        Doctor solicitante
                                    </label>
                                    <select
                                        value={formulario.doctorId}
                                        onChange={(e) => {
                                            const sel = doctores.find((d) => d.id === e.target.value);
                                            setFormulario((prev) => ({
                                                ...prev,
                                                doctorId: e.target.value,
                                                doctorNombre: sel?.nombre || "",
                                            }));
                                        }}
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                    >
                                        <option value="">Seleccionar doctor...</option>
                                        {doctores.map((d) => (
                                            <option key={d.id} value={d.id}>
                                                {d.nombre}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                {tratamientosPaciente.length > 0 && (
                                    <div className="md:col-span-2">
                                        <label className="mb-1 block text-xs font-bold text-slate-700">
                                            Tratamiento vinculado (opcional)
                                        </label>
                                        <select
                                            value={formulario.tratamientoId}
                                            onChange={(e) =>
                                                setFormulario((prev) => ({
                                                    ...prev,
                                                    tratamientoId: e.target.value,
                                                }))
                                            }
                                            className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                        >
                                            <option value="">Sin tratamiento específico</option>
                                            {tratamientosPaciente.map((t) => (
                                                <option key={t.id} value={t.id}>
                                                    {t.nombre} ({t.estado})
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                )}

                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">
                                        Laboratorio dental *
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={formulario.laboratorioNombre}
                                        onChange={(e) =>
                                            setFormulario((prev) => ({
                                                ...prev,
                                                laboratorioNombre: e.target.value,
                                            }))
                                        }
                                        placeholder="Ej: Laboratorio ProDental"
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">
                                        Tipo de trabajo *
                                    </label>
                                    <select
                                        value={formulario.tipoTrabajo}
                                        onChange={(e) =>
                                            setFormulario((prev) => ({
                                                ...prev,
                                                tipoTrabajo: e.target.value as TipoTrabajoLaboratorio,
                                            }))
                                        }
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                    >
                                        {TIPOS_TRABAJO.map((t) => (
                                            <option key={t} value={t}>
                                                {t}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">
                                        Pieza(s) dental(es)
                                    </label>
                                    <input
                                        type="text"
                                        value={formulario.piezaDental}
                                        onChange={(e) =>
                                            setFormulario((prev) => ({
                                                ...prev,
                                                piezaDental: e.target.value,
                                            }))
                                        }
                                        placeholder="Ej: 11, 21 o Arcada superior"
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">
                                        Color / Tono (VITA)
                                    </label>
                                    <input
                                        type="text"
                                        value={formulario.colorTono}
                                        onChange={(e) =>
                                            setFormulario((prev) => ({
                                                ...prev,
                                                colorTono: e.target.value,
                                            }))
                                        }
                                        placeholder="Ej: A2, B1, BL2"
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">
                                        Fecha de envío
                                    </label>
                                    <input
                                        type="date"
                                        value={formulario.fechaEnvio}
                                        onChange={(e) =>
                                            setFormulario((prev) => ({
                                                ...prev,
                                                fechaEnvio: e.target.value,
                                            }))
                                        }
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">
                                        Fecha estimada de entrega
                                    </label>
                                    <input
                                        type="date"
                                        value={formulario.fechaEntregaEstimada}
                                        onChange={(e) =>
                                            setFormulario((prev) => ({
                                                ...prev,
                                                fechaEntregaEstimada: e.target.value,
                                            }))
                                        }
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">
                                        Costo de laboratorio
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={formulario.costo}
                                        onChange={(e) =>
                                            setFormulario((prev) => ({
                                                ...prev,
                                                costo: e.target.value,
                                            }))
                                        }
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                    />
                                </div>

                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">
                                        Estado
                                    </label>
                                    <select
                                        value={formulario.estado}
                                        onChange={(e) =>
                                            setFormulario((prev) => ({
                                                ...prev,
                                                estado: e.target.value as EstadoOrdenLaboratorio,
                                            }))
                                        }
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                    >
                                        {ESTADOS_ORDEN.map((est) => (
                                            <option key={est} value={est}>
                                                {est}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold text-slate-700">
                                    Indicaciones técnicas / observaciones
                                </label>
                                <textarea
                                    rows={3}
                                    value={formulario.observaciones}
                                    onChange={(e) =>
                                        setFormulario((prev) => ({
                                            ...prev,
                                            observaciones: e.target.value,
                                        }))
                                    }
                                    placeholder="Material (zirconio, metal-porcelana, acrílico), prueba de estructura, urgencia..."
                                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                />
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setModalAbierto(false)}
                                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={guardando}
                                    className="rounded-xl bg-teal-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                                >
                                    {guardando ? "Guardando..." : "Guardar orden"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </AppShell>
    );
}
