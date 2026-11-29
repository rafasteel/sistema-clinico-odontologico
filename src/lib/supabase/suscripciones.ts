import { ejecutarOperacionClinica } from "@/lib/supabase/operaciones";

export type PagoSuscripcion = {
    clinicaId: string; monto: number; moneda?: string; metodoPago?: string;
    referencia?: string; meses?: number; notas?: string;
};
export function registrarPagoSuscripcionSupabase(datos: PagoSuscripcion) {
    return ejecutarOperacionClinica<{ ok: true; mensaje: string; nuevaFechaVencimiento: string }>(
        "suscripcion.registrar_pago", {
            clinicaId: datos.clinicaId, monto: datos.monto,
            moneda: (datos.moneda?.trim() || "USD").toUpperCase(), metodoPago: datos.metodoPago?.trim() || "Transferencia",
            referencia: datos.referencia?.trim() || "", meses: datos.meses ?? 1, notas: datos.notas?.trim() || "",
        }
    );
}
