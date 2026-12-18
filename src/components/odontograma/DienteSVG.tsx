"use client";

import type {
    CaraDentalSupabase,
    DenticionSupabase,
    EstadoDentalSupabase,
    PiezaDentalSupabase,
} from "@/lib/supabase/odontograma";

export type CaraDental = CaraDentalSupabase;
export type Denticion = DenticionSupabase;
export type EstadoDental = EstadoDentalSupabase;
export type PiezaDental = PiezaDentalSupabase;

export type ConfigEstadoDental = {
    estado: EstadoDental;
    label: string;
    corto: string;
    categoria: "superficie" | "pieza";
    fill: string;
    stroke: string;
    badgeBg: string;
    badgeText: string;
    dot: string;
    descripcion: string;
};

export const ESTADOS_DENTALES: ConfigEstadoDental[] = [
    {
        estado: "Caries",
        label: "Caries",
        corto: "CAR",
        categoria: "superficie",
        fill: "#ef4444",
        stroke: "#b91c1c",
        badgeBg: "bg-red-50 border-red-200",
        badgeText: "text-red-700",
        dot: "#ef4444",
        descripcion: "Lesión cariosa activa",
    },
    {
        estado: "Resina",
        label: "Resina / Obturación",
        corto: "RES",
        categoria: "superficie",
        fill: "#2563eb",
        stroke: "#1d4ed8",
        badgeBg: "bg-blue-50 border-blue-200",
        badgeText: "text-blue-700",
        dot: "#2563eb",
        descripcion: "Restauración estética con resina",
    },
    {
        estado: "Sellante",
        label: "Sellante",
        corto: "SEL",
        categoria: "superficie",
        fill: "#10b981",
        stroke: "#047857",
        badgeBg: "bg-emerald-50 border-emerald-200",
        badgeText: "text-emerald-700",
        dot: "#10b981",
        descripcion: "Sellante preventivo de fosas y fisuras",
    },
    {
        estado: "Fractura",
        label: "Fractura",
        corto: "FRA",
        categoria: "superficie",
        fill: "#f97316",
        stroke: "#c2410c",
        badgeBg: "bg-orange-50 border-orange-200",
        badgeText: "text-orange-700",
        dot: "#f97316",
        descripcion: "Fractura coronaria o de borde",
    },
    {
        estado: "Observación",
        label: "Observación",
        corto: "OBS",
        categoria: "superficie",
        fill: "#6366f1",
        stroke: "#4338ca",
        badgeBg: "bg-indigo-50 border-indigo-200",
        badgeText: "text-indigo-700",
        dot: "#6366f1",
        descripcion: "Hallazgo en control o seguimiento",
    },
    {
        estado: "Corona",
        label: "Corona",
        corto: "COR",
        categoria: "pieza",
        fill: "#f59e0b",
        stroke: "#b45309",
        badgeBg: "bg-amber-50 border-amber-200",
        badgeText: "text-amber-800",
        dot: "#f59e0b",
        descripcion: "Prótesis fija / corona completa",
    },
    {
        estado: "Endodoncia",
        label: "Endodoncia",
        corto: "END",
        categoria: "pieza",
        fill: "#9333ea",
        stroke: "#6b21a8",
        badgeBg: "bg-purple-50 border-purple-200",
        badgeText: "text-purple-700",
        dot: "#9333ea",
        descripcion: "Tratamiento de conducto radicular",
    },
    {
        estado: "Extracción",
        label: "Extracción indicada",
        corto: "EXT",
        categoria: "pieza",
        fill: "#dc2626",
        stroke: "#991b1b",
        badgeBg: "bg-rose-50 border-rose-200",
        badgeText: "text-rose-700",
        dot: "#dc2626",
        descripcion: "Pieza indicada para exodoncia",
    },
    {
        estado: "Ausente",
        label: "Ausente",
        corto: "AUS",
        categoria: "pieza",
        fill: "#94a3b8",
        stroke: "#475569",
        badgeBg: "bg-slate-100 border-slate-300",
        badgeText: "text-slate-600",
        dot: "#64748b",
        descripcion: "Pieza perdida o no erupcionada",
    },
    {
        estado: "Implante",
        label: "Implante",
        corto: "IMP",
        categoria: "pieza",
        fill: "#0891b2",
        stroke: "#155e75",
        badgeBg: "bg-cyan-50 border-cyan-200",
        badgeText: "text-cyan-800",
        dot: "#0891b2",
        descripcion: "Implante dental osteointegrado",
    },
    {
        estado: "Sano",
        label: "Sano / Borrar",
        corto: "SAN",
        categoria: "superficie",
        fill: "#ffffff",
        stroke: "#cbd5e1",
        badgeBg: "bg-white border-slate-200",
        badgeText: "text-slate-700",
        dot: "#14b8a6",
        descripcion: "Restablecer a estado sano",
    },
];

