import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { crearClienteSupabaseAdmin, crearClienteSupabaseSesion } from "@/lib/supabase/serverAdmin";

type CrearClinicaPayload = {
    solicitudId?: string;
    nombreClinica: string;
    telefono?: string;
    whatsapp?: string;
    correoClinica?: string;
    direccion?: string;
    ruc?: string;
    monedaClinica?: string;
    simboloMoneda?: string;
    plan?: string;
    precioMensual?: number;
    monedaSuscripcion?: string;
    fechaVencimiento?: string;
    diasGracia?: number;
    limiteUsuarios?: number | string | null;
    limiteDoctores?: number | string | null;
    limiteStorageMb?: number | string | null;
    cargarPlantillaServicios?: boolean;
    adminNombre: string;
    adminUsuario?: string;
    adminCorreo: string;
    adminPassword: string;
};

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

function fechaVencimientoInicial(valor?: string) {
    if (valor && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
        return valor;
    }
    const fecha = new Date();
    fecha.setDate(fecha.getDate() + 30);
    return fecha.toISOString().slice(0, 10);
}

export async function POST(request: NextRequest) {
    try {
        const token = request.headers.get("authorization")?.match(/^Bearer\s+([^\s]+)$/i)?.[1];
        if (!token) return respuestaError("No se recibió token de sesión.", 401);

        let payload: CrearClinicaPayload;
        try {
            payload = (await request.json()) as CrearClinicaPayload;
        } catch {
            return respuestaError("El cuerpo de la solicitud no es válido.", 400);
        }

        const nombreClinica = texto(payload.nombreClinica);
        const adminNombre = texto(payload.adminNombre);
        const adminCorreo = texto(payload.adminCorreo).toLowerCase();
        const adminPassword = texto(payload.adminPassword);
        const solicitudId =
            typeof payload.solicitudId === "string" && UUID_REGEX.test(payload.solicitudId)
                ? payload.solicitudId
                : randomUUID();

        if (!nombreClinica) return respuestaError("El nombre de la clínica es obligatorio.");
        if (!adminNombre) return respuestaError("El nombre del administrador es obligatorio.");
        if (!adminCorreo || !adminCorreo.includes("@")) {
            return respuestaError("El correo del administrador no es válido.");
        }
        if (!adminPassword || adminPassword.length < 8) {
            return respuestaError("La contraseña del administrador debe tener al menos 8 caracteres.");
        }

        const supabaseAdmin = crearClienteSupabaseAdmin();
        const supabaseSesion = crearClienteSupabaseSesion(token);

        const {
            data: { user },
            error: errorUsuarioSesion,
        } = await supabaseAdmin.auth.getUser(token);

        if (errorUsuarioSesion || !user) {
            return respuestaError("Sesión inválida o vencida.", 401);
        }

        const { data: perfilSolicitante, error: errorPerfil } = await supabaseAdmin
            .from("usuarios_perfiles")
            .select("id, rol, estado")
            .eq("auth_user_id", user.id)
            .maybeSingle();

        if (
            errorPerfil ||
            !perfilSolicitante ||
            perfilSolicitante.rol !== "SUPER_ADMIN" ||
            perfilSolicitante.estado !== "Activo"
        ) {
            return respuestaError("No tenés permiso para crear clínicas.", 403);
        }

        const { data: authCreado, error: errorAuth } = await supabaseAdmin.auth.admin.createUser({
            email: adminCorreo,
            password: adminPassword,
            email_confirm: true,
            user_metadata: {
                nombre: adminNombre,
                rol: "ADMIN",
            },
        });

        if (errorAuth || !authCreado.user) {
            return respuestaError(
                errorAuth?.message || "No se pudo crear el usuario Auth del administrador.",
                400
            );
        }

        const datosRpc = {
            nombreClinica,
            telefono: texto(payload.telefono),
            whatsapp: texto(payload.whatsapp),
            correoClinica: texto(payload.correoClinica).toLowerCase(),
            direccion: texto(payload.direccion),
            ruc: texto(payload.ruc) || "No registrado",
            monedaClinica: texto(payload.monedaClinica) || "Córdoba nicaragüense",
            simboloMoneda: texto(payload.simboloMoneda) || "C$",
            plan: texto(payload.plan) || "Profesional",
            precioMensual: Math.max(0, numero(payload.precioMensual, 100)),
            monedaSuscripcion: (texto(payload.monedaSuscripcion) || "USD").toUpperCase(),
            fechaVencimiento: fechaVencimientoInicial(payload.fechaVencimiento),
            diasGracia: Math.max(0, Math.round(numero(payload.diasGracia, 7))),
            limiteUsuarios: texto(payload.limiteUsuarios) || null,
            limiteDoctores: texto(payload.limiteDoctores) || null,
            limiteStorageMb: texto(payload.limiteStorageMb) || null,
            cargarPlantillaServicios: payload.cargarPlantillaServicios !== false,
            adminAuthUserId: authCreado.user.id,
            adminNombre,
            adminUsuario:
                texto(payload.adminUsuario) || adminCorreo.split("@")[0].replaceAll(".", "_"),
            adminCorreo,
        };

        const { data: resultado, error: errorRpc } = await supabaseSesion.rpc(
            "gestionar_clinica_super_admin",
            {
                p_accion: "crear",
                p_datos: datosRpc,
                p_solicitud: solicitudId,
            }
        );

        if (errorRpc) {
            const { error: errorRollback } = await supabaseAdmin.auth.admin.deleteUser(
                authCreado.user.id
            );
            const estadoHttp =
                errorRpc.code === "42501" ? 403 : errorRpc.code?.startsWith("22") ? 400 : 500;
            const detalle = errorRollback
                ? `${errorRpc.message} Además no se pudo limpiar la cuenta Auth temporal (${adminCorreo}); revisala en Supabase Auth.`
                : errorRpc.message || "No se pudo completar la creación transaccional de la clínica.";
            return respuestaError(detalle, estadoHttp);
        }

        return NextResponse.json(resultado, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
        const mensaje =
            error instanceof Error ? error.message : "Error interno al crear la clínica.";
        return respuestaError(mensaje, 500);
    }
}
