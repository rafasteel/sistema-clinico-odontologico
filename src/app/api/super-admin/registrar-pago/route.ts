import { NextRequest, NextResponse } from "next/server";
import { crearClienteSupabaseSesion } from "@/lib/supabase/serverAdmin";

function error(mensaje: string, status: number) {
    return NextResponse.json({ ok: false, mensaje }, { status, headers: { "Cache-Control": "no-store" } });
}

// El consumidor HTTP conserva la misma solicitud al reintentar. El RPC autoriza
// al solicitante y confirma pago, ampliación y auditoría en una transacción.
export async function POST(request: NextRequest) {
    const token = request.headers.get("authorization")?.match(/^Bearer ([^\s]+)$/i)?.[1];
    if (!token) return error("No se recibió una sesión válida.", 401);
    try {
        const supabase = crearClienteSupabaseSesion(token);
        const { data, error: sesion } = await supabase.auth.getUser(token);
        if (sesion || !data.user) return error("Sesión inválida o vencida.", 401);
        let payload;
        try { payload = await request.json(); } catch { return error("El cuerpo de la solicitud no es válido.", 400); }
        if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
            typeof payload.solicitudId !== "string" || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(payload.solicitudId)) {
            return error("Actualizá la página y volvé a intentar el pago.", 400);
        }
        const { solicitudId, ...datos } = payload;
        const { data: resultado, error: fallo } = await supabase.rpc("registrar_pago_suscripcion", { p_datos: datos, p_solicitud: solicitudId });
        if (fallo) {
            const status = fallo.code === "42501" ? 403 : fallo.code === "PT404" ? 404 : fallo.code?.startsWith("22") ? 400 : 500;
            return error(status === 500 ? "No se pudo confirmar el pago. Volvé a intentar con la misma solicitud." : fallo.message, status);
        }
        return NextResponse.json(resultado, { headers: { "Cache-Control": "no-store" } });
    } catch {
        return error("No se pudo confirmar el pago. Volvé a intentar con la misma solicitud.", 500);
    }
}
