"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { crearClienteSupabase } from "@/lib/supabase/client";
import { guardarSesionLocal, limpiarSesionLocal, type PerfilUsuarioSupabase } from "@/lib/supabase/perfil";
import { verificarLicenciaClinica } from "@/lib/supabase/licencia";
import { puedeAccederRuta } from "@/lib/permisos";

const ContextoPerfil = createContext<PerfilUsuarioSupabase | null>(null);
export function usePerfilSistema() {
    const perfil = useContext(ContextoPerfil);
    if (!perfil) throw new Error("Se necesita un perfil verificado para abrir este módulo.");
    return perfil;
}

const RUTAS_PUBLICAS = new Set(["/", "/login", "/suspendido", "/recuperar-contrasena"]);
function esRutaPublica(ruta: string) {
    return RUTAS_PUBLICAS.has(ruta) || ruta.startsWith("/confirmar-cita/");
}

export default function AccesoSistema({ children }: { children: ReactNode }) {
    const ruta = usePathname();
    const router = useRouter();
    const publica = esRutaPublica(ruta);
    const [acceso, setAcceso] = useState<{
        perfil: PerfilUsuarioSupabase | null;
        error: string;
        verificado: boolean;
    }>({ perfil: null, error: "", verificado: false });
    const perfilActivoRef = useRef<PerfilUsuarioSupabase | null>(null);

    useEffect(() => {
        if (publica) return;
        let vigente = true;
        let revision = 0;

        async function verificar(silencioso = false) {
            const actual = ++revision;
            if (!silencioso && !perfilActivoRef.current) {
                setAcceso({ perfil: null, error: "", verificado: false });
            }

            try {
                const licencia = await verificarLicenciaClinica();
                if (!vigente || actual !== revision) return;

                if (!licencia.perfil || licencia.perfil.estado !== "Activo") {
                    perfilActivoRef.current = null;
                    limpiarSesionLocal();
                    setAcceso({ perfil: null, error: licencia.mensaje, verificado: true });
                    return;
                }

                if (!licencia.permitido) {
                    perfilActivoRef.current = null;
                    setAcceso({ perfil: null, error: licencia.mensaje, verificado: true });
                    router.replace("/suspendido");
                    return;
                }

                perfilActivoRef.current = licencia.perfil;
                guardarSesionLocal(licencia.perfil);
                setAcceso({ perfil: licencia.perfil, error: "", verificado: true });
            } catch {
                if (!vigente || actual !== revision) return;
                // Si ya hay un perfil verificado y fue un fallo transitorio de red en segundo plano,
                // conservamos la pantalla montada para no destruir formularios en progreso.
                if (!silencioso || !perfilActivoRef.current) {
                    perfilActivoRef.current = null;
                    setAcceso({
                        perfil: null,
                        error: "No se pudo verificar el acceso en este momento.",
                        verificado: true,
                    });
                }
            }
        }

        void verificar(Boolean(perfilActivoRef.current));

        const { data } = crearClienteSupabase().auth.onAuthStateChange((evento) => {
            if (evento === "SIGNED_OUT") {
                revision++;
                perfilActivoRef.current = null;
                limpiarSesionLocal();
                setAcceso({ perfil: null, error: "", verificado: false });
                router.replace("/login");
                return;
            }
            if (evento === "SIGNED_IN" || evento === "TOKEN_REFRESHED" || evento === "USER_UPDATED") {
                // Revalidar en segundo plano sin desmontar el módulo activo ni perder datos de formularios.
                queueMicrotask(() => {
                    if (vigente) void verificar(true);
                });
            }
        });

        const alVolver = () => {
            if (document.visibilityState === "visible") {
                void verificar(true);
            }
        };
        document.addEventListener("visibilitychange", alVolver);

        return () => {
            vigente = false;
            data.subscription.unsubscribe();
            document.removeEventListener("visibilitychange", alVolver);
        };
    }, [publica, ruta, router]);

    if (publica) return children;
    if (!acceso.verificado && !acceso.perfil) {
        return (
            <main className="grid min-h-screen place-items-center bg-slate-50">
                <p className="text-sm font-semibold text-slate-500">Verificando acceso…</p>
            </main>
        );
    }
    if (!acceso.perfil) {
        return (
            <main className="grid min-h-screen place-items-center bg-slate-50 px-4">
                <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
                    <h1 className="text-lg font-bold text-slate-900">No se pudo verificar el acceso</h1>
                    <p className="my-4 text-sm text-slate-600">{acceso.error}</p>
                    <Link
                        href="/login"
                        className="inline-flex rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-700"
                    >
                        Volver a iniciar sesión
                    </Link>
                </div>
            </main>
        );
    }
    if (!puedeAccederRuta(acceso.perfil.rol, ruta)) {
        return (
            <main className="grid min-h-screen place-items-center bg-slate-50 px-4">
                <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
                    <h1 className="text-lg font-bold text-slate-900">Acceso no permitido</h1>
                    <p className="my-4 text-sm text-slate-600">Tu perfil no tiene acceso a este módulo.</p>
                    <Link
                        href={acceso.perfil.rol === "SUPER_ADMIN" ? "/super-admin" : "/inicio"}
                        className="inline-flex rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
                    >
                        Volver al inicio
                    </Link>
                </div>
            </main>
        );
    }
    return <ContextoPerfil.Provider value={acceso.perfil}>{children}</ContextoPerfil.Provider>;
}
