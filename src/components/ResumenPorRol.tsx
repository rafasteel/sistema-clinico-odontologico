"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
    ArrowRight,
    BadgeDollarSign,
    CalendarClock,
    CreditCard,
    FileText,
    FlaskConical,
    ReceiptText,
    Stethoscope,
    Users,
    Wallet,
    WalletCards,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import AppShell from "@/components/AppShell";
import { usePerfilSistema } from "@/components/AccesoSistema";
import { puedeAccederRuta } from "@/lib/permisos";
import { cargarLecturaCompleta } from "@/lib/supabase/lecturasReportes";
import { obtenerConfiguracionClinicaSupabase } from "@/lib/supabase/configuracionClinica";

type CitaResumen = {
    id: string;
    paciente_nombre: string;
    doctor_nombre: string;
    hora: string;
    estado: string;
};

type AccesoRapido = {
    label: string;
    ruta: string;
    icono: LucideIcon;
};

const accesos: AccesoRapido[] = [
    { label: "Agenda médica", ruta: "/agenda", icono: CalendarClock },
    { label: "Pacientes", ruta: "/pacientes", icono: Users },
    { label: "Laboratorio dental", ruta: "/laboratorio", icono: FlaskConical },
    { label: "Presupuestos", ruta: "/presupuestos", icono: FileText },
    { label: "Caja y venta", ruta: "/caja", icono: CreditCard },
    { label: "Cuentas por cobrar", ruta: "/cuentas-cobrar", icono: WalletCards },
    { label: "Cierre de caja", ruta: "/cierre-caja", icono: ReceiptText },
    { label: "Control de gastos", ruta: "/gastos", icono: Wallet },
    { label: "Doctores y servicios", ruta: "/doctores-servicios", icono: Stethoscope },
];

function colorEstado(estado: string) {
    if (estado === "Cobrada" || estado === "Atendida") return "bg-emerald-50 text-emerald-700";
    if (estado === "Confirmada" || estado === "En atención") return "bg-sky-50 text-sky-700";
    if (estado === "Cancelada" || estado === "No asistió") return "bg-rose-50 text-rose-700";
    return "bg-amber-50 text-amber-700";
}

