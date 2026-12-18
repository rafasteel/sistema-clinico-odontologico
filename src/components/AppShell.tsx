"use client";

import { usePerfilSistema } from "@/components/AccesoSistema";
import { puedeAccederRuta } from "@/lib/permisos";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import {
    Activity,
    AlertTriangle,
    BarChart3,
    Bell,
    Calendar,
    ChevronLeft,
    ChevronRight,
    CreditCard,
    Database,
    FileSearch,
    FileText,
    FlaskConical,
    HandCoins,
    Home,
    KeyRound,
    LayoutDashboard,
    Loader2,
    LogOut,
    Menu,
    Package,
    Plus,
    ReceiptText,
    Search,
    Settings,
    Shield,
    Stethoscope,
    Truck,
    Upload,
    Users,
    Wallet,
    X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
    ConfiguracionClinica,
    CONFIGURACION_EVENTO_ACTUALIZADA,
    CONFIGURACION_PREDETERMINADA,
    guardarConfiguracionClinica,
    obtenerConfiguracionClinica,
} from "@/lib/configuracionClinica";
import { obtenerConfiguracionClinicaSupabase } from "@/lib/supabase/configuracionClinica";
import {
    cargarNotificacionesOperativasSupabase,
    NOTIFICACIONES_EVENTO_ACTUALIZADAS,
} from "@/lib/supabase/notificaciones";
import { fechaActualLegibleClinica } from "@/lib/fechas";
import { crearClienteSupabase } from "@/lib/supabase/client";
import {
    verificarLicenciaClinica,
    type LicenciaClinica,
} from "@/lib/supabase/licencia";

type RolUsuario = "SUPER_ADMIN" | "ADMIN" | "DOCTOR" | "RECEPCION" | "CAJA";

type UsuarioSistema = {
    usuario: string;
    nombre: string;
    rol: RolUsuario;
};

type AppShellProps = {
    titulo: string;
    descripcion: string;
    moduloActivo: string;
    children: ReactNode;
};

type ModuloSistema = {
    nombre: string;
    href: string;
    icono: LucideIcon;
    grupo: string;
};

const modulos: ModuloSistema[] = [
    { nombre: "Inicio", href: "/inicio", icono: Home, grupo: "Principal" },
    { nombre: "Calendario", href: "/calendario", icono: Calendar, grupo: "Principal" },
    { nombre: "Notificaciones", href: "/notificaciones", icono: Bell, grupo: "Principal" },
    { nombre: "Dashboard", href: "/dashboard", icono: LayoutDashboard, grupo: "Principal" },
    { nombre: "Agenda Médica", href: "/agenda", icono: Calendar, grupo: "Clínica" },
    { nombre: "Pacientes", href: "/pacientes", icono: Users, grupo: "Clínica" },
    { nombre: "Presupuestos", href: "/presupuestos", icono: FileText, grupo: "Clínica" },
    { nombre: "Doctores y Servicios", href: "/doctores-servicios", icono: Stethoscope, grupo: "Clínica" },
    { nombre: "Laboratorio Dental", href: "/laboratorio", icono: FlaskConical, grupo: "Clínica" },
    { nombre: "Caja y Venta", href: "/caja", icono: CreditCard, grupo: "Finanzas" },
    { nombre: "Cuentas por Cobrar", href: "/cuentas-cobrar", icono: HandCoins, grupo: "Finanzas" },
    { nombre: "Reporte de Créditos", href: "/reporte-creditos", icono: FileText, grupo: "Finanzas" },
    { nombre: "Cierre de Caja", href: "/cierre-caja", icono: ReceiptText, grupo: "Finanzas" },
    { nombre: "Control de Gastos", href: "/gastos", icono: Wallet, grupo: "Finanzas" },
    { nombre: "Reportes Financieros", href: "/reportes", icono: BarChart3, grupo: "Finanzas" },
    { nombre: "Almacén e Inventario", href: "/inventario", icono: Package, grupo: "Operaciones" },
    { nombre: "Proveedores", href: "/proveedores", icono: Truck, grupo: "Operaciones" },
    { nombre: "Exportaciones", href: "/exportaciones", icono: Upload, grupo: "Administración" },
    { nombre: "Respaldo", href: "/respaldo", icono: Shield, grupo: "Administración" },
    { nombre: "Administración", href: "/administracion", icono: Settings, grupo: "Administración" },
    { nombre: "Auditoría", href: "/auditoria", icono: FileSearch, grupo: "Administración" },
    { nombre: "Configuración General", href: "/configuracion", icono: Database, grupo: "Administración" },
];

