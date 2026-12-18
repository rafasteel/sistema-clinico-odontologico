"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
    Activity,
    AlertTriangle,
    ArrowRight,
    Calendar,
    CreditCard,
    Eye,
    EyeOff,
    FlaskConical,
    KeyRound,
    Loader2,
    Lock,
    Mail,
    ShieldCheck,
    Stethoscope,
    Users,
} from "lucide-react";
import { crearClienteSupabase } from "@/lib/supabase/client";
import {
    guardarSesionLocal,
    limpiarSesionLocal,
    obtenerPerfilActual,
} from "@/lib/supabase/perfil";

export default function LoginPage() {
    const router = useRouter();

    const [correo, setCorreo] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [mostrarPassword, setMostrarPassword] = useState(false);
    const [cargando, setCargando] = useState(false);
    const [verificandoSesion, setVerificandoSesion] = useState(true);
    const [modoRecuperacion, setModoRecuperacion] = useState(false);
    const [correoRecuperacion, setCorreoRecuperacion] = useState("");
    const [enviandoRecuperacion, setEnviandoRecuperacion] = useState(false);
    const [mensajeRecuperacion, setMensajeRecuperacion] = useState("");

    useEffect(() => {
        let componenteActivo = true;

        const tiempoMaximo = window.setTimeout(() => {
            if (!componenteActivo) return;
            limpiarSesionLocal();
            setVerificandoSesion(false);
        }, 3500);

        async function revisarSesionActiva() {
            try {
                const { perfil } = await obtenerPerfilActual();

                if (!componenteActivo) return;

                if (perfil && perfil.estado === "Activo") {
                    guardarSesionLocal(perfil);
                    router.replace(perfil.rol === "SUPER_ADMIN" ? "/super-admin" : "/inicio");
                    return;
                }

                limpiarSesionLocal();
            } catch (errorRevision) {
                console.error("Error revisando sesión:", errorRevision);
                limpiarSesionLocal();
            } finally {
                window.clearTimeout(tiempoMaximo);

                if (componenteActivo) {
                    setVerificandoSesion(false);
                }
            }
        }

        revisarSesionActiva();

        return () => {
            componenteActivo = false;
            window.clearTimeout(tiempoMaximo);
        };
    }, [router]);

    async function iniciarSesion(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        const correoLimpio = correo.trim().toLowerCase();
        const passwordLimpio = password.trim();

        if (!correoLimpio || !passwordLimpio) {
            setError("Escribí tu correo y contraseña.");
            return;
        }

        setError("");
        setCargando(true);

        try {
            const supabase = crearClienteSupabase();

            const { error: errorLogin } = await supabase.auth.signInWithPassword({
                email: correoLimpio,
                password: passwordLimpio,
            });

            if (errorLogin) {
                setError("Correo o contraseña incorrectos.");
                return;
            }

            const { perfil, error: errorPerfil } = await obtenerPerfilActual();

            if (errorPerfil || !perfil) {
                await supabase.auth.signOut();
                limpiarSesionLocal();
                setError(
                    errorPerfil ||
                        "Tu usuario no tiene acceso configurado. Contactá al administrador."
                );
                return;
            }

            if (perfil.estado !== "Activo") {
                await supabase.auth.signOut();
                limpiarSesionLocal();
                setError("Este usuario está inactivo. Contactá al administrador.");
                return;
            }

            guardarSesionLocal(perfil);
            router.push(perfil.rol === "SUPER_ADMIN" ? "/super-admin" : "/inicio");
        } catch (errorLoginGeneral) {
            console.error("Error iniciando sesión:", errorLoginGeneral);
            limpiarSesionLocal();
            setError("No se pudo iniciar sesión. Intentá nuevamente en unos segundos.");
        } finally {
            setCargando(false);
        }
    }

    async function solicitarRecuperacion(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const correoLimpio = correoRecuperacion.trim().toLowerCase();
        if (!correoLimpio || !correoLimpio.includes("@")) {
            setError("Ingresá un correo electrónico válido para recuperar tu acceso.");
            return;
        }
        setError("");
        setMensajeRecuperacion("");
        setEnviandoRecuperacion(true);
        try {
            const supabase = crearClienteSupabase();
            const redirectTo = `${window.location.origin}/recuperar-contrasena`;
            const { error: errorReset } = await supabase.auth.resetPasswordForEmail(
                correoLimpio,
                { redirectTo }
            );
            if (errorReset) {
                setError(
                    "No se pudo enviar el enlace de recuperación en este momento. Intentá de nuevo más tarde."
                );
                return;
            }
            setMensajeRecuperacion(
                "Si el correo corresponde a una cuenta activa, recibirás un enlace para restablecer tu contraseña en los próximos minutos."
            );
        } catch {
            setError("No se pudo enviar la solicitud de recuperación.");
        } finally {
            setEnviandoRecuperacion(false);
        }
    }

    if (verificandoSesion) {
        return (
            <main className="flex min-h-[100dvh] items-center justify-center px-4 text-slate-900">
                <div className="glass-panel rounded-3xl p-8 text-center">
                    <Loader2 className="mx-auto h-8 w-8 animate-spin text-teal-600" />
                    <h1 className="mt-4 text-base font-bold text-slate-900">
                        Verificando sesión
                    </h1>
                    <p className="mt-1 text-xs font-medium text-slate-500">
                        Un momento por favor...
                    </p>
                </div>
            </main>
        );
    }

    return (
        <main className="relative flex min-h-[100dvh] items-center justify-center px-4 py-6 sm:px-6 lg:px-8">
            <section className="mx-auto grid w-full max-w-6xl items-stretch gap-6 lg:grid-cols-[1.1fr_0.9fr]">
                {/* Panel informativo en escritorio */}
                <div className="hidden flex-col justify-between overflow-hidden rounded-[32px] bg-gradient-to-br from-[#0C1220] via-slate-900 to-teal-950 p-10 text-white shadow-xl lg:flex">
                    <div>
                        <div className="flex items-center gap-3">
                            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-500 to-cyan-500 shadow-lg shadow-teal-500/20">
                                <Activity className="h-6 w-6" />
                            </div>
                            <div>
                                <h1 className="text-lg font-extrabold tracking-tight">
                                    Sistema Clínico Odontológico
                                </h1>
                                <p className="text-xs text-slate-400">
                                    Gestión integral para clínicas dentales
                                </p>
                            </div>
                        </div>

                        <h2 className="mt-12 text-4xl font-extrabold leading-[1.1] tracking-tight">
                            Tu clínica organizada, ágil y bajo control.
                        </h2>

                        <p className="mt-4 max-w-md text-sm leading-6 text-slate-300">
                            Agenda por sillones, expediente digital con odontograma y periodontograma,
                            laboratorio dental, inventario automático y control financiero en una sola plataforma.
                        </p>

                        <div className="mt-8 grid grid-cols-2 gap-3.5">
                            <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-4">
                                <Calendar className="h-5 w-5 text-teal-300" />
                                <h3 className="mt-3 text-sm font-bold">Agenda y sillones</h3>
                                <p className="mt-1 text-xs leading-5 text-slate-400">
                                    Turnos, bloqueos y confirmación por WhatsApp.
                                </p>
                            </div>

                            <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-4">
                                <Users className="h-5 w-5 text-cyan-300" />
                                <h3 className="mt-3 text-sm font-bold">Expediente digital</h3>
                                <p className="mt-1 text-xs leading-5 text-slate-400">
                                    Odontograma, periodontograma, recetas y firma digital.
                                </p>
                            </div>

                            <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-4">
                                <FlaskConical className="h-5 w-5 text-indigo-300" />
                                <h3 className="mt-3 text-sm font-bold">Laboratorio e insumos</h3>
                                <p className="mt-1 text-xs leading-5 text-slate-400">
                                    Órdenes de prótesis y descuento automático de stock.
                                </p>
                            </div>

                            <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-4">
                                <CreditCard className="h-5 w-5 text-emerald-300" />
                                <h3 className="mt-3 text-sm font-bold">Caja y finanzas</h3>
                                <p className="mt-1 text-xs leading-5 text-slate-400">
                                    Recibos térmicos, créditos, comisiones y reportes.
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="mt-8 flex items-center gap-2 text-xs font-medium text-slate-400">
                        <ShieldCheck className="h-4 w-4 text-teal-400" />
                        <span>Acceso privado por clínica con roles y auditoría de movimientos.</span>
                    </div>
                </div>

                {/* Tarjeta de acceso limpia y sin scroll innecesario */}
                <div className="mx-auto flex w-full max-w-md flex-col justify-center lg:max-w-none">
                    <div className="glass-panel rounded-[28px] p-6 sm:p-8">
                        <div className="flex items-center gap-3">
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-600 to-cyan-600 text-white shadow-md shadow-teal-600/20">
                                <Stethoscope className="h-6 w-6" />
                            </div>
                            <div>
                                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-teal-700 lg:hidden">
                                    Sistema Clínico Odontológico
                                </p>
                                <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">
                                    Iniciar sesión
                                </h2>
                            </div>
                        </div>

                        <p className="mt-2 text-sm text-slate-500">
                            Ingresá con el correo y contraseña asignados por tu clínica.
                        </p>

                        <form onSubmit={iniciarSesion} className="mt-6 space-y-4">
                            <div>
                                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                                    Correo electrónico
                                </label>
                                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 focus-within:border-teal-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-teal-100">
                                    <Mail className="h-4 w-4 shrink-0 text-slate-400" />
                                    <input
                                        value={correo}
                                        onChange={(event) => setCorreo(event.target.value)}
                                        type="email"
                                        placeholder="correo@clinica.com"
                                        autoComplete="email"
                                        className="w-full bg-transparent text-sm font-medium text-slate-800 outline-none"
                                    />
                                </div>
                            </div>

                            <div>
                                <div className="mb-1.5 flex items-center justify-between">
                                    <label className="text-xs font-bold text-slate-700">
                                        Contraseña
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setModoRecuperacion((v) => !v);
                                            setCorreoRecuperacion(correo);
                                            setError("");
                                            setMensajeRecuperacion("");
                                        }}
                                        className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
                                    >
                                        <KeyRound className="h-3.5 w-3.5" />
                                        {modoRecuperacion ? "Volver" : "¿Olvidaste tu contraseña?"}
                                    </button>
                                </div>

                                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 focus-within:border-teal-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-teal-100">
                                    <Lock className="h-4 w-4 shrink-0 text-slate-400" />
                                    <input
                                        value={password}
                                        onChange={(event) => setPassword(event.target.value)}
                                        type={mostrarPassword ? "text" : "password"}
                                        placeholder="Tu contraseña"
                                        autoComplete="current-password"
                                        className="w-full bg-transparent text-sm font-medium text-slate-800 outline-none"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setMostrarPassword((actual) => !actual)}
                                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                        aria-label={mostrarPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                                    >
                                        {mostrarPassword ? (
                                            <EyeOff className="h-4 w-4" />
                                        ) : (
                                            <Eye className="h-4 w-4" />
                                        )}
                                    </button>
                                </div>
                            </div>

                            {error && (
                                <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3">
                                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                                    <p className="text-xs font-semibold leading-5 text-rose-700">
                                        {error}
                                    </p>
                                </div>
                            )}

                            <button
                                type="submit"
                                disabled={cargando}
                                className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-5 py-3.5 text-sm font-bold text-white shadow-md shadow-teal-600/20 hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-70"
                            >
                                {cargando ? "Verificando acceso..." : "Entrar al sistema"}
                                {cargando ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                    <ArrowRight className="h-4 w-4" />
                                )}
                            </button>
                        </form>

                        {modoRecuperacion && (
                            <form
                                onSubmit={solicitarRecuperacion}
                                className="mt-5 space-y-3 rounded-2xl border border-teal-200 bg-teal-50/60 p-4"
                            >
                                <p className="text-xs font-bold text-teal-900">
                                    Recuperar acceso por correo
                                </p>
                                <p className="text-xs leading-5 text-slate-600">
                                    Te enviaremos un enlace seguro para crear una nueva contraseña.
                                </p>
                                <div className="flex flex-col gap-2 sm:flex-row">
                                    <input
                                        value={correoRecuperacion}
                                        onChange={(e) => setCorreoRecuperacion(e.target.value)}
                                        type="email"
                                        placeholder="tu-correo@clinica.com"
                                        required
                                        className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-800 outline-none focus:border-teal-500"
                                    />
                                    <button
                                        type="submit"
                                        disabled={enviandoRecuperacion}
                                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
                                    >
                                        {enviandoRecuperacion && (
                                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        )}
                                        Enviar enlace
                                    </button>
                                </div>
                                {mensajeRecuperacion && (
                                    <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                                        {mensajeRecuperacion}
                                    </p>
                                )}
                            </form>
                        )}

                        <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-[11px] font-medium text-slate-400">
                            <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
                            Acceso cifrado exclusivo para personal autorizado
                        </p>
                    </div>
                </div>
            </section>
        </main>
    );
}
