"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
    AlertTriangle,
    ArrowLeft,
    CheckCircle2,
    Eye,
    EyeOff,
    KeyRound,
    Loader2,
    Lock,
    Stethoscope,
} from "lucide-react";
import { crearClienteSupabase } from "@/lib/supabase/client";

export default function RecuperarContrasenaPage() {
    const router = useRouter();
    const [verificando, setVerificando] = useState(true);
    const [sesionLista, setSesionLista] = useState(false);
    const [password, setPassword] = useState("");
    const [confirmacion, setConfirmacion] = useState("");
    const [mostrarPassword, setMostrarPassword] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState("");
    const [completado, setCompletado] = useState(false);

    useEffect(() => {
        let activo = true;
        const supabase = crearClienteSupabase();

        async function verificarEnlace() {
            try {
                const params = new URLSearchParams(window.location.search);
                const code = params.get("code");
                if (code) {
                    const { error: errorCode } = await supabase.auth.exchangeCodeForSession(code);
                    if (errorCode) {
                        if (activo) {
                            setError("El enlace de recuperación expiró o ya fue utilizado. Solicitá uno nuevo.");
                            setVerificando(false);
                        }
                        return;
                    }
                }

                const { data } = await supabase.auth.getSession();
                if (!activo) return;
                if (data.session) {
                    setSesionLista(true);
                }
            } catch {
                if (activo) {
                    setError("No se pudo validar el enlace de recuperación.");
                }
            } finally {
                if (activo) setVerificando(false);
            }
        }

        const { data: listener } = supabase.auth.onAuthStateChange((evento, session) => {
            if (!activo) return;
            if (evento === "PASSWORD_RECOVERY" || (evento === "SIGNED_IN" && session)) {
                setSesionLista(true);
                setVerificando(false);
                setError("");
            }
        });

        void verificarEnlace();

        return () => {
            activo = false;
            listener.subscription.unsubscribe();
        };
    }, []);

    async function guardarNuevaContrasena(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setError("");

        const nueva = password.trim();
        const repetir = confirmacion.trim();

        if (nueva.length < 8) {
            setError("La nueva contraseña debe tener al menos 8 caracteres.");
            return;
        }
        if (nueva !== repetir) {
            setError("Las contraseñas no coinciden.");
            return;
        }

        setGuardando(true);
        try {
            const supabase = crearClienteSupabase();
            const { error: errorUpdate } = await supabase.auth.updateUser({
                password: nueva,
            });
            if (errorUpdate) {
                setError(errorUpdate.message || "No se pudo actualizar la contraseña.");
                return;
            }
            await supabase.auth.signOut();
            setCompletado(true);
            window.setTimeout(() => router.replace("/login"), 2200);
        } catch {
            setError("Ocurrió un error al actualizar la contraseña. Intentá de nuevo.");
        } finally {
            setGuardando(false);
        }
    }

    return (
        <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#F4F7FA] px-4 py-8">
            <div className="pointer-events-none absolute left-[-120px] top-[-120px] h-[360px] w-[360px] rounded-full bg-teal-400/20 blur-3xl" />
            <div className="pointer-events-none absolute bottom-[-140px] right-[-100px] h-[420px] w-[420px] rounded-full bg-cyan-400/20 blur-3xl" />

            <div className="relative w-full max-w-md rounded-[32px] border border-white bg-white p-7 shadow-[0_24px_80px_rgba(15,23,42,0.10)] md:p-8">
                <div className="flex h-14 w-14 items-center justify-center rounded-3xl bg-gradient-to-br from-teal-600 to-cyan-600 text-white shadow-lg shadow-teal-500/25">
                    {completado ? <CheckCircle2 className="h-7 w-7" /> : <KeyRound className="h-7 w-7" />}
                </div>

                <h1 className="mt-5 text-2xl font-black tracking-tight text-slate-900">
                    {completado ? "Contraseña actualizada" : "Restablecer contraseña"}
                </h1>

                {verificando ? (
                    <div className="mt-6 flex items-center gap-3 rounded-2xl bg-slate-50 p-4 text-sm font-semibold text-slate-600">
                        <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
                        Validando enlace de recuperación...
                    </div>
                ) : completado ? (
                    <div className="mt-4 space-y-4">
                        <p className="text-sm leading-6 text-slate-600">
                            Tu contraseña se actualizó correctamente. Te redirigiremos al inicio de sesión...
                        </p>
                        <Link
                            href="/login"
                            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-teal-600 to-cyan-600 px-5 py-3.5 text-sm font-black text-white"
                        >
                            Ir a iniciar sesión
                        </Link>
                    </div>
                ) : !sesionLista ? (
                    <div className="mt-4 space-y-4">
                        <div className="rounded-2xl border border-amber-100 bg-amber-50 p-4 text-sm font-semibold text-amber-800">
                            {error ||
                                "Abrí el enlace que recibiste en tu correo para establecer una nueva contraseña, o solicitá uno nuevo desde el inicio de sesión."}
                        </div>
                        <Link
                            href="/login"
                            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-5 py-3.5 text-sm font-bold text-white hover:bg-slate-800"
                        >
                            <ArrowLeft className="h-4 w-4" />
                            Volver a iniciar sesión
                        </Link>
                    </div>
                ) : (
                    <form onSubmit={guardarNuevaContrasena} className="mt-6 space-y-4">
                        <p className="text-sm leading-6 text-slate-500">
                            Elegí una contraseña segura de al menos 8 caracteres para tu cuenta.
                        </p>

                        <div>
                            <label className="mb-1.5 block text-sm font-bold text-slate-700">
                                Nueva contraseña
                            </label>
                            <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-teal-400 focus-within:bg-white">
                                <Lock className="h-4 w-4 shrink-0 text-slate-400" />
                                <input
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    type={mostrarPassword ? "text" : "password"}
                                    placeholder="Mínimo 8 caracteres"
                                    autoComplete="new-password"
                                    required
                                    minLength={8}
                                    className="w-full bg-transparent text-sm font-semibold text-slate-800 outline-none"
                                />
                                <button
                                    type="button"
                                    onClick={() => setMostrarPassword((v) => !v)}
                                    className="text-slate-400 hover:text-slate-700"
                                >
                                    {mostrarPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                        </div>

                        <div>
                            <label className="mb-1.5 block text-sm font-bold text-slate-700">
                                Confirmar contraseña
                            </label>
                            <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 focus-within:border-teal-400 focus-within:bg-white">
                                <Stethoscope className="h-4 w-4 shrink-0 text-slate-400" />
                                <input
                                    value={confirmacion}
                                    onChange={(e) => setConfirmacion(e.target.value)}
                                    type={mostrarPassword ? "text" : "password"}
                                    placeholder="Repetí tu nueva contraseña"
                                    autoComplete="new-password"
                                    required
                                    minLength={8}
                                    className="w-full bg-transparent text-sm font-semibold text-slate-800 outline-none"
                                />
                            </div>
                        </div>

                        {error && (
                            <div className="flex items-start gap-2.5 rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-xs font-bold text-red-700">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        <button
                            type="submit"
                            disabled={guardando}
                            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-teal-600 to-cyan-600 px-5 py-3.5 text-sm font-black text-white shadow-lg shadow-teal-500/25 hover:opacity-95 disabled:opacity-60"
                        >
                            {guardando && <Loader2 className="h-4 w-4 animate-spin" />}
                            {guardando ? "Guardando..." : "Guardar nueva contraseña"}
                        </button>

                        <Link
                            href="/login"
                            className="flex items-center justify-center gap-1.5 pt-2 text-xs font-bold text-slate-500 hover:text-slate-800"
                        >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Volver a iniciar sesión
                        </Link>
                    </form>
                )}
            </div>
        </main>
    );
}
