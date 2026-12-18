import { NextRequest, NextResponse } from "next/server";
import { crearClienteSupabaseAdmin, crearClienteSupabaseSesion } from "@/lib/supabase/serverAdmin";
import { randomBytes, randomUUID } from "node:crypto";

class ErrorAcceso extends Error {
    constructor(mensaje: string, public status: number) { super(mensaje); }
}

type RolUsuarioAdministracion = "ADMIN" | "DOCTOR" | "RECEPCION" | "CAJA";
type EstadoUsuarioAdministracion = "Activo" | "Inactivo";

type PerfilUsuario = {
    id: string;
    auth_user_id: string | null;
    clinica_id: string | null;
    usuario: string;
    correo: string;
    nombre: string;
    rol: string;
    estado: string;
};

const UUID_REGEX = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function respuestaError(mensaje: string, status = 400) {
    return NextResponse.json(
        { ok: false, mensaje },
        { status, headers: { "Cache-Control": "no-store" } }
    );
}

function respuestaOk(data: unknown) {
    return NextResponse.json(
        { ok: true, data },
        { headers: { "Cache-Control": "no-store" } }
    );
}

function limpiarTexto(valor: unknown, respaldo = "") {
    const convertido = String(valor ?? "").trim();
    return convertido || respaldo;
}

function normalizarUsuario(valor: string) {
    return limpiarTexto(valor)
        .toLowerCase()
        .replace(/\s+/g, "")
        .replace(/[^a-z0-9._-]/g, "");
}

function validarEmail(correo: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo);
}

function validarRol(rol: string): rol is RolUsuarioAdministracion {
    return rol === "ADMIN" || rol === "DOCTOR" || rol === "RECEPCION" || rol === "CAJA";
}

function validarEstado(estado: string): estado is EstadoUsuarioAdministracion {
    return estado === "Activo" || estado === "Inactivo";
}

function generarPasswordTemporal() {
    return randomBytes(18).toString("base64url");
}

function resolverSolicitudId(valor: unknown) {
    return typeof valor === "string" && UUID_REGEX.test(valor) ? valor : randomUUID();
}

async function obtenerPerfilAdmin(request: NextRequest) {
    const supabase = crearClienteSupabaseAdmin();
    const authorization = request.headers.get("authorization") || "";
    const token = /^Bearer\s+(\S+)$/i.exec(authorization)?.[1];

    if (!token) throw new ErrorAcceso("No se recibió token de sesión.", 401);

    const { data: userData, error: userError } = await supabase.auth.getUser(token);

    if (userError || !userData.user) throw new ErrorAcceso("Sesión inválida o vencida.", 401);

    const { data: perfil, error: perfilError } = await supabase
        .from("usuarios_perfiles")
        .select("*")
        .eq("auth_user_id", userData.user.id)
        .maybeSingle();

    if (perfilError || !perfil) throw new ErrorAcceso("No se encontró el perfil del usuario actual.", 403);
    if (perfil.rol !== "ADMIN" || perfil.estado !== "Activo") {
        throw new ErrorAcceso("Solo un usuario ADMIN activo puede administrar usuarios.", 403);
    }
    if (!perfil.clinica_id) throw new ErrorAcceso("El usuario ADMIN no tiene clínica asignada.", 403);

    const supabaseSesion = crearClienteSupabaseSesion(token);
    const { data: acceso, error: errorAcceso } = await supabaseSesion.rpc("verificar_acceso_clinica");
    if (errorAcceso) throw new ErrorAcceso("No se pudo verificar el acceso de la clínica.", 503);
    if (!acceso?.permitido) throw new ErrorAcceso(acceso?.mensaje || "Acceso de la clínica suspendido.", 403);

    return {
        supabase,
        supabaseSesion,
        perfil: perfil as PerfilUsuario,
        clinicaId: String(perfil.clinica_id),
    };
}

async function verificarDuplicados({
    clinicaId,
    usuario,
    correo,
    excluirId,
}: {
    clinicaId: string;
    usuario: string;
    correo: string;
    excluirId?: string;
}) {
    const supabase = crearClienteSupabaseAdmin();

    let consultaUsuario = supabase
        .from("usuarios_perfiles")
        .select("id")
        .eq("clinica_id", clinicaId)
        .eq("usuario", usuario)
        .limit(1);

    if (excluirId) consultaUsuario = consultaUsuario.neq("id", excluirId);

    const { data: usuarioDuplicado, error: errorUsuario } = await consultaUsuario;
    if (errorUsuario) throw new Error(errorUsuario.message);
    if ((usuarioDuplicado || []).length > 0) {
        throw new Error("Ya existe un usuario con ese nombre de acceso.");
    }

    let consultaCorreo = supabase
        .from("usuarios_perfiles")
        .select("id")
        .eq("clinica_id", clinicaId)
        .eq("correo", correo)
        .limit(1);

    if (excluirId) consultaCorreo = consultaCorreo.neq("id", excluirId);

    const { data: correoDuplicado, error: errorCorreo } = await consultaCorreo;
    if (errorCorreo) throw new Error(errorCorreo.message);
    if ((correoDuplicado || []).length > 0) {
        throw new Error("Ya existe un usuario con ese correo.");
    }
}

