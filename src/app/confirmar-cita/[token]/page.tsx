"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
    Activity,
    AlertTriangle,
    Calendar,
    CalendarClock,
    CheckCircle2,
    Clock,
    Loader2,
    MapPin,
    MessageCircle,
    Phone,
    Stethoscope,
    UserRound,
} from "lucide-react";
import { crearClienteSupabase } from "@/lib/supabase/client";
import { fechaLegible } from "@/lib/fechas";

type CitaPublicaDatos = {
    clinica: {
        nombre: string;
        telefono: string;
        whatsapp: string;
        direccion: string;
        logoUrl: string;
    };
    cita: {
        fecha: string;
        hora: string;
        duracionMinutos: number;
        estado: string;
        servicioNombre: string;
        doctorNombre: string;
        pacienteNombre: string;
        confirmadaEn: string | null;
    };
};

function limpiarTelefonoWhatsapp(valor: string) {
    return String(valor || "").replace(/\D/g, "");
}

export default function ConfirmarCitaPublicaPage() {
    const params = useParams();
    const token = String(params.token || "").trim();

    const [datos, setDatos] = useState<CitaPublicaDatos | null>(null);
    const [cargando, setCargando] = useState(() => Boolean(token));
    const [procesando, setProcesando] = useState<"confirmar" | "solicitar_reagendar" | null>(null);
    const [error, setError] = useState(() =>
        token ? "" : "Enlace de confirmación incompleto."
    );
    const [mensajeExito, setMensajeExito] = useState("");

    useEffect(() => {
        if (!token) return;
        let activo = true;
        async function cargar() {
            try {
                const supabase = crearClienteSupabase();
                const { data, error: err } = await supabase.rpc("consultar_cita_publica", {
                    p_token: token,
                });
                if (!activo) return;
                if (err || !data?.ok) {
                    setError(err?.message || "No se encontró la cita solicitada.");
                    setDatos(null);
                    return;
                }
                setError("");
                setDatos({
                    clinica: data.clinica,
                    cita: data.cita,
                });
            } catch {
                if (activo) setError("No se pudo cargar la información de la cita.");
            } finally {
                if (activo) setCargando(false);
            }
        }
        void cargar();
        return () => {
            activo = false;
        };
    }, [token]);

    async function responderCita(accion: "confirmar" | "solicitar_reagendar") {
        setProcesando(accion);
        setError("");
        setMensajeExito("");
        try {
            const supabase = crearClienteSupabase();
            const { data, error: err } = await supabase.rpc("confirmar_cita_publica", {
                p_token: token,
                p_accion: accion,
            });
            if (err || !data?.ok) {
                setError(err?.message || "No se pudo registrar tu respuesta.");
                return;
            }
            setMensajeExito(data.mensaje || "Respuesta registrada correctamente.");
            setDatos((prev) => (prev ? { ...prev, cita: data.cita } : prev));
        } catch {
            setError("No se pudo conectar con la clínica. Intentá de nuevo.");
        } finally {
            setProcesando(null);
        }
    }

    const puedeResponder =
        datos &&
        !["Atendida", "Cobrada", "Cancelada", "No asistió"].includes(datos.cita.estado);

    const whatsappNumero = limpiarTelefonoWhatsapp(
        datos?.clinica.whatsapp || datos?.clinica.telefono || ""
    );

    return (
        <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F4F7FA] px-4 py-8">
            <div className="pointer-events-none absolute left-[-120px] top-[-120px] h-[340px] w-[340px] rounded-full bg-teal-400/20 blur-3xl" />
            <div className="pointer-events-none absolute bottom-[-120px] right-[-100px] h-[380px] w-[380px] rounded-full bg-cyan-400/20 blur-3xl" />

            <section className="relative w-full max-w-lg rounded-[32px] border border-white bg-white p-6 shadow-[0_24px_80px_rgba(15,23,42,0.10)] md:p-8">
                {cargando ? (
                    <div className="py-10 text-center">
                        <Loader2 className="mx-auto h-9 w-9 animate-spin text-teal-600" />
                        <p className="mt-4 text-sm font-bold text-slate-600">
                            Consultando detalles de tu cita...
                        </p>
                    </div>
                ) : !datos ? (
                    <div className="py-6 text-center">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl bg-red-50 text-red-600">
                            <AlertTriangle className="h-7 w-7" />
                        </div>
                        <h1 className="mt-4 text-xl font-black text-slate-900">
                            Enlace no disponible
                        </h1>
                        <p className="mt-2 text-sm leading-6 text-slate-500">
                            {error || "No encontramos una cita activa para este enlace."}
                        </p>
                    </div>
                ) : (
                    <>
                        <header className="flex items-center gap-3 border-b border-slate-100 pb-5">
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br from-teal-600 to-cyan-600 text-white shadow-sm">
                                {datos.clinica.logoUrl ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                        src={datos.clinica.logoUrl}
                                        alt={datos.clinica.nombre}
                                        className="h-full w-full bg-white object-contain p-1"
                                    />
                                ) : (
                                    <Activity className="h-6 w-6" />
                                )}
                            </div>
                            <div className="min-w-0">
                                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-teal-700">
                                    Confirmación de cita
                                </p>
                                <h1 className="truncate text-lg font-black text-slate-900">
                                    {datos.clinica.nombre}
                                </h1>
                            </div>
                        </header>

                        <div className="mt-5 space-y-4">
                            <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
                                <div>
                                    <p className="text-[11px] font-semibold text-slate-500">Paciente</p>
                                    <p className="text-sm font-black text-slate-900">
                                        {datos.cita.pacienteNombre}
                                    </p>
                                </div>
                                <span
                                    className={`rounded-full px-3 py-1 text-xs font-black ${
                                        datos.cita.estado === "Confirmada"
                                            ? "bg-emerald-100 text-emerald-800"
                                            : datos.cita.estado === "Reagendada"
                                              ? "bg-purple-100 text-purple-800"
                                              : datos.cita.estado === "Cancelada" ||
                                                  datos.cita.estado === "No asistió"
                                                ? "bg-red-100 text-red-800"
                                                : "bg-blue-100 text-blue-800"
                                    }`}
                                >
                                    {datos.cita.estado}
                                </span>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="rounded-2xl border border-slate-100 p-3.5">
                                    <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                                        <Calendar className="h-3.5 w-3.5 text-teal-600" />
                                        Fecha
                                    </p>
                                    <p className="mt-1 text-sm font-black text-slate-800">
                                        {fechaLegible(datos.cita.fecha)}
                                    </p>
                                </div>
                                <div className="rounded-2xl border border-slate-100 p-3.5">
                                    <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                                        <Clock className="h-3.5 w-3.5 text-teal-600" />
                                        Hora
                                    </p>
                                    <p className="mt-1 text-sm font-black text-slate-800">
                                        {datos.cita.hora} ({datos.cita.duracionMinutos} min)
                                    </p>
                                </div>
                                <div className="rounded-2xl border border-slate-100 p-3.5">
                                    <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                                        <Stethoscope className="h-3.5 w-3.5 text-teal-600" />
                                        Servicio
                                    </p>
                                    <p className="mt-1 text-sm font-black text-slate-800">
                                        {datos.cita.servicioNombre || "Consulta odontológica"}
                                    </p>
                                </div>
                                <div className="rounded-2xl border border-slate-100 p-3.5">
                                    <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                                        <UserRound className="h-3.5 w-3.5 text-teal-600" />
                                        Profesional
                                    </p>
                                    <p className="mt-1 text-sm font-black text-slate-800">
                                        {datos.cita.doctorNombre || "Equipo clínico"}
                                    </p>
                                </div>
                            </div>

                            {mensajeExito && (
                                <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-bold text-emerald-800">
                                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                                    <span>{mensajeExito}</span>
                                </div>
                            )}

                            {error && (
                                <div className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-bold text-red-700">
                                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                    <span>{error}</span>
                                </div>
                            )}

                            {puedeResponder && (
                                <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
                                    <button
                                        type="button"
                                        disabled={procesando !== null || datos.cita.estado === "Confirmada"}
                                        onClick={() => void responderCita("confirmar")}
                                        className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-teal-600 to-cyan-600 px-5 py-3.5 text-sm font-black text-white shadow-lg shadow-teal-500/20 hover:opacity-95 disabled:opacity-60"
                                    >
                                        {procesando === "confirmar" ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            <CheckCircle2 className="h-4 w-4" />
                                        )}
                                        {datos.cita.estado === "Confirmada"
                                            ? "Asistencia confirmada"
                                            : "Confirmar asistencia"}
                                    </button>

                                    <button
                                        type="button"
                                        disabled={procesando !== null}
                                        onClick={() => void responderCita("solicitar_reagendar")}
                                        className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                                    >
                                        {procesando === "solicitar_reagendar" ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                            <CalendarClock className="h-4 w-4" />
                                        )}
                                        Solicitar cambio
                                    </button>
                                </div>
                            )}

                            <footer className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
                                {datos.clinica.direccion && (
                                    <p className="flex items-center gap-2">
                                        <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                                        {datos.clinica.direccion}
                                    </p>
                                )}
                                <div className="flex flex-wrap items-center gap-3">
                                    {datos.clinica.telefono && (
                                        <span className="flex items-center gap-1.5">
                                            <Phone className="h-3.5 w-3.5 text-slate-400" />
                                            {datos.clinica.telefono}
                                        </span>
                                    )}
                                    {whatsappNumero && (
                                        <a
                                            href={`https://wa.me/${whatsappNumero}?text=${encodeURIComponent(
                                                `Hola ${datos.clinica.nombre}, les escribo sobre mi cita del ${datos.cita.fecha} a las ${datos.cita.hora}.`
                                            )}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                                        >
                                            <MessageCircle className="h-3.5 w-3.5" />
                                            Escribir por WhatsApp
                                        </a>
                                    )}
                                </div>
                            </footer>
                        </div>
                    </>
                )}
            </section>
        </main>
    );
}
