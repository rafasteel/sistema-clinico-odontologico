"use client";

import { useCargaInicial } from "@/hooks/useCargaInicial";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import {
    Activity,
    AlertTriangle,
    ArrowLeft,
    CheckCircle2,
    History,
    RotateCcw,
    Save,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { usePerfilSistema } from "@/components/AccesoSistema";
import { fechaHoyClinica } from "@/lib/fechas";
import {
    obtenerPacienteSupabase,
    type PacienteSupabase,
} from "@/lib/supabase/pacientes";
import {
    calcularResumenPeriodontograma,
    crearMapaPeriodontogramaInicial,
    guardarPeriodontogramaSupabase,
    listarPeriodontogramasPacienteSupabase,
    PIEZAS_INFERIORES_FDI,
    PIEZAS_SUPERIORES_FDI,
    type PeriodontogramaSupabase,
    type RegistroPiezaPeriodontal,
    type SitiosSondaje,
} from "@/lib/supabase/periodontograma";

const SITIOS: { key: keyof SitiosSondaje; label: string; cara: "Vestibular" | "Lingual/Palatino" }[] = [
    { key: "mv", label: "MV", cara: "Vestibular" },
    { key: "v", label: "V", cara: "Vestibular" },
    { key: "dv", label: "DV", cara: "Vestibular" },
    { key: "ml", label: "ML", cara: "Lingual/Palatino" },
    { key: "l", label: "L", cara: "Lingual/Palatino" },
    { key: "dl", label: "DL", cara: "Lingual/Palatino" },
];

function maxSondaje(pieza: RegistroPiezaPeriodontal) {
    const { mv, v, dv, ml, l, dl } = pieza.sondaje;
    return Math.max(mv, v, dv, ml, l, dl);
}

function estiloPieza(pieza: RegistroPiezaPeriodontal, seleccionada: boolean) {
    if (pieza.ausente) {
        return `border-slate-200 bg-slate-100 text-slate-400 ${
            seleccionada ? "ring-2 ring-slate-800" : ""
        }`;
    }
    const max = maxSondaje(pieza);
    const base =
        max >= 6
            ? "border-rose-300 bg-rose-50 text-rose-800"
            : max >= 4
            ? "border-amber-300 bg-amber-50 text-amber-800"
            : "border-emerald-200 bg-emerald-50/70 text-emerald-800";
    return `${base} ${seleccionada ? "ring-2 ring-slate-900 shadow-md" : "hover:brightness-95"}`;
}

export default function PeriodontogramaPacientePage() {
    const params = useParams();
    const pacienteId = String(params?.id || "");
    const perfil = usePerfilSistema();

    const [paciente, setPaciente] = useState<PacienteSupabase | null>(null);
    const [historial, setHistorial] = useState<PeriodontogramaSupabase[]>([]);
    const [piezas, setPiezas] = useState<Record<string, RegistroPiezaPeriodontal>>(
        crearMapaPeriodontogramaInicial
    );
    const [piezaActiva, setPiezaActiva] = useState<string>("16");
    const [fecha, setFecha] = useState<string>(fechaHoyClinica());
    const [doctorNombre, setDoctorNombre] = useState<string>("");
    const [observaciones, setObservaciones] = useState<string>("");

    const [cargando, setCargando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState("");
    const [exito, setExito] = useState("");

    const puedeGuardar = perfil?.rol === "ADMIN" || perfil?.rol === "DOCTOR";

    async function cargarDatos() {
        if (!pacienteId) return;
        setCargando(true);
        setError("");
        try {
            const [pac, registros] = await Promise.all([
                obtenerPacienteSupabase(pacienteId),
                listarPeriodontogramasPacienteSupabase(pacienteId),
            ]);
            setPaciente(pac);
            setHistorial(registros);
            if (registros.length > 0) {
                const ultimo = registros[0];
                setPiezas({
                    ...crearMapaPeriodontogramaInicial(),
                    ...(ultimo.piezas || {}),
                });
                setDoctorNombre(ultimo.doctor_nombre || perfil?.nombre || "");
                setObservaciones(ultimo.observaciones || "");
            } else {
                setDoctorNombre(perfil?.nombre || "");
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo cargar el periodontograma.");
        } finally {
            setCargando(false);
        }
    }

    useCargaInicial(cargarDatos);

    const resumen = useMemo(() => calcularResumenPeriodontograma(piezas), [piezas]);
    const actual = piezas[piezaActiva] || crearMapaPeriodontogramaInicial()["16"];

    function actualizarPieza(cambios: Partial<RegistroPiezaPeriodontal>) {
        setPiezas((prev) => ({
            ...prev,
            [piezaActiva]: {
                ...prev[piezaActiva],
                ...cambios,
            },
        }));
    }

    function actualizarSitio(sitio: keyof SitiosSondaje, valor: number) {
        const clamped = Math.max(0, Math.min(15, valor));
        setPiezas((prev) => ({
            ...prev,
            [piezaActiva]: {
                ...prev[piezaActiva],
                sondaje: {
                    ...prev[piezaActiva].sondaje,
                    [sitio]: clamped,
                },
            },
        }));
    }

    function cargarEvaluacionHistorica(registro: PeriodontogramaSupabase) {
        setPiezas({
            ...crearMapaPeriodontogramaInicial(),
            ...(registro.piezas || {}),
        });
        setFecha(registro.fecha || fechaHoyClinica());
        setDoctorNombre(registro.doctor_nombre || perfil?.nombre || "");
        setObservaciones(registro.observaciones || "");
        setExito(`Se cargó la evaluación del ${registro.fecha}.`);
    }

    async function guardarEvaluacion() {
        if (!puedeGuardar) return;
        setGuardando(true);
        setError("");
        setExito("");
        try {
            await guardarPeriodontogramaSupabase({
                paciente_id: pacienteId,
                fecha,
                doctor_nombre: doctorNombre || perfil?.nombre || "Doctor",
                piezas,
                observaciones,
            });
            setExito("Periodontograma guardado correctamente en el expediente.");
            const registros = await listarPeriodontogramasPacienteSupabase(pacienteId);
            setHistorial(registros);
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo guardar el periodontograma.");
        } finally {
            setGuardando(false);
        }
    }

    return (
        <AppShell
            titulo={`Periodontograma · ${paciente?.nombre || "Paciente"}`}
            descripcion="Registro periodontal por pieza FDI: sondaje 6 sitios, sangrado BOP, placa, movilidad y recesión"
            moduloActivo="Pacientes"
        >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <Link
                    href={`/pacientes/${pacienteId}`}
                    className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-slate-700 shadow-sm hover:bg-slate-50"
                >
                    <ArrowLeft className="h-4 w-4" />
                    Volver al perfil del paciente
                </Link>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            setPiezas(crearMapaPeriodontogramaInicial());
                            setObservaciones("");
                            setFecha(fechaHoyClinica());
                            setExito("");
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                    >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Nueva evaluación limpia
                    </button>

                    {puedeGuardar && (
                        <button
                            type="button"
                            disabled={guardando || cargando}
                            onClick={() => void guardarEvaluacion()}
                            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
                        >
                            <Save className="h-4 w-4" />
                            {guardando ? "Guardando..." : "Guardar periodontograma"}
                        </button>
                    )}
                </div>
            </div>

            {error && (
                <div className="mb-4 flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            {exito && (
                <div className="mb-4 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{exito}</span>
                </div>
            )}

            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div className="glass-card rounded-2xl p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Sondaje promedio / máx
                    </p>
                    <p className="mt-1.5 text-2xl font-black text-slate-900">
                        {resumen.profundidadPromedioMm} mm{" "}
                        <span className="text-sm font-bold text-slate-400">
                            / {resumen.profundidadMaximaMm} mm
                        </span>
                    </p>
                </div>
                <div className="glass-card rounded-2xl p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600">
                        Bolsas 4–5 mm
                    </p>
                    <p className="mt-1.5 text-2xl font-black text-amber-700">
                        {resumen.sitiosBolsas4a5}
                    </p>
                </div>
                <div className="glass-card rounded-2xl p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-rose-600">
                        Bolsas ≥ 6 mm
                    </p>
                    <p className="mt-1.5 text-2xl font-black text-rose-600">
                        {resumen.sitiosBolsas6Mas}
                    </p>
                </div>
                <div className="glass-card rounded-2xl p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-rose-500">
                        Índice sangrado (BOP)
                    </p>
                    <p className="mt-1.5 text-2xl font-black text-slate-900">
                        {resumen.porcentajeSangrado}%
                    </p>
                </div>
                <div className="glass-card rounded-2xl p-4">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-sky-600">
                        Índice placa / Movilidad
                    </p>
                    <p className="mt-1.5 text-2xl font-black text-slate-900">
                        {resumen.porcentajePlaca}%{" "}
                        <span className="text-xs font-bold text-slate-400">
                            · {resumen.piezasMovilidad} mov.
                        </span>
                    </p>
                </div>
            </section>

            <section className="glass-card mt-4 rounded-3xl p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <Activity className="h-4 w-4 text-teal-600" />
                        <h3 className="text-sm font-black text-slate-900">
                            Carta periodontal FDI (hacé clic en una pieza para editar)
                        </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-500">
                        <span className="inline-flex items-center gap-1">
                            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /> ≤ 3 mm
                        </span>
                        <span className="inline-flex items-center gap-1">
                            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> 4–5 mm
                        </span>
                        <span className="inline-flex items-center gap-1">
                            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" /> ≥ 6 mm
                        </span>
                        <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-red-600" /> BOP
                        </span>
                        <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-sky-500" /> Placa
                        </span>
                    </div>
                </div>

                <div className="space-y-4 overflow-x-auto pb-2">
                    <div>
                        <p className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
                            Arcada Superior (18 – 28)
                        </p>
                        <div className="grid min-w-[780px] grid-cols-16 gap-1.5">
                            {PIEZAS_SUPERIORES_FDI.map((codigo) => {
                                const p = piezas[codigo];
                                const max = maxSondaje(p);
                                return (
                                    <button
                                        key={codigo}
                                        type="button"
                                        onClick={() => setPiezaActiva(codigo)}
                                        className={`flex flex-col items-center rounded-xl border px-1 py-2 text-center transition ${estiloPieza(
                                            p,
                                            piezaActiva === codigo
                                        )}`}
                                    >
                                        <span className="text-[11px] font-black">{codigo}</span>
                                        <span className="mt-0.5 text-[10px] font-bold">
                                            {p.ausente ? "—" : `${max}mm`}
                                        </span>
                                        <div className="mt-1 flex items-center gap-1">
                                            {p.sangrado && !p.ausente && (
                                                <span className="h-2 w-2 rounded-full bg-red-600" title="Sangrado BOP" />
                                            )}
                                            {p.placa && !p.ausente && (
                                                <span className="h-2 w-2 rounded-full bg-sky-500" title="Placa" />
                                            )}
                                            {p.movilidad > 0 && !p.ausente && (
                                                <span className="text-[9px] font-black text-slate-800">
                                                    M{p.movilidad}
                                                </span>
                                            )}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div>
                        <p className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
                            Arcada Inferior (48 – 38)
                        </p>
                        <div className="grid min-w-[780px] grid-cols-16 gap-1.5">
                            {PIEZAS_INFERIORES_FDI.map((codigo) => {
                                const p = piezas[codigo];
                                const max = maxSondaje(p);
                                return (
                                    <button
                                        key={codigo}
                                        type="button"
                                        onClick={() => setPiezaActiva(codigo)}
                                        className={`flex flex-col items-center rounded-xl border px-1 py-2 text-center transition ${estiloPieza(
                                            p,
                                            piezaActiva === codigo
                                        )}`}
                                    >
                                        <span className="text-[11px] font-black">{codigo}</span>
                                        <span className="mt-0.5 text-[10px] font-bold">
                                            {p.ausente ? "—" : `${max}mm`}
                                        </span>
                                        <div className="mt-1 flex items-center gap-1">
                                            {p.sangrado && !p.ausente && (
                                                <span className="h-2 w-2 rounded-full bg-red-600" title="Sangrado BOP" />
                                            )}
                                            {p.placa && !p.ausente && (
                                                <span className="h-2 w-2 rounded-full bg-sky-500" title="Placa" />
                                            )}
                                            {p.movilidad > 0 && !p.ausente && (
                                                <span className="text-[9px] font-black text-slate-800">
                                                    M{p.movilidad}
                                                </span>
                                            )}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </section>

            <section className="mt-4 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
                <div className="glass-card rounded-3xl p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div>
                            <h3 className="text-base font-black text-slate-900">
                                Pieza seleccionada: #{piezaActiva}
                            </h3>
                            <p className="text-xs font-semibold text-slate-500">
                                Profundidad de sondaje en milímetros (6 sitios) y hallazgos periodontales.
                            </p>
                        </div>

                        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700">
                            <input
                                type="checkbox"
                                checked={Boolean(actual.ausente)}
                                onChange={(e) => actualizarPieza({ ausente: e.target.checked })}
                                className="h-4 w-4 accent-slate-900"
                            />
                            Pieza ausente
                        </label>
                    </div>

                    {!actual.ausente && (
                        <div className="mt-4 space-y-4">
                            <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                                {SITIOS.map((s) => {
                                    const val = actual.sondaje[s.key];
                                    return (
                                        <div
                                            key={s.key}
                                            className="rounded-2xl border border-slate-100 bg-slate-50 p-3 text-center"
                                        >
                                            <p className="text-[10px] font-black uppercase text-slate-500">
                                                {s.label}
                                            </p>
                                            <p className="text-[9px] text-slate-400">
                                                {s.cara === "Vestibular" ? "Vest." : "Ling."}
                                            </p>
                                            <input
                                                type="number"
                                                min={0}
                                                max={15}
                                                value={val}
                                                onChange={(e) =>
                                                    actualizarSitio(s.key, Number(e.target.value || 0))
                                                }
                                                className={`mt-2 w-full rounded-lg border bg-white py-1.5 text-center text-sm font-black outline-none ${
                                                    val >= 6
                                                        ? "border-rose-300 text-rose-700"
                                                        : val >= 4
                                                        ? "border-amber-300 text-amber-700"
                                                        : "border-slate-200 text-slate-800"
                                                }`}
                                            />
                                        </div>
                                    );
                                })}
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                <label className="flex cursor-pointer items-center gap-2 rounded-2xl border border-rose-100 bg-rose-50/60 px-3.5 py-3 text-xs font-bold text-rose-800">
                                    <input
                                        type="checkbox"
                                        checked={actual.sangrado}
                                        onChange={(e) =>
                                            actualizarPieza({ sangrado: e.target.checked })
                                        }
                                        className="h-4 w-4 accent-rose-600"
                                    />
                                    Sangrado (BOP)
                                </label>

                                <label className="flex cursor-pointer items-center gap-2 rounded-2xl border border-sky-100 bg-sky-50/60 px-3.5 py-3 text-xs font-bold text-sky-800">
                                    <input
                                        type="checkbox"
                                        checked={actual.placa}
                                        onChange={(e) =>
                                            actualizarPieza({ placa: e.target.checked })
                                        }
                                        className="h-4 w-4 accent-sky-600"
                                    />
                                    Placa bacteriana
                                </label>

                                <div className="rounded-2xl border border-slate-200 bg-white px-3 py-2">
                                    <label className="block text-[10px] font-bold uppercase text-slate-400">
                                        Movilidad (0–3)
                                    </label>
                                    <select
                                        value={actual.movilidad}
                                        onChange={(e) =>
                                            actualizarPieza({
                                                movilidad: Number(e.target.value) as 0 | 1 | 2 | 3,
                                            })
                                        }
                                        className="mt-1 w-full bg-transparent text-xs font-black text-slate-800 outline-none"
                                    >
                                        <option value={0}>Grado 0 (Normal)</option>
                                        <option value={1}>Grado 1 (Leve)</option>
                                        <option value={2}>Grado 2 (Moderada)</option>
                                        <option value={3}>Grado 3 (Severa)</option>
                                    </select>
                                </div>

                                <div className="rounded-2xl border border-slate-200 bg-white px-3 py-2">
                                    <label className="block text-[10px] font-bold uppercase text-slate-400">
                                        Recesión (mm)
                                    </label>
                                    <input
                                        type="number"
                                        min={0}
                                        max={12}
                                        value={actual.recesion}
                                        onChange={(e) =>
                                            actualizarPieza({
                                                recesion: Math.max(0, Number(e.target.value || 0)),
                                            })
                                        }
                                        className="mt-1 w-full bg-transparent text-xs font-black text-slate-800 outline-none"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold text-slate-700">
                                    Nota específica de pieza #{piezaActiva}
                                </label>
                                <input
                                    type="text"
                                    value={actual.nota || ""}
                                    onChange={(e) => actualizarPieza({ nota: e.target.value })}
                                    placeholder="Ej: Supuración distal, furcación grado II, sarro subgingival..."
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-800 outline-none focus:border-teal-500"
                                />
                            </div>
                        </div>
                    )}
                </div>

                <div className="space-y-4">
                    <div className="glass-card rounded-3xl p-5 space-y-3">
                        <h3 className="text-sm font-black text-slate-900">
                            Datos de la evaluación
                        </h3>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                                    Fecha
                                </label>
                                <input
                                    type="date"
                                    value={fecha}
                                    onChange={(e) => setFecha(e.target.value)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                                />
                            </div>
                            <div>
                                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                                    Doctor evaluador
                                </label>
                                <input
                                    type="text"
                                    value={doctorNombre}
                                    onChange={(e) => setDoctorNombre(e.target.value)}
                                    placeholder="Nombre del doctor"
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="mb-1 block text-[11px] font-bold text-slate-600">
                                Diagnóstico y plan periodontal general
                            </label>
                            <textarea
                                rows={3}
                                value={observaciones}
                                onChange={(e) => setObservaciones(e.target.value)}
                                placeholder="Ej: Periodontitis estadio II grado B. Se indica raspado y alisado radicular por cuadrantes."
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
                            />
                        </div>
                    </div>

                    <div className="glass-card rounded-3xl p-5">
                        <div className="flex items-center gap-2">
                            <History className="h-4 w-4 text-teal-600" />
                            <h3 className="text-sm font-black text-slate-900">
                                Historial de evaluaciones ({historial.length})
                            </h3>
                        </div>

                        <div className="mt-3 max-h-56 space-y-2 overflow-y-auto">
                            {historial.length === 0 && (
                                <p className="text-xs font-semibold text-slate-400">
                                    Aún no hay evaluaciones periodontales guardadas para este paciente.
                                </p>
                            )}
                            {historial.map((reg) => (
                                <button
                                    key={reg.id}
                                    type="button"
                                    onClick={() => cargarEvaluacionHistorica(reg)}
                                    className="flex w-full items-center justify-between rounded-2xl border border-slate-100 bg-white px-3.5 py-2.5 text-left hover:border-teal-200 hover:bg-teal-50/40"
                                >
                                    <div>
                                        <p className="text-xs font-black text-slate-800">
                                            {reg.fecha} · {reg.doctor_nombre || "Doctor"}
                                        </p>
                                        <p className="text-[11px] font-semibold text-slate-500">
                                            Prom: {reg.resumen?.profundidadPromedioMm ?? 0} mm · BOP:{" "}
                                            {reg.resumen?.porcentajeSangrado ?? 0}% · Bolsas ≥6mm:{" "}
                                            {reg.resumen?.sitiosBolsas6Mas ?? 0}
                                        </p>
                                    </div>
                                    <span className="text-[10px] font-bold text-teal-700">Cargar</span>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </section>
        </AppShell>
    );
}
