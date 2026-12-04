"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import AppShell from "@/components/AppShell";
import { usePerfilSistema } from "@/components/AccesoSistema";
import { puedeAccederRuta } from "@/lib/permisos";
import { cargarLecturaCompleta } from "@/lib/supabase/lecturasReportes";
import { obtenerConfiguracionClinicaSupabase } from "@/lib/supabase/configuracionClinica";

export default function ResumenPorRol({ titulo }: { titulo: "Inicio" | "Dashboard" }) {
    const perfil = usePerfilSistema();
    const [datos, setDatos] = useState<{ citas: { id: string; paciente_nombre: string; doctor_nombre: string; hora: string; estado: string }[]; pacientes: number | null; cobrado: number; saldo: number; simbolo: string } | null>(null);
    const [error, setError] = useState("");
    useEffect(() => {
        let vigente = true;
        async function cargar() {
            try {
                const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guatemala", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
                const [lectura, config] = await Promise.all([
                    cargarLecturaCompleta("resumen", hoy, hoy), obtenerConfiguracionClinicaSupabase(),
                ]);
                if (vigente) setDatos({ citas: lectura.citas, pacientes: perfil.rol === "CAJA" ? null : lectura.pacientes.filter(p => p.estado === "Activo").length,
                    cobrado: lectura.totales.efectivo + lectura.totales.tarjeta + lectura.totales.transferencia,
                    saldo: lectura.totales.saldoCobrar, simbolo: config.simboloMoneda });
            } catch (e) { if (vigente) setError(e instanceof Error ? e.message : "No se pudo cargar el resumen."); }
        }
        void cargar();
        return () => { vigente = false; };
    }, [perfil.rol]);
    const enlaces = [["Agenda médica", "/agenda"], ["Pacientes", "/pacientes"], ["Presupuestos", "/presupuestos"], ["Caja y venta", "/caja"], ["Cuentas por cobrar", "/cuentas-cobrar"], ["Cierre de caja", "/cierre-caja"], ["Control de gastos", "/gastos"], ["Doctores y servicios", "/doctores-servicios"]];
    const moneda = (n: number) => `${datos?.simbolo || ""} ${n.toLocaleString("es-NI", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    return <AppShell titulo={titulo} descripcion={`Resumen de trabajo · ${perfil.nombre}`} moduloActivo={titulo}>
        {error && <p role="alert" className="mb-4 rounded-2xl bg-red-50 p-4 text-red-700">{error}</p>}
        {!datos && !error && <p>Cargando resumen…</p>}
        {datos && <>
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[["Citas de hoy", datos.citas.length], ...(datos.pacientes === null ? [] : [["Pacientes activos", datos.pacientes]]), ["Cobrado hoy", moneda(datos.cobrado)], ["Saldo por cobrar", moneda(datos.saldo)]].map(([label, valor]) => <div key={label} className="glass-card rounded-3xl p-6"><p className="text-sm text-slate-500">{label}</p><p className="mt-2 text-2xl font-black text-slate-900">{valor}</p></div>)}
            </section>
            <section className="mt-5 grid gap-5 xl:grid-cols-[2fr_1fr]">
                <div className="glass-card rounded-3xl p-6"><h2 className="text-lg font-bold">Citas de hoy</h2><div className="mt-4 space-y-3">{datos.citas.map(c => <div key={c.id} className="rounded-2xl bg-slate-50 p-4"><p className="font-bold">{c.hora.slice(0, 5)} · {c.paciente_nombre}</p><p className="text-sm text-slate-500">{c.doctor_nombre} · {c.estado}</p></div>)}{datos.citas.length === 0 && <p>No hay citas para hoy.</p>}</div></div>
                <div className="glass-card rounded-3xl p-6"><h2 className="text-lg font-bold">Accesos de trabajo</h2><div className="mt-4 grid gap-3">{enlaces.filter(([, ruta]) => puedeAccederRuta(perfil.rol, ruta)).map(([label, ruta]) => <Link key={ruta} href={ruta} className="rounded-xl bg-teal-50 px-4 py-3 font-semibold text-teal-800 hover:bg-teal-100">{label}</Link>)}</div></div>
            </section>
        </>}
    </AppShell>;
}