const moduloBusquedaGlobal: ModuloSistema = {
    nombre: "Búsqueda Global",
    href: "/busqueda",
    icono: Search,
    grupo: "Principal",
};

function iniciales(nombre: string) {
    const partes = nombre.trim().split(" ").filter(Boolean);
    if (partes.length === 0) return "US";
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
    return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
}

function etiquetaRol(rol: RolUsuario) {
    if (rol === "ADMIN") return "Administrador";
    if (rol === "DOCTOR") return "Odontólogo";
    if (rol === "RECEPCION") return "Recepción";
    if (rol === "CAJA") return "Caja";
    return "Super Admin";
}

function fechaActual() {
    return fechaActualLegibleClinica();
}

const USUARIO_SESION_KEY = "usuario_sistema_clinico";
const MENU_COLAPSADO_KEY = "menu_colapsado_sistema_clinico";

function obtenerAvisoLicencia(licencia: LicenciaClinica | null) {
    if (!licencia) return null;

    if (licencia.estadoAcceso === "Vencido") {
        return {
            titulo: "Suscripción vencida",
            descripcion:
                licencia.mensaje ||
                "La suscripción está vencida, pero todavía contás con período de gracia activo.",
            clases: "border-amber-200 bg-amber-50 text-amber-900",
            icono: "text-amber-600",
        };
    }

    if (licencia.estadoAcceso === "Restringido") {
        return {
            titulo: "Cuenta con aviso administrativo",
            descripcion:
                licencia.mensaje ||
                "Regularizá el pago de la suscripción para mantener el acceso sin interrupciones.",
            clases: "border-orange-200 bg-orange-50 text-orange-900",
            icono: "text-orange-600",
        };
    }

    return null;
}

