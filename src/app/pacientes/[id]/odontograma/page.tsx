"use client";

import { useCargaInicial } from "@/hooks/useCargaInicial";
import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
    AlertTriangle,
    ArrowLeft,
    CalendarPlus,
    Check,
    CheckCircle2,
    ClipboardList,
    Eraser,
    FileText,
    HeartPulse,
    History,
    Loader2,
    MousePointer2,
    RotateCcw,
    Save,
    Sparkles,
    Trash2,
    Undo2,
    X,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import { usePerfilSistema } from "@/components/AccesoSistema";
import {
    DienteInspectorSVG,
    DienteOdontograma,
    ESTADOS_DENTALES,
    ESTADOS_PIEZA_COMPLETA,
    MAPA_ESTADOS,
    nombreAnatomicoCara,
    piezaTieneHallazgos,
    type CaraDental,
    type EstadoDental,
    type PiezaDental,
} from "@/components/odontograma/DienteSVG";
import {
    ConfiguracionClinica,
    CONFIGURACION_PREDETERMINADA,
    obtenerConfiguracionClinica,
} from "@/lib/configuracionClinica";
import { obtenerConfiguracionClinicaSupabase } from "@/lib/supabase/configuracionClinica";
import { obtenerPacienteSupabase, type PacienteSupabase } from "@/lib/supabase/pacientes";
import {
    listarDoctoresSupabase,
    listarServiciosSupabase,
    type DoctorSupabase,
    type ServicioSupabase,
} from "@/lib/supabase/doctoresServicios";
import { crearCitasSupabase } from "@/lib/supabase/citas";
import { crearTratamientoSupabase } from "@/lib/supabase/perfilPaciente";
import { crearPresupuestoSupabase } from "@/lib/supabase/presupuestos";
import {
    guardarOdontogramaSupabase,
    obtenerOdontogramaSupabase,
    type HistorialOdontogramaSupabase,
    type OdontogramaPacienteSupabase,
} from "@/lib/supabase/odontograma";

type HerramientaActiva = EstadoDental | "Inspeccionar";
type VistaDenticion = "Permanente" | "Temporal" | "Mixta";
type CuadranteFiltro = "Todos" | "Q1" | "Q2" | "Q4" | "Q3";
type TabPanel = "pieza" | "hallazgos" | "historial";

type FormularioCitaTratamiento = {
    doctorId: string;
    servicioId: string;
    servicioNombre: string;
    fecha: string;
    hora: string;
    costo: string;
    observaciones: string;
};

type TratamientoPendienteAgenda = {
    tratamientoId: string;
    presupuestoId: string;
    nombreTratamiento: string;
    descripcion: string;
    total: number;
    piezaCodigo: string;
    cara: CaraDental;
    estadoDental: EstadoDental;
};

const PROCEDIMIENTOS_SUGERIDOS: Record<
    EstadoDental,
    { nombre: string; descripcion: string; costo: number }
> = {
    Sano: { nombre: "Evaluación odontológica", descripcion: "Revisión clínica preventiva.", costo: 500 },
    Caries: { nombre: "Restauración con resina", descripcion: "Eliminación de caries y obturación estética.", costo: 1200 },
    Resina: { nombre: "Control / recambio de resina", descripcion: "Pulido o reparación de restauración.", costo: 900 },
    Corona: { nombre: "Corona dental", descripcion: "Rehabilitación protésica con corona.", costo: 8500 },
    Ausente: { nombre: "Reemplazo de pieza ausente", descripcion: "Valoración de prótesis, puente o implante.", costo: 0 },
    Extracción: { nombre: "Extracción dental", descripcion: "Exodoncia indicada en odontograma.", costo: 1500 },
    Endodoncia: { nombre: "Endodoncia", descripcion: "Tratamiento de conducto radicular.", costo: 5500 },
    Implante: { nombre: "Implante dental", descripcion: "Colocación de implante osteointegrado.", costo: 18000 },
    Fractura: { nombre: "Reconstrucción dental", descripcion: "Restauración coronaria por fractura.", costo: 2500 },
    Sellante: { nombre: "Sellante dental", descripcion: "Sellante preventivo de fosas y fisuras.", costo: 700 },
    Observación: { nombre: "Seguimiento clínico", descripcion: "Control evolutivo de la pieza.", costo: 500 },
};