export default function ResumenPorRol({ titulo }: { titulo: "Inicio" | "Dashboard" }) {
    const perfil = usePerfilSistema();
    const [datos, setDatos] = useState<{
        citas: CitaResumen[];
        pacientes: number | null;
        cobrado: number;
        saldo: number;
        simbolo: string;
        clinicaNombre: string;
    } | null>(null);
    const [error, setError] = useState("");

    useEffect(() => {
        let vigente = true;
        async function cargar() {
            try {
                const hoy = new Intl.DateTimeFormat("en-CA", {
                    timeZone: "America/Guatemala",
                    year: "numeric",
                    month: "2-digit",
                    day: "2-digit",
                }).format(new Date());
                const [lectura, config] = await Promise.all([
                    cargarLecturaCompleta("resumen", hoy, hoy),
                    obtenerConfiguracionClinicaSupabase(),
                ]);
                if (vigente) {
                    setDatos({
                        citas: lectura.citas,
                        pacientes:
                            perfil.rol === "CAJA"
                                ? null
                                : lectura.pacientes.filter((p) => p.estado === "Activo").length,
                        cobrado:
                            lectura.totales.efectivo +
                            lectura.totales.tarjeta +
                            lectura.totales.transferencia,
                        saldo: lectura.totales.saldoCobrar,
                        simbolo: config.simboloMoneda,
                        clinicaNombre: config.nombreClinica,
                    });
                }
            } catch (e) {
                if (vigente) {
                    setError(e instanceof Error ? e.message : "No se pudo cargar el resumen.");
                }
            }
        }
        void cargar();
        return () => {
            vigente = false;
        };
    }, [perfil.rol]);

    const moneda = (n: number) =>
        `${datos?.simbolo || "C$"} ${n.toLocaleString("es-NI", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })}`;

    const accesosVisibles = accesos.filter((item) => puedeAccederRuta(perfil.rol, item.ruta));

    return (
        <AppShell
            titulo={titulo}
            descripcion={`Resumen operativo del día · ${perfil.nombre}`}
            moduloActivo={titulo}
        >
            {error && (
                <div
                    role="alert"
                    className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm font-semibold text-rose-700"
                >
                    {error}
                </div>
            )}

            {!datos && !error && (
                <div className="glass-card rounded-3xl p-8 text-center">
                    <p className="text-sm font-semibold text-slate-500">Cargando resumen del día...</p>
                </div>
            )}

            {datos && (
                <div className="space-y-5">
                    <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950 p-6 text-white shadow-lg">
                        <p className="text-xs font-bold uppercase tracking-[0.14em] text-teal-300">
                            {datos.clinicaNombre || "Clínica odontológica"}
                        </p>
                        <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">
                            Hola, {perfil.nombre}
                        </h2>
                        <p className="mt-1.5 text-sm text-slate-300">
                            Tenés {datos.citas.length} {datos.citas.length === 1 ? "cita programada" : "citas programadas"} para hoy.
                        </p>
                    </section>

                    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                        <div className="glass-card rounded-2xl p-5">
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                                <CalendarClock className="h-5 w-5" />
                            </div>
                            <p className="mt-4 text-2xl font-extrabold text-slate-900">
                                {datos.citas.length}
                            </p>
                            <p className="mt-1 text-xs font-semibold text-slate-500">Citas de hoy</p>
                        </div>

                        {datos.pacientes !== null && (
                            <div className="glass-card rounded-2xl p-5">
                                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                                    <Users className="h-5 w-5" />
                                </div>
                                <p className="mt-4 text-2xl font-extrabold text-slate-900">
                                    {datos.pacientes}
                                </p>
                                <p className="mt-1 text-xs font-semibold text-slate-500">
                                    Pacientes activos
                                </p>
                            </div>
                        )}

                        <div className="glass-card rounded-2xl p-5">
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                                <BadgeDollarSign className="h-5 w-5" />
                            </div>
                            <p className="mt-4 text-2xl font-extrabold text-slate-900">
                                {moneda(datos.cobrado)}
                            </p>
                            <p className="mt-1 text-xs font-semibold text-slate-500">Cobrado hoy</p>
                        </div>

                        <div className="glass-card rounded-2xl p-5">
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                                <WalletCards className="h-5 w-5" />
                            </div>
                            <p className="mt-4 text-2xl font-extrabold text-slate-900">
                                {moneda(datos.saldo)}
                            </p>
                            <p className="mt-1 text-xs font-semibold text-slate-500">
                                Saldo por cobrar
                            </p>
                        </div>
                    </section>

                    <section className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
                        <div className="glass-card rounded-3xl p-5 sm:p-6">
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="text-base font-extrabold text-slate-900">
                                    Citas de hoy
                                </h3>
                                {puedeAccederRuta(perfil.rol, "/agenda") && (
                                    <Link
                                        href="/agenda"
                                        className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:text-teal-800"
                                    >
                                        Ir a agenda
                                        <ArrowRight className="h-3.5 w-3.5" />
                                    </Link>
                                )}
                            </div>

                            <div className="mt-4 space-y-2.5">
                                {datos.citas.map((c) => (
                                    <div
                                        key={c.id}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/70 px-4 py-3"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-bold text-slate-900">
                                                <span className="mono mr-2 text-xs text-slate-500">
                                                    {c.hora.slice(0, 5)}
                                                </span>
                                                {c.paciente_nombre}
                                            </p>
                                            <p className="mt-0.5 text-xs text-slate-500">
                                                {c.doctor_nombre}
                                            </p>
                                        </div>
                                        <span
                                            className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${colorEstado(
                                                c.estado
                                            )}`}
                                        >
                                            {c.estado}
                                        </span>
                                    </div>
                                ))}

                                {datos.citas.length === 0 && (
                                    <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center">
                                        <CalendarClock className="mx-auto h-8 w-8 text-slate-300" />
                                        <p className="mt-2 text-xs font-semibold text-slate-500">
                                            No hay citas programadas para hoy.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="glass-card rounded-3xl p-5 sm:p-6">
                            <h3 className="text-base font-extrabold text-slate-900">
                                Accesos rápidos
                            </h3>
                            <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
                                {accesosVisibles.map((item) => {
                                    const Icono = item.icono;
                                    return (
                                        <Link
                                            key={item.ruta}
                                            href={item.ruta}
                                            className="flex items-center justify-between rounded-2xl border border-slate-100 bg-white px-4 py-3 text-sm font-semibold text-slate-700 hover:border-teal-200 hover:bg-teal-50/50 hover:text-teal-800"
                                        >
                                            <span className="flex items-center gap-3">
                                                <Icono className="h-4 w-4 text-teal-600" />
                                                {item.label}
                                            </span>
                                            <ArrowRight className="h-4 w-4 text-slate-400" />
                                        </Link>
                                    );
                                })}
                            </div>
                        </div>
                    </section>
                </div>
            )}
        </AppShell>
    );
}