export const MAPA_ESTADOS: Record<EstadoDental, ConfigEstadoDental> = Object.fromEntries(
    ESTADOS_DENTALES.map((item) => [item.estado, item])
) as Record<EstadoDental, ConfigEstadoDental>;

export const ESTADOS_PIEZA_COMPLETA = new Set<EstadoDental>([
    "Ausente",
    "Extracción",
    "Corona",
    "Endodoncia",
    "Implante",
]);

/**
 * Devuelve el nombre anatómico real de cada cara según arcada y cuadrante FDI:
 * - En arcada superior: sup = Vestibular, inf = Palatino
 * - En arcada inferior: inf = Vestibular, sup = Lingual
 * - En cuadrantes derechos (1, 4, 5, 8): der = Mesial (hacia línea media), izq = Distal
 * - En cuadrantes izquierdos (2, 3, 6, 7): izq = Mesial (hacia línea media), der = Distal
 * - En incisivos y caninos: centro = Incisal; en premolares y molares: centro = Oclusal
 */
export function nombreAnatomicoCara(pieza: Pick<PiezaDental, "codigo" | "arcada" | "tipo">, cara: CaraDental) {
    const q = pieza.codigo[0];
    const esDerecho = q === "1" || q === "4" || q === "5" || q === "8";
    const esAnterior = pieza.tipo === "Incisivo" || pieza.tipo === "Canino";

    if (cara === "centro") return esAnterior ? "Incisal" : "Oclusal";
    if (cara === "sup") return pieza.arcada === "Superior" ? "Vestibular" : "Lingual";
    if (cara === "inf") return pieza.arcada === "Superior" ? "Palatino" : "Vestibular";
    if (cara === "der") return esDerecho ? "Mesial" : "Distal";
    return esDerecho ? "Distal" : "Mesial";
}

export function siglaAnatomicaCara(pieza: Pick<PiezaDental, "codigo" | "arcada" | "tipo">, cara: CaraDental) {
    const nombre = nombreAnatomicoCara(pieza, cara);
    return nombre[0];
}

export function estadoDominantePieza(pieza: PiezaDental): EstadoDental | null {
    const valores = Object.values(pieza.caras);
    for (const especial of ["Ausente", "Extracción", "Implante", "Corona", "Endodoncia"] as EstadoDental[]) {
        if (valores.every((v) => v === especial) || valores.filter((v) => v === especial).length >= 3) {
            return especial;
        }
    }
    return null;
}

export function piezaTieneHallazgos(pieza: PiezaDental) {
    return Object.values(pieza.caras).some((v) => v !== "Sano");
}