async function obtenerPerfilObjetivo(clinicaId: string, id: string) {
    const supabase = crearClienteSupabaseAdmin();

    const { data, error } = await supabase
        .from("usuarios_perfiles")
        .select("*")
        .eq("clinica_id", clinicaId)
        .eq("id", id)
        .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) throw new Error("No se encontró el usuario seleccionado.");
    if (data.rol === "SUPER_ADMIN") throw new Error("No se puede modificar un SUPER_ADMIN desde este módulo.");

    return data as PerfilUsuario;
}

function obtenerDatosUsuario(body: Record<string, unknown>, requierePassword: boolean) {
    const usuario = normalizarUsuario(String(body.usuario || ""));
    const correo = limpiarTexto(body.correo).toLowerCase();
    const password = limpiarTexto(body.password);
    const nombre = limpiarTexto(body.nombre);
    const rol = limpiarTexto(body.rol, "RECEPCION");
    const estado = limpiarTexto(body.estado, "Activo");

    if (!usuario) throw new Error("El usuario es obligatorio.");
    if (!validarEmail(correo)) throw new Error("Ingresá un correo válido.");
    if (requierePassword && (!password || password.length < 8)) {
        throw new Error("La contraseña debe tener al menos 8 caracteres.");
    }
    if (password && password.length < 8) {
        throw new Error("La contraseña debe tener al menos 8 caracteres.");
    }
    if (!nombre) throw new Error("El nombre completo es obligatorio.");
    if (!validarRol(rol)) throw new Error("Rol inválido.");
    if (!validarEstado(estado)) throw new Error("Estado inválido.");

    return { usuario, correo, password, nombre, rol, estado };
}

