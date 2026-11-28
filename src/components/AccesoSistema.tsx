"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { crearClienteSupabase } from "@/lib/supabase/client";
import { guardarSesionLocal, type PerfilUsuarioSupabase } from "@/lib/supabase/perfil";
import { verificarLicenciaClinica } from "@/lib/supabase/licencia";
import { puedeAccederRuta } from "@/lib/permisos";

const ContextoPerfil = createContext<PerfilUsuarioSupabase | null>(null);
export function usePerfilSistema() {
    const perfil = useContext(ContextoPerfil);
    if (!perfil) throw new Error("Se necesita un perfil verificado para abrir este módulo.");
    return perfil;
}

export default function AccesoSistema({ children }: { children: ReactNode }) {
    const ruta = usePathname();
    const router = useRouter();
    const publica = ["/", "/login", "/suspendido"].includes(ruta);
    const [acceso, setAcceso] = useState<{ ruta: string; perfil: PerfilUsuarioSupabase | null; error: string } | null>(null);
    useEffect(() => {
        if (publica) return;
        let vigente = true;
        let revision = 0;
        async function verificar() {
            const actual = ++revision;
            const licencia = await verificarLicenciaClinica();
            if (!vigente || actual !== revision) return;
            if (!licencia.perfil || licencia.perfil.estado !== "Activo") {
                setAcceso({ ruta, perfil: null, error: licencia.mensaje });
                return;
            }
            if (!licencia.permitido) { router.replace("/suspendido"); return; }
            guardarSesionLocal(licencia.perfil);
            setAcceso({ ruta, perfil: licencia.perfil, error: "" });
        }
        void verificar();
        const { data } = crearClienteSupabase().auth.onAuthStateChange((evento) => {
            if (evento === "SIGNED_OUT") { revision++; setAcceso(null); router.replace("/login"); }
            if (evento === "SIGNED_IN" || evento === "TOKEN_REFRESHED" || evento === "USER_UPDATED") {
                setAcceso(null);
                // Consultar fuera del callback de Auth evita retener su bloqueo interno.
                queueMicrotask(() => { if (vigente) void verificar(); });
            }
        });
        const alVolver = () => { if (document.visibilityState === "visible") { setAcceso(null); void verificar(); } };
        document.addEventListener("visibilitychange", alVolver);
        return () => { vigente = false; data.subscription.unsubscribe(); document.removeEventListener("visibilitychange", alVolver); };
    }, [publica, ruta, router]);

    if (publica) return children;
    if (!acceso || acceso.ruta !== ruta) return <main className="grid min-h-screen place-items-center bg-slate-50"><p>Verificando acceso…</p></main>;
    if (!acceso.perfil) return <main className="grid min-h-screen place-items-center bg-slate-50"><div className="rounded-2xl bg-white p-8"><h1 className="font-bold">No se pudo verificar el acceso</h1><p className="my-4">{acceso.error}</p><Link href="/login">Volver a iniciar sesión</Link></div></main>;
    if (!puedeAccederRuta(acceso.perfil.rol, ruta)) return <main className="grid min-h-screen place-items-center bg-slate-50"><div className="rounded-2xl bg-white p-8"><h1 className="font-bold">Acceso no permitido</h1><p className="my-4">Tu perfil no tiene acceso a este módulo.</p><Link href={acceso.perfil.rol === "SUPER_ADMIN" ? "/super-admin" : "/inicio"}>Volver al inicio</Link></div></main>;
    return <ContextoPerfil.Provider value={acceso.perfil}>{children}</ContextoPerfil.Provider>;
}
