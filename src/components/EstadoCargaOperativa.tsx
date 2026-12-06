"use client";

export default function EstadoCargaOperativa({ cargando, error, recargar }: { cargando: boolean; error: string; recargar: () => void }) {
    return <section role={error ? "alert" : "status"} className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-bold text-slate-900">{cargando ? "Cargando todos los registros…" : "No se completó la carga"}</h2>
        <p className="mt-2 text-sm text-slate-600">{cargando ? "Esperá a que termine la consulta para ver las listas y sus totales." : error}</p>
        {!cargando && <button type="button" onClick={recargar} className="mt-4 rounded-xl bg-teal-700 px-5 py-3 font-semibold text-white">Recargar</button>}
    </section>;
}
