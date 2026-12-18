export const ZONA_HORARIA_CLINICA = "America/Guatemala";

// Una columna DATE representa un día, no un instante que deba cambiar de zona.
export function fechaLegible(fecha?: string | null) {
    if (!fecha) return "Sin fecha";
    const soloDia = /^\d{4}-\d{2}-\d{2}$/.test(fecha);
    const valor = new Date(soloDia ? `${fecha}T00:00:00Z` : fecha);
    if (Number.isNaN(valor.getTime())) return fecha;
    if (soloDia && valor.toISOString().slice(0, 10) !== fecha) return fecha;
    return valor.toLocaleDateString("es-NI", {
        year: "numeric",
        month: "short",
        day: "2-digit",
        ...(soloDia ? { timeZone: "UTC" } : { timeZone: ZONA_HORARIA_CLINICA }),
    });
}

export function fechaHoyClinica(ahora: Date = new Date()): string {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: ZONA_HORARIA_CLINICA,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(ahora);
}

export function horaActualClinica(ahora: Date = new Date()): string {
    const partes = new Intl.DateTimeFormat("en-GB", {
        timeZone: ZONA_HORARIA_CLINICA,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    }).formatToParts(ahora);
    const hora = partes.find((p) => p.type === "hour")?.value || "00";
    const minuto = partes.find((p) => p.type === "minute")?.value || "00";
    return `${hora === "24" ? "00" : hora}:${minuto}`;
}

export function fechaMasDiasClinica(dias: number, ahora: Date = new Date()): string {
    const hoy = fechaHoyClinica(ahora);
    const [year, month, day] = hoy.split("-").map(Number);
    const base = new Date(Date.UTC(year, month - 1, day));
    base.setUTCDate(base.getUTCDate() + dias);
    return base.toISOString().slice(0, 10);
}

export function mesActualClinica(ahora: Date = new Date()): string {
    return fechaHoyClinica(ahora).slice(0, 7);
}

export function fechaActualLegibleClinica(ahora: Date = new Date()): string {
    return ahora.toLocaleDateString("es-NI", {
        timeZone: ZONA_HORARIA_CLINICA,
        weekday: "long",
        day: "numeric",
        month: "long",
    });
}
