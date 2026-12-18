import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { crearClienteSupabaseSesion } from "@/lib/supabase/serverAdmin";

const UUID_REGEX = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const ESTADOS_VALIDOS = new Set(["Activa", "Vencida", "Restringida", "Suspendida", "Cancelada"]);

function respuestaError(mensaje: string, estado = 400) {
    return NextResponse.json(
        { ok: false, mensaje },
        { status: estado, headers: { "Cache-Control": "no-store" } }
    );
}

function texto(valor: unknown) {
    return String(valor || "").trim();
}

export async function POST(request: NextRequest) {
    try {
        const token = request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
        if (!token) return respuestaError("No se recibió token de sesión.", 401);

        let payload: Record<string, unknown>;
        try {
            payload = (await request.json()) as Record<string, unknown>;
        } catch {
            return respuestaError("El cuerpo de la solicitud no es válido.", 400);
        }

        const clinicaId = texto(payload.clinicaId);
        const estado = texto(payload.estado);
        const motivo = texto(payload.motivo);
        const solicitudId =
            typeof payload.solicitudId === "string" && UUID_REGEX.test(payload.solicitudId)
                ? payload.solicitudId
                : randomUUID();

        if (!clinicaId) return respuestaError("No se recibió la clínica.");
        if (!ESTADOS_VALIDOS.has(estado)) return respuestaError("Estado no válido.");

        const supabase = crearClienteSupabaseSesion(token);
        const { data: sesion, error: errorSesion } = await supabase.auth.getUser(token);
        if (errorSesion || !sesion.user) return respuestaError("Sesión inválida o vencida.", 401);

        const { data: resultado, error: errorRpc } = await supabase.rpc(
            "gestionar_clinica_super_admin",
            {
                p_accion: "cambiar_estado",
                p_datos: { clinicaId, estado, motivo },
                p_solicitud: solicitudId,
            }
        );

        if (errorRpc) {
            const status =
                errorRpc.code === "42501"
                    ? 403
                    : errorRpc.code === "PT404"
                      ? 404
                      : errorRpc.code?.startsWith("22")
                        ? 400
                        : 500;
            return respuestaError(
                status === 500
                    ? "No se pudo cambiar el estado de la clínica. Intentá de nuevo."
                    : errorRpc.message,
                status
            );
        }

        return NextResponse.json(resultado, { headers: { "Cache-Control": "no-store" } });
    } catch {
        return respuestaError("Error interno al cambiar el estado de la clínica.", 500);
    }
}
