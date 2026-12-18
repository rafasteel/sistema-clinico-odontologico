"use client";
import { cargarListasOperativas } from "@/lib/supabase/listasOperativas";

import { useCargaInicial } from "@/hooks/useCargaInicial";
import { resumirVentas } from "@/lib/resumenFinanciero";
import Link from "next/link";
import { FormEvent, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
    Activity,
    AlertTriangle,
    ArrowLeft,
    BadgeDollarSign,
    CalendarClock,
    CheckCircle2,
    ClipboardList,
    CreditCard,
    FileText,
    FlaskConical,
    HeartPulse,
    MapPin,
    Phone,
    Pill,
    Plus,
    ReceiptText,
    Save,
    ShieldAlert,
    ShieldCheck,
    Stethoscope,
    UserRound,
    WalletCards,
    XCircle,
    Paperclip,
} from "lucide-react";
import AppShell from "@/components/AppShell";
import {
    ConfiguracionClinica,
    CONFIGURACION_PREDETERMINADA,
    obtenerConfiguracionClinica,
} from "@/lib/configuracionClinica";
import { obtenerConfiguracionClinicaSupabase } from "@/lib/supabase/configuracionClinica";
import {
    obtenerPacienteSupabase,
    type PacienteSupabase,
} from "@/lib/supabase/pacientes";
import {
    anularNotaClinicaSupabase,
    anularRecetaSupabase,
    cambiarEstadoTratamientoSupabase,
    crearNotaClinicaSupabase,
    crearRecetaSupabase,
    crearTratamientoSupabase,
    type NotaClinicaSupabase,
    type RecetaSupabase,
    type TratamientoSupabase,
} from "@/lib/supabase/perfilPaciente";
import {
    listarOrdenesLaboratorioPacienteSupabase,
    type OrdenLaboratorioSupabase,
} from "@/lib/supabase/laboratorio";
import {
    listarPeriodontogramasPacienteSupabase,
    type PeriodontogramaSupabase,
} from "@/lib/supabase/periodontograma";

type Paciente = {
    id: string;
    nombre: string;
    telefono: string;
    cedula: string;
    fechaNacimiento: string;
    direccion: string;
    alergias: string;
    enfermedades: string;
    medicamentos: string;
    observaciones: string;
    estado: "Activo" | "Inactivo";
    saldoPendiente: number;
    ultimaCita: string;
};

type EstadoCita =
    | "Programada"
    | "Confirmada"
    | "En espera"
    | "En atención"
    | "Atendida"
    | "Cobrada"
    | "Reagendada"
    | "Cancelada"
    | "No asistió";

type Cita = {
    id: string;
    pacienteId: string;
    pacienteNombre: string;
    doctorId: string;
    doctorNombre: string;
    servicioId: string;
    servicioNombre: string;
    costo: number;
    fecha: string;
    hora: string;
    recurrencia: string;
    estado: EstadoCita;
    observaciones: string;
    creadaEn: string;
};

type EstadoVenta = "Pagada" | "Parcial" | "Crédito" | "Anulada";

type Venta = {
    id: string;
    fecha: string;
    hora: string;
    tipoCobro: string;
    citaId: string;
    pacienteId: string;
    clienteNombre: string;
    concepto: string;
    total: number;
    efectivo: number;
    tarjeta: number;
    transferencia: number;
    credito: number;
    estado: EstadoVenta;
    usuarioNombre: string;
    observaciones: string;
};

type EstadoCuenta = "Pendiente" | "Parcial" | "Pagada" | "Vencida" | "Anulada";

type CuentaPorCobrar = {
    id: string;
    ventaId: string;
    pacienteId: string;
    pacienteNombre: string;
    concepto: string;
    total: number;
    saldo: number;
    fecha: string;
    fechaVencimiento: string;
    estado: EstadoCuenta;
};

type NotaClinica = {
    id: string;
    pacienteId: string;
    fecha: string;
    hora: string;
    doctor: string;
    servicio: string;
    diagnostico: string;
    procedimiento: string;
    observaciones: string;
    proximaCita: string;
    usuarioNombre: string;
    estado: "Activa" | "Anulada";
};

type Tratamiento = {
    id: string;
    pacienteId: string;
    fecha: string;
    nombre: string;
    descripcion: string;
    total: number;
    abonado: number;
    estado: "Planificado" | "En proceso" | "Completado" | "Suspendido";
};

type Receta = {
    id: string;
    pacienteId: string;
    fecha: string;
    hora: string;
    doctor: string;
    doctorNombre?: string;
    diagnostico?: string;
    medicamento: string;
    indicaciones: string;
    duracion: string;
    observaciones: string;
    estado: "Activa" | "Anulada";
};

type FormularioNota = {
    doctor: string;
    servicio: string;
    diagnostico: string;
    procedimiento: string;
    observaciones: string;
    proximaCita: string;
};

type FormularioTratamiento = {
    nombre: string;
    descripcion: string;
    total: string;
    estado: "Planificado" | "En proceso" | "Completado" | "Suspendido";
};

type FormularioReceta = {
    doctor: string;
    medicamento: string;
    indicaciones: string;
    duracion: string;
    observaciones: string;
};

const formularioNotaVacio: FormularioNota = {
    doctor: "",
    servicio: "",
    diagnostico: "",
    procedimiento: "",
    observaciones: "",
    proximaCita: "",
};

const formularioTratamientoVacio: FormularioTratamiento = {
    nombre: "",
    descripcion: "",
    total: "",
    estado: "Planificado",
};

const formularioRecetaVacio: FormularioReceta = {
    doctor: "",
    medicamento: "",
    indicaciones: "",
    duracion: "",
    observaciones: "",
};