export default function AppShell({
    titulo,
    descripcion,
    moduloActivo,
    children,
}: AppShellProps) {
    const perfilVerificado = usePerfilSistema();
    const router = useRouter();
    const pathname = usePathname();

    const [usuario, setUsuario] = useState<UsuarioSistema | null>(() => perfilVerificado);
    const [configuracion, setConfiguracion] = useState<ConfiguracionClinica>(() => {
        if (typeof window === "undefined") return CONFIGURACION_PREDETERMINADA;
        return obtenerConfiguracionClinica();
    });
    const [cargando, setCargando] = useState(() => {
        if (typeof window === "undefined") return true;
        return !perfilVerificado;
    });
    const [menuMovil, setMenuMovil] = useState(false);
    const [menuColapsado, setMenuColapsado] = useState(() => {
        if (typeof window === "undefined") return false;
        return localStorage.getItem(MENU_COLAPSADO_KEY) === "true";
    });
    const [notificacionesPendientes, setNotificacionesPendientes] = useState(0);
    const [busquedaGlobal, setBusquedaGlobal] = useState("");
    const [licenciaClinica, setLicenciaClinica] = useState<LicenciaClinica | null>(null);
    const [modalPasswordAbierto, setModalPasswordAbierto] = useState(false);
    const [nuevaPassword, setNuevaPassword] = useState("");
    const [confirmarPassword, setConfirmarPassword] = useState("");
    const [cambiandoPassword, setCambiandoPassword] = useState(false);
    const [errorPassword, setErrorPassword] = useState("");
    const [exitoPassword, setExitoPassword] = useState("");

    useEffect(() => {
        if (typeof window === "undefined") return;

        function actualizarConfiguracionDesdeCache() {
            setConfiguracion(obtenerConfiguracionClinica());
        }

        window.addEventListener(CONFIGURACION_EVENTO_ACTUALIZADA, actualizarConfiguracionDesdeCache);
        window.addEventListener("storage", actualizarConfiguracionDesdeCache);

        return () => {
            window.removeEventListener(CONFIGURACION_EVENTO_ACTUALIZADA, actualizarConfiguracionDesdeCache);
            window.removeEventListener("storage", actualizarConfiguracionDesdeCache);
        };
    }, []);

    useEffect(() => {
        let componenteActivo = true;

        async function cargarSistema() {
            const usuarioActual = perfilVerificado;

            if (!usuarioActual) {
                localStorage.removeItem(USUARIO_SESION_KEY);
                setUsuario(null);
                setCargando(false);
                router.replace("/login");
                return;
            }

            if (usuarioActual.rol === "SUPER_ADMIN") {
                setUsuario(usuarioActual);
                setCargando(false);
                router.replace("/super-admin");
                return;
            }

            setUsuario(usuarioActual);
            setMenuColapsado(localStorage.getItem(MENU_COLAPSADO_KEY) === "true");
            setCargando(false);

            try {
                const licencia = await verificarLicenciaClinica();
                if (!componenteActivo) return;

                if (licencia.estadoAcceso === "SinPerfil" || licencia.estadoAcceso === "Error") {
                    localStorage.removeItem(USUARIO_SESION_KEY);
                    setCargando(false);
                    router.replace("/login");
                    return;
                }

                if (!licencia.permitido) {
                    setUsuario(usuarioActual);
                    setLicenciaClinica(licencia);
                    setCargando(false);
                    router.replace("/suspendido");
                    return;
                }

                setUsuario(usuarioActual);
                setLicenciaClinica(licencia);

                let configuracionActual = obtenerConfiguracionClinica();
                try {
                    configuracionActual = await obtenerConfiguracionClinicaSupabase();
                } catch {
                    // Respaldo local silencioso si la consulta falla temporalmente.
                }

                if (!componenteActivo) return;

                const configuracionFinal = {
                    ...configuracionActual,
                    nombreClinica:
                        configuracionActual.nombreClinica ||
                        licencia.clinica?.nombre ||
                        configuracionActual.nombreClinica,
                };

                guardarConfiguracionClinica(configuracionFinal);
                setConfiguracion(configuracionFinal);

                try {
                    const { notificaciones, revisadas } =
                        await cargarNotificacionesOperativasSupabase(usuarioActual.rol);
                    if (!componenteActivo) return;
                    const pendientes = notificaciones.filter((item) => !revisadas.includes(item.id));
                    setNotificacionesPendientes(pendientes.length);
                } catch {
                    if (componenteActivo) setNotificacionesPendientes(0);
                }

                setCargando(false);
            } catch {
                localStorage.removeItem(USUARIO_SESION_KEY);
                setCargando(false);
                router.replace("/login");
            }
        }

        cargarSistema();
        return () => {
            componenteActivo = false;
        };
    }, [router, perfilVerificado]);

    useEffect(() => {
        if (typeof window === "undefined" || !perfilVerificado || perfilVerificado.rol === "SUPER_ADMIN") {
            return;
        }
        let activo = true;
        async function refrescarBadge() {
            try {
                const { notificaciones, revisadas } =
                    await cargarNotificacionesOperativasSupabase(perfilVerificado.rol);
                if (!activo) return;
                setNotificacionesPendientes(
                    notificaciones.filter((item) => !revisadas.includes(item.id)).length
                );
            } catch {
                // Conservar el conteo previo si falla una actualización silenciosa.
            }
        }
        const alActualizar = () => {
            void refrescarBadge();
        };
        window.addEventListener(NOTIFICACIONES_EVENTO_ACTUALIZADAS, alActualizar);
        return () => {
            activo = false;
            window.removeEventListener(NOTIFICACIONES_EVENTO_ACTUALIZADAS, alActualizar);
        };
    }, [perfilVerificado]);

    const modulosPermitidos = useMemo(() => {
        if (!usuario) return [];
        return modulos.filter((modulo) => puedeAccederRuta(usuario.rol, modulo.href));
    }, [usuario]);

    const grupos = useMemo(() => {
        const resultado: Record<string, ModuloSistema[]> = {};
        modulosPermitidos.forEach((modulo) => {
            if (!resultado[modulo.grupo]) resultado[modulo.grupo] = [];
            resultado[modulo.grupo].push(modulo);
        });
        return resultado;
    }, [modulosPermitidos]);

    const moduloActual = useMemo(() => {
        if (moduloActivo === "Búsqueda Global" || pathname.startsWith("/busqueda")) {
            return moduloBusquedaGlobal;
        }
        const porNombre = modulos.find((modulo) => modulo.nombre === moduloActivo);
        if (porNombre) return porNombre;
        const porRuta = [...modulos]
            .sort((a, b) => b.href.length - a.href.length)
            .find((modulo) => pathname === modulo.href || pathname.startsWith(`${modulo.href}/`));
        return porRuta || modulos[0];
    }, [moduloActivo, pathname]);

    const IconoModulo = moduloActual.icono;
    const avisoLicencia = obtenerAvisoLicencia(licenciaClinica);

    const barraMovil = useMemo(() => {
        const candidatos = [
            { href: "/inicio", icono: Home, texto: "Inicio" },
            { href: "/agenda", icono: Calendar, texto: "Agenda" },
            { href: "/pacientes", icono: Users, texto: "Pacientes" },
            { href: "/caja", icono: CreditCard, texto: "Caja" },
            { href: "/notificaciones", icono: Bell, texto: "Alertas" },
        ];
        const visibles = candidatos.filter((item) =>
            modulosPermitidos.some((modulo) => modulo.href === item.href)
        );
        return visibles.slice(0, 5);
    }, [modulosPermitidos]);

    function abrirModalPassword() {
        setNuevaPassword("");
        setConfirmarPassword("");
        setErrorPassword("");
        setExitoPassword("");
        setModalPasswordAbierto(true);
    }

    async function guardarCambioPassword(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setErrorPassword("");
        setExitoPassword("");

        const clave = nuevaPassword.trim();
        const copia = confirmarPassword.trim();
        if (clave.length < 8) {
            setErrorPassword("La nueva contraseña debe tener al menos 8 caracteres.");
            return;
        }
        if (clave !== copia) {
            setErrorPassword("Las contraseñas no coinciden.");
            return;
        }

        setCambiandoPassword(true);
        try {
            const supabase = crearClienteSupabase();
            const { error: errorUpdate } = await supabase.auth.updateUser({ password: clave });
            if (errorUpdate) {
                setErrorPassword(errorUpdate.message || "No se pudo cambiar la contraseña.");
                return;
            }
            setExitoPassword("Tu contraseña se actualizó correctamente.");
            setNuevaPassword("");
            setConfirmarPassword("");
            window.setTimeout(() => setModalPasswordAbierto(false), 1400);
        } catch {
            setErrorPassword("Ocurrió un error al actualizar la contraseña.");
        } finally {
            setCambiandoPassword(false);
        }
    }

    async function cerrarSesion() {
        try {
            const supabase = crearClienteSupabase();
            await supabase.auth.signOut();
        } catch {
            // Limpiamos sesión local incluso si falla la petición.
        }
        localStorage.removeItem(USUARIO_SESION_KEY);
        router.replace("/login");
    }

    function alternarMenuColapsado() {
        setMenuColapsado((valorActual) => {
            const nuevoValor = !valorActual;
            localStorage.setItem(MENU_COLAPSADO_KEY, String(nuevoValor));
            return nuevoValor;
        });
    }

    function buscar(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const texto = busquedaGlobal.trim();
        if (!texto) {
            router.push("/busqueda");
            return;
        }
        router.push(`/busqueda?q=${encodeURIComponent(texto)}`);
    }

    if (cargando) {
        return (
            <main className="flex min-h-[100dvh] items-center justify-center px-4">
                <div className="glass-panel rounded-3xl p-8 text-center">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-600 to-cyan-600 text-white shadow-sm">
                        <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                    <p className="mt-4 text-sm font-semibold text-slate-600">
                        Preparando tu espacio de trabajo...
                    </p>
                </div>
            </main>
        );
    }

    if (!usuario) return null;

    const contenidoNavegacion = (colapsado: boolean, alNavegar?: () => void) => (
        <nav className={`flex-1 overflow-y-auto ${colapsado ? "space-y-2 p-2.5" : "space-y-5 px-3 py-4"}`}>
            {Object.entries(grupos).map(([grupo, items]) => (
                <div key={grupo}>
                    {!colapsado && (
                        <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400/70">
                            {grupo}
                        </p>
                    )}

                    <div className={colapsado ? "space-y-1.5" : "space-y-0.5"}>
                        {items.map((modulo) => {
                            const Icono = modulo.icono;
                            const activo =
                                modulo.nombre === moduloActivo ||
                                pathname === modulo.href ||
                                pathname.startsWith(`${modulo.href}/`);
                            const esNotificaciones = modulo.href === "/notificaciones";

                            return (
                                <Link
                                    key={modulo.href}
                                    href={modulo.href}
                                    onClick={alNavegar}
                                    title={modulo.nombre}
                                    className={`group relative flex w-full items-center rounded-xl text-left transition-all ${
                                        colapsado ? "justify-center px-2.5 py-2.5" : "gap-3 px-3 py-2.5"
                                    } ${
                                        activo
                                            ? "bg-teal-500/15 text-teal-200 font-semibold shadow-[inset_0_0_0_1px_rgba(45,212,191,0.22)]"
                                            : "text-slate-400 hover:bg-white/[0.06] hover:text-slate-100"
                                    }`}
                                >
                                    <Icono className={`h-[17px] w-[17px] shrink-0 ${activo ? "text-teal-300" : ""}`} />

                                    {!colapsado && (
                                        <span className="flex-1 truncate text-[13px] tracking-[-0.005em]">
                                            {modulo.nombre}
                                        </span>
                                    )}

                                    {esNotificaciones && notificacionesPendientes > 0 && (
                                        <span
                                            className={
                                                colapsado
                                                    ? "absolute right-2 top-2 h-2 w-2 rounded-full bg-rose-500"
                                                    : "rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white"
                                            }
                                        >
                                            {!colapsado && notificacionesPendientes}
                                        </span>
                                    )}
                                </Link>
                            );
                        })}
                    </div>
                </div>
            ))}
        </nav>
    );

    return (
        <div className="flex min-h-[100dvh] w-full">
            {/* Sidebar fija en escritorio (lg+) */}
            <aside
                className={`sticky top-0 hidden h-[100dvh] shrink-0 flex-col border-r border-slate-800/80 bg-[#0C1220] text-white transition-[width] duration-200 lg:flex ${
                    menuColapsado ? "w-[78px]" : "w-[264px]"
                }`}
            >
                <div
                    className={`flex items-center border-b border-white/[0.07] px-4 py-4 ${
                        menuColapsado ? "justify-center" : "gap-3"
                    }`}
                >
                    <Link
                        href="/inicio"
                        className={`flex min-w-0 items-center ${menuColapsado ? "justify-center" : "gap-3"}`}
                        title={configuracion.nombreClinica}
                    >
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-teal-500 to-cyan-600 shadow-sm">
                            {configuracion.logoUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                    src={configuracion.logoUrl}
                                    alt={configuracion.nombreClinica}
                                    className="h-full w-full bg-white object-contain p-1"
                                />
                            ) : (
                                <Activity className="h-[18px] w-[18px] text-white" />
                            )}
                        </div>

                        {!menuColapsado && (
                            <div className="min-w-0">
                                <p className="truncate text-[13.5px] font-bold leading-tight text-white">
                                    {configuracion.nombreClinica}
                                </p>
                                <p className="mt-0.5 text-[11px] text-slate-400">
                                    Gestión odontológica
                                </p>
                            </div>
                        )}
                    </Link>

                    {!menuColapsado && (
                        <button
                            type="button"
                            onClick={alternarMenuColapsado}
                            className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                            title="Contraer menú"
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                    )}
                </div>

                {menuColapsado && (
                    <div className="flex justify-center border-b border-white/[0.07] py-2">
                        <button
                            type="button"
                            onClick={alternarMenuColapsado}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                            title="Expandir menú"
                        >
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </div>
                )}

                {contenidoNavegacion(menuColapsado)}

                <div className="border-t border-white/[0.07] p-3">
                    <div className={`flex items-center ${menuColapsado ? "flex-col gap-2" : "gap-2.5"}`}>
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-cyan-600 text-xs font-bold text-white">
                            {iniciales(usuario.nombre)}
                        </div>

                        {!menuColapsado && (
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold leading-tight text-white">
                                    {usuario.nombre}
                                </p>
                                <p className="mt-0.5 truncate text-[10.5px] text-slate-400">
                                    {etiquetaRol(usuario.rol)}
                                </p>
                            </div>
                        )}

                        <div className={`flex items-center ${menuColapsado ? "flex-col gap-1" : "gap-1"}`}>
                            <button
                                type="button"
                                onClick={abrirModalPassword}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                                title="Cambiar contraseña"
                            >
                                <KeyRound className="h-3.5 w-3.5" />
                            </button>
                            <button
                                type="button"
                                onClick={cerrarSesion}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                                title="Cerrar sesión"
                            >
                                <LogOut className="h-3.5 w-3.5" />
                            </button>
                        </div>
                    </div>
                </div>
            </aside>

            {/* Drawer móvil y tablet (<lg) */}
            {menuMovil && (
                <div
                    className="fixed inset-0 z-50 flex bg-slate-950/60 backdrop-blur-xs lg:hidden"
                    onClick={() => setMenuMovil(false)}
                >
                    <aside
                        className="flex h-full w-[86vw] max-w-[310px] flex-col bg-[#0C1220] text-white shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-4">
                            <div className="flex min-w-0 items-center gap-3">
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-teal-500 to-cyan-600">
                                    {configuracion.logoUrl ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={configuracion.logoUrl}
                                            alt={configuracion.nombreClinica}
                                            className="h-full w-full bg-white object-contain p-1"
                                        />
                                    ) : (
                                        <Activity className="h-4 w-4 text-white" />
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-bold text-white">
                                        {configuracion.nombreClinica}
                                    </p>
                                    <p className="text-[11px] text-slate-400">
                                        {usuario.nombre} · {etiquetaRol(usuario.rol)}
                                    </p>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => setMenuMovil(false)}
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-slate-300 hover:bg-white/15"
                                aria-label="Cerrar menú"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        <div className="border-b border-white/[0.08] p-3">
                            <Link
                                href="/busqueda"
                                onClick={() => setMenuMovil(false)}
                                className="flex items-center gap-2.5 rounded-xl bg-white/[0.06] px-3.5 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
                            >
                                <Search className="h-4 w-4 text-slate-400" />
                                Búsqueda global...
                            </Link>
                        </div>

                        {contenidoNavegacion(false, () => setMenuMovil(false))}

                        <div className="grid grid-cols-2 gap-2 border-t border-white/[0.08] p-3">
                            <button
                                type="button"
                                onClick={() => {
                                    setMenuMovil(false);
                                    abrirModalPassword();
                                }}
                                className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/15"
                            >
                                <KeyRound className="h-3.5 w-3.5" />
                                Contraseña
                            </button>
                            <button
                                type="button"
                                onClick={cerrarSesion}
                                className="flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/15 px-3 py-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
                            >
                                <LogOut className="h-3.5 w-3.5" />
                                Salir
                            </button>
                        </div>
                    </aside>
                </div>
            )}

            {/* Contenedor principal único (sin duplicar children en el DOM) */}
            <div className="flex min-w-0 flex-1 flex-col">
                <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/88 backdrop-blur-md">
                    <div className="mx-auto flex w-full max-w-[1600px] items-center gap-3 px-4 py-3 sm:px-6 lg:px-8">
                        <button
                            type="button"
                            onClick={() => setMenuMovil(true)}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
                            aria-label="Abrir menú"
                        >
                            <Menu className="h-5 w-5" />
                        </button>

                        <div className="flex min-w-0 items-center gap-3">
                            <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 sm:flex">
                                <IconoModulo className="h-[18px] w-[18px]" />
                            </div>
                            <div className="min-w-0">
                                <h1 className="truncate text-[16px] font-extrabold leading-tight text-slate-900 sm:text-[18px]">
                                    {titulo}
                                </h1>
                                <p className="truncate text-[11px] font-medium text-slate-500">
                                    <span className="hidden sm:inline">{descripcion}</span>
                                    <span className="sm:hidden">{configuracion.nombreClinica}</span>
                                </p>
                            </div>
                        </div>

                        <form
                            onSubmit={buscar}
                            className="ml-auto hidden max-w-sm flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-1.5 focus-within:border-teal-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-teal-100 md:flex"
                        >
                            <Search className="h-4 w-4 shrink-0 text-slate-400" />
                            <input
                                value={busquedaGlobal}
                                onChange={(event) => setBusquedaGlobal(event.target.value)}
                                className="w-full bg-transparent text-xs font-medium text-slate-700 outline-none placeholder:text-slate-400"
                                placeholder="Buscar paciente, cédula, cita, venta..."
                            />
                        </form>

                        <div className="ml-auto flex shrink-0 items-center gap-2 md:ml-0">
                            <span className="hidden rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 xl:inline-block">
                                {fechaActual()}
                            </span>

                            <Link
                                href="/busqueda"
                                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 md:hidden"
                                title="Búsqueda global"
                                aria-label="Búsqueda global"
                            >
                                <Search className="h-4 w-4" />
                            </Link>

                            <Link
                                href="/notificaciones"
                                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                title="Notificaciones"
                                aria-label="Notificaciones"
                            >
                                <Bell className="h-4 w-4" />
                                {notificacionesPendientes > 0 && (
                                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white">
                                        {notificacionesPendientes > 9 ? "9+" : notificacionesPendientes}
                                    </span>
                                )}
                            </Link>

                            {puedeAccederRuta(usuario.rol, "/pacientes") && (
                                <Link
                                    href="/pacientes"
                                    className="hidden items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-700 sm:inline-flex"
                                >
                                    <Plus className="h-3.5 w-3.5" />
                                    Nuevo paciente
                                </Link>
                            )}
                        </div>
                    </div>
                </header>

                <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 pb-24 pt-4 sm:px-6 sm:pt-5 lg:px-8 lg:pb-8">
                    {avisoLicencia && (
                        <section
                            className={`mb-4 rounded-2xl border px-4 py-3.5 ${avisoLicencia.clases}`}
                        >
                            <div className="flex items-start gap-3">
                                <AlertTriangle
                                    className={`mt-0.5 h-4 w-4 shrink-0 ${avisoLicencia.icono}`}
                                />
                                <div>
                                    <h3 className="text-xs font-bold sm:text-sm">
                                        {avisoLicencia.titulo}
                                    </h3>
                                    <p className="mt-0.5 text-xs leading-5 opacity-90">
                                        {avisoLicencia.descripcion}
                                    </p>
                                </div>
                            </div>
                        </section>
                    )}

                    {children}
                </main>

                {/* Barra de navegación inferior en móvil */}
                {barraMovil.length > 0 && (
                    <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200/90 bg-white/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] backdrop-blur-md md:hidden">
                        <div className="flex items-center justify-around">
                            {barraMovil.map((item) => {
                                const Icono = item.icono;
                                const activo =
                                    pathname === item.href ||
                                    pathname.startsWith(`${item.href}/`);
                                const esAlertas = item.href === "/notificaciones";

                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        className={`relative flex min-w-[56px] flex-col items-center gap-0.5 rounded-xl px-2 py-1 ${
                                            activo ? "text-teal-700" : "text-slate-400"
                                        }`}
                                    >
                                        <div
                                            className={`flex h-8 w-10 items-center justify-center rounded-xl ${
                                                activo ? "bg-teal-50" : ""
                                            }`}
                                        >
                                            <Icono className="h-[18px] w-[18px]" />
                                        </div>
                                        {esAlertas && notificacionesPendientes > 0 && (
                                            <span className="absolute right-3 top-1 h-2 w-2 rounded-full bg-rose-500" />
                                        )}
                                        <span className="text-[10px] font-semibold">
                                            {item.texto}
                                        </span>
                                    </Link>
                                );
                            })}
                        </div>
                    </nav>
                )}
            </div>

            {modalPasswordAbierto && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
                    onClick={() => setModalPasswordAbierto(false)}
                >
                    <div
                        className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-50 text-teal-700">
                                    <KeyRound className="h-5 w-5" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-slate-900">
                                        Cambiar contraseña
                                    </h3>
                                    <p className="text-xs text-slate-500">
                                        {usuario.nombre} · {etiquetaRol(usuario.rol)}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setModalPasswordAbierto(false)}
                                className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        <form onSubmit={guardarCambioPassword} className="mt-5 space-y-4">
                            <div>
                                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                                    Nueva contraseña
                                </label>
                                <input
                                    type="password"
                                    value={nuevaPassword}
                                    onChange={(e) => setNuevaPassword(e.target.value)}
                                    placeholder="Mínimo 8 caracteres"
                                    minLength={8}
                                    required
                                    autoComplete="new-password"
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-teal-500 focus:bg-white"
                                />
                            </div>
                            <div>
                                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                                    Confirmar nueva contraseña
                                </label>
                                <input
                                    type="password"
                                    value={confirmarPassword}
                                    onChange={(e) => setConfirmarPassword(e.target.value)}
                                    placeholder="Repetí tu nueva contraseña"
                                    minLength={8}
                                    required
                                    autoComplete="new-password"
                                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-teal-500 focus:bg-white"
                                />
                            </div>

                            {errorPassword && (
                                <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                                    {errorPassword}
                                </p>
                            )}
                            {exitoPassword && (
                                <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                                    {exitoPassword}
                                </p>
                            )}

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setModalPasswordAbierto(false)}
                                    className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-200"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="submit"
                                    disabled={cambiandoPassword}
                                    className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-60"
                                >
                                    {cambiandoPassword && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                                    Guardar contraseña
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