export async function POST(request: NextRequest) {
    try {
        const { supabase, supabaseSesion, perfil, clinicaId } = await obtenerPerfilAdmin(request);
        const body = (await request.json()) as Record<string, unknown>;
        const accion = limpiarTexto(body.accion);
        const solicitudId = resolverSolicitudId(body.solicitudId);

        if (accion === "crear") {
            const datos = obtenerDatosUsuario(body, true);

            await verificarDuplicados({
                clinicaId,
                usuario: datos.usuario,
                correo: datos.correo,
            });

            const { data: authData, error: authError } =
                await supabase.auth.admin.createUser({
                    email: datos.correo,
                    password: datos.password,
                    email_confirm: true,
                    user_metadata: {
                        nombre: datos.nombre,
                        usuario: datos.usuario,
                    },
                });

            if (authError || !authData.user) {
                throw new Error(authError?.message || "No se pudo crear el usuario Auth.");
            }

            const { data: perfilCreado, error: errorRpc } = await supabaseSesion.rpc(
                "gestionar_usuario_clinica",
                {
                    p_accion: "crear",
                    p_datos: {
                        auth_user_id: authData.user.id,
                        usuario: datos.usuario,
                        correo: datos.correo,
                        nombre: datos.nombre,
                        rol: datos.rol,
                        estado: datos.estado,
                    },
                    p_solicitud: solicitudId,
                }
            );

            if (errorRpc) {
                const { error: errorCleanup } = await supabase.auth.admin.deleteUser(authData.user.id);
                if (errorCleanup) {
                    throw new Error(
                        `${errorRpc.message} Además no se pudo revertir la cuenta Auth creada (${datos.correo}).`
                    );
                }
                throw new Error(errorRpc.message);
            }

            return respuestaOk(perfilCreado);
        }

        if (accion === "actualizar") {
            const id = limpiarTexto(body.id);
            if (!id) throw new Error("No se recibió el usuario a actualizar.");

            const perfilObjetivo = await obtenerPerfilObjetivo(clinicaId, id);
            const datos = obtenerDatosUsuario(body, false);

            if (perfilObjetivo.id === perfil.id && (datos.estado !== "Activo" || datos.rol !== "ADMIN")) {
                throw new Error("No podés desactivar ni cambiar el rol de tu propio usuario.");
            }

            await verificarDuplicados({
                clinicaId,
                usuario: datos.usuario,
                correo: datos.correo,
                excluirId: id,
            });

            let authActualizado = false;
            if (perfilObjetivo.auth_user_id) {
                const updatePayload: {
                    email: string;
                    user_metadata: Record<string, unknown>;
                    password?: string;
                } = {
                    email: datos.correo,
                    user_metadata: {
                        nombre: datos.nombre,
                        usuario: datos.usuario,
                    },
                };

                if (datos.password) updatePayload.password = datos.password;

                const { error: authError } = await supabase.auth.admin.updateUserById(
                    perfilObjetivo.auth_user_id,
                    updatePayload
                );

                if (authError) throw new Error(authError.message);
                authActualizado = true;
            }

            const { data: perfilActualizado, error: errorRpc } = await supabaseSesion.rpc(
                "gestionar_usuario_clinica",
                {
                    p_accion: "actualizar",
                    p_datos: {
                        id,
                        usuario: datos.usuario,
                        correo: datos.correo,
                        nombre: datos.nombre,
                        rol: datos.rol,
                        estado: datos.estado,
                    },
                    p_solicitud: solicitudId,
                }
            );

            if (errorRpc) {
                if (authActualizado && perfilObjetivo.auth_user_id) {
                    const { error: errorRevert } = await supabase.auth.admin.updateUserById(
                        perfilObjetivo.auth_user_id,
                        {
                            email: perfilObjetivo.correo,
                            user_metadata: {
                                nombre: perfilObjetivo.nombre,
                                usuario: perfilObjetivo.usuario,
                            },
                        }
                    );
                    if (errorRevert) {
                        throw new Error(
                            `${errorRpc.message} No se pudo revertir el cambio en Auth; revisá las credenciales del usuario.`
                        );
                    }
                }
                throw new Error(errorRpc.message);
            }

            return respuestaOk(perfilActualizado);
        }

        if (accion === "cambiar_estado") {
            const id = limpiarTexto(body.id);
            const estado = limpiarTexto(body.estado);

            if (!id) throw new Error("No se recibió el usuario.");
            if (!validarEstado(estado)) throw new Error("Estado inválido.");

            const perfilObjetivo = await obtenerPerfilObjetivo(clinicaId, id);

            if (
                perfilObjetivo.auth_user_id &&
                perfilObjetivo.auth_user_id === perfil.auth_user_id &&
                estado === "Inactivo"
            ) {
                throw new Error("No podés desactivar tu propio usuario mientras estás conectado.");
            }

            const { data: perfilActualizado, error: errorRpc } = await supabaseSesion.rpc(
                "gestionar_usuario_clinica",
                {
                    p_accion: "cambiar_estado",
                    p_datos: { id, estado },
                    p_solicitud: solicitudId,
                }
            );

            if (errorRpc) throw new Error(errorRpc.message);

            return respuestaOk(perfilActualizado);
        }

        if (accion === "generar_password") {
            const id = limpiarTexto(body.id);
            if (!id) throw new Error("No se recibió el usuario.");

            const perfilObjetivo = await obtenerPerfilObjetivo(clinicaId, id);

            if (!perfilObjetivo.auth_user_id) {
                throw new Error("Este perfil no tiene usuario Auth asociado.");
            }

            const password = generarPasswordTemporal();

            const { error: authError } = await supabase.auth.admin.updateUserById(
                perfilObjetivo.auth_user_id,
                {
                    password,
                    user_metadata: {
                        nombre: perfilObjetivo.nombre,
                        usuario: perfilObjetivo.usuario,
                    },
                }
            );

            if (authError) throw new Error(authError.message);

            const { error: errorAuditoria } = await supabaseSesion.rpc(
                "gestionar_usuario_clinica",
                {
                    p_accion: "auditar_password",
                    p_datos: { id },
                    p_solicitud: solicitudId,
                }
            );

            if (errorAuditoria) {
                return NextResponse.json(
                    {
                        ok: true,
                        data: { password },
                        advertencia:
                            "La contraseña temporal se actualizó en Auth, pero no se pudo registrar la auditoría. Reintentá o informá al administrador.",
                    },
                    { headers: { "Cache-Control": "no-store" } }
                );
            }

            return respuestaOk({ password });
        }

        return respuestaError("Acción no reconocida.", 400);
    } catch (errorActual) {
        const mensaje =
            errorActual instanceof Error
                ? errorActual.message
                : "No se pudo procesar la administración de usuarios.";

        return respuestaError(mensaje, errorActual instanceof ErrorAcceso ? errorActual.status : 400);
    }
}
