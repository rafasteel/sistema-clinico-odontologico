export type RolSistema = "SUPER_ADMIN" | "ADMIN" | "DOCTOR" | "RECEPCION" | "CAJA";
const clinicos: readonly RolSistema[] = ["ADMIN", "DOCTOR", "RECEPCION"];
const cobros: readonly RolSistema[] = ["ADMIN", "RECEPCION", "CAJA"];
const todos: readonly RolSistema[] = [...clinicos, "CAJA"];

// La navegación usa la misma matriz que las acciones; RLS/RPC siguen autorizando cada solicitud.
export const rutasPorRol: Record<string, readonly RolSistema[]> = {
    "/inicio": todos, "/dashboard": todos, "/busqueda": todos, "/notificaciones": todos,
    "/agenda": clinicos, "/calendario": clinicos, "/pacientes": clinicos,
    "/presupuestos": clinicos, "/doctores-servicios": clinicos, "/laboratorio": clinicos,
    "/caja": cobros, "/cuentas-cobrar": cobros, "/reporte-creditos": cobros,
    "/abonos": cobros, "/recibos": todos, "/estado-cuenta": clinicos,
    "/notas": clinicos, "/expediente": clinicos,
    "/cierre-caja": ["ADMIN", "CAJA"], "/gastos": ["ADMIN", "CAJA"],
    "/reportes": ["ADMIN"], "/exportaciones": ["ADMIN"], "/respaldo": ["ADMIN"],
    "/inventario": ["ADMIN"], "/proveedores": ["ADMIN"], "/administracion": ["ADMIN"],
    "/auditoria": ["ADMIN"], "/configuracion": ["ADMIN"], "/super-admin": ["SUPER_ADMIN"],
    "/constancias": clinicos, "/consentimientos": clinicos, "/ordenes-estudio": clinicos,
    "/recetas": clinicos, "/tratamientos": clinicos,
};
export function puedeAccederRuta(rol: string | undefined, ruta: string) {
    const base = `/${ruta.split("?")[0].split("/").filter(Boolean)[0] || ""}`;
    return !!rol && !!rutasPorRol[base]?.some((permitido) => permitido === rol);
}
export function puedeGestionarCatalogos(rol?: string) { return rol === "ADMIN"; }
export function puedeConvertirPresupuesto(rol?: string) { return rol === "ADMIN" || rol === "RECEPCION"; }
export function puedeEliminarPresupuesto(rol?: string) { return rol === "ADMIN"; }

const lecturas: Record<string, readonly RolSistema[]> = {
    pacientes: clinicos, citas: clinicos, doctores: clinicos, servicios: clinicos,
    notas: clinicos, tratamientos: clinicos, recetas: clinicos,
    ventas: todos, cuentasCobrar: todos, productos: cobros,
    proveedores: ["ADMIN", "CAJA"], cuentasPagar: ["ADMIN", "CAJA"],
    gastos: ["ADMIN", "CAJA"], cierres: ["ADMIN", "CAJA"], presupuestos: todos, documentos: todos,
};
export function puedeConsultar(rol: string, recurso: string) {
    return !!lecturas[recurso]?.some((permitido) => permitido === rol);
}
export function consultarSegunRol<T>(rol: string, recurso: string, consulta: () => Promise<T[]>): Promise<T[]> {
    return puedeConsultar(rol, recurso) ? consulta() : Promise.resolve([]);
}