function SiluetaAnatomica({
    pieza,
    dominante,
    tieneFractura,
    esCompacta,
}: {
    pieza: PiezaDental;
    dominante: EstadoDental | null;
    tieneFractura: boolean;
    esCompacta?: boolean;
}) {
    const esSuperior = pieza.arcada === "Superior";
    const esAusente = dominante === "Ausente";
    const esExtraccion = dominante === "Extracción";
    const esCorona = dominante === "Corona";
    const esEndodoncia = dominante === "Endodoncia";
    const esImplante = dominante === "Implante";
    const gradId = `enamel-${pieza.codigo}`;

    // Coordenadas dibujadas como diente SUPERIOR (raíz arriba y=4..28, corona abajo y=26..54);
    // para INFERIOR invertimos verticalmente en torno a y=29.
    const transform = esSuperior ? undefined : "translate(0, 58) scale(1, -1)";
    const opacidadDiente = esAusente ? 0.28 : 1;

    const renderRaices = () => {
        if (esImplante) {
            return (
                <g>
                    <rect x="19" y="6" width="10" height="22" rx="2.5" fill="#cffafe" stroke="#0891b2" strokeWidth="1.5" />
                    <line x1="18" y1="11" x2="30" y2="11" stroke="#0891b2" strokeWidth="1.4" />
                    <line x1="18" y1="15.5" x2="30" y2="15.5" stroke="#0891b2" strokeWidth="1.4" />
                    <line x1="18" y1="20" x2="30" y2="20" stroke="#0891b2" strokeWidth="1.4" />
                    <line x1="18" y1="24.5" x2="30" y2="24.5" stroke="#0891b2" strokeWidth="1.4" />
                </g>
            );
        }

        if (pieza.tipo === "Molar") {
            return (
                <g>
                    <path
                        d="M11 29 C9 19, 10 8, 15 6 C18 5, 19 14, 21 22 C22 14, 24 5, 27 6 C29 7, 30 14, 31 22 C33 14, 35 6, 38 7 C40 9, 39 20, 37 29 Z"
                        fill="#f8fafc"
                        stroke="#94a3b8"
                        strokeWidth="1.3"
                        strokeLinejoin="round"
                    />
                    {esEndodoncia && (
                        <g stroke="#9333ea" strokeWidth="1.9" strokeLinecap="round">
                            <line x1="15.5" y1="10" x2="17" y2="33" />
                            <line x1="25" y1="9" x2="24" y2="34" />
                            <line x1="35" y1="10" x2="32" y2="33" />
                        </g>
                    )}
                </g>
            );
        }

        if (pieza.tipo === "Premolar") {
            return (
                <g>
                    <path
                        d="M15 29 C13 18, 15 7, 19 6 C22 6, 23 15, 24 21 C25 15, 27 6, 30 6 C33 7, 35 18, 33 29 Z"
                        fill="#f8fafc"
                        stroke="#94a3b8"
                        strokeWidth="1.3"
                        strokeLinejoin="round"
                    />
                    {esEndodoncia && (
                        <g stroke="#9333ea" strokeWidth="1.9" strokeLinecap="round">
                            <line x1="19.5" y1="10" x2="21" y2="34" />
                            <line x1="29" y1="10" x2="27" y2="34" />
                        </g>
                    )}
                </g>
            );
        }

        if (pieza.tipo === "Canino") {
            return (
                <g>
                    <path
                        d="M17 29 C16 17, 20 4, 24 4 C28 4, 32 17, 31 29 Z"
                        fill="#f8fafc"
                        stroke="#94a3b8"
                        strokeWidth="1.3"
                        strokeLinejoin="round"
                    />
                    {esEndodoncia && (
                        <line x1="24" y1="8" x2="24" y2="36" stroke="#9333ea" strokeWidth="2.1" strokeLinecap="round" />
                    )}
                </g>
            );
        }

        // Incisivo
        return (
            <g>
                <path
                    d="M17 29 C16 19, 19 6, 24 6 C29 6, 32 19, 31 29 Z"
                    fill="#f8fafc"
                    stroke="#94a3b8"
                    strokeWidth="1.3"
                    strokeLinejoin="round"
                />
                {esEndodoncia && (
                    <line x1="24" y1="10" x2="24" y2="35" stroke="#9333ea" strokeWidth="2" strokeLinecap="round" />
                )}
            </g>
        );
    };

    const renderCorona = () => {
        const fillCorona = esCorona ? "#fef3c7" : `url(#${gradId})`;
        const strokeCorona = esCorona ? "#d97706" : "#64748b";
        const strokeWidthCorona = esCorona ? 2.2 : 1.45;

        if (pieza.tipo === "Molar") {
            return (
                <path
                    d="M9 32 C9 27, 13 26, 24 26 C35 26, 39 27, 39 32 C40 42, 38 52, 31 53 C28 53.5, 26 51, 24 51 C22 51, 20 53.5, 17 53 C10 52, 8 42, 9 32 Z"
                    fill={fillCorona}
                    stroke={strokeCorona}
                    strokeWidth={strokeWidthCorona}
                    strokeLinejoin="round"
                />
            );
        }
        if (pieza.tipo === "Premolar") {
            return (
                <path
                    d="M12 32 C12 27, 16 26, 24 26 C32 26, 36 27, 36 32 C37 42, 35 51, 28 53 C25.5 53.5, 24 51.5, 24 51.5 C24 51.5, 22.5 53.5, 20 53 C13 51, 11 42, 12 32 Z"
                    fill={fillCorona}
                    stroke={strokeCorona}
                    strokeWidth={strokeWidthCorona}
                    strokeLinejoin="round"
                />
            );
        }
        if (pieza.tipo === "Canino") {
            return (
                <path
                    d="M14 31 C14 27, 18 26, 24 26 C30 26, 34 27, 34 31 C35 41, 31 50, 24 54 C17 50, 13 41, 14 31 Z"
                    fill={fillCorona}
                    stroke={strokeCorona}
                    strokeWidth={strokeWidthCorona}
                    strokeLinejoin="round"
                />
            );
        }
        // Incisivo
        return (
            <path
                d="M13 31 C13 27, 17 26, 24 26 C31 26, 35 27, 35 31 C35.5 41, 34.5 51, 32 52.5 C27 53.5, 21 53.5, 16 52.5 C13.5 51, 12.5 41, 13 31 Z"
                fill={fillCorona}
                stroke={strokeCorona}
                strokeWidth={strokeWidthCorona}
                strokeLinejoin="round"
            />
        );
    };

    return (
        <svg
            viewBox="0 0 48 58"
            className={esCompacta ? "h-12 w-10" : "h-14 w-11"}
            aria-hidden="true"
        >
            <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="100%" stopColor="#e2e8f0" />
                </linearGradient>
            </defs>

            <g transform={transform} opacity={opacidadDiente}>
                {renderRaices()}
                {renderCorona()}
                {/* Surco sutil anatómico en corona */}
                {!esCorona && (
                    <path
                        d="M18 40 Q24 43 30 40"
                        fill="none"
                        stroke="#cbd5e1"
                        strokeWidth="1.1"
                        strokeLinecap="round"
                    />
                )}
            </g>

            {/* Simbología odontológica internacional sobre la pieza */}
            {esAusente && (
                <line
                    x1="8"
                    y1="29"
                    x2="40"
                    y2="29"
                    stroke="#64748b"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                />
            )}

            {esExtraccion && (
                <g stroke="#dc2626" strokeWidth="3.2" strokeLinecap="round">
                    <line x1="10" y1="12" x2="38" y2="46" />
                    <line x1="38" y1="12" x2="10" y2="46" />
                </g>
            )}

            {tieneFractura && !esAusente && (
                <polyline
                    points={esSuperior ? "14,34 22,41 19,46 31,52" : "14,24 22,17 19,12 31,6"}
                    fill="none"
                    stroke="#ea580c"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            )}
        </svg>
    );
}

