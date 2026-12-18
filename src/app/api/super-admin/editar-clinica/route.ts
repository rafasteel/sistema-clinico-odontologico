import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { crearClienteSupabaseSesion } from "@/lib/supabase/serverAdmin";

const UUID_REGEX = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function respuestaError(mensaje: string, estado = 400) {
    return NextResponse.json(
        { ok: false, mensaje },
        { status: estado, headers: { "Cache-Control": "no-store" } }
    );
}

function texto(valor: unknown) {
    return String(valor || "").trim();
}

function numero(valor: unknown, valorInicial: number) {
    const convertido = Number(valor);
    return Number.isNaN(convertido) ? valorInicial : convertido;
}

function fechaValidaISO(fecha: string) {
    if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return "";
    const valor = new Date(`${fecha}T12:00:00Z`);
    if (Number.isNaN(valor.getTime())) return "";
    return fecha;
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
        const nombreClinica = texto(payload.nombreClinica);
        const fechaVencimiento = fechaValidaISO(texto(payload.fechaVencimiento));
        const precioMensual = numero(payload.precioMensual, 0);
        const solicitudId =
            typeof payload.solicitudId === "string" && UUID_REGEX.test(payload.solicitudId)
                ? payload.solicitudId
                : randomUUID();

        if (!clinicaId) return respuestaError("No se recibió la clínica.");
        if (!nombreClinica) return respuestaError("El nombre de la clínica es obligatorio.");
        if (!fechaVencimiento) return respuestaError("La fecha de vencimiento no es válida.");
        if (precioMensual < 0) return respuestaError("El precio mensual no puede ser negativo.");

        const supabase = crearClienteSupabaseSesion(token);
        const { data: sesion, error: errorSesion } = await supabase.auth.getUser(token);
        if (errorSesion || !sesion.user) return respuestaError("Sesión inválida o vencida.", 401);

        const { data: resultado, error: errorRpc } = await supabase.rpc(
            "gestionar_clinica_super_admin",
            {
                p_accion: "editar",
                p_datos: {
                    clinicaId,
                    nombreClinica,
                    telefono: texto(payload.telefono),
                    whatsapp: texto(payload.whatsapp),
                    correoClinica: texto(payload.correoClinica).toLowerCase(),
                    direccion: texto(payload.direccion),
                    ruc: texto(payload.ruc),
                    plan: texto(payload.plan) || "Profesional",
                    precioMensual,
                    monedaSuscripcion: (texto(payload.monedaSuscripcion) || "USD").toUpperCase(),
                    fechaVencimiento,
                    diasGracia: Math.max(0, Math.round(numero(payload.diasGracia, 7))),
                    limiteUsuarios: texto(payload.limiteUsuarios) || null,
                    limiteDoctores: texto(payload.limiteDoctores) || null,
                    limiteStorageMb: texto(payload.limiteStorageMb) || null,
                },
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
                    ? "No se pudo actualizar la clínica. Intentá de nuevo."
                    : errorRpc.message,
                status
            );
        }

        return NextResponse.json(resultado, { headers: { "Cache-Control": "no-store" } });
    } catch {
        return respuestaError("Error interno al editar la clínica.", 500);
    }
}