function fechaHoyLocal() {
    const fecha = new Date();
    const year = fecha.getFullYear();
    const month = String(fecha.getMonth() + 1).padStart(2, "0");
    const day = String(fecha.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function numero(valor: unknown) {
    const convertido = Number(valor ?? 0);
    if (Number.isNaN(convertido)) return 0;

    return convertido;
}

function formatoMoneda(valor: number, simbolo = "C$") {
    return `${simbolo} ${(valor || 0).toLocaleString("es-NI", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

function fechaLegible(fecha: string) {
    if (!fecha) return "No registrada";

    const partes = fecha.split("-");
    if (partes.length !== 3) return fecha;

    return `${partes[2]}/${partes[1]}/${partes[0]}`;
}

function calcularEdad(fechaNacimiento: string) {
    if (!fechaNacimiento) return "No registrada";

    const nacimiento = new Date(fechaNacimiento);
    const hoy = new Date();

    if (Number.isNaN(nacimiento.getTime())) return "No registrada";

    let edad = hoy.getFullYear() - nacimiento.getFullYear();
    const mes = hoy.getMonth() - nacimiento.getMonth();

    if (mes < 0 || (mes === 0 && hoy.getDate() < nacimiento.getDate())) {
        edad--;
    }

    return `${edad} años`;
}

function iniciales(nombre: string) {
    const partes = nombre.trim().split(" ").filter(Boolean);

    if (partes.length === 0) return "PX";
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();

    return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
}

function colorEstadoCita(estado: EstadoCita) {
    if (estado === "Cobrada" || estado === "Atendida") {
        return "bg-emerald-50 text-emerald-700";
    }

    if (estado === "Confirmada" || estado === "En atención") {
        return "bg-blue-50 text-blue-700";
    }

    if (estado === "Cancelada" || estado === "No asistió") {
        return "bg-red-50 text-red-700";
    }

    if (estado === "Reagendada") {
        return "bg-purple-50 text-purple-700";
    }

    return "bg-amber-50 text-amber-700";
}

function colorEstadoCuenta(estado: EstadoCuenta | string) {
    if (estado === "Pagada") return "bg-emerald-50 text-emerald-700";
    if (estado === "Parcial") return "bg-amber-50 text-amber-700";
    if (estado === "Vencida") return "bg-red-50 text-red-700";
    if (estado === "Anulada") return "bg-slate-100 text-slate-500";

    return "bg-blue-50 text-blue-700";
}

function colorTratamiento(estado: Tratamiento["estado"]) {
    if (estado === "Completado") return "bg-emerald-50 text-emerald-700";
    if (estado === "En proceso") return "bg-blue-50 text-blue-700";
    if (estado === "Suspendido") return "bg-red-50 text-red-700";

    return "bg-amber-50 text-amber-700";
}

function estadoVisualCuenta(fechaVencimiento: string, estado: EstadoCuenta) {
    if (estado === "Pagada" || estado === "Anulada") return estado;

    if (fechaVencimiento && fechaVencimiento < fechaHoyLocal()) {
        return "Vencida";
    }

    return estado;
}

function convertirPacienteSupabase(paciente: PacienteSupabase): Paciente {
    return {
        id: paciente.id,
        nombre: paciente.nombre || "",
        telefono: paciente.telefono || paciente.whatsapp || "",
        cedula: paciente.cedula || "",
        fechaNacimiento: paciente.fecha_nacimiento || "",
        direccion: paciente.direccion || "",
        alergias: paciente.alergias || "No refiere",
        enfermedades:
            paciente.enfermedades_sistemicas ||
            paciente.antecedentes ||
            "No refiere",
        medicamentos: paciente.medicamentos_actuales || "No refiere",
        observaciones: paciente.observaciones || "",
        estado: paciente.estado || "Activo",
        saldoPendiente: 0,
        ultimaCita: "",
    };
}

function horaCorta(hora: string) {
    if (!hora) return "";

    return hora.slice(0, 5);
}

function texto(valor: unknown, respaldo = "") {
    const convertido = String(valor ?? "").trim();

    return convertido || respaldo;
}

function fechaSolo(valor: unknown) {
    const convertido = texto(valor);

    if (convertido.length >= 10) return convertido.slice(0, 10);

    return "";
}

function horaSolo(valor: unknown) {
    const convertido = texto(valor);

    if (!convertido) return "";

    if (convertido.includes("T")) return convertido.slice(11, 16);

    return convertido.slice(0, 5);
}

function convertirCitaSupabase(data: Record<string, unknown>): Cita {
    return {
        id: texto(data.id),
        pacienteId: texto(data.paciente_id || data.pacienteId),
        pacienteNombre: texto(data.paciente_nombre || data.pacienteNombre),
        doctorId: texto(data.doctor_id || data.doctorId),
        doctorNombre: texto(data.doctor_nombre || data.doctorNombre),
        servicioId: texto(data.servicio_id || data.servicioId),
        servicioNombre: texto(data.servicio_nombre || data.servicioNombre),
        costo: numero(data.costo),
        fecha: fechaSolo(data.fecha),
        hora: horaSolo(data.hora || data.creado_en || data.creadaEn),
        recurrencia: texto(data.recurrencia, "No repetir"),
        estado: texto(data.estado, "Programada") as EstadoCita,
        observaciones: texto(data.observaciones),
        creadaEn: texto(data.creado_en || data.creadaEn),
    };
}

function convertirVentaSupabase(data: Record<string, unknown>): Venta {
    return {
        id: texto(data.id),
        fecha: fechaSolo(data.fecha || data.creado_en || data.creadaEn),
        hora: horaSolo(data.hora || data.creado_en || data.creadaEn),
        tipoCobro: texto(data.tipo_cobro || data.tipoCobro),
        citaId: texto(data.cita_id || data.citaId),
        pacienteId: texto(data.paciente_id || data.pacienteId),
        clienteNombre: texto(data.cliente_nombre || data.clienteNombre),
        concepto: texto(data.concepto),
        total: numero(data.total),
        efectivo: numero(data.efectivo),
        tarjeta: numero(data.tarjeta),
        transferencia: numero(data.transferencia),
        credito: numero(data.credito),
        estado: texto(data.estado, "Pagada") as EstadoVenta,
        usuarioNombre: texto(data.usuario_nombre || data.usuarioNombre),
        observaciones: texto(data.observaciones),
    };
}

function convertirCuentaSupabase(data: Record<string, unknown>): CuentaPorCobrar {
    return {
        id: texto(data.id),
        ventaId: texto(data.venta_id || data.ventaId),
        pacienteId: texto(data.paciente_id || data.pacienteId),
        pacienteNombre: texto(data.paciente_nombre || data.pacienteNombre),
        concepto: texto(data.concepto),
        total: numero(data.total),
        saldo: numero(data.saldo),
        fecha: fechaSolo(data.fecha || data.creado_en || data.creadaEn),
        fechaVencimiento: fechaSolo(data.fecha_vencimiento || data.fechaVencimiento),
        estado: texto(data.estado, "Pendiente") as EstadoCuenta,
    };
}

function convertirNotaClinicaSupabase(nota: NotaClinicaSupabase): NotaClinica {
    return {
        id: nota.id,
        pacienteId: nota.paciente_id,
        fecha: nota.fecha || "",
        hora: horaCorta(nota.hora || ""),
        doctor: nota.doctor_nombre || "",
        servicio: nota.servicio_nombre || "",
        diagnostico: nota.diagnostico || "",
        procedimiento: nota.procedimiento || "",
        observaciones: nota.observaciones || "",
        proximaCita: nota.proxima_cita || "",
        usuarioNombre: "Usuario del sistema",
        estado: nota.estado || "Activa",
    };
}

function convertirTratamientoSupabase(
    tratamiento: TratamientoSupabase
): Tratamiento {
    return {
        id: tratamiento.id,
        pacienteId: tratamiento.paciente_id,
        fecha: tratamiento.fecha || "",
        nombre: tratamiento.nombre || "",
        descripcion: tratamiento.descripcion || "",
        total: Number(tratamiento.total || 0),
        abonado: Number(tratamiento.abonado || 0),
        estado: tratamiento.estado || "Planificado",
    };
}

function convertirRecetaSupabase(receta: RecetaSupabase): Receta {
    return {
        id: receta.id,
        pacienteId: receta.paciente_id,
        fecha: receta.fecha || "",
        hora: horaCorta(receta.hora || ""),
        doctor: receta.doctor_nombre || "",
        doctorNombre: receta.doctor_nombre || "",
        diagnostico: receta.diagnostico || "",
        medicamento: receta.medicamento || "",
        indicaciones: receta.indicaciones || "",
        duracion: receta.duracion || "",
        observaciones: receta.observaciones || "",
        estado: receta.estado || "Activa",
    };
}

export default function PerfilPacientePage() {
    const params = useParams();
    const pacienteId = String(params.id || "");

    const [configuracion, setConfiguracion] = useState<ConfiguracionClinica>(
        CONFIGURACION_PREDETERMINADA
    );

    const [paciente, setPaciente] = useState<Paciente | null>(null);

    const [citas, setCitas] = useState<Cita[]>([]);
    const [ventas, setVentas] = useState<Venta[]>([]);
    const [cuentas, setCuentas] = useState<CuentaPorCobrar[]>([]);
    const [notas, setNotas] = useState<NotaClinica[]>([]);
    const [tratamientos, setTratamientos] = useState<Tratamiento[]>([]);
    const [recetas, setRecetas] = useState<Receta[]>([]);
    const [ordenesLab, setOrdenesLab] = useState<OrdenLaboratorioSupabase[]>([]);
    const [periodontogramas, setPeriodontogramas] = useState<PeriodontogramaSupabase[]>([]);
    const [cargandoPerfil, setCargandoPerfil] = useState(true);
    const [errorPerfil, setErrorPerfil] = useState("");

    const [formularioNota, setFormularioNota] =
        useState<FormularioNota>(formularioNotaVacio);
    const [formularioTratamiento, setFormularioTratamiento] =
        useState<FormularioTratamiento>(formularioTratamientoVacio);
    const [formularioReceta, setFormularioReceta] =
        useState<FormularioReceta>(formularioRecetaVacio);

    const cargaActual = useRef(0);

    async function cargarPerfilPaciente() {
        const carga = ++cargaActual.current;
        setCargandoPerfil(true);
        setErrorPerfil("");

        try {
            try {
                setConfiguracion(await obtenerConfiguracionClinicaSupabase());
            } catch {
                setConfiguracion(obtenerConfiguracionClinica());
            }

            const [pacienteSupabase, listas, ordenesLabRes, periodontogramasRes] = await Promise.all([
                obtenerPacienteSupabase(pacienteId),
                cargarListasOperativas(["notas_clinicas", "tratamientos", "recetas", "citas", "ventas", "cuentas_cobrar"], { paciente_id: pacienteId }),
                listarOrdenesLaboratorioPacienteSupabase(pacienteId).catch(() => [] as OrdenLaboratorioSupabase[]),
                listarPeriodontogramasPacienteSupabase(pacienteId).catch(() => [] as PeriodontogramaSupabase[]),
            ]);
            const { notas_clinicas: notasSupabase, tratamientos: tratamientosSupabase, recetas: recetasSupabase } = listas;
            const citasSupabase = listas.citas.map(item => convertirCitaSupabase(item as unknown as Record<string, unknown>));
            const ventasSupabase = listas.ventas.map(item => convertirVentaSupabase(item as unknown as Record<string, unknown>));
            const cuentasSupabase = listas.cuentas_cobrar.map(item => convertirCuentaSupabase(item as unknown as Record<string, unknown>));

            if (carga !== cargaActual.current) return;
            setPaciente(convertirPacienteSupabase(pacienteSupabase));
            setNotas(notasSupabase.map(convertirNotaClinicaSupabase));
            setTratamientos(
                tratamientosSupabase.map(convertirTratamientoSupabase)
            );
            setRecetas(recetasSupabase.map(convertirRecetaSupabase));
            setCitas(citasSupabase);
            setVentas(ventasSupabase);
            setCuentas(cuentasSupabase);
            setOrdenesLab(ordenesLabRes);
            setPeriodontogramas(periodontogramasRes);
        } catch (error) {
            if (carga !== cargaActual.current) return;
            const mensaje =
                error instanceof Error
                    ? error.message
                    : "No se pudo cargar el perfil del paciente .";

            setPaciente(null);
            setNotas([]);
            setTratamientos([]);
            setRecetas([]);
            setCitas([]);
            setVentas([]);
            setCuentas([]);
            setErrorPerfil(mensaje);
        } finally {
            if (carga === cargaActual.current) setCargandoPerfil(false);
        }
    }

    useCargaInicial(cargarPerfilPaciente, pacienteId, Boolean(pacienteId));

    function actualizarNota<K extends keyof FormularioNota>(
        campo: K,
        valor: FormularioNota[K]
    ) {
        setFormularioNota((datosActuales) => ({
            ...datosActuales,
            [campo]: valor,
        }));
    }

    function actualizarTratamiento<K extends keyof FormularioTratamiento>(
        campo: K,
        valor: FormularioTratamiento[K]
    ) {
        setFormularioTratamiento((datosActuales) => ({
            ...datosActuales,
            [campo]: valor,
        }));
    }

    function actualizarReceta<K extends keyof FormularioReceta>(
        campo: K,
        valor: FormularioReceta[K]
    ) {
        setFormularioReceta((datosActuales) => ({
            ...datosActuales,
            [campo]: valor,
        }));
    }

    async function registrarNota(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (!paciente) return;

        try {
            await crearNotaClinicaSupabase({
                paciente_id: paciente.id,
                doctor_nombre: formularioNota.doctor.trim(),
                servicio_nombre: formularioNota.servicio.trim(),
                diagnostico: formularioNota.diagnostico.trim(),
                procedimiento: formularioNota.procedimiento.trim(),
                observaciones: formularioNota.observaciones.trim(),
                proxima_cita: formularioNota.proximaCita,
            });

            setFormularioNota(formularioNotaVacio);
            await cargarPerfilPaciente();

            alert("Nota clínica registrada correctamente.");
        } catch (error) {
            const mensaje =
                error instanceof Error
                    ? error.message
                    : "No se pudo registrar la nota clínica.";

            alert(mensaje);
        }
    }

    async function registrarTratamiento(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (!paciente) return;

        try {
            await crearTratamientoSupabase({
                paciente_id: paciente.id,
                nombre: formularioTratamiento.nombre.trim(),
                descripcion: formularioTratamiento.descripcion.trim(),
                total: numero(formularioTratamiento.total),
                estado: formularioTratamiento.estado,
            });

            setFormularioTratamiento(formularioTratamientoVacio);
            await cargarPerfilPaciente();

            alert("Tratamiento registrado correctamente.");
        } catch (error) {
            const mensaje =
                error instanceof Error
                    ? error.message
                    : "No se pudo registrar el tratamiento.";

            alert(mensaje);
        }
    }

    async function registrarReceta(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (!paciente) return;

        try {
            await crearRecetaSupabase({
                paciente_id: paciente.id,
                doctor_nombre: formularioReceta.doctor.trim(),
                diagnostico: formularioNota.diagnostico.trim(),
                medicamento: formularioReceta.medicamento.trim(),
                indicaciones: formularioReceta.indicaciones.trim(),
                duracion: formularioReceta.duracion.trim(),
                observaciones: formularioReceta.observaciones.trim(),
            });

            setFormularioReceta(formularioRecetaVacio);
            await cargarPerfilPaciente();

            alert("Receta registrada correctamente.");
        } catch (error) {
            const mensaje =
                error instanceof Error
                    ? error.message
                    : "No se pudo registrar la receta.";

            alert(mensaje);
        }
    }

    async function anularNota(id: string) {
        const confirmar = window.confirm("¿Seguro que deseas anular esta nota?");
        if (!confirmar) return;

        try {
            await anularNotaClinicaSupabase(id);
            await cargarPerfilPaciente();
        } catch (error) {
            const mensaje =
                error instanceof Error
                    ? error.message
                    : "No se pudo anular la nota clínica.";

            alert(mensaje);
        }
    }

    async function anularReceta(id: string) {
        const confirmar = window.confirm("¿Seguro que deseas anular esta receta?");
        if (!confirmar) return;

        try {
            await anularRecetaSupabase(id);
            await cargarPerfilPaciente();
        } catch (error) {
            const mensaje =
                error instanceof Error
                    ? error.message
                    : "No se pudo anular la receta.";

            alert(mensaje);
        }
    }

    async function cambiarEstadoTratamiento(
        id: string,
        estado: Tratamiento["estado"]
    ) {
        try {
            await cambiarEstadoTratamientoSupabase(id, estado);
            await cargarPerfilPaciente();
        } catch (error) {
            const mensaje =
                error instanceof Error
                    ? error.message
                    : "No se pudo cambiar el estado del tratamiento.";

            alert(mensaje);
        }
    }

    const citasPaciente = useMemo(() => {
        return citas
            .filter(
                (cita) =>
                    cita.pacienteId === pacienteId ||
                    cita.pacienteNombre.toLowerCase() ===
                    (paciente?.nombre || "").toLowerCase()
            )
            .sort((a, b) =>
                `${b.fecha} ${b.hora}`.localeCompare(`${a.fecha} ${a.hora}`)
            );
    }, [citas, pacienteId, paciente]);

    const ventasPaciente = useMemo(() => {
        return ventas
            .filter(
                (venta) =>
                    venta.pacienteId === pacienteId ||
                    venta.clienteNombre.toLowerCase() ===
                    (paciente?.nombre || "").toLowerCase()
            )
            .sort((a, b) =>
                `${b.fecha} ${b.hora}`.localeCompare(`${a.fecha} ${a.hora}`)
            );
    }, [ventas, pacienteId, paciente]);

    const cuentasPaciente = useMemo(() => {
        return cuentas
            .filter(
                (cuenta) =>
                    cuenta.pacienteId === pacienteId ||
                    cuenta.pacienteNombre.toLowerCase() ===
                    (paciente?.nombre || "").toLowerCase()
            )
            .sort((a, b) => b.fecha.localeCompare(a.fecha));
    }, [cuentas, pacienteId, paciente]);

    const notasPaciente = useMemo(() => {
        return notas
            .filter((nota) => nota.pacienteId === pacienteId)
            .sort((a, b) =>
                `${b.fecha} ${b.hora}`.localeCompare(`${a.fecha} ${a.hora}`)
            );
    }, [notas, pacienteId]);

    const tratamientosPaciente = useMemo(() => {
        return tratamientos
            .filter((tratamiento) => tratamiento.pacienteId === pacienteId)
            .sort((a, b) => b.fecha.localeCompare(a.fecha));
    }, [tratamientos, pacienteId]);

    const recetasPaciente = useMemo(() => {
        return recetas
            .filter((receta) => receta.pacienteId === pacienteId)
            .sort((a, b) =>
                `${b.fecha} ${b.hora}`.localeCompare(`${a.fecha} ${a.hora}`)
            );
    }, [recetas, pacienteId]);

    const ventasActivasPaciente = ventasPaciente.filter(
        (venta) => venta.estado !== "Anulada"
    );

    const cuentasPendientes = cuentasPaciente.filter(
        (cuenta) => cuenta.estado !== "Pagada" && cuenta.estado !== "Anulada"
    );

    const saldoPendiente = cuentasPendientes.reduce(
        (total, cuenta) => total + (cuenta.saldo || 0),
        0
    );

    const totalFacturado = resumirVentas(ventasActivasPaciente).ventasBrutas;

    const totalCobrado = ventasActivasPaciente.reduce(
        (total, venta) =>
            total +
            (venta.efectivo || 0) +
            (venta.tarjeta || 0) +
            (venta.transferencia || 0),
        0
    );

    const totalTratamientos = tratamientosPaciente.reduce(
        (total, tratamiento) => total + (tratamiento.total || 0),
        0
    );

    const totalPendienteTratamientos = tratamientosPaciente.reduce(
        (total, tratamiento) =>
            total + Math.max((tratamiento.total || 0) - (tratamiento.abonado || 0), 0),
        0
    );

    const citasPendientes = citasPaciente.filter(
        (cita) =>
            cita.estado !== "Atendida" &&
            cita.estado !== "Cobrada" &&
            cita.estado !== "Cancelada" &&
            cita.estado !== "No asistió"
    );

    const tieneAlertaClinica = Boolean(
        paciente?.alergias?.trim() ||
        paciente?.enfermedades?.trim() ||
        paciente?.medicamentos?.trim()
    );

    if (cargandoPerfil) {
        return (
            <AppShell
                titulo="Perfil del paciente"
                descripcion="Cargando ficha clínica del paciente"
                moduloActivo="Pacientes"
            >
                <section className="glass-card rounded-3xl p-10 text-center">
                    <div className="mx-auto flex h-16 w-16 animate-pulse items-center justify-center rounded-3xl bg-teal-50 text-teal-700">
                        <Activity className="h-8 w-8" />
                    </div>

                    <h2 className="mt-5 text-2xl font-black text-slate-900">
                        Cargando paciente
                    </h2>

                    <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">
                        Cargando perfil del paciente...
                    </p>
                </section>
            </AppShell>
        );
    }

    if (!paciente) {
        return (
            <AppShell
                titulo="Perfil del paciente"
                descripcion="No se encontró el paciente solicitado"
                moduloActivo="Pacientes"
            >
                <section className="glass-card rounded-3xl p-10 text-center">
                    <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-red-50 text-red-700">
                        <UserRound className="h-8 w-8" />
                    </div>

                    <h2 className="mt-5 text-2xl font-black text-slate-900">
                        Paciente no encontrado
                    </h2>

                    <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-slate-500">
                        {errorPerfil ||
                            "Puede que el paciente haya sido eliminado o que el enlace no sea válido."}
                    </p>

                    <Link
                        href="/pacientes"
                        className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-bold text-white hover:bg-slate-800"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        Volver a pacientes
                    </Link>
                </section>
            </AppShell>
        );
    }

    return (
        <AppShell
            titulo={`Perfil: ${paciente.nombre}`}
            descripcion="Expediente clínico, notas, tratamientos, recetas y estado de cuenta"
            moduloActivo="Pacientes"
        >
            <section className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <Link
                    href="/pacientes"
                    className="flex w-fit items-center gap-2 rounded-xl bg-white px-4 py-3 text-[12px] font-bold text-slate-700 shadow-sm hover:bg-slate-50"
                >
                    <ArrowLeft className="h-4 w-4" />
                    Volver a Pacientes
                </Link>

                <div className="flex flex-wrap gap-2">
                    <Link
                        href={`/pacientes/${paciente.id}/odontograma`}
                        className="flex items-center gap-2 rounded-xl bg-teal-50 px-4 py-3 text-[12px] font-bold text-teal-700 hover:bg-teal-100"
                    >
                        <Stethoscope className="h-4 w-4" />
                        Odontograma
                    </Link>

                    <Link
                        href={`/pacientes/${paciente.id}/periodontograma`}
                        className="flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-3 text-[12px] font-bold text-rose-700 hover:bg-rose-100"
                    >
                        <HeartPulse className="h-4 w-4" />
                        Periodontograma
                    </Link>

                    <Link
                        href={`/pacientes/${paciente.id}/presupuestos`}
                        className="flex items-center gap-2 rounded-xl bg-blue-50 px-4 py-3 text-[12px] font-bold text-blue-700 hover:bg-blue-100"
                    >
                        <FileText className="h-4 w-4" />
                        Presupuestos
                    </Link>

                    <Link
                        href={`/expediente/${paciente.id}`}
                        className="flex items-center gap-2 rounded-xl bg-purple-50 px-4 py-3 text-[12px] font-bold text-purple-700 hover:bg-purple-100"
                    >
                        <ClipboardList className="h-4 w-4" />
                        Expediente imprimible
                    </Link>
                    <Link
                        href={`/pacientes/${paciente.id}/documentos`}
                        className="flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-3 text-[12px] font-bold text-slate-700 hover:bg-slate-200"
                    >
                        <Paperclip className="h-4 w-4" />
                        Documentos
                    </Link>
                    <Link
                        href={`/pacientes/${paciente.id}/linea-tiempo`}
                        className="flex items-center gap-2 rounded-xl bg-orange-50 px-4 py-3 text-[12px] font-bold text-orange-700 hover:bg-orange-100"
                    >
                        <Activity className="h-4 w-4" />
                        Línea de tiempo
                    </Link>
                    <Link
                        href={`/estado-cuenta/${paciente.id}`}
                        className="flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-[12px] font-bold text-amber-700 hover:bg-amber-100"
                    >
                        <WalletCards className="h-4 w-4" />
                        Estado de cuenta
                    </Link>

                    <Link
                        href={`/consentimientos/${paciente.id}`}
                        className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-[12px] font-bold text-emerald-700 hover:bg-emerald-100"
                    >
                        <ShieldCheck className="h-4 w-4" />
                        Consentimiento
                    </Link>
                    <Link
                        href={`/constancias/${paciente.id}`}
                        className="flex items-center gap-2 rounded-xl bg-cyan-50 px-4 py-3 text-[12px] font-bold text-cyan-700 hover:bg-cyan-100"
                    >
                        <CheckCircle2 className="h-4 w-4" />
                        Constancia
                    </Link>
                    <Link
                        href={`/ordenes-estudio/${paciente.id}`}
                        className="flex items-center gap-2 rounded-xl bg-indigo-50 px-4 py-3 text-[12px] font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                        <Stethoscope className="h-4 w-4" />
                        Orden de estudio
                    </Link>
                    <Link
                        href={`/laboratorio?pacienteId=${encodeURIComponent(paciente.id)}`}
                        className="flex items-center gap-2 rounded-xl bg-violet-50 px-4 py-3 text-[12px] font-bold text-violet-700 hover:bg-violet-100"
                    >
                        <FlaskConical className="h-4 w-4" />
                        Orden de lab
                    </Link>
                    <Link
                        href={`/agenda?pacienteId=${encodeURIComponent(paciente.id)}`}
                        className="flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-[12px] font-bold text-slate-700 shadow-sm hover:bg-slate-50"
                    >
                        <Plus className="h-4 w-4" />
                        Nueva cita
                    </Link>

                    <Link
                        href={`/caja?pacienteId=${encodeURIComponent(paciente.id)}`}
                        className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-[12px] font-bold text-white hover:bg-slate-800"
                    >
                        <BadgeDollarSign className="h-4 w-4" />
                        Ir a caja
                    </Link>
                </div>
            </section>

            <section className="overflow-hidden rounded-3xl bg-slate-900 p-6 text-white shadow-[0_24px_80px_rgba(15,23,42,0.20)]">
                <div className="grid gap-6 lg:grid-cols-[1fr_340px] lg:items-center">
                    <div className="flex flex-col gap-5 md:flex-row md:items-start">
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-3xl bg-gradient-to-br from-teal-500 to-cyan-500 text-2xl font-black text-white">
                            {iniciales(paciente.nombre)}
                        </div>

                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-3xl font-black">{paciente.nombre}</h2>

                                <span
                                    className={`rounded-full px-3 py-1 text-[11px] font-black ${paciente.estado === "Activo"
                                        ? "bg-emerald-500/15 text-emerald-300"
                                        : "bg-red-500/15 text-red-300"
                                        }`}
                                >
                                    {paciente.estado}
                                </span>
                            </div>

                            <p className="mt-3 max-w-3xl text-sm leading-6 text-white/55">
                                Centro clínico y administrativo del paciente. Aquí se manejan
                                notas clínicas, tratamientos, recetas, citas, pagos y saldos.
                            </p>

                            <div className="mt-5 flex flex-wrap gap-2">
                                <span className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white/70">
                                    Cédula: {paciente.cedula || "No registrada"}
                                </span>

                                <span className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white/70">
                                    Edad: {calcularEdad(paciente.fechaNacimiento)}
                                </span>

                                <span className="rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white/70">
                                    Última cita: {fechaLegible(paciente.ultimaCita)}
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="rounded-3xl bg-white/10 p-5 backdrop-blur">
                        <p className="mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/40">
                            Balance pendiente
                        </p>

                        <h3 className="mt-3 text-3xl font-black">
                            {formatoMoneda(saldoPendiente, configuracion.simboloMoneda)}
                        </h3>

                        <p className="mt-2 text-sm text-white/50">
                            Saldo pendiente en cuentas por cobrar.
                        </p>
                    </div>
                </div>
            </section>

            {(ordenesLab.length > 0 || periodontogramas.length > 0) && (
                <section className="mt-4 grid gap-4 lg:grid-cols-2">
                    <div className="glass-card rounded-3xl p-5">
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                                <FlaskConical className="h-4 w-4 text-violet-600" />
                                Órdenes de laboratorio ({ordenesLab.length})
                            </h3>
                            <Link
                                href={`/laboratorio?pacienteId=${encodeURIComponent(paciente.id)}`}
                                className="text-xs font-bold text-teal-700 hover:underline"
                            >
                                + Nueva orden
                            </Link>
                        </div>
                        <div className="mt-3 space-y-2">
                            {ordenesLab.slice(0, 4).map((o) => (
                                <Link
                                    key={o.id}
                                    href="/laboratorio"
                                    className="flex items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-white px-3.5 py-2.5 text-xs hover:border-teal-200"
                                >
                                    <div className="min-w-0">
                                        <p className="truncate font-bold text-slate-800">
                                            {o.tipo_trabajo}
                                            {o.pieza_dental ? ` · Pieza ${o.pieza_dental}` : ""} ·{" "}
                                            {o.laboratorio_nombre}
                                        </p>
                                        <p className="text-[11px] text-slate-500">
                                            Envío: {o.fecha_envio}
                                            {o.fecha_entrega_estimada
                                                ? ` · Promesa: ${o.fecha_entrega_estimada}`
                                                : ""}
                                        </p>
                                    </div>
                                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                                        {o.estado}
                                    </span>
                                </Link>
                            ))}
                            {ordenesLab.length === 0 && (
                                <p className="text-xs text-slate-400">
                                    Sin órdenes de laboratorio registradas.
                                </p>
                            )}
                        </div>
                    </div>

                    <div className="glass-card rounded-3xl p-5">
                        <div className="flex items-center justify-between gap-2">
                            <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                                <HeartPulse className="h-4 w-4 text-rose-600" />
                                Evaluación periodontal ({periodontogramas.length})
                            </h3>
                            <Link
                                href={`/pacientes/${paciente.id}/periodontograma`}
                                className="text-xs font-bold text-teal-700 hover:underline"
                            >
                                Abrir periodontograma
                            </Link>
                        </div>
                        {periodontogramas.length > 0 ? (
                            <div className="mt-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                                <p className="text-xs font-bold text-slate-700">
                                    Última evaluación: {periodontogramas[0].fecha} ·{" "}
                                    {periodontogramas[0].doctor_nombre || "Doctor"}
                                </p>
                                <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
                                    <div className="rounded-xl bg-white p-2">
                                        <p className="text-[10px] font-semibold text-slate-400">Sondaje prom.</p>
                                        <p className="text-sm font-black text-slate-900">
                                            {periodontogramas[0].resumen?.profundidadPromedioMm ?? 0} mm
                                        </p>
                                    </div>
                                    <div className="rounded-xl bg-white p-2">
                                        <p className="text-[10px] font-semibold text-slate-400">Sangrado BOP</p>
                                        <p className="text-sm font-black text-rose-600">
                                            {periodontogramas[0].resumen?.porcentajeSangrado ?? 0}%
                                        </p>
                                    </div>
                                    <div className="rounded-xl bg-white p-2">
                                        <p className="text-[10px] font-semibold text-slate-400">Bolsas ≥6mm</p>
                                        <p className="text-sm font-black text-amber-700">
                                            {periodontogramas[0].resumen?.sitiosBolsas6Mas ?? 0}
                                        </p>
                                    </div>
                                </div>
                                {periodontogramas[0].observaciones && (
                                    <p className="mt-2 text-xs text-slate-600">
                                        {periodontogramas[0].observaciones}
                                    </p>
                                )}
                            </div>
                        ) : (
                            <p className="mt-3 text-xs text-slate-400">
                                Sin evaluaciones periodontales guardadas todavía.
                            </p>
                        )}
                    </div>
                </section>
            )}

            {tieneAlertaClinica && (
                <section className="mt-4 rounded-2xl border border-amber-100 bg-amber-50 p-5">
                    <div className="flex items-start gap-3">
                        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                        <div>
                            <h3 className="text-sm font-black text-amber-800">
                                Alerta clínica del paciente
                            </h3>
                            <p className="mt-1 text-xs leading-5 text-amber-700">
                                Revisá alergias, enfermedades y medicamentos antes de realizar
                                cualquier procedimiento.
                            </p>
                        </div>
                    </div>
                </section>
            )}

            <section className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="glass-card rounded-2xl p-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                        <CalendarClock className="h-[18px] w-[18px]" />
                    </div>

                    <h3 className="mt-4 text-[30px] font-black text-slate-800">
                        {citasPaciente.length}
                    </h3>
                    <p className="mt-1 text-[12px] font-semibold text-slate-500">
                        Citas registradas
                    </p>
                </div>

                <div className="glass-card rounded-2xl p-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                        <BadgeDollarSign className="h-[18px] w-[18px]" />
                    </div>

                    <h3 className="mt-4 text-[24px] font-black text-slate-800">
                        {formatoMoneda(totalFacturado, configuracion.simboloMoneda)}
                    </h3>
                    <p className="mt-1 text-[12px] font-semibold text-slate-500">
                        Total facturado
                    </p>
                </div>

                <div className="glass-card rounded-2xl p-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                        <CheckCircle2 className="h-[18px] w-[18px]" />
                    </div>

                    <h3 className="mt-4 text-[24px] font-black text-slate-800">
                        {formatoMoneda(totalCobrado, configuracion.simboloMoneda)}
                    </h3>
                    <p className="mt-1 text-[12px] font-semibold text-slate-500">
                        Total cobrado
                    </p>
                </div>

                <div className="glass-card rounded-2xl p-5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                        <WalletCards className="h-[18px] w-[18px]" />
                    </div>

                    <h3 className="mt-4 text-[24px] font-black text-slate-800">
                        {formatoMoneda(
                            totalPendienteTratamientos,
                            configuracion.simboloMoneda
                        )}
                    </h3>
                    <p className="mt-1 text-[12px] font-semibold text-slate-500">
                        Tratamientos pendientes
                    </p>
                </div>
            </section>

            <section className="mt-4 grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
                <div className="space-y-4">
                    <div className="glass-card overflow-hidden rounded-3xl">
                        <div className="border-b border-black/[0.04] px-6 py-5">
                            <div className="flex items-center gap-2">
                                <HeartPulse className="h-5 w-5 text-red-700" />
                                <h3 className="text-[18px] font-black text-slate-800">
                                    Información clínica
                                </h3>
                            </div>
                        </div>

                        <div className="grid gap-3 p-5">
                            <div className="rounded-2xl bg-red-50 p-4">
                                <p className="text-[11px] font-bold text-red-700">Alergias</p>
                                <p className="mt-1 text-sm font-black text-red-800">
                                    {paciente.alergias || "No refiere"}
                                </p>
                            </div>

                            <div className="rounded-2xl bg-amber-50 p-4">
                                <p className="text-[11px] font-bold text-amber-700">
                                    Enfermedades importantes
                                </p>
                                <p className="mt-1 text-sm font-black text-amber-800">
                                    {paciente.enfermedades || "Ninguna registrada"}
                                </p>
                            </div>

                            <div className="rounded-2xl bg-blue-50 p-4">
                                <p className="text-[11px] font-bold text-blue-700">
                                    Medicamentos actuales
                                </p>
                                <p className="mt-1 text-sm font-black text-blue-800">
                                    {paciente.medicamentos || "Ninguno"}
                                </p>
                            </div>

                            <div className="rounded-2xl bg-slate-50 p-4">
                                <p className="text-[11px] font-bold text-slate-400">
                                    Observaciones generales
                                </p>
                                <p className="mt-1 text-sm font-black text-slate-800">
                                    {paciente.observaciones || "Sin observaciones registradas"}
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="glass-card overflow-hidden rounded-3xl">
                        <div className="border-b border-black/[0.04] px-6 py-5">
                            <div className="flex items-center gap-2">
                                <UserRound className="h-5 w-5 text-teal-700" />
                                <h3 className="text-[18px] font-black text-slate-800">
                                    Datos generales
                                </h3>
                            </div>
                        </div>

                        <div className="grid gap-3 p-5">
                            <div className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
                                <Phone className="h-5 w-5 text-teal-700" />
                                <div>
                                    <p className="text-[10px] font-bold text-slate-400">
                                        Teléfono
                                    </p>
                                    <p className="text-sm font-black text-slate-800">
                                        {paciente.telefono || "No registrado"}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
                                <MapPin className="h-5 w-5 text-red-700" />
                                <div>
                                    <p className="text-[10px] font-bold text-slate-400">
                                        Dirección
                                    </p>
                                    <p className="text-sm font-black text-slate-800">
                                        {paciente.direccion || "No registrada"}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="glass-card overflow-hidden rounded-3xl">
                        <div className="border-b border-black/[0.04] px-6 py-5">
                            <div className="flex items-center gap-2">
                                <ClipboardList className="h-5 w-5 text-blue-700" />
                                <h3 className="text-[18px] font-black text-slate-800">
                                    Nueva nota clínica
                                </h3>
                            </div>

                            <p className="mt-1 text-xs text-slate-400">
                                Registra diagnóstico, procedimiento y observaciones.
                            </p>
                        </div>

                        <form onSubmit={registrarNota} className="space-y-4 p-5">
                            <div className="grid gap-4 md:grid-cols-2">
                                <input
                                    value={formularioNota.doctor}
                                    onChange={(event) =>
                                        actualizarNota("doctor", event.target.value)
                                    }
                                    placeholder="Doctor que atiende"
                                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                                />

                                <input
                                    value={formularioNota.servicio}
                                    onChange={(event) =>
                                        actualizarNota("servicio", event.target.value)
                                    }
                                    placeholder="Servicio realizado"
                                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                                />
                            </div>

                            <textarea
                                value={formularioNota.diagnostico}
                                onChange={(event) =>
                                    actualizarNota("diagnostico", event.target.value)
                                }
                                rows={3}
                                placeholder="Diagnóstico"
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            />

                            <textarea
                                value={formularioNota.procedimiento}
                                onChange={(event) =>
                                    actualizarNota("procedimiento", event.target.value)
                                }
                                rows={3}
                                placeholder="Procedimiento realizado"
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            />

                            <textarea
                                value={formularioNota.observaciones}
                                onChange={(event) =>
                                    actualizarNota("observaciones", event.target.value)
                                }
                                rows={3}
                                placeholder="Observaciones clínicas"
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            />

                            <input
                                value={formularioNota.proximaCita}
                                onChange={(event) =>
                                    actualizarNota("proximaCita", event.target.value)
                                }
                                type="date"
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            />

                            <button className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-teal-600 to-cyan-600 px-5 py-3 text-[12px] font-bold text-white shadow-[0_4px_14px_rgba(13,148,136,0.35)] hover:opacity-90">
                                <Save className="h-4 w-4" />
                                Guardar nota clínica
                            </button>
                        </form>
                    </div>

                    <div className="glass-card overflow-hidden rounded-3xl">
                        <div className="border-b border-black/[0.04] px-6 py-5">
                            <div className="flex items-center gap-2">
                                <Activity className="h-5 w-5 text-amber-700" />
                                <h3 className="text-[18px] font-black text-slate-800">
                                    Plan de tratamiento
                                </h3>
                            </div>
                        </div>

                        <form onSubmit={registrarTratamiento} className="space-y-4 p-5">
                            <input
                                value={formularioTratamiento.nombre}
                                onChange={(event) =>
                                    actualizarTratamiento("nombre", event.target.value)
                                }
                                placeholder="Nombre del tratamiento"
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            />

                            <textarea
                                value={formularioTratamiento.descripcion}
                                onChange={(event) =>
                                    actualizarTratamiento("descripcion", event.target.value)
                                }
                                rows={3}
                                placeholder="Descripción del tratamiento"
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            />

                            <div className="grid gap-4 md:grid-cols-3">
                                <input
                                    value={formularioTratamiento.total}
                                    min="0" step="0.01"
                                    onChange={(event) =>
                                        actualizarTratamiento("total", event.target.value)
                                    }
                                    type="number"
                                    placeholder="Total"
                                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                                />

                                <p className="rounded-2xl bg-teal-50 p-3 text-xs text-teal-800">Los pagos se registran en Caja y actualizan automáticamente el abonado de este tratamiento.</p>

                                <select
                                    value={formularioTratamiento.estado}
                                    onChange={(event) =>
                                        actualizarTratamiento(
                                            "estado",
                                            event.target.value as FormularioTratamiento["estado"]
                                        )
                                    }
                                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                                >
                                    <option>Planificado</option>
                                    <option>En proceso</option>
                                    <option>Completado</option>
                                    <option>Suspendido</option>
                                </select>
                            </div>

                            <button className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-teal-600 to-cyan-600 px-5 py-3 text-[12px] font-bold text-white shadow-[0_4px_14px_rgba(13,148,136,0.35)] hover:opacity-90">
                                <Save className="h-4 w-4" />
                                Guardar tratamiento
                            </button>

                            <div className="rounded-2xl bg-slate-50 p-4 text-sm">
                                <div className="flex justify-between">
                                    <span className="text-slate-500">Total tratamientos</span>
                                    <strong>
                                        {formatoMoneda(
                                            totalTratamientos,
                                            configuracion.simboloMoneda
                                        )}
                                    </strong>
                                </div>
                            </div>
                        </form>
                    </div>

                    <div className="glass-card overflow-hidden rounded-3xl">
                        <div className="border-b border-black/[0.04] px-6 py-5">
                            <div className="flex items-center gap-2">
                                <Pill className="h-5 w-5 text-purple-700" />
                                <h3 className="text-[18px] font-black text-slate-800">
                                    Nueva receta
                                </h3>
                            </div>
                        </div>

                        <form onSubmit={registrarReceta} className="space-y-4 p-5">
                            <input
                                value={formularioReceta.doctor}
                                onChange={(event) =>
                                    actualizarReceta("doctor", event.target.value)
                                }
                                placeholder="Doctor que receta"
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            />

                            <input
                                value={formularioReceta.medicamento}
                                onChange={(event) =>
                                    actualizarReceta("medicamento", event.target.value)
                                }
                                placeholder="Medicamento"
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            />

                            <textarea
                                value={formularioReceta.indicaciones}
                                onChange={(event) =>
                                    actualizarReceta("indicaciones", event.target.value)
                                }
                                rows={3}
                                placeholder="Indicaciones"
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            />

                            <input
                                value={formularioReceta.duracion}
                                onChange={(event) =>
                                    actualizarReceta("duracion", event.target.value)
                                }
                                placeholder="Duración. Ejemplo: 7 días"
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            />

                            <textarea
                                value={formularioReceta.observaciones}
                                onChange={(event) =>
                                    actualizarReceta("observaciones", event.target.value)
                                }
                                rows={3}
                                placeholder="Observaciones"
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            />

                            <button className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-teal-600 to-cyan-600 px-5 py-3 text-[12px] font-bold text-white shadow-[0_4px_14px_rgba(13,148,136,0.35)] hover:opacity-90">
                                <Save className="h-4 w-4" />
                                Guardar receta
                            </button>
                        </form>
                    </div>
                </div>

                <div className="space-y-4">
                    <div className="glass-card overflow-hidden rounded-3xl">
                        <div className="border-b border-black/[0.04] px-6 py-5">
                            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                                <div>
                                    <h3 className="text-[18px] font-black text-slate-800">
                                        Historial clínico
                                    </h3>
                                    <p className="mono mt-1 text-[10px] text-slate-400">
                                        {notasPaciente.length} nota(s) registrada(s)
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="max-h-[620px] overflow-y-auto p-4">
                            <div className="space-y-3">
                                {notasPaciente.map((nota) => (
                                    <div
                                        key={nota.id}
                                        className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"
                                    >
                                        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="mono rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-500">
                                                        {fechaLegible(nota.fecha)} · {nota.hora}
                                                    </span>

                                                    <span
                                                        className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${nota.estado === "Activa"
                                                            ? "bg-emerald-50 text-emerald-700"
                                                            : "bg-red-50 text-red-700"
                                                            }`}
                                                    >
                                                        {nota.estado}
                                                    </span>
                                                </div>

                                                <h4 className="mt-3 text-sm font-black text-slate-800">
                                                    {nota.servicio || "Consulta clínica"}
                                                </h4>

                                                <p className="mt-1 text-xs text-slate-500">
                                                    Doctor: {nota.doctor} · Registró: {nota.usuarioNombre}
                                                </p>
                                            </div>

                                            <div className="flex flex-wrap gap-2">
                                                <Link
                                                    href={`/notas/${nota.id}`}
                                                    className="flex items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-2 text-[11px] font-bold text-blue-700 hover:bg-blue-100"
                                                >
                                                    <FileText className="h-3.5 w-3.5" />
                                                    Imprimir
                                                </Link>

                                                {nota.estado !== "Anulada" && (
                                                    <button
                                                        onClick={() => anularNota(nota.id)}
                                                        className="flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-[11px] font-bold text-red-700 hover:bg-red-100"
                                                    >
                                                        <XCircle className="h-3.5 w-3.5" />
                                                        Anular
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        <div className="mt-4 grid gap-3 md:grid-cols-2">
                                            <div className="rounded-2xl bg-slate-50 p-4">
                                                <p className="text-[10px] font-bold uppercase text-slate-400">
                                                    Diagnóstico
                                                </p>
                                                <p className="mt-1 text-sm text-slate-700">
                                                    {nota.diagnostico}
                                                </p>
                                            </div>

                                            <div className="rounded-2xl bg-slate-50 p-4">
                                                <p className="text-[10px] font-bold uppercase text-slate-400">
                                                    Procedimiento
                                                </p>
                                                <p className="mt-1 text-sm text-slate-700">
                                                    {nota.procedimiento}
                                                </p>
                                            </div>
                                        </div>

                                        {nota.observaciones && (
                                            <p className="mt-4 rounded-2xl bg-blue-50 p-4 text-sm leading-6 text-blue-800">
                                                {nota.observaciones}
                                            </p>
                                        )}

                                        {nota.proximaCita && (
                                            <p className="mt-3 text-xs font-bold text-teal-700">
                                                Próxima cita sugerida: {fechaLegible(nota.proximaCita)}
                                            </p>
                                        )}
                                    </div>
                                ))}

                                {notasPaciente.length === 0 && (
                                    <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-10 text-center">
                                        <ClipboardList className="mx-auto h-10 w-10 text-slate-300" />
                                        <h4 className="mt-3 text-sm font-black text-slate-700">
                                            Sin notas clínicas
                                        </h4>
                                        <p className="mt-1 text-xs text-slate-400">
                                            Todavía no hay notas clínicas para este paciente.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="glass-card overflow-hidden rounded-3xl">
                        <div className="border-b border-black/[0.04] px-6 py-5">
                            <h3 className="text-[18px] font-black text-slate-800">
                                Tratamientos registrados
                            </h3>
                            <p className="mono mt-1 text-[10px] text-slate-400">
                                {tratamientosPaciente.length} tratamiento(s)
                            </p>
                        </div>

                        <div className="p-4">
                            <div className="space-y-3">
                                {tratamientosPaciente.map((tratamiento) => (
                                    <div
                                        key={tratamiento.id}
                                        className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"
                                    >
                                        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                                            <div>
                                                <span
                                                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${colorTratamiento(
                                                        tratamiento.estado
                                                    )}`}
                                                >
                                                    {tratamiento.estado}
                                                </span>

                                                <h4 className="mt-3 text-sm font-black text-slate-800">
                                                    {tratamiento.nombre}
                                                </h4>

                                                <p className="mt-1 text-xs text-slate-500">
                                                    {fechaLegible(tratamiento.fecha)}
                                                </p>
                                            </div>

                                            <p className="text-sm font-black text-slate-800">
                                                {formatoMoneda(
                                                    tratamiento.total,
                                                    configuracion.simboloMoneda
                                                )}
                                            </p>
                                        </div>

                                        <p className="mt-3 text-sm leading-6 text-slate-600">
                                            {tratamiento.descripcion || "Sin descripción"}
                                        </p>

                                        <div className="mt-4 grid gap-3 md:grid-cols-3">
                                            <div className="rounded-2xl bg-slate-50 p-3 text-sm">
                                                <p className="text-[10px] font-bold text-slate-400">
                                                    Total
                                                </p>
                                                <strong>
                                                    {formatoMoneda(
                                                        tratamiento.total,
                                                        configuracion.simboloMoneda
                                                    )}
                                                </strong>
                                            </div>

                                            <div className="rounded-2xl bg-emerald-50 p-3 text-sm">
                                                <p className="text-[10px] font-bold text-emerald-700">
                                                    Abonado
                                                </p>
                                                <strong className="text-emerald-700">
                                                    {formatoMoneda(
                                                        tratamiento.abonado,
                                                        configuracion.simboloMoneda
                                                    )}
                                                </strong>
                                            </div>

                                            <div className="rounded-2xl bg-amber-50 p-3 text-sm">
                                                <p className="text-[10px] font-bold text-amber-700">
                                                    Pendiente
                                                </p>
                                                <strong className="text-amber-700">
                                                    {formatoMoneda(
                                                        Math.max(
                                                            tratamiento.total - tratamiento.abonado,
                                                            0
                                                        ),
                                                        configuracion.simboloMoneda
                                                    )}
                                                </strong>
                                            </div>
                                        </div>
                                        <Link
                                            href={`/tratamientos/${tratamiento.id}`}
                                            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-50 px-4 py-2.5 text-[12px] font-bold text-blue-700 hover:bg-blue-100"
                                        >
                                            <FileText className="h-4 w-4" />
                                            Imprimir tratamiento
                                        </Link>
                                        <div className="mt-4 flex flex-wrap gap-2">
                                            {(
                                                [
                                                    "Planificado",
                                                    "En proceso",
                                                    "Completado",
                                                    "Suspendido",
                                                ] as const
                                            ).map((estado) => (
                                                <button
                                                    key={estado}
                                                    onClick={() =>
                                                        cambiarEstadoTratamiento(tratamiento.id, estado)
                                                    }
                                                    className="rounded-xl bg-white px-3 py-2 text-[11px] font-bold text-slate-600 shadow-sm hover:bg-slate-50"
                                                >
                                                    {estado}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                ))}

                                {tratamientosPaciente.length === 0 && (
                                    <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-10 text-center">
                                        <Activity className="mx-auto h-10 w-10 text-slate-300" />
                                        <h4 className="mt-3 text-sm font-black text-slate-700">
                                            Sin tratamientos
                                        </h4>
                                        <p className="mt-1 text-xs text-slate-400">
                                            No hay tratamientos registrados.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="glass-card overflow-hidden rounded-3xl">
                        <div className="border-b border-black/[0.04] px-6 py-5">
                            <h3 className="text-[18px] font-black text-slate-800">
                                Recetas registradas
                            </h3>
                            <p className="mono mt-1 text-[10px] text-slate-400">
                                {recetasPaciente.length} receta(s)
                            </p>
                        </div>

                        <div className="p-4">
                            <div className="space-y-3">
                                {recetasPaciente.map((receta) => (
                                    <div
                                        key={receta.id}
                                        className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"
                                    >
                                        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="mono rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-500">
                                                        {fechaLegible(receta.fecha)} · {receta.hora}
                                                    </span>

                                                    <span
                                                        className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${receta.estado === "Activa"
                                                            ? "bg-emerald-50 text-emerald-700"
                                                            : "bg-red-50 text-red-700"
                                                            }`}
                                                    >
                                                        {receta.estado}
                                                    </span>
                                                </div>

                                                <h4 className="mt-3 text-sm font-black text-slate-800">
                                                    {receta.medicamento}
                                                </h4>

                                                <p className="mt-1 text-xs text-slate-500">
                                                    Doctor: {receta.doctor}
                                                </p>
                                            </div>

                                            {receta.estado !== "Anulada" && (
                                                <button
                                                    onClick={() => anularReceta(receta.id)}
                                                    className="flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-[11px] font-bold text-red-700 hover:bg-red-100"
                                                >
                                                    <XCircle className="h-3.5 w-3.5" />
                                                    Anular
                                                </button>
                                            )}
                                        </div>

                                        <p className="mt-3 rounded-2xl bg-slate-50 p-4 text-sm leading-6 text-slate-700">
                                            {receta.indicaciones}
                                        </p>

                                        {receta.duracion && (
                                            <p className="mt-2 text-xs font-bold text-slate-500">
                                                Duración: {receta.duracion}
                                            </p>
                                        )}

                                        {receta.observaciones && (
                                            <p className="mt-2 text-xs leading-5 text-slate-500">
                                                {receta.observaciones}
                                            </p>
                                        )}

                                        <Link
                                            href={`/recetas/${receta.id}`}
                                            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-blue-50 px-4 py-2.5 text-[12px] font-bold text-blue-700 hover:bg-blue-100"
                                        >
                                            <FileText className="h-4 w-4" />
                                            Imprimir receta
                                        </Link>
                                    </div>
                                ))}

                                {recetasPaciente.length === 0 && (
                                    <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-10 text-center">
                                        <Pill className="mx-auto h-10 w-10 text-slate-300" />
                                        <h4 className="mt-3 text-sm font-black text-slate-700">
                                            Sin recetas
                                        </h4>
                                        <p className="mt-1 text-xs text-slate-400">
                                            No hay recetas registradas.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="glass-card overflow-hidden rounded-3xl">
                        <div className="border-b border-black/[0.04] px-6 py-5">
                            <h3 className="text-[18px] font-black text-slate-800">
                                Historial de citas
                            </h3>
                            <p className="mono mt-1 text-[10px] text-slate-400">
                                {citasPendientes.length} pendiente(s)
                            </p>
                        </div>

                        <div className="max-h-[420px] overflow-y-auto p-4">
                            <div className="space-y-3">
                                {citasPaciente.map((cita) => (
                                    <Link
                                        key={cita.id}
                                        href="/agenda"
                                        className="block rounded-2xl border border-slate-100 bg-white p-4 shadow-sm hover:border-teal-100 hover:bg-teal-50/20"
                                    >
                                        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="mono rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-500">
                                                        {fechaLegible(cita.fecha)} · {cita.hora}
                                                    </span>

                                                    <span
                                                        className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${colorEstadoCita(
                                                            cita.estado
                                                        )}`}
                                                    >
                                                        {cita.estado}
                                                    </span>
                                                </div>

                                                <h4 className="mt-3 text-sm font-black text-slate-800">
                                                    {cita.servicioNombre}
                                                </h4>

                                                <p className="mt-1 text-xs text-slate-500">
                                                    {cita.doctorNombre}
                                                </p>
                                            </div>

                                            <p className="text-sm font-black text-slate-800">
                                                {formatoMoneda(cita.costo, configuracion.simboloMoneda)}
                                            </p>
                                        </div>
                                    </Link>
                                ))}

                                {citasPaciente.length === 0 && (
                                    <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-10 text-center">
                                        <CalendarClock className="mx-auto h-10 w-10 text-slate-300" />
                                        <h4 className="mt-3 text-sm font-black text-slate-700">
                                            Sin citas registradas
                                        </h4>
                                        <p className="mt-1 text-xs text-slate-400">
                                            Este paciente todavía no tiene historial de agenda.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="glass-card overflow-hidden rounded-3xl">
                        <div className="border-b border-black/[0.04] px-6 py-5">
                            <h3 className="text-[18px] font-black text-slate-800">
                                Estado de cuenta
                            </h3>
                            <p className="mono mt-1 text-[10px] text-slate-400">
                                Ventas, pagos y saldos del paciente
                            </p>
                        </div>

                        <div className="p-5">
                            <div className="grid gap-3 md:grid-cols-3">
                                <div className="rounded-2xl bg-emerald-50 p-4">
                                    <p className="text-[11px] font-bold text-emerald-700">
                                        Facturado
                                    </p>
                                    <p className="mt-1 text-sm font-black text-emerald-700">
                                        {formatoMoneda(
                                            totalFacturado,
                                            configuracion.simboloMoneda
                                        )}
                                    </p>
                                </div>

                                <div className="rounded-2xl bg-teal-50 p-4">
                                    <p className="text-[11px] font-bold text-teal-700">
                                        Cobrado
                                    </p>
                                    <p className="mt-1 text-sm font-black text-teal-700">
                                        {formatoMoneda(totalCobrado, configuracion.simboloMoneda)}
                                    </p>
                                </div>

                                <div className="rounded-2xl bg-amber-50 p-4">
                                    <p className="text-[11px] font-bold text-amber-700">
                                        Pendiente
                                    </p>
                                    <p className="mt-1 text-sm font-black text-amber-700">
                                        {formatoMoneda(saldoPendiente, configuracion.simboloMoneda)}
                                    </p>
                                </div>
                            </div>

                            <div className="mt-4 space-y-3">
                                {cuentasPaciente.map((cuenta) => {
                                    const estadoVisual = estadoVisualCuenta(
                                        cuenta.fechaVencimiento,
                                        cuenta.estado
                                    );

                                    return (
                                        <div
                                            key={cuenta.id}
                                            className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"
                                        >
                                            <div className="flex items-start justify-between gap-3">
                                                <div>
                                                    <span
                                                        className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${colorEstadoCuenta(
                                                            estadoVisual
                                                        )}`}
                                                    >
                                                        {estadoVisual}
                                                    </span>

                                                    <h4 className="mt-3 text-sm font-black text-slate-800">
                                                        {cuenta.concepto}
                                                    </h4>

                                                    <p className="mt-1 text-xs text-slate-500">
                                                        Vence: {fechaLegible(cuenta.fechaVencimiento)}
                                                    </p>
                                                </div>

                                                <p className="text-sm font-black text-slate-800">
                                                    {formatoMoneda(
                                                        cuenta.saldo,
                                                        configuracion.simboloMoneda
                                                    )}
                                                </p>
                                            </div>
                                        </div>
                                    );
                                })}

                                {cuentasPaciente.length === 0 && (
                                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center">
                                        <CreditCard className="mx-auto h-8 w-8 text-slate-300" />
                                        <p className="mt-3 text-xs text-slate-400">
                                            No hay cuentas por cobrar para este paciente.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="glass-card overflow-hidden rounded-3xl">
                        <div className="border-b border-black/[0.04] px-6 py-5">
                            <h3 className="text-[18px] font-black text-slate-800">
                                Últimas ventas
                            </h3>
                        </div>

                        <div className="p-4">
                            <div className="space-y-3">
                                {ventasPaciente.slice(0, 6).map((venta) => (
                                    <Link
                                        key={venta.id}
                                        href={`/recibos/${venta.id}`}
                                        className="block rounded-2xl border border-slate-100 bg-white p-4 shadow-sm hover:border-teal-100 hover:bg-teal-50/20"
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div>
                                                <span className="mono rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-500">
                                                    {fechaLegible(venta.fecha)} · {venta.hora}
                                                </span>

                                                <h4 className="mt-3 text-sm font-black text-slate-800">
                                                    {venta.concepto}
                                                </h4>

                                                <p className="mt-1 text-xs text-slate-500">
                                                    {venta.tipoCobro} · {venta.estado}
                                                </p>
                                            </div>

                                            <div className="text-right">
                                                <p className="text-sm font-black text-slate-800">
                                                    {formatoMoneda(
                                                        venta.total,
                                                        configuracion.simboloMoneda
                                                    )}
                                                </p>

                                                <p className="mt-1 flex items-center justify-end gap-1 text-[11px] font-bold text-teal-700">
                                                    <ReceiptText className="h-3.5 w-3.5" />
                                                    Recibo
                                                </p>
                                            </div>
                                        </div>
                                    </Link>
                                ))}

                                {ventasPaciente.length === 0 && (
                                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center">
                                        <Stethoscope className="mx-auto h-8 w-8 text-slate-300" />
                                        <p className="mt-3 text-xs text-slate-400">
                                            No hay ventas registradas para este paciente.
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {saldoPendiente > 0 && (
                <section className="mt-4 rounded-2xl border border-amber-100 bg-amber-50 p-5">
                    <div className="flex items-start gap-3">
                        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                        <div>
                            <h3 className="text-sm font-black text-amber-800">
                                Este paciente tiene saldo pendiente
                            </h3>
                            <p className="mt-1 text-xs leading-5 text-amber-700">
                                Antes de nuevos procedimientos, revisá las cuentas por cobrar o
                                registrá un abono desde Caja y Venta.
                            </p>
                        </div>
                    </div>
                </section>
            )}
        </AppShell>
    );
}
