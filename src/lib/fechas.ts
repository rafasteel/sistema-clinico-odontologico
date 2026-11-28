// Una columna DATE representa un día, no un instante que deba cambiar de zona.
export function fechaLegible(fecha?: string | null) {
    if (!fecha) return "Sin fecha";
    const soloDia = /^\d{4}-\d{2}-\d{2}$/.test(fecha);
    const valor = new Date(soloDia ? `${fecha}T00:00:00Z` : fecha);
    if (Number.isNaN(valor.getTime())) return fecha;
    if (soloDia && valor.toISOString().slice(0, 10) !== fecha) return fecha;
    return valor.toLocaleDateString("es-NI", {
        year: "numeric", month: "short", day: "2-digit",
        ...(soloDia ? { timeZone: "UTC" } : {}),
    });
}