/**
 * Esquema geométrico circular de 5 superficies (estándar FDI):
 * - Anillo dividido en 4 trapecios curvos (sup, der, inf, izq) + círculo central (centro)
 */
const RUTAS_5_CARAS: Record<CaraDental, string> = {
    sup: "M 18.6 18.6 A 32 32 0 0 1 61.4 18.6 L 51.3 28.7 A 16 16 0 0 0 28.7 28.7 Z",
    der: "M 61.4 18.6 A 32 32 0 0 1 61.4 61.4 L 51.3 51.3 A 16 16 0 0 0 51.3 28.7 Z",
    inf: "M 61.4 61.4 A 32 32 0 0 1 18.6 61.4 L 28.7 51.3 A 16 16 0 0 0 51.3 51.3 Z",
    izq: "M 18.6 61.4 A 32 32 0 0 1 18.6 18.6 L 28.7 28.7 A 16 16 0 0 0 28.7 51.3 Z",
    centro: "",
};

type DienteCardProps = {
    pieza: PiezaDental;
    seleccionada: boolean;
    caraSeleccionada: CaraDental | null;
    esCompacta?: boolean;
    onClickPieza: (codigo: string) => void;
    onClickCara: (codigo: string, cara: CaraDental) => void;
};

export function DienteOdontograma({
    pieza,
    seleccionada,
    caraSeleccionada,
    esCompacta = false,
    onClickPieza,
    onClickCara,
}: DienteCardProps) {
    const esSuperior = pieza.arcada === "Superior";
    const dominante = estadoDominantePieza(pieza);
    const tieneHallazgo = piezaTieneHallazgos(pieza);
    const tieneFractura = Object.values(pieza.caras).includes("Fractura");

    const renderEsquema5Caras = () => (
        <svg
            viewBox="0 0 80 80"
            className={esCompacta ? "h-11 w-11" : "h-12 w-12"}
            role="group"
            aria-label={`Superficies pieza ${pieza.codigo}`}
        >
            {(["sup", "der", "inf", "izq"] as CaraDental[]).map((cara) => {
                const estado = pieza.caras[cara];
                const cfg = MAPA_ESTADOS[estado];
                const activa = seleccionada && caraSeleccionada === cara;
                const esSano = estado === "Sano";
                const titulo = `Pieza ${pieza.codigo} · ${nombreAnatomicoCara(pieza, cara)} (${estado})`;

                return (
                    <path
                        key={cara}
                        d={RUTAS_5_CARAS[cara]}
                        fill={esSano ? "#ffffff" : cfg.fill}
                        stroke={activa ? "#0f766e" : esSano ? "#94a3b8" : cfg.stroke}
                        strokeWidth={activa ? 3.2 : 1.7}
                        className="cursor-pointer transition-opacity hover:opacity-80"
                        onClick={(e) => {
                            e.stopPropagation();
                            onClickCara(pieza.codigo, cara);
                        }}
                    >
                        <title>{titulo}</title>
                    </path>
                );
            })}

            {(() => {
                const estado = pieza.caras.centro;
                const cfg = MAPA_ESTADOS[estado];
                const activa = seleccionada && caraSeleccionada === "centro";
                const esSano = estado === "Sano";
                const titulo = `Pieza ${pieza.codigo} · ${nombreAnatomicoCara(pieza, "centro")} (${estado})`;
                return (
                    <circle
                        cx="40"
                        cy="40"
                        r="15.5"
                        fill={esSano ? "#ffffff" : cfg.fill}
                        stroke={activa ? "#0f766e" : esSano ? "#94a3b8" : cfg.stroke}
                        strokeWidth={activa ? 3.2 : 1.7}
                        className="cursor-pointer transition-opacity hover:opacity-80"
                        onClick={(e) => {
                            e.stopPropagation();
                            onClickCara(pieza.codigo, "centro");
                        }}
                    >
                        <title>{titulo}</title>
                    </circle>
                );
            })()}
        </svg>
    );

    const etiquetaNumero = (
        <button
            type="button"
            onClick={() => onClickPieza(pieza.codigo)}
            className={`mono inline-flex items-center justify-center rounded-lg px-2 py-0.5 text-[11px] font-bold transition ${
                seleccionada
                    ? "bg-teal-600 text-white shadow-xs"
                    : tieneHallazgo
                    ? "bg-slate-800 text-white hover:bg-slate-700"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
            title={`${pieza.codigo} · ${pieza.nombre}`}
        >
            {pieza.codigo}
        </button>
    );

    return (
        <div
            onClick={() => onClickPieza(pieza.codigo)}
            className={`group relative flex cursor-pointer flex-col items-center gap-1 rounded-2xl border px-1.5 py-2 transition ${
                seleccionada
                    ? "border-teal-400 bg-teal-50/70 shadow-sm ring-1 ring-teal-300"
                    : tieneHallazgo
                    ? "border-slate-200 bg-white hover:border-teal-300 hover:bg-slate-50/60"
                    : "border-transparent bg-white/60 hover:border-slate-200 hover:bg-white"
            }`}
        >
            {pieza.nota?.trim() && (
                <span
                    className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-500"
                    title={`Nota: ${pieza.nota}`}
                />
            )}

            {esSuperior ? (
                <>
                    {etiquetaNumero}
                    <SiluetaAnatomica
                        pieza={pieza}
                        dominante={dominante}
                        tieneFractura={tieneFractura}
                        esCompacta={esCompacta}
                    />
                    {renderEsquema5Caras()}
                </>
            ) : (
                <>
                    {renderEsquema5Caras()}
                    <SiluetaAnatomica
                        pieza={pieza}
                        dominante={dominante}
                        tieneFractura={tieneFractura}
                        esCompacta={esCompacta}
                    />
                    {etiquetaNumero}
                </>
            )}
        </div>
    );
}

/**
 * Vista ampliada interactiva para el panel inspector de la pieza seleccionada
 */
export function DienteInspectorSVG({
    pieza,
    caraSeleccionada,
    onClickCara,
}: {
    pieza: PiezaDental;
    caraSeleccionada: CaraDental;
    onClickCara: (cara: CaraDental) => void;
}) {
    const posEtiquetas: Record<CaraDental, { x: number; y: number }> = {
        sup: { x: 40, y: 17.5 },
        der: { x: 63.5, y: 42 },
        inf: { x: 40, y: 66.5 },
        izq: { x: 16.5, y: 42 },
        centro: { x: 40, y: 42 },
    };

    return (
        <svg viewBox="0 0 80 80" className="mx-auto h-40 w-40 select-none">
            {(["sup", "der", "inf", "izq"] as CaraDental[]).map((cara) => {
                const estado = pieza.caras[cara];
                const cfg = MAPA_ESTADOS[estado];
                const activa = caraSeleccionada === cara;
                const esSano = estado === "Sano";
                const pos = posEtiquetas[cara];
                return (
                    <g
                        key={cara}
                        className="cursor-pointer"
                        onClick={() => onClickCara(cara)}
                    >
                        <path
                            d={RUTAS_5_CARAS[cara]}
                            fill={esSano ? "#f8fafc" : cfg.fill}
                            stroke={activa ? "#0f766e" : esSano ? "#94a3b8" : cfg.stroke}
                            strokeWidth={activa ? 3 : 1.5}
                            className="transition-opacity hover:opacity-85"
                        >
                            <title>{`${nombreAnatomicoCara(pieza, cara)}: ${estado}`}</title>
                        </path>
                        <text
                            x={pos.x}
                            y={pos.y}
                            textAnchor="middle"
                            fontSize="7.5"
                            fontWeight="800"
                            fill={esSano ? "#475569" : "#ffffff"}
                            pointerEvents="none"
                        >
                            {siglaAnatomicaCara(pieza, cara)}
                        </text>
                    </g>
                );
            })}

            {(() => {
                const estado = pieza.caras.centro;
                const cfg = MAPA_ESTADOS[estado];
                const activa = caraSeleccionada === "centro";
                const esSano = estado === "Sano";
                return (
                    <g className="cursor-pointer" onClick={() => onClickCara("centro")}>
                        <circle
                            cx="40"
                            cy="40"
                            r="15.5"
                            fill={esSano ? "#f8fafc" : cfg.fill}
                            stroke={activa ? "#0f766e" : esSano ? "#94a3b8" : cfg.stroke}
                            strokeWidth={activa ? 3 : 1.5}
                            className="transition-opacity hover:opacity-85"
                        >
                            <title>{`${nombreAnatomicoCara(pieza, "centro")}: ${estado}`}</title>
                        </circle>
                        <text
                            x="40"
                            y="42.5"
                            textAnchor="middle"
                            fontSize="8"
                            fontWeight="800"
                            fill={esSano ? "#475569" : "#ffffff"}
                            pointerEvents="none"
                        >
                            {siglaAnatomicaCara(pieza, "centro")}
                        </text>
                    </g>
                );
            })()}
        </svg>
    );
}