const FDI_PIEZAS: Omit<PiezaDental, "caras" | "nota" | "actualizadoEn">[] = [
    { codigo: "18", numeroLegacy: 1, nombre: "Tercer molar superior derecho", tipo: "Molar", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Permanente" },
    { codigo: "17", numeroLegacy: 2, nombre: "Segundo molar superior derecho", tipo: "Molar", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Permanente" },
    { codigo: "16", numeroLegacy: 3, nombre: "Primer molar superior derecho", tipo: "Molar", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Permanente" },
    { codigo: "15", numeroLegacy: 4, nombre: "Segundo premolar superior derecho", tipo: "Premolar", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Permanente" },
    { codigo: "14", numeroLegacy: 5, nombre: "Primer premolar superior derecho", tipo: "Premolar", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Permanente" },
    { codigo: "13", numeroLegacy: 6, nombre: "Canino superior derecho", tipo: "Canino", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Permanente" },
    { codigo: "12", numeroLegacy: 7, nombre: "Incisivo lateral superior derecho", tipo: "Incisivo", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Permanente" },
    { codigo: "11", numeroLegacy: 8, nombre: "Incisivo central superior derecho", tipo: "Incisivo", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Permanente" },
    { codigo: "21", numeroLegacy: 9, nombre: "Incisivo central superior izquierdo", tipo: "Incisivo", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Permanente" },
    { codigo: "22", numeroLegacy: 10, nombre: "Incisivo lateral superior izquierdo", tipo: "Incisivo", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Permanente" },
    { codigo: "23", numeroLegacy: 11, nombre: "Canino superior izquierdo", tipo: "Canino", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Permanente" },
    { codigo: "24", numeroLegacy: 12, nombre: "Primer premolar superior izquierdo", tipo: "Premolar", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Permanente" },
    { codigo: "25", numeroLegacy: 13, nombre: "Segundo premolar superior izquierdo", tipo: "Premolar", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Permanente" },
    { codigo: "26", numeroLegacy: 14, nombre: "Primer molar superior izquierdo", tipo: "Molar", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Permanente" },
    { codigo: "27", numeroLegacy: 15, nombre: "Segundo molar superior izquierdo", tipo: "Molar", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Permanente" },
    { codigo: "28", numeroLegacy: 16, nombre: "Tercer molar superior izquierdo", tipo: "Molar", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Permanente" },

    { codigo: "48", numeroLegacy: 17, nombre: "Tercer molar inferior derecho", tipo: "Molar", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Permanente" },
    { codigo: "47", numeroLegacy: 18, nombre: "Segundo molar inferior derecho", tipo: "Molar", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Permanente" },
    { codigo: "46", numeroLegacy: 19, nombre: "Primer molar inferior derecho", tipo: "Molar", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Permanente" },
    { codigo: "45", numeroLegacy: 20, nombre: "Segundo premolar inferior derecho", tipo: "Premolar", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Permanente" },
    { codigo: "44", numeroLegacy: 21, nombre: "Primer premolar inferior derecho", tipo: "Premolar", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Permanente" },
    { codigo: "43", numeroLegacy: 22, nombre: "Canino inferior derecho", tipo: "Canino", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Permanente" },
    { codigo: "42", numeroLegacy: 23, nombre: "Incisivo lateral inferior derecho", tipo: "Incisivo", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Permanente" },
    { codigo: "41", numeroLegacy: 24, nombre: "Incisivo central inferior derecho", tipo: "Incisivo", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Permanente" },
    { codigo: "31", numeroLegacy: 25, nombre: "Incisivo central inferior izquierdo", tipo: "Incisivo", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Permanente" },
    { codigo: "32", numeroLegacy: 26, nombre: "Incisivo lateral inferior izquierdo", tipo: "Incisivo", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Permanente" },
    { codigo: "33", numeroLegacy: 27, nombre: "Canino inferior izquierdo", tipo: "Canino", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Permanente" },
    { codigo: "34", numeroLegacy: 28, nombre: "Primer premolar inferior izquierdo", tipo: "Premolar", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Permanente" },
    { codigo: "35", numeroLegacy: 29, nombre: "Segundo premolar inferior izquierdo", tipo: "Premolar", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Permanente" },
    { codigo: "36", numeroLegacy: 30, nombre: "Primer molar inferior izquierdo", tipo: "Molar", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Permanente" },
    { codigo: "37", numeroLegacy: 31, nombre: "Segundo molar inferior izquierdo", tipo: "Molar", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Permanente" },
    { codigo: "38", numeroLegacy: 32, nombre: "Tercer molar inferior izquierdo", tipo: "Molar", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Permanente" },

    { codigo: "55", numeroLegacy: 33, nombre: "Segundo molar temporal superior derecho", tipo: "Molar", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Temporal" },
    { codigo: "54", numeroLegacy: 34, nombre: "Primer molar temporal superior derecho", tipo: "Molar", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Temporal" },
    { codigo: "53", numeroLegacy: 35, nombre: "Canino temporal superior derecho", tipo: "Canino", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Temporal" },
    { codigo: "52", numeroLegacy: 36, nombre: "Incisivo lateral temporal superior derecho", tipo: "Incisivo", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Temporal" },
    { codigo: "51", numeroLegacy: 37, nombre: "Incisivo central temporal superior derecho", tipo: "Incisivo", arcada: "Superior", cuadrante: "Superior derecho", denticion: "Temporal" },
    { codigo: "61", numeroLegacy: 38, nombre: "Incisivo central temporal superior izquierdo", tipo: "Incisivo", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Temporal" },
    { codigo: "62", numeroLegacy: 39, nombre: "Incisivo lateral temporal superior izquierdo", tipo: "Incisivo", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Temporal" },
    { codigo: "63", numeroLegacy: 40, nombre: "Canino temporal superior izquierdo", tipo: "Canino", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Temporal" },
    { codigo: "64", numeroLegacy: 41, nombre: "Primer molar temporal superior izquierdo", tipo: "Molar", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Temporal" },
    { codigo: "65", numeroLegacy: 42, nombre: "Segundo molar temporal superior izquierdo", tipo: "Molar", arcada: "Superior", cuadrante: "Superior izquierdo", denticion: "Temporal" },

    { codigo: "85", numeroLegacy: 43, nombre: "Segundo molar temporal inferior derecho", tipo: "Molar", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Temporal" },
    { codigo: "84", numeroLegacy: 44, nombre: "Primer molar temporal inferior derecho", tipo: "Molar", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Temporal" },
    { codigo: "83", numeroLegacy: 45, nombre: "Canino temporal inferior derecho", tipo: "Canino", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Temporal" },
    { codigo: "82", numeroLegacy: 46, nombre: "Incisivo lateral temporal inferior derecho", tipo: "Incisivo", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Temporal" },
    { codigo: "81", numeroLegacy: 47, nombre: "Incisivo central temporal inferior derecho", tipo: "Incisivo", arcada: "Inferior", cuadrante: "Inferior derecho", denticion: "Temporal" },
    { codigo: "71", numeroLegacy: 48, nombre: "Incisivo central temporal inferior izquierdo", tipo: "Incisivo", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Temporal" },
    { codigo: "72", numeroLegacy: 49, nombre: "Incisivo lateral temporal inferior izquierdo", tipo: "Incisivo", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Temporal" },
    { codigo: "73", numeroLegacy: 50, nombre: "Canino temporal inferior izquierdo", tipo: "Canino", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Temporal" },
    { codigo: "74", numeroLegacy: 51, nombre: "Primer molar temporal inferior izquierdo", tipo: "Molar", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Temporal" },
    { codigo: "75", numeroLegacy: 52, nombre: "Segundo molar temporal inferior izquierdo", tipo: "Molar", arcada: "Inferior", cuadrante: "Inferior izquierdo", denticion: "Temporal" },
];

const crearCarasSanas = () => ({
    sup: "Sano" as EstadoDental,
    der: "Sano" as EstadoDental,
    inf: "Sano" as EstadoDental,
    izq: "Sano" as EstadoDental,
    centro: "Sano" as EstadoDental,
});

function fechaHoyLocal() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function horaActualLocal() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function fechaHoraTexto() {
    return `${fechaHoyLocal()} ${horaActualLocal()}`;
}

function crearOdontogramaBase(pacienteId: string): OdontogramaPacienteSupabase {
    return {
        pacienteId,
        version: 0,
        actualizadoEn: fechaHoraTexto(),
        piezas: FDI_PIEZAS.map((base) => ({
            ...base,
            caras: crearCarasSanas(),
            nota: "",
            actualizadoEn: "",
        })),
        historial: [],
    };
}

function normalizarOdontograma(
    pacienteId: string,
    remoto: OdontogramaPacienteSupabase | null
): OdontogramaPacienteSupabase {
    if (!remoto) return crearOdontogramaBase(pacienteId);
    const mapa = new Map(remoto.piezas.map((p) => [p.codigo, p]));
    return {
        pacienteId,
        version: remoto.version ?? 0,
        actualizadoEn: remoto.actualizadoEn || fechaHoraTexto(),
        piezas: FDI_PIEZAS.map((base) => {
            const existente = mapa.get(base.codigo);
            return {
                ...base,
                caras: {
                    ...crearCarasSanas(),
                    ...(existente?.caras || {}),
                },
                nota: existente?.nota || "",
                actualizadoEn: existente?.actualizadoEn || "",
            };
        }),
        historial: Array.isArray(remoto.historial) ? remoto.historial : [],
    };
}

function formatoMoneda(valor: number, simbolo = "C$") {
    return `${simbolo} ${(Number(valor) || 0).toLocaleString("es-NI", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

function primerEstadoHallazgo(pieza: PiezaDental): { cara: CaraDental; estado: EstadoDental } {
    for (const cara of ["centro", "sup", "der", "inf", "izq"] as CaraDental[]) {
        if (pieza.caras[cara] !== "Sano") {
            return { cara, estado: pieza.caras[cara] };
        }
    }
    return { cara: "centro", estado: "Sano" };
}

export default function OdontogramaPacientePage() {
    const params = useParams();
    const pacienteId = String(params?.id || "");
    const perfil = usePerfilSistema();

    const [configuracion, setConfiguracion] = useState<ConfiguracionClinica>(CONFIGURACION_PREDETERMINADA);
    const [paciente, setPaciente] = useState<PacienteSupabase | null>(null);
    const [doctores, setDoctores] = useState<DoctorSupabase[]>([]);
    const [servicios, setServicios] = useState<ServicioSupabase[]>([]);
    const [odontograma, setOdontograma] = useState<OdontogramaPacienteSupabase | null>(null);
    const [pilaDeshacer, setPilaDeshacer] = useState<OdontogramaPacienteSupabase[]>([]);

    // Controles interactivos
    const [vistaDenticion, setVistaDenticion] = useState<VistaDenticion>("Permanente");
    const [cuadranteFiltro, setCuadranteFiltro] = useState<CuadranteFiltro>("Todos");
    const [herramienta, setHerramienta] = useState<HerramientaActiva>("Caries");
    const [piezaSeleccionada, setPiezaSeleccionada] = useState<string>("16");
    const [caraSeleccionada, setCaraSeleccionada] = useState<CaraDental>("centro");
    const [tabPanel, setTabPanel] = useState<TabPanel>("pieza");

    // Estado de guardado optimista + auto-guardado
    const [cargando, setCargando] = useState(true);
    const [hayCambiosPendientes, setHayCambiosPendientes] = useState(false);
    const [guardandoOdontograma, setGuardandoOdontograma] = useState(false);
    const [ultimoGuardado, setUltimoGuardado] = useState("");
    const [error, setError] = useState("");
    const [aviso, setAviso] = useState("");

    // Nota y plan de la pieza activa
    const [notaEdicion, setNotaEdicion] = useState("");
    const [procedimientoNombre, setProcedimientoNombre] = useState("Restauración con resina");
    const [procedimientoCosto, setProcedimientoCosto] = useState("1200");
    const [procedimientoDescripcion, setProcedimientoDescripcion] = useState("");
    const [procesandoAccion, setProcesandoAccion] = useState(false);

    // Modal cita vinculada al tratamiento
    const [modalCitaAbierto, setModalCitaAbierto] = useState(false);
    const [tratamientoPendienteAgenda, setTratamientoPendienteAgenda] =
        useState<TratamientoPendienteAgenda | null>(null);
    const [formularioCita, setFormularioCita] = useState<FormularioCitaTratamiento>({
        doctorId: "",
        servicioId: "",
        servicioNombre: "",
        fecha: fechaHoyLocal(),
        hora: "09:00",
        costo: "0",
        observaciones: "",
    });

    const odontogramaRef = useRef<OdontogramaPacienteSupabase | null>(null);
    const cambiosPendientesRef = useRef(false);
    const guardandoRef = useRef(false);
    const timerGuardadoRef = useRef<number | null>(null);

    const sincronizarFormularioProcedimiento = (estado: EstadoDental, listaServicios = servicios) => {
        const sugerido = PROCEDIMIENTOS_SUGERIDOS[estado] || PROCEDIMIENTOS_SUGERIDOS.Observación;
        const coincidencia = listaServicios.find(
            (s) =>
                s.estado === "Activo" &&
                s.nombre.toLowerCase().includes(estado.toLowerCase().slice(0, 5))
        );
        setProcedimientoNombre(coincidencia?.nombre || sugerido.nombre);
        setProcedimientoCosto(String(coincidencia?.precio ?? sugerido.costo));
        setProcedimientoDescripcion(coincidencia?.descripcion || sugerido.descripcion);
    };

    async function cargarDatos() {
        if (!pacienteId) return;
        setCargando(true);
        setError("");
        try {
            const [configRes, pacRes, odoRes, docsRes, servsRes] = await Promise.all([
                obtenerConfiguracionClinicaSupabase().catch(() => obtenerConfiguracionClinica()),
                obtenerPacienteSupabase(pacienteId),
                obtenerOdontogramaSupabase(pacienteId),
                listarDoctoresSupabase().catch(() => [] as DoctorSupabase[]),
                listarServiciosSupabase().catch(() => [] as ServicioSupabase[]),
            ]);
            setConfiguracion(configRes);
            setPaciente(pacRes);
            setDoctores(docsRes.filter((d) => d.estado === "Activo"));
            setServicios(servsRes.filter((s) => s.estado === "Activo"));

            const normalizado = normalizarOdontograma(pacienteId, odoRes);
            setOdontograma(normalizado);
            odontogramaRef.current = normalizado;
            setHayCambiosPendientes(false);
            cambiosPendientesRef.current = false;
            setPilaDeshacer([]);

            const primeraConHallazgo = normalizado.piezas.find(piezaTieneHallazgos);
            const inicial = primeraConHallazgo || normalizado.piezas.find((p) => p.codigo === "16") || normalizado.piezas[0];
            if (inicial) {
                setPiezaSeleccionada(inicial.codigo);
                const hall = primerEstadoHallazgo(inicial);
                setCaraSeleccionada(hall.cara);
                setNotaEdicion(inicial.nota || "");
                sincronizarFormularioProcedimiento(hall.estado, servsRes);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo cargar el odontograma.");
        } finally {
            setCargando(false);
        }
    }

    useCargaInicial(cargarDatos);

    async function persistirEnServidor() {
        const actual = odontogramaRef.current;
        if (!actual || guardandoRef.current || !cambiosPendientesRef.current) return;

        guardandoRef.current = true;
        setGuardandoOdontograma(true);
        setError("");
        const versionEnviada = actual;

        try {
            const guardado = await guardarOdontogramaSupabase(actual);
            if (!guardado) throw new Error("No se pudo confirmar el guardado.");
            const normalizado = normalizarOdontograma(pacienteId, guardado);

            // Si el usuario NO siguió editando mientras guardábamos, sincronizamos versión y limpiamos flag
            if (odontogramaRef.current === versionEnviada) {
                setOdontograma(normalizado);
                odontogramaRef.current = normalizado;
                setHayCambiosPendientes(false);
                cambiosPendientesRef.current = false;
            } else if (odontogramaRef.current) {
                // El usuario siguió pintando: adoptamos la nueva versión del servidor y reprogramamos guardado
                const actualizado = { ...odontogramaRef.current, version: normalizado.version };
                setOdontograma(actualizado);
                odontogramaRef.current = actualizado;
                programarAutoGuardado();
            }
            setUltimoGuardado(horaActualLocal());
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo guardar el odontograma.");
        } finally {
            guardandoRef.current = false;
            setGuardandoOdontograma(false);
        }
    }

    function programarAutoGuardado() {
        if (timerGuardadoRef.current) window.clearTimeout(timerGuardadoRef.current);
        timerGuardadoRef.current = window.setTimeout(() => {
            void persistirEnServidor();
        }, 1100);
    }

    useEffect(() => {
        return () => {
            if (timerGuardadoRef.current) window.clearTimeout(timerGuardadoRef.current);
        };
    }, []);

    function aplicarCambioLocal(
        transformar: (actual: OdontogramaPacienteSupabase) => OdontogramaPacienteSupabase
    ) {
        const actual = odontogramaRef.current;
        if (!actual) return;

        setPilaDeshacer((prev) => [actual, ...prev].slice(0, 20));
        const siguiente = transformar(actual);
        setOdontograma(siguiente);
        odontogramaRef.current = siguiente;
        setHayCambiosPendientes(true);
        cambiosPendientesRef.current = true;
        setAviso("");
        programarAutoGuardado();
    }

    function deshacerUltimoCambio() {
        if (pilaDeshacer.length === 0 || !odontogramaRef.current) return;
        const [anterior, ...resto] = pilaDeshacer;
        const restaurado = { ...anterior, version: odontogramaRef.current.version };
        setPilaDeshacer(resto);
        setOdontograma(restaurado);
        odontogramaRef.current = restaurado;
        setHayCambiosPendientes(true);
        cambiosPendientesRef.current = true;
        programarAutoGuardado();
    }

    const piezaActiva = useMemo(
        () => odontograma?.piezas.find((p) => p.codigo === piezaSeleccionada) || null,
        [odontograma, piezaSeleccionada]
    );

    const piezasConHallazgos = useMemo(
        () => (odontograma?.piezas || []).filter(piezaTieneHallazgos),
        [odontograma]
    );

    const resumenEstadisticas = useMemo(() => {
        const piezas = odontograma?.piezas || [];
        let caries = 0;
        let restauradas = 0;
        let ausentesOExt = 0;
        let protesisEndo = 0;
        for (const p of piezas) {
            const vals = Object.values(p.caras);
            if (vals.includes("Caries")) caries += 1;
            if (vals.includes("Resina") || vals.includes("Sellante")) restauradas += 1;
            if (vals.includes("Ausente") || vals.includes("Extracción")) ausentesOExt += 1;
            if (vals.includes("Corona") || vals.includes("Endodoncia") || vals.includes("Implante")) {
                protesisEndo += 1;
            }
        }
        return { caries, restauradas, ausentesOExt, protesisEndo };
    }, [odontograma]);

    function seleccionarPiezaEnPanel(codigo: string, cara?: CaraDental) {
        const pieza = odontogramaRef.current?.piezas.find((p) => p.codigo === codigo);
        if (!pieza) return;
        const caraDestino = cara || primerEstadoHallazgo(pieza).cara;
        setPiezaSeleccionada(codigo);
        setCaraSeleccionada(caraDestino);
        setNotaEdicion(pieza.nota || "");
        sincronizarFormularioProcedimiento(pieza.caras[caraDestino]);
    }

    function pintarSuperficie(codigo: string, cara: CaraDental, estado: EstadoDental) {
        aplicarCambioLocal((actual) => {
            const piezaObj = actual.piezas.find((p) => p.codigo === codigo);
            if (!piezaObj) return actual;
            const estadoActualCara = piezaObj.caras[cara];
            // Toggle inteligente: si volvés a tocar con el mismo estado, vuelve a Sano
            const estadoFinal: EstadoDental =
                estado !== "Sano" && estadoActualCara === estado ? "Sano" : estado;

            const nuevoEvento: HistorialOdontogramaSupabase = {
                id: crypto.randomUUID(),
                fecha: fechaHoyLocal(),
                hora: horaActualLocal(),
                piezaCodigo: codigo,
                piezaNumeroLegacy: piezaObj.numeroLegacy,
                cara,
                estado: estadoFinal,
                nota: "",
                usuarioNombre: perfil?.nombre || "Usuario clínico",
            };

            return {
                ...actual,
                actualizadoEn: fechaHoraTexto(),
                piezas: actual.piezas.map((p) =>
                    p.codigo !== codigo
                        ? p
                        : {
                              ...p,
                              caras: { ...p.caras, [cara]: estadoFinal },
                              actualizadoEn: fechaHoraTexto(),
                          }
                ),
                historial: [nuevoEvento, ...actual.historial],
            };
        });
    }

    function pintarPiezaCompleta(codigo: string, estado: EstadoDental) {
        aplicarCambioLocal((actual) => {
            const piezaObj = actual.piezas.find((p) => p.codigo === codigo);
            if (!piezaObj) return actual;
            const yaTieneTodo = Object.values(piezaObj.caras).every((c) => c === estado);
            const estadoFinal: EstadoDental = estado !== "Sano" && yaTieneTodo ? "Sano" : estado;

            const nuevoEvento: HistorialOdontogramaSupabase = {
                id: crypto.randomUUID(),
                fecha: fechaHoyLocal(),
                hora: horaActualLocal(),
                piezaCodigo: codigo,
                piezaNumeroLegacy: piezaObj.numeroLegacy,
                cara: "todas",
                estado: estadoFinal,
                nota: "",
                usuarioNombre: perfil?.nombre || "Usuario clínico",
            };

            return {
                ...actual,
                actualizadoEn: fechaHoraTexto(),
                piezas: actual.piezas.map((p) =>
                    p.codigo !== codigo
                        ? p
                        : {
                              ...p,
                              caras: {
                                  sup: estadoFinal,
                                  der: estadoFinal,
                                  inf: estadoFinal,
                                  izq: estadoFinal,
                                  centro: estadoFinal,
                              },
                              actualizadoEn: fechaHoraTexto(),
                          }
                ),
                historial: [nuevoEvento, ...actual.historial],
            };
        });
    }

    function manejarClickCara(codigo: string, cara: CaraDental) {
        seleccionarPiezaEnPanel(codigo, cara);
        if (herramienta === "Inspeccionar") return;
        if (ESTADOS_PIEZA_COMPLETA.has(herramienta)) {
            pintarPiezaCompleta(codigo, herramienta);
            sincronizarFormularioProcedimiento(herramienta);
        } else {
            pintarSuperficie(codigo, cara, herramienta);
            sincronizarFormularioProcedimiento(herramienta);
        }
    }

    function manejarClickPieza(codigo: string) {
        seleccionarPiezaEnPanel(codigo);
        if (herramienta !== "Inspeccionar" && ESTADOS_PIEZA_COMPLETA.has(herramienta)) {
            pintarPiezaCompleta(codigo, herramienta);
            sincronizarFormularioProcedimiento(herramienta);
        }
    }

    function guardarNotaPieza() {
        if (!piezaActiva) return;
        aplicarCambioLocal((actual) => ({
            ...actual,
            actualizadoEn: fechaHoraTexto(),
            piezas: actual.piezas.map((p) =>
                p.codigo !== piezaActiva.codigo
                    ? p
                    : { ...p, nota: notaEdicion.trim(), actualizadoEn: fechaHoraTexto() }
            ),
        }));
        setAviso(`Nota de la pieza ${piezaActiva.codigo} actualizada.`);
    }

    function limpiarOdontogramaCompleto() {
        if (!window.confirm("¿Restablecer todas las piezas del odontograma a estado sano?")) return;
        aplicarCambioLocal((actual) => ({
            ...actual,
            actualizadoEn: fechaHoraTexto(),
            piezas: FDI_PIEZAS.map((b) => ({
                ...b,
                caras: crearCarasSanas(),
                nota: "",
                actualizadoEn: "",
            })),
            historial: [
                {
                    id: crypto.randomUUID(),
                    fecha: fechaHoyLocal(),
                    hora: horaActualLocal(),
                    piezaCodigo: "TODAS",
                    cara: "todas",
                    estado: "Sano",
                    nota: "Odontograma restablecido a estado sano.",
                    usuarioNombre: perfil?.nombre || "Usuario clínico",
                },
                ...actual.historial,
            ],
        }));
    }

    async function crearTratamientoYPresupuesto() {
        if (!paciente || !piezaActiva) return;
        if (!procedimientoNombre.trim()) {
            setError("Indicá el nombre del procedimiento.");
            return;
        }
        const total = Math.max(0, Number(procedimientoCosto || 0));
        const estadoActual = piezaActiva.caras[caraSeleccionada];
        const caraTexto = nombreAnatomicoCara(piezaActiva, caraSeleccionada);
        const descripcion =
            procedimientoDescripcion.trim() ||
            `Pieza ${piezaActiva.codigo} (${caraTexto}) · ${estadoActual}.`;

        setProcesandoAccion(true);
        setError("");
        try {
            if (cambiosPendientesRef.current) await persistirEnServidor();
            const tratamiento = await crearTratamientoSupabase({
                paciente_id: paciente.id,
                nombre: `${procedimientoNombre.trim()} · Pieza ${piezaActiva.codigo}`,
                descripcion,
                total,
                abonado: 0,
                estado: "Planificado",
            });

            const presupuesto = await crearPresupuestoSupabase({
                paciente_id: paciente.id,
                descuento: 0,
                observaciones: `Generado desde odontograma · Pieza ${piezaActiva.codigo} (${caraTexto}).`,
                origen: "Odontograma",
                pieza_codigo: piezaActiva.codigo,
                cara: caraSeleccionada,
                estado_dental: estadoActual,
                items: [
                    {
                        pieza_codigo: piezaActiva.codigo,
                        pieza_numero: piezaActiva.codigo,
                        cara: caraSeleccionada,
                        estado_dental: estadoActual,
                        nombre: procedimientoNombre.trim(),
                        tratamiento: procedimientoNombre.trim(),
                        descripcion,
                        cantidad: 1,
                        precio_unitario: total,
                        estado: "Pendiente",
                    },
                ],
            });

            const servMatch = servicios.find((s) =>
                s.nombre.toLowerCase().includes(procedimientoNombre.trim().toLowerCase().slice(0, 6))
            );
            setTratamientoPendienteAgenda({
                tratamientoId: tratamiento.id,
                presupuestoId: presupuesto?.id || "",
                nombreTratamiento: procedimientoNombre.trim(),
                descripcion,
                total,
                piezaCodigo: piezaActiva.codigo,
                cara: caraSeleccionada,
                estadoDental: estadoActual,
            });
            setFormularioCita({
                doctorId: doctores[0]?.id || "",
                servicioId: servMatch?.id || servicios[0]?.id || "",
                servicioNombre: servMatch?.nombre || procedimientoNombre.trim(),
                fecha: fechaHoyLocal(),
                hora: "09:00",
                costo: String(total),
                observaciones: `Tratamiento desde odontograma · Pieza ${piezaActiva.codigo}.`,
            });
            setModalCitaAbierto(true);
            setAviso("Tratamiento y presupuesto creados. Podés agendar la cita ahora o cerrar.");
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo crear el tratamiento.");
        } finally {
            setProcesandoAccion(false);
        }
    }

    async function generarPresupuestoTodosHallazgos() {
        if (!paciente || piezasConHallazgos.length === 0) return;
        setProcesandoAccion(true);
        setError("");
        try {
            if (cambiosPendientesRef.current) await persistirEnServidor();
            const items = piezasConHallazgos.map((pieza) => {
                const { cara, estado } = primerEstadoHallazgo(pieza);
                const sug = PROCEDIMIENTOS_SUGERIDOS[estado] || PROCEDIMIENTOS_SUGERIDOS.Observación;
                const match = servicios.find((s) =>
                    s.nombre.toLowerCase().includes(estado.toLowerCase().slice(0, 5))
                );
                return {
                    pieza_codigo: pieza.codigo,
                    pieza_numero: pieza.codigo,
                    cara,
                    estado_dental: estado,
                    nombre: `${match?.nombre || sug.nombre} (Pieza ${pieza.codigo})`,
                    tratamiento: match?.nombre || sug.nombre,
                    descripcion: `${pieza.nombre} · ${nombreAnatomicoCara(pieza, cara)} · ${estado}`,
                    cantidad: 1,
                    precio_unitario: Number(match?.precio ?? sug.costo),
                    estado: "Pendiente",
                };
            });

            await crearPresupuestoSupabase({
                paciente_id: paciente.id,
                descuento: 0,
                observaciones: `Plan integral generado desde odontograma (${items.length} pieza(s) con hallazgos).`,
                origen: "Odontograma",
                items,
            });
            setAviso(`Presupuesto integral creado con ${items.length} procedimiento(s).`);
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo generar el presupuesto integral.");
        } finally {
            setProcesandoAccion(false);
        }
    }

    async function confirmarCitaTratamiento(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!paciente || !tratamientoPendienteAgenda) return;
        const doc = doctores.find((d) => d.id === formularioCita.doctorId);
        const serv = servicios.find((s) => s.id === formularioCita.servicioId);
        if (!doc || !serv) {
            setError("Seleccioná doctor y servicio para agendar la cita.");
            return;
        }
        setProcesandoAccion(true);
        setError("");
        try {
            await crearCitasSupabase({
                paciente_id: paciente.id,
                paciente_nombre: paciente.nombre,
                doctor_id: doc.id,
                doctor_nombre: doc.nombre,
                servicio_id: serv.id,
                servicio_nombre: serv.nombre,
                fecha: formularioCita.fecha,
                hora: formularioCita.hora,
                duracion_minutos: serv.duracion_minutos || 30,
                costo: Number(formularioCita.costo || 0),
                estado: "Programada",
                observaciones: formularioCita.observaciones.trim(),
                recurrencia: "No repetir",
                tratamiento_id: tratamientoPendienteAgenda.tratamientoId,
                presupuesto_id: tratamientoPendienteAgenda.presupuestoId || null,
            });
            setModalCitaAbierto(false);
            setTratamientoPendienteAgenda(null);
            setAviso("Cita agendada y vinculada al tratamiento correctamente.");
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo agendar la cita.");
        } finally {
            setProcesandoAccion(false);
        }
    }

    // Separación de arcadas y cuadrantes
    const filtrarCuadrante = (lista: PiezaDental[], qDerecho: string, qIzquierdo: string) => {
        const der = lista.filter((p) => p.codigo.startsWith(qDerecho));
        const izq = lista.filter((p) => p.codigo.startsWith(qIzquierdo));
        return { der, izq };
    };

    const permSup = useMemo(
        () => filtrarCuadrante((odontograma?.piezas || []).filter((p) => p.denticion === "Permanente" && p.arcada === "Superior"), "1", "2"),
        [odontograma]
    );
    const permInf = useMemo(
        () => filtrarCuadrante((odontograma?.piezas || []).filter((p) => p.denticion === "Permanente" && p.arcada === "Inferior"), "4", "3"),
        [odontograma]
    );
    const tempSup = useMemo(
        () => filtrarCuadrante((odontograma?.piezas || []).filter((p) => p.denticion === "Temporal" && p.arcada === "Superior"), "5", "6"),
        [odontograma]
    );
    const tempInf = useMemo(
        () => filtrarCuadrante((odontograma?.piezas || []).filter((p) => p.denticion === "Temporal" && p.arcada === "Inferior"), "8", "7"),
        [odontograma]
    );

    const renderFilaArcada = (
        titulo: string,
        der: PiezaDental[],
        izq: PiezaDental[],
        mostrarDer: boolean,
        mostrarIzq: boolean,
        esCompacta = false
    ) => {
        if (!mostrarDer && !mostrarIzq) return null;
        return (
            <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {titulo}
                    </span>
                    <div className="hidden items-center gap-6 text-[10px] font-semibold uppercase tracking-wider text-slate-400 sm:flex">
                        {mostrarDer && <span>Derecha</span>}
                        {mostrarIzq && <span>Izquierda</span>}
                    </div>
                </div>

                <div className="overflow-x-auto pb-2">
                    <div className="mx-auto flex w-fit items-center justify-center gap-1.5">
                        {mostrarDer && (
                            <div className="flex items-center gap-1">
                                {der.map((pieza) => (
                                    <DienteOdontograma
                                        key={pieza.codigo}
                                        pieza={pieza}
                                        seleccionada={pieza.codigo === piezaSeleccionada}
                                        caraSeleccionada={pieza.codigo === piezaSeleccionada ? caraSeleccionada : null}
                                        esCompacta={esCompacta}
                                        onClickPieza={manejarClickPieza}
                                        onClickCara={manejarClickCara}
                                    />
                                ))}
                            </div>
                        )}

                        {mostrarDer && mostrarIzq && (
                            <div className="mx-1.5 h-24 w-px shrink-0 bg-slate-300/80" aria-hidden="true" />
                        )}

                        {mostrarIzq && (
                            <div className="flex items-center gap-1">
                                {izq.map((pieza) => (
                                    <DienteOdontograma
                                        key={pieza.codigo}
                                        pieza={pieza}
                                        seleccionada={pieza.codigo === piezaSeleccionada}
                                        caraSeleccionada={pieza.codigo === piezaSeleccionada ? caraSeleccionada : null}
                                        esCompacta={esCompacta}
                                        onClickPieza={manejarClickPieza}
                                        onClickCara={manejarClickCara}
                                    />
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    if (cargando) {
        return (
            <AppShell titulo="Odontograma clínico" descripcion="Cargando carta dental..." moduloActivo="Pacientes">
                <div className="glass-card rounded-3xl p-10 text-center">
                    <Loader2 className="mx-auto h-8 w-8 animate-spin text-teal-600" />
                    <p className="mt-3 text-sm font-semibold text-slate-500">Cargando odontograma del paciente...</p>
                </div>
            </AppShell>
        );
    }

    if (!paciente || !odontograma) {
        return (
            <AppShell titulo="Odontograma clínico" descripcion="Expediente dental" moduloActivo="Pacientes">
                <div className="glass-card rounded-3xl p-10 text-center">
                    <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
                    <p className="mt-3 text-base font-bold text-slate-800">
                        {error || "No se encontró el paciente solicitado."}
                    </p>
                    <Link
                        href="/pacientes"
                        className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        Volver a pacientes
                    </Link>
                </div>
            </AppShell>
        );
    }

    const herramientaSuperficies = ESTADOS_DENTALES.filter((e) => e.categoria === "superficie");
    const herramientaPieza = ESTADOS_DENTALES.filter((e) => e.categoria === "pieza");

    return (
        <AppShell
            titulo={`Odontograma · ${paciente.nombre}`}
            descripcion="Carta dental interactiva FDI en un clic · Dentición permanente, temporal y mixta"
            moduloActivo="Pacientes"
        >
            {/* Barra de navegación y estado de guardado */}
            <section className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                    <Link
                        href={`/pacientes/${paciente.id}`}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        Perfil
                    </Link>
                    <Link
                        href={`/pacientes/${paciente.id}/periodontograma`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                    >
                        <HeartPulse className="h-3.5 w-3.5" />
                        Periodontograma
                    </Link>
                    <Link
                        href={`/pacientes/${paciente.id}/presupuestos`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-50 px-3.5 py-2 text-xs font-bold text-blue-700 hover:bg-blue-100"
                    >
                        <FileText className="h-3.5 w-3.5" />
                        Presupuestos
                    </Link>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <span
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${
                            guardandoOdontograma
                                ? "bg-sky-50 text-sky-700"
                                : hayCambiosPendientes
                                ? "bg-amber-50 text-amber-700"
                                : "bg-emerald-50 text-emerald-700"
                        }`}
                    >
                        {guardandoOdontograma ? (
                            <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Guardando...
                            </>
                        ) : hayCambiosPendientes ? (
                            <>Cambios pendientes</>
                        ) : (
                            <>
                                <Check className="h-3.5 w-3.5" />
                                {ultimoGuardado ? `Guardado ${ultimoGuardado}` : "Al día"}
                            </>
                        )}
                    </span>

                    <button
                        type="button"
                        onClick={deshacerUltimoCambio}
                        disabled={pilaDeshacer.length === 0}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                        title="Deshacer último cambio"
                    >
                        <Undo2 className="h-3.5 w-3.5" />
                        Deshacer
                    </button>

                    <button
                        type="button"
                        onClick={() => void persistirEnServidor()}
                        disabled={!hayCambiosPendientes || guardandoOdontograma}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-teal-700 disabled:opacity-50"
                    >
                        <Save className="h-3.5 w-3.5" />
                        Guardar
                    </button>
                </div>
            </section>

            {error && (
                <div className="mb-4 flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            {aviso && (
                <div className="mb-4 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{aviso}</span>
                </div>
            )}

            {/* Paleta de pinceles clínicos en 1 clic */}
            <section className="glass-card mb-4 rounded-2xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="mr-1 text-xs font-bold text-slate-600">Herramienta activa:</span>
                        <button
                            type="button"
                            onClick={() => setHerramienta("Inspeccionar")}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                                herramienta === "Inspeccionar"
                                    ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                        >
                            <MousePointer2 className="h-3.5 w-3.5" />
                            Inspeccionar
                        </button>
                        <span className="text-[11px] font-medium text-slate-400">
                            {herramienta === "Inspeccionar"
                                ? "Tocá una pieza para ver su detalle sin modificarla."
                                : ESTADOS_PIEZA_COMPLETA.has(herramienta)
                                ? `Tocá cualquier diente para marcar/quitar "${herramienta}" en toda la pieza.`
                                : `Tocá cualquier cara del círculo para pintar/quitar "${herramienta}".`}
                        </span>
                    </div>

                    <div className="flex items-center rounded-xl bg-slate-100 p-1">
                        {(["Permanente", "Temporal", "Mixta"] as VistaDenticion[]).map((v) => (
                            <button
                                key={v}
                                type="button"
                                onClick={() => setVistaDenticion(v)}
                                className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                                    vistaDenticion === v
                                        ? "bg-white text-slate-900 shadow-xs"
                                        : "text-slate-500 hover:text-slate-700"
                                }`}
                            >
                                {v}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Por cara:
                    </span>
                    {herramientaSuperficies.map((cfg) => {
                        const activa = herramienta === cfg.estado;
                        return (
                            <button
                                key={cfg.estado}
                                type="button"
                                onClick={() => setHerramienta(cfg.estado)}
                                title={cfg.descripcion}
                                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                                    activa
                                        ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                                        : `${cfg.badgeBg} ${cfg.badgeText} hover:brightness-95`
                                }`}
                            >
                                {cfg.estado === "Sano" ? (
                                    <Eraser className="h-3.5 w-3.5" />
                                ) : (
                                    <span
                                        className="h-2.5 w-2.5 rounded-full border border-black/15"
                                        style={{ backgroundColor: cfg.dot }}
                                    />
                                )}
                                {cfg.label}
                            </button>
                        );
                    })}

                    <span className="ml-1 hidden h-5 w-px bg-slate-200 sm:inline-block" />

                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Pieza completa:
                    </span>
                    {herramientaPieza.map((cfg) => {
                        const activa = herramienta === cfg.estado;
                        return (
                            <button
                                key={cfg.estado}
                                type="button"
                                onClick={() => setHerramienta(cfg.estado)}
                                title={cfg.descripcion}
                                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                                    activa
                                        ? "border-slate-900 bg-slate-900 text-white shadow-xs"
                                        : `${cfg.badgeBg} ${cfg.badgeText} hover:brightness-95`
                                }`}
                            >
                                <span
                                    className="h-2.5 w-2.5 rounded-full border border-black/15"
                                    style={{ backgroundColor: cfg.dot }}
                                />
                                {cfg.label}
                            </button>
                        );
                    })}
                </div>
            </section>

            {/* Área principal: Carta dental + Panel inspector */}
            <section className="grid gap-4 xl:grid-cols-[1fr_360px]">
                {/* Carta dental interactiva */}
                <div className="glass-card rounded-3xl p-4 sm:p-5">
                    {/* KPIs compactos + filtro de cuadrante para móvil/tablet */}
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-lg bg-red-50 px-2.5 py-1 font-bold text-red-700">
                                Caries: {resumenEstadisticas.caries}
                            </span>
                            <span className="rounded-lg bg-blue-50 px-2.5 py-1 font-bold text-blue-700">
                                Restauradas: {resumenEstadisticas.restauradas}
                            </span>
                            <span className="rounded-lg bg-purple-50 px-2.5 py-1 font-bold text-purple-700">
                                Prótesis/Endo: {resumenEstadisticas.protesisEndo}
                            </span>
                            <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-bold text-slate-600">
                                Ausentes/Ext.: {resumenEstadisticas.ausentesOExt}
                            </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1">
                            {(
                                [
                                    ["Todos", "Completa"],
                                    ["Q1", "Q1 Sup. Der"],
                                    ["Q2", "Q2 Sup. Izq"],
                                    ["Q4", "Q4 Inf. Der"],
                                    ["Q3", "Q3 Inf. Izq"],
                                ] as [CuadranteFiltro, string][]
                            ).map(([id, label]) => (
                                <button
                                    key={id}
                                    type="button"
                                    onClick={() => setCuadranteFiltro(id)}
                                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                                        cuadranteFiltro === id
                                            ? "bg-white text-slate-900 shadow-xs"
                                            : "text-slate-500 hover:text-slate-700"
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="space-y-5">
                        {(vistaDenticion === "Permanente" || vistaDenticion === "Mixta") && (
                            <>
                                {renderFilaArcada(
                                    "Arcada Superior Permanente (18 – 28)",
                                    permSup.der,
                                    permSup.izq,
                                    cuadranteFiltro === "Todos" || cuadranteFiltro === "Q1",
                                    cuadranteFiltro === "Todos" || cuadranteFiltro === "Q2",
                                    vistaDenticion === "Mixta"
                                )}
                            </>
                        )}

                        {(vistaDenticion === "Temporal" || vistaDenticion === "Mixta") && (
                            <>
                                {renderFilaArcada(
                                    "Arcada Superior Temporal (55 – 65)",
                                    tempSup.der,
                                    tempSup.izq,
                                    cuadranteFiltro === "Todos" || cuadranteFiltro === "Q1",
                                    cuadranteFiltro === "Todos" || cuadranteFiltro === "Q2",
                                    true
                                )}
                            </>
                        )}

                        <div className="flex items-center gap-3 px-2">
                            <div className="h-px flex-1 bg-slate-200" />
                            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
                                Plano oclusal
                            </span>
                            <div className="h-px flex-1 bg-slate-200" />
                        </div>

                        {(vistaDenticion === "Temporal" || vistaDenticion === "Mixta") && (
                            <>
                                {renderFilaArcada(
                                    "Arcada Inferior Temporal (85 – 75)",
                                    tempInf.der,
                                    tempInf.izq,
                                    cuadranteFiltro === "Todos" || cuadranteFiltro === "Q4",
                                    cuadranteFiltro === "Todos" || cuadranteFiltro === "Q3",
                                    true
                                )}
                            </>
                        )}

                        {(vistaDenticion === "Permanente" || vistaDenticion === "Mixta") && (
                            <>
                                {renderFilaArcada(
                                    "Arcada Inferior Permanente (48 – 38)",
                                    permInf.der,
                                    permInf.izq,
                                    cuadranteFiltro === "Todos" || cuadranteFiltro === "Q4",
                                    cuadranteFiltro === "Todos" || cuadranteFiltro === "Q3",
                                    vistaDenticion === "Mixta"
                                )}
                            </>
                        )}
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                        <p className="text-[11px] font-medium text-slate-400">
                            Tip: Volver a hacer clic con la misma herramienta sobre una cara la devuelve a estado Sano.
                        </p>
                        <button
                            type="button"
                            onClick={limpiarOdontogramaCompleto}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                        >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Limpiar todo
                        </button>
                    </div>
                </div>

                {/* Panel lateral: Inspector de pieza / Hallazgos / Historial */}
                <aside className="glass-card flex flex-col rounded-3xl p-4 sm:p-5">
                    <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                        <button
                            type="button"
                            onClick={() => setTabPanel("pieza")}
                            className={`rounded-lg py-2 text-xs font-bold transition ${
                                tabPanel === "pieza" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                            }`}
                        >
                            Pieza #{piezaSeleccionada}
                        </button>
                        <button
                            type="button"
                            onClick={() => setTabPanel("hallazgos")}
                            className={`rounded-lg py-2 text-xs font-bold transition ${
                                tabPanel === "hallazgos" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                            }`}
                        >
                            Hallazgos ({piezasConHallazgos.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setTabPanel("historial")}
                            className={`rounded-lg py-2 text-xs font-bold transition ${
                                tabPanel === "historial" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                            }`}
                        >
                            Historial
                        </button>
                    </div>

                    {tabPanel === "pieza" && piezaActiva && (
                        <div className="mt-4 space-y-4">
                            <div className="rounded-2xl bg-slate-50 p-4 text-center">
                                <div className="flex items-center justify-between gap-2 text-left">
                                    <div>
                                        <p className="text-xs font-extrabold text-slate-900">
                                            Pieza #{piezaActiva.codigo} · {piezaActiva.tipo}
                                        </p>
                                        <p className="text-[11px] font-medium text-slate-500">
                                            {piezaActiva.nombre}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => pintarPiezaCompleta(piezaActiva.codigo, "Sano")}
                                        className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-600 shadow-xs hover:text-rose-700"
                                        title="Dejar esta pieza sana"
                                    >
                                        <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                </div>

                                <div className="mt-3">
                                    <DienteInspectorSVG
                                        pieza={piezaActiva}
                                        caraSeleccionada={caraSeleccionada}
                                        onClickCara={(cara) => manejarClickCara(piezaActiva.codigo, cara)}
                                    />
                                </div>

                                <p className="mt-2 text-[11px] font-semibold text-teal-700">
                                    Cara activa: {nombreAnatomicoCara(piezaActiva, caraSeleccionada)} (
                                    {piezaActiva.caras[caraSeleccionada]})
                                </p>
                            </div>

                            {/* Resumen de las 5 caras */}
                            <div className="grid grid-cols-5 gap-1.5 text-center">
                                {(["sup", "der", "inf", "izq", "centro"] as CaraDental[]).map((cara) => {
                                    const est = piezaActiva.caras[cara];
                                    const cfg = MAPA_ESTADOS[est];
                                    return (
                                        <button
                                            key={cara}
                                            type="button"
                                            onClick={() => manejarClickCara(piezaActiva.codigo, cara)}
                                            className={`rounded-xl border px-1 py-1.5 text-[10px] font-bold ${
                                                caraSeleccionada === cara
                                                    ? "border-teal-500 ring-1 ring-teal-300"
                                                    : "border-slate-200"
                                            } ${cfg.badgeBg} ${cfg.badgeText}`}
                                            title={`${nombreAnatomicoCara(piezaActiva, cara)}: ${est}`}
                                        >
                                            <span className="block truncate">
                                                {nombreAnatomicoCara(piezaActiva, cara).slice(0, 4)}
                                            </span>
                                            <span className="mono text-[9px] opacity-80">{cfg.corto}</span>
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Nota clínica de la pieza */}
                            <div>
                                <label className="mb-1 block text-xs font-bold text-slate-700">
                                    Nota clínica de la pieza #{piezaActiva.codigo}
                                </label>
                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        value={notaEdicion}
                                        onChange={(e) => setNotaEdicion(e.target.value)}
                                        placeholder="Ej: Sensibilidad al frío, caries profunda..."
                                        className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium outline-none focus:border-teal-500"
                                    />
                                    <button
                                        type="button"
                                        onClick={guardarNotaPieza}
                                        className="rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
                                    >
                                        Fijar
                                    </button>
                                </div>
                            </div>

                            {/* Crear tratamiento y presupuesto desde la pieza */}
                            <div className="space-y-2.5 rounded-2xl border border-teal-100 bg-teal-50/50 p-3.5">
                                <p className="flex items-center gap-1.5 text-xs font-extrabold text-teal-900">
                                    <Sparkles className="h-3.5 w-3.5 text-teal-600" />
                                    Planificar tratamiento para pieza #{piezaActiva.codigo}
                                </p>
                                <input
                                    type="text"
                                    value={procedimientoNombre}
                                    onChange={(e) => setProcedimientoNombre(e.target.value)}
                                    placeholder="Nombre del tratamiento"
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-teal-500"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={procedimientoCosto}
                                        onChange={(e) => setProcedimientoCosto(e.target.value)}
                                        placeholder="Costo"
                                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-teal-500"
                                    />
                                    <button
                                        type="button"
                                        disabled={procesandoAccion}
                                        onClick={() => void crearTratamientoYPresupuesto()}
                                        className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-3 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                                    >
                                        <CalendarPlus className="h-3.5 w-3.5" />
                                        Crear y agendar
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {tabPanel === "hallazgos" && (
                        <div className="mt-4 flex flex-1 flex-col gap-3">
                            {piezasConHallazgos.length > 0 && (
                                <button
                                    type="button"
                                    disabled={procesandoAccion}
                                    onClick={() => void generarPresupuestoTodosHallazgos()}
                                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-teal-700 disabled:opacity-50"
                                >
                                    <ClipboardList className="h-4 w-4" />
                                    Presupuestar todos los hallazgos ({piezasConHallazgos.length})
                                </button>
                            )}

                            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                                {piezasConHallazgos.length === 0 && (
                                    <p className="rounded-2xl border border-dashed border-slate-200 py-10 text-center text-xs font-semibold text-slate-400">
                                        Todas las piezas están sanas.
                                    </p>
                                )}
                                {piezasConHallazgos.map((p) => {
                                    const detalles = (["sup", "der", "inf", "izq", "centro"] as CaraDental[])
                                        .filter((c) => p.caras[c] !== "Sano")
                                        .map((c) => `${nombreAnatomicoCara(p, c)}: ${p.caras[c]}`);
                                    return (
                                        <button
                                            key={p.codigo}
                                            type="button"
                                            onClick={() => {
                                                seleccionarPiezaEnPanel(p.codigo);
                                                setTabPanel("pieza");
                                            }}
                                            className="w-full rounded-2xl border border-slate-100 bg-white p-3 text-left hover:border-teal-300 hover:bg-teal-50/40"
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className="mono rounded-lg bg-slate-900 px-2 py-0.5 text-[11px] font-bold text-white">
                                                    Pieza #{p.codigo}
                                                </span>
                                                <span className="text-[11px] font-semibold text-slate-400">
                                                    {p.tipo}
                                                </span>
                                            </div>
                                            <p className="mt-1.5 text-xs font-semibold text-slate-700">
                                                {detalles.slice(0, 3).join(" · ")}
                                                {detalles.length > 3 ? ` (+${detalles.length - 3})` : ""}
                                            </p>
                                            {p.nota && (
                                                <p className="mt-1 text-[11px] italic text-slate-500">
                                                    “{p.nota}”
                                                </p>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {tabPanel === "historial" && (
                        <div className="mt-4 max-h-[460px] space-y-2 overflow-y-auto pr-1">
                            {odontograma.historial.length === 0 && (
                                <div className="rounded-2xl border border-dashed border-slate-200 py-10 text-center">
                                    <History className="mx-auto h-7 w-7 text-slate-300" />
                                    <p className="mt-2 text-xs font-semibold text-slate-400">
                                        Aún no hay movimientos registrados.
                                    </p>
                                </div>
                            )}
                            {odontograma.historial.slice(0, 40).map((item) => {
                                const cfg = MAPA_ESTADOS[item.estado] || MAPA_ESTADOS.Sano;
                                return (
                                    <div
                                        key={item.id}
                                        className="rounded-2xl border border-slate-100 bg-white px-3 py-2.5 text-xs"
                                    >
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-bold text-slate-800">
                                                Pieza #{item.piezaCodigo} ·{" "}
                                                {item.cara === "todas" ? "Completa" : item.cara}
                                            </span>
                                            <span
                                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${cfg.badgeBg} ${cfg.badgeText}`}
                                            >
                                                {item.estado}
                                            </span>
                                        </div>
                                        <p className="mt-1 text-[11px] text-slate-400">
                                            {item.fecha} {item.hora} · {item.usuarioNombre}
                                        </p>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </aside>
            </section>

            {/* Modal para agendar cita desde el tratamiento creado */}
            {modalCitaAbierto && tratamientoPendienteAgenda && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
                    onClick={() => setModalCitaAbierto(false)}
                >
                    <div
                        className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                            <div>
                                <h3 className="text-lg font-extrabold text-slate-900">
                                    Agendar cita del tratamiento
                                </h3>
                                <p className="mt-0.5 text-xs font-medium text-slate-500">
                                    {tratamientoPendienteAgenda.nombreTratamiento} · Pieza #
                                    {tratamientoPendienteAgenda.piezaCodigo} (
                                    {formatoMoneda(tratamientoPendienteAgenda.total, configuracion.simboloMoneda)})
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setModalCitaAbierto(false)}
                                className="rounded-xl bg-slate-100 p-2 text-slate-500 hover:bg-slate-200"
                            >
                                <X className="h-4 w-4" />
                            </button>
                        </div>

                        <form onSubmit={confirmarCitaTratamiento} className="mt-4 space-y-3.5">
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">Doctor</label>
                                    <select
                                        value={formularioCita.doctorId}
                                        onChange={(e) =>
                                            setFormularioCita((p) => ({ ...p, doctorId: e.target.value }))
                                        }
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold"
                                    >
                                        <option value="">Seleccionar doctor</option>
                                        {doctores.map((d) => (
                                            <option key={d.id} value={d.id}>
                                                {d.nombre}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">Servicio</label>
                                    <select
                                        value={formularioCita.servicioId}
                                        onChange={(e) => {
                                            const s = servicios.find((item) => item.id === e.target.value);
                                            setFormularioCita((p) => ({
                                                ...p,
                                                servicioId: e.target.value,
                                                servicioNombre: s?.nombre || p.servicioNombre,
                                                costo: s ? String(s.precio) : p.costo,
                                            }));
                                        }}
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold"
                                    >
                                        <option value="">Seleccionar servicio</option>
                                        {servicios.map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {s.nombre}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">Fecha</label>
                                    <input
                                        type="date"
                                        required
                                        value={formularioCita.fecha}
                                        onChange={(e) =>
                                            setFormularioCita((p) => ({ ...p, fecha: e.target.value }))
                                        }
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold"
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-xs font-bold text-slate-700">Hora</label>
                                    <input
                                        type="time"
                                        required
                                        value={formularioCita.hora}
                                        onChange={(e) =>
                                            setFormularioCita((p) => ({ ...p, hora: e.target.value }))
                                        }
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold text-slate-700">
                                    Observaciones
                                </label>
                                <textarea
                                    rows={2}
                                    value={formularioCita.observaciones}
                                    onChange={(e) =>
                                        setFormularioCita((p) => ({ ...p, observaciones: e.target.value }))
                                    }
                                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium"
                                />
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setModalCitaAbierto(false)}
                                    className="rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-bold text-slate-600"
                                >
                                    Omitir por ahora
                                </button>
                                <button
                                    type="submit"
                                    disabled={procesandoAccion}
                                    className="rounded-xl bg-teal-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                                >
                                    {procesandoAccion ? "Agendando..." : "Confirmar cita"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </AppShell>
    );
}
