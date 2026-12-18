"use client";

import { useCargaInicial } from "@/hooks/useCargaInicial";
import Link from "next/link";
import { FormEvent, useMemo, useRef, useState } from "react";
import {
    Activity,
    Armchair,
    BadgeDollarSign,
    Ban,
    Calendar,
    CalendarCheck,
    CalendarClock,
    CheckCircle2,
    Clock,
    CreditCard,
    Edit3,
    Filter,
    MessageCircle,
    Plus,
    RefreshCcw,
    Search,
    ShieldAlert,
    Stethoscope,
    Trash2,
    UserRound,
    X,
    XCircle,
} from "lucide-react";
import { usePerfilSistema } from "@/components/AccesoSistema";
import { puedeAccederRuta } from "@/lib/permisos";
import AppShell from "@/components/AppShell";
import {
    ConfiguracionClinica,
    CONFIGURACION_PREDETERMINADA,
    obtenerConfiguracionClinica,
} from "@/lib/configuracionClinica";
import { obtenerConfiguracionClinicaSupabase } from "@/lib/supabase/configuracionClinica";
import {
    listarPacientesSupabase,
    type PacienteSupabase,
} from "@/lib/supabase/pacientes";
import {
    listarDoctoresSupabase,
    listarServiciosSupabase,
    type DoctorSupabase,
    type ServicioSupabase,
} from "@/lib/supabase/doctoresServicios";
import {
    actualizarCitaSupabase,
    cambiarEstadoCitaSupabase,
    crearCitasSupabase,
    listarCitasSupabase,
    marcarRecordatorioCitaSupabase,
    type CitaSupabase,
    type EstadoCitaSupabase,
} from "@/lib/supabase/citas";
import {
    cambiarEstadoSillonClinicaSupabase,
    cancelarBloqueoAgendaSupabase,
    crearBloqueoAgendaSupabase,
    crearSillonClinicaSupabase,
    listarBloqueosAgendaSupabase,
    listarSillonesClinicaSupabase,
    type BloqueoAgendaSupabase,
    type SillonClinicaSupabase,
} from "@/lib/supabase/sillonesBloqueos";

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

type Doctor = {
    id: string;
    nombre: string;
    especialidad: string;
    telefono: string;
    correo: string;
    horario: string;
    estado: "Activo" | "Inactivo";
};

type Servicio = {
    id: string;
    nombre: string;
    categoria: string;
    duracionMinutos: number;
    precio: number;
    descripcion: string;
    estado: "Activo" | "Inactivo";
};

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
    duracionMinutos: number;
    recurrencia: string;
    estado: EstadoCitaSupabase;
    observaciones: string;
    creadaEn: string;
    actualizadoEn: string;
    citaOrigenId?: string | null;
    repeticion?: number;
    totalRepeticiones?: number;
    confirmacionToken?: string | null;
    confirmadaEn?: string | null;
    recordatorioEnviadoEn?: string | null;
    sillonId?: string | null;
    insumosDescontadosEn?: string | null;
};

type FormularioCita = {
    pacienteId: string;
    doctorId: string;
    servicioId: string;
    sillonId: string;
    fecha: string;
    hora: string;
    recurrencia: string;
    costo: string;
    observaciones: string;
};

const formularioVacio: FormularioCita = {
    pacienteId: "",
    doctorId: "",
    servicioId: "",
    sillonId: "",
    fecha: "",
    hora: "",
    recurrencia: "No repetir",
    costo: "",
    observaciones: "",
};

const estadosCita: EstadoCitaSupabase[] = [
    "Programada",
    "Confirmada",
    "En espera",
    "En atención",
    "Atendida",
    "Cobrada",
    "Reagendada",
    "Cancelada",
    "No asistió",
];

function fechaHoyLocal() {
    const fecha = new Date();
    const year = fecha.getFullYear();
    const month = String(fecha.getMonth() + 1).padStart(2, "0");
    const day = String(fecha.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function formatoMoneda(valor: number, simbolo = "C$") {
    return `${simbolo} ${(valor || 0).toLocaleString("es-NI")}`;
}

function numero(valor: string) {
    const convertido = Number(valor || 0);

    if (Number.isNaN(convertido)) return 0;

    return convertido;
}

function iniciales(nombre: string) {
    const partes = nombre.trim().split(" ").filter(Boolean);

    if (partes.length === 0) return "PX";
    if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();

    return `${partes[0][0]}${partes[1][0]}`.toUpperCase();
}

function normalizarTexto(valor: unknown) {
    return String(valor || "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ");
}

function horaCorta(hora: string) {
    if (!hora) return "";
    return hora.slice(0, 5);
}

function colorEstado(estado: EstadoCitaSupabase) {
    if (estado === "Confirmada") return "bg-blue-50 text-blue-700";
    if (estado === "En espera") return "bg-amber-50 text-amber-700";
    if (estado === "En atención") return "bg-teal-50 text-teal-700";
    if (estado === "Atendida") return "bg-indigo-50 text-indigo-700";
    if (estado === "Cobrada") return "bg-emerald-50 text-emerald-700";
    if (estado === "Cancelada" || estado === "No asistió")
        return "bg-red-50 text-red-700";
    if (estado === "Reagendada") return "bg-purple-50 text-purple-700";

    return "bg-slate-100 text-slate-600";
}

function bordeEstado(estado: EstadoCitaSupabase) {
    if (estado === "Confirmada") return "border-blue-200";
    if (estado === "En espera") return "border-amber-200";
    if (estado === "En atención") return "border-teal-200";
    if (estado === "Atendida") return "border-indigo-200";
    if (estado === "Cobrada") return "border-emerald-200";
    if (estado === "Cancelada" || estado === "No asistió") return "border-red-200";

    return "border-slate-200";
}

function totalRepeticionesPorRecurrencia(recurrencia: string) {
    if (recurrencia === "Semanal") return 12;
    if (recurrencia === "Quincenal") return 12;
    if (recurrencia === "Mensual") return 12;

    return 1;
}

function textoRecurrenciaPlural(recurrencia: string) {
    if (recurrencia === "Semanal") return "semanales";
    if (recurrencia === "Quincenal") return "quincenales";
    if (recurrencia === "Mensual") return "mensuales";

    return "recurrentes";
}

function convertirPaciente(paciente: PacienteSupabase): Paciente {
    return {
        id: paciente.id,
        nombre: paciente.nombre || "",
        telefono: paciente.telefono || paciente.whatsapp || "",
        cedula: paciente.cedula || "",
        fechaNacimiento: paciente.fecha_nacimiento || "",
        direccion: paciente.direccion || "",
        alergias: paciente.alergias || "",
        enfermedades:
            paciente.enfermedades_sistemicas ||
            paciente.antecedentes ||
            "",
        medicamentos: paciente.medicamentos_actuales || "",
        observaciones: paciente.observaciones || "",
        estado: paciente.estado || "Activo",
        saldoPendiente: 0,
        ultimaCita: "",
    };
}

function convertirDoctor(doctor: DoctorSupabase): Doctor {
    return {
        id: doctor.id,
        nombre: doctor.nombre || "",
        especialidad: doctor.especialidad || "",
        telefono: doctor.telefono || "",
        correo: doctor.correo || "",
        horario: doctor.observaciones || "",
        estado: doctor.estado || "Activo",
    };
}

function convertirServicio(servicio: ServicioSupabase): Servicio {
    return {
        id: servicio.id,
        nombre: servicio.nombre || "",
        categoria: servicio.categoria || "General",
        duracionMinutos: Number(servicio.duracion_minutos || 30),
        precio: Number(servicio.precio || 0),
        descripcion: servicio.descripcion || "",
        estado: servicio.estado || "Activo",
    };
}

function convertirCita(cita: CitaSupabase): Cita {
    return {
        id: cita.id,
        pacienteId: cita.paciente_id || "",
        pacienteNombre: cita.paciente_nombre || "",
        doctorId: cita.doctor_id || "",
        doctorNombre: cita.doctor_nombre || "",
        servicioId: cita.servicio_id || "",
        servicioNombre: cita.servicio_nombre || "",
        costo: Number(cita.costo || 0),
        fecha: cita.fecha,
        hora: horaCorta(cita.hora),
        duracionMinutos: Number(cita.duracion_minutos || 30),
        recurrencia: cita.recurrencia || "No repetir",
        estado: cita.estado || "Programada",
        observaciones: cita.observaciones || "",
        creadaEn: cita.creado_en || "",
        actualizadoEn: cita.actualizado_en,
        citaOrigenId: cita.cita_origen_id,
        confirmacionToken: cita.confirmacion_token,
        confirmadaEn: cita.confirmada_en,
        recordatorioEnviadoEn: cita.recordatorio_enviado_en,
        sillonId: cita.sillon_id || null,
        insumosDescontadosEn: cita.insumos_descontados_en || null,
    };
}

function agregarNumeracionRecurrente(citas: Cita[]) {
    const grupos = new Map<string, Cita[]>();

    citas.forEach((cita) => {
        if (!cita.citaOrigenId && cita.recurrencia === "No repetir") return;

        const clave = cita.citaOrigenId || cita.id;

        if (!grupos.has(clave)) grupos.set(clave, []);
        grupos.get(clave)?.push(cita);
    });

    grupos.forEach((grupo) => {
        grupo.sort((a, b) => `${a.fecha} ${a.hora}`.localeCompare(`${b.fecha} ${b.hora}`));
        grupo.forEach((cita, index) => {
            cita.repeticion = index + 1;
            cita.totalRepeticiones = grupo.length;
        });
    });

    return citas;
}

function textoCitaRecurrente(cita: Cita) {
    if (!cita.citaOrigenId && cita.recurrencia === "No repetir") return "";
    if (!cita.repeticion || !cita.totalRepeticiones) return "";

    return `${cita.recurrencia} · ${cita.repeticion}/${cita.totalRepeticiones}`;
}

export default function AgendaPage() {
    const perfil = usePerfilSistema();
    const [configuracion, setConfiguracion] = useState<ConfiguracionClinica>(
        CONFIGURACION_PREDETERMINADA
    );

    const [pacientes, setPacientes] = useState<Paciente[]>([]);
    const [doctores, setDoctores] = useState<Doctor[]>([]);
    const [servicios, setServicios] = useState<Servicio[]>([]);
    const [citas, setCitas] = useState<Cita[]>([]);
    const [sillones, setSillones] = useState<SillonClinicaSupabase[]>([]);
    const [bloqueos, setBloqueos] = useState<BloqueoAgendaSupabase[]>([]);
    const [sillonFiltro, setSillonFiltro] = useState<string>("Todos");

    const [modalSillonesAbierto, setModalSillonesAbierto] = useState(false);
    const [nuevoSillonNombre, setNuevoSillonNombre] = useState("");
    const [nuevoSillonUbicacion, setNuevoSillonUbicacion] = useState("");
    const [nuevoSillonColor, setNuevoSillonColor] = useState("#0d9488");

    const [modalBloqueosAbierto, setModalBloqueosAbierto] = useState(false);
    const [bloqueoFecha, setBloqueoFecha] = useState(fechaHoyLocal());
    const [bloqueoHoraInicio, setBloqueoHoraInicio] = useState("12:00");
    const [bloqueoHoraFin, setBloqueoHoraFin] = useState("13:00");
    const [bloqueoDoctorId, setBloqueoDoctorId] = useState("");
    const [bloqueoSillonId, setBloqueoSillonId] = useState("");
    const [bloqueoMotivo, setBloqueoMotivo] = useState("");

    const [formulario, setFormulario] = useState<FormularioCita>({
        ...formularioVacio,
        fecha: fechaHoyLocal(),
    });

    const [citaEditandoId, setCitaEditandoId] = useState<string | null>(null);
    const [fechaSeleccionada, setFechaSeleccionada] = useState(fechaHoyLocal());
    const [busqueda, setBusqueda] = useState("");
    const [busquedaPacienteCita, setBusquedaPacienteCita] = useState("");
    const [selectorPacienteAbierto, setSelectorPacienteAbierto] = useState(false);
    const [estadoFiltro, setEstadoFiltro] = useState<EstadoCitaSupabase | "Todos">(
        "Todos"
    );

    const [cargando, setCargando] = useState(true);
    const [guardando, setGuardando] = useState(false);
    const [error, setError] = useState("");
    const [avisoAgenda, setAvisoAgenda] = useState("");
    const contextoUrlAplicado = useRef(false);

    async function cargarDatos() {
        setCargando(true);
        setError("");

        try {
            try {
                setConfiguracion(await obtenerConfiguracionClinicaSupabase());
            } catch {
                setConfiguracion(obtenerConfiguracionClinica());
            }

            const [
                pacientesSupabase,
                doctoresSupabase,
                serviciosSupabase,
                citasSupabase,
                sillonesSupabase,
                bloqueosSupabase,
            ] = await Promise.all([
                listarPacientesSupabase(),
                listarDoctoresSupabase(),
                listarServiciosSupabase(),
                listarCitasSupabase(),
                listarSillonesClinicaSupabase().catch(() => []),
                listarBloqueosAgendaSupabase().catch(() => []),
            ]);

            const pacientesConvertidos = pacientesSupabase.map(convertirPaciente);
            const doctoresConvertidos = doctoresSupabase.map(convertirDoctor);
            const serviciosConvertidos = serviciosSupabase.map(convertirServicio);
            const citasConvertidas = agregarNumeracionRecurrente(
                citasSupabase.map(convertirCita)
            );

            setPacientes(pacientesConvertidos);
            setDoctores(doctoresConvertidos);
            setServicios(serviciosConvertidos);
            setCitas(citasConvertidas);
            setSillones(sillonesSupabase);
            setBloqueos(bloqueosSupabase);

            if (!contextoUrlAplicado.current && typeof window !== "undefined") {
                contextoUrlAplicado.current = true;
                const sp = new URLSearchParams(window.location.search);
                const fechaParam = sp.get("fecha");
                const pacienteParam = sp.get("pacienteId");
                if (fechaParam && /^\d{4}-\d{2}-\d{2}$/.test(fechaParam)) {
                    setFechaSeleccionada(fechaParam);
                    setFormulario((prev) => ({ ...prev, fecha: fechaParam }));
                }
                if (pacienteParam) {
                    const encontrado = pacientesConvertidos.find((p) => p.id === pacienteParam);
                    if (encontrado) {
                        setFormulario((prev) => ({ ...prev, pacienteId: encontrado.id }));
                        setBusquedaPacienteCita(encontrado.nombre);
                    }
                }
            }
        } catch (errorActual) {
            const mensaje =
                errorActual instanceof Error
                    ? errorActual.message
                    : "No se pudo cargar la agenda .";

            setError(mensaje);
        } finally {
            setCargando(false);
        }
    }

    useCargaInicial(cargarDatos);

    function actualizarCampo<K extends keyof FormularioCita>(
        campo: K,
        valor: FormularioCita[K]
    ) {
        setFormulario((datosActuales) => ({
            ...datosActuales,
            [campo]: valor,
        }));
    }

    function seleccionarServicio(servicioId: string) {
        const servicio = servicios.find((item) => item.id === servicioId);

        setFormulario((datosActuales) => ({
            ...datosActuales,
            servicioId,
            costo: servicio ? servicio.precio.toString() : "",
        }));
    }

    function seleccionarPacienteCita(paciente: Paciente) {
        setFormulario((datosActuales) => ({
            ...datosActuales,
            pacienteId: paciente.id,
        }));
        setBusquedaPacienteCita(paciente.nombre);
        setSelectorPacienteAbierto(false);
    }

    function limpiarFormulario() {
        setFormulario({
            ...formularioVacio,
            fecha: fechaSeleccionada || fechaHoyLocal(),
        });
        setCitaEditandoId(null);
        setBusquedaPacienteCita("");
        setSelectorPacienteAbierto(false);
    }

    async function guardarCita(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        const paciente = pacientes.find((item) => item.id === formulario.pacienteId);
        const doctor = doctores.find((item) => item.id === formulario.doctorId);
        const servicio = servicios.find((item) => item.id === formulario.servicioId);

        if (!paciente) {
            alert("Selecciona un paciente.");
            return;
        }

        if (!doctor) {
            alert("Selecciona un doctor.");
            return;
        }

        if (!servicio) {
            alert("Selecciona un servicio.");
            return;
        }

        if (!formulario.fecha) {
            alert("Selecciona la fecha de la cita.");
            return;
        }

        if (!formulario.hora) {
            alert("Selecciona la hora de la cita.");
            return;
        }

        if (numero(formulario.costo) <= 0) {
            alert("El costo debe ser mayor que cero.");
            return;
        }

        setGuardando(true);

        try {
            if (citaEditandoId) {
                await actualizarCitaSupabase(citaEditandoId, {
                    version_esperada: citas.find(c => c.id === citaEditandoId)?.actualizadoEn,
                    paciente_id: paciente.id,
                    paciente_nombre: paciente.nombre,
                    doctor_id: doctor.id,
                    doctor_nombre: doctor.nombre,
                    servicio_id: servicio.id,
                    servicio_nombre: servicio.nombre,
                    sillon_id: formulario.sillonId || null,
                    fecha: formulario.fecha,
                    hora: formulario.hora,
                    duracion_minutos: servicio.duracionMinutos,
                    costo: numero(formulario.costo),
                    recurrencia: formulario.recurrencia,
                    observaciones: formulario.observaciones.trim(),
                });

                await cargarDatos();
                limpiarFormulario();
                alert("Cita actualizada correctamente.");
                return;
            }

            const citasCreadas = await crearCitasSupabase({
                paciente_id: paciente.id,
                paciente_nombre: paciente.nombre,
                doctor_id: doctor.id,
                doctor_nombre: doctor.nombre,
                servicio_id: servicio.id,
                servicio_nombre: servicio.nombre,
                sillon_id: formulario.sillonId || null,
                fecha: formulario.fecha,
                hora: formulario.hora,
                duracion_minutos: servicio.duracionMinutos,
                costo: numero(formulario.costo),
                recurrencia: formulario.recurrencia,
                cantidad_repeticiones: totalRepeticionesPorRecurrencia(
                    formulario.recurrencia
                ),
                estado: "Programada",
                observaciones: formulario.observaciones.trim(),
            });

            setFechaSeleccionada(formulario.fecha);
            await cargarDatos();
            limpiarFormulario();

            if (citasCreadas.length > 1) {
                alert(
                    `Cita recurrente registrada correctamente. Se generaron ${citasCreadas.length} citas ${textoRecurrenciaPlural(formulario.recurrencia)}.`
                );
                return;
            }

            alert("Cita registrada correctamente.");
        } catch (errorActual) {
            const mensaje =
                errorActual instanceof Error
                    ? errorActual.message
                    : "No se pudo guardar la cita.";

            alert(mensaje);
        } finally {
            setGuardando(false);
        }
    }

    function editarCita(cita: Cita) {
        setCitaEditandoId(cita.id);
        setFormulario({
            pacienteId: cita.pacienteId,
            doctorId: cita.doctorId,
            servicioId: cita.servicioId,
            sillonId: cita.sillonId || "",
            fecha: cita.fecha,
            hora: horaCorta(cita.hora),
            recurrencia: cita.recurrencia,
            costo: cita.costo.toString(),
            observaciones: cita.observaciones,
        });
        setBusquedaPacienteCita(cita.pacienteNombre);
        setSelectorPacienteAbierto(false);
    }

    async function cambiarEstadoCita(citaId: string, estado: EstadoCitaSupabase) {
        try {
            const previa = citas.find((c) => c.id === citaId);
            const actualizada = await cambiarEstadoCitaSupabase(citaId, estado, previa?.actualizadoEn);
            await cargarDatos();
            if (estado === "Atendida" && actualizada?.insumos_descontados_en && !previa?.insumosDescontadosEn) {
                setAvisoAgenda(
                    `Cita de ${actualizada.paciente_nombre} marcada como Atendida. Los insumos del servicio se descontaron automáticamente del inventario.`
                );
            }
        } catch (errorActual) {
            const mensaje =
                errorActual instanceof Error
                    ? errorActual.message
                    : "No se pudo cambiar el estado de la cita.";

            alert(mensaje);
        }
    }

    async function eliminarCita(citaId: string) {
        const confirmar = window.confirm(
            "¿Seguro que deseas eliminar esta cita? Por seguridad se marcará como cancelada."
        );

        if (!confirmar) return;

        await cambiarEstadoCita(citaId, "Cancelada");
    }

    const citasDelDia = useMemo(() => {
        const texto = normalizarTexto(busqueda);

        return citas
            .filter((cita) => cita.fecha === fechaSeleccionada)
            .filter((cita) => {
                const coincideTexto =
                    !texto ||
                    normalizarTexto(cita.pacienteNombre).includes(texto) ||
                    normalizarTexto(cita.doctorNombre).includes(texto) ||
                    normalizarTexto(cita.servicioNombre).includes(texto) ||
                    normalizarTexto(cita.estado).includes(texto);

                const coincideEstado =
                    estadoFiltro === "Todos" || cita.estado === estadoFiltro;

                const coincideSillon =
                    sillonFiltro === "Todos" ||
                    (sillonFiltro === "SinAsignar"
                        ? !cita.sillonId
                        : cita.sillonId === sillonFiltro);

                return coincideTexto && coincideEstado && coincideSillon;
            })
            .sort((a, b) => a.hora.localeCompare(b.hora));
    }, [citas, fechaSeleccionada, busqueda, estadoFiltro, sillonFiltro]);

    const sillonesActivos = useMemo(
        () => sillones.filter((s) => s.estado === "Activo"),
        [sillones]
    );

    const mapaSillones = useMemo(() => {
        const mapa = new Map<string, SillonClinicaSupabase>();
        sillones.forEach((s) => mapa.set(s.id, s));
        return mapa;
    }, [sillones]);

    const bloqueosDelDia = useMemo(
        () => bloqueos.filter((b) => b.fecha === fechaSeleccionada && b.estado === "Activo"),
        [bloqueos, fechaSeleccionada]
    );

    async function guardarNuevoSillon(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!nuevoSillonNombre.trim()) {
            alert("Ingresá el nombre del sillón o consultorio.");
            return;
        }
        setGuardando(true);
        try {
            await crearSillonClinicaSupabase({
                nombre: nuevoSillonNombre,
                ubicacion: nuevoSillonUbicacion,
                color: nuevoSillonColor,
            });
            setNuevoSillonNombre("");
            setNuevoSillonUbicacion("");
            await cargarDatos();
        } catch (err) {
            alert(err instanceof Error ? err.message : "No se pudo crear el sillón.");
        } finally {
            setGuardando(false);
        }
    }

    async function alternarSillon(sillon: SillonClinicaSupabase) {
        setGuardando(true);
        try {
            await cambiarEstadoSillonClinicaSupabase(
                sillon.id,
                sillon.estado === "Activo" ? "Inactivo" : "Activo"
            );
            await cargarDatos();
        } catch (err) {
            alert(err instanceof Error ? err.message : "No se pudo actualizar el sillón.");
        } finally {
            setGuardando(false);
        }
    }

    async function guardarNuevoBloqueo(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!bloqueoFecha || !bloqueoHoraInicio || !bloqueoHoraFin) {
            alert("Completá fecha, hora de inicio y hora de fin.");
            return;
        }
        if (bloqueoHoraFin <= bloqueoHoraInicio) {
            alert("La hora de fin debe ser mayor a la hora de inicio.");
            return;
        }
        setGuardando(true);
        try {
            await crearBloqueoAgendaSupabase({
                fecha: bloqueoFecha,
                hora_inicio: bloqueoHoraInicio,
                hora_fin: bloqueoHoraFin,
                motivo: bloqueoMotivo || "Bloqueo de horario",
                doctor_id: bloqueoDoctorId || null,
                sillon_id: bloqueoSillonId || null,
            });
            setBloqueoMotivo("");
            setBloqueoDoctorId("");
            setBloqueoSillonId("");
            await cargarDatos();
        } catch (err) {
            alert(err instanceof Error ? err.message : "No se pudo registrar el bloqueo.");
        } finally {
            setGuardando(false);
        }
    }

    async function quitarBloqueo(id: string) {
        setGuardando(true);
        try {
            await cancelarBloqueoAgendaSupabase(id);
            await cargarDatos();
        } catch (err) {
            alert(err instanceof Error ? err.message : "No se pudo cancelar el bloqueo.");
        } finally {
            setGuardando(false);
        }
    }

    async function enviarRecordatorioWhatsApp(cita: Cita) {
        try {
            const respuesta = await marcarRecordatorioCitaSupabase(cita.id);
            const token = respuesta.confirmacion_token;
            const enlace = `${window.location.origin}/confirmar-cita/${token}`;
            const mensaje = `Hola ${cita.pacienteNombre}, te recordamos tu cita en ${configuracion.nombreClinica} el ${cita.fecha} a las ${horaCorta(cita.hora)} (${cita.servicioNombre} con ${cita.doctorNombre}). Confirmá tu asistencia aquí: ${enlace}`;

            setCitas((actuales) =>
                actuales.map((item) =>
                    item.id === cita.id
                        ? {
                              ...item,
                              confirmacionToken: token,
                              recordatorioEnviadoEn: respuesta.recordatorio_enviado_en,
                          }
                        : item
                )
            );

            const pacienteCita = pacientes.find((p) => p.id === cita.pacienteId);
            const digitos = String(pacienteCita?.telefono || "").replace(/\D/g, "");

            if (digitos.length >= 8) {
                window.open(
                    `https://wa.me/${digitos}?text=${encodeURIComponent(mensaje)}`,
                    "_blank",
                    "noopener,noreferrer"
                );
            } else if (navigator.clipboard) {
                await navigator.clipboard.writeText(mensaje);
                alert(
                    "El paciente no tiene teléfono/WhatsApp registrado. Copiamos el mensaje con el enlace de confirmación al portapapeles."
                );
            } else {
                alert(mensaje);
            }
        } catch (errorActual) {
            alert(
                errorActual instanceof Error
                    ? errorActual.message
                    : "No se pudo preparar el recordatorio de WhatsApp."
            );
        }
    }

    const citasHoy = citas.filter((cita) => cita.fecha === fechaHoyLocal());

    const citasPendientesHoy = citasHoy.filter(
        (cita) =>
            cita.estado !== "Cancelada" &&
            cita.estado !== "No asistió" &&
            cita.estado !== "Cobrada"
    );

    const citasAtendidasHoy = citasHoy.filter(
        (cita) => cita.estado === "Atendida" || cita.estado === "Cobrada"
    );

    const ingresosPotencialesDia = citasDelDia
        .filter((cita) => cita.estado !== "Cancelada" && cita.estado !== "No asistió")
        .reduce((total, cita) => total + cita.costo, 0);

    const pacientesActivos = pacientes.filter(
        (paciente) => paciente.estado === "Activo"
    );

    const pacienteSeleccionadoFormulario =
        pacientes.find((paciente) => paciente.id === formulario.pacienteId) || null;

    const pacientesFiltradosFormulario = useMemo(() => {
        const texto = normalizarTexto(busquedaPacienteCita);

        return pacientesActivos
            .filter((paciente) => {
                if (!texto) return true;

                return (
                    normalizarTexto(paciente.nombre).includes(texto) ||
                    normalizarTexto(paciente.telefono).includes(texto) ||
                    normalizarTexto(paciente.cedula).includes(texto)
                );
            })
            .slice(0, 8);
    }, [pacientesActivos, busquedaPacienteCita]);

    const doctoresActivos = doctores.filter((doctor) => doctor.estado === "Activo");
    const serviciosActivos = servicios.filter(
        (servicio) => servicio.estado === "Activo"
    );

    return (
        <AppShell
            titulo="Agenda Médica"
            descripcion="Programación de citas, control de estados, atención clínica y envío a caja"
            moduloActivo="Agenda Médica"
        >
            {error && (
                <section className="mb-4 rounded-2xl border border-red-100 bg-red-50 px-5 py-4">
                    <div className="flex items-start gap-3">
                        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
                        <div>
                            <h3 className="text-sm font-black text-red-800">
                                No se pudo cargar la agenda
                            </h3>
                            <p className="mt-1 text-xs leading-5 text-red-700">
                                {error}
                            </p>
                        </div>
                    </div>
                </section>
            )}

            {avisoAgenda && (
                <section className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-xs font-bold text-emerald-800">
                    <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{avisoAgenda}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setAvisoAgenda("")}
                        className="rounded-lg px-2 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                    >
                        Cerrar
                    </button>
                </section>
            )}

            <section className="mb-4 flex flex-col gap-3 rounded-2xl border border-white bg-white/80 p-4 shadow-sm md:flex-row md:items-center md:justify-between">
                <div>
                    <p className="text-[11px] font-black uppercase tracking-[0.16em] text-teal-700">
                        Control de citas
                    </p>
                    <p className="mt-1 text-xs font-semibold text-slate-500">
                        Programación de turnos, sillones y recordatorios.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setModalSillonesAbierto(true)}
                        className="flex items-center justify-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-[12px] font-bold text-teal-800 hover:bg-teal-100"
                    >
                        <Armchair className="h-4 w-4" />
                        Sillones ({sillonesActivos.length})
                    </button>

                    <button
                        type="button"
                        onClick={() => {
                            setBloqueoFecha(fechaSeleccionada);
                            setModalBloqueosAbierto(true);
                        }}
                        className="flex items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[12px] font-bold text-amber-800 hover:bg-amber-100"
                    >
                        <Ban className="h-4 w-4" />
                        Bloqueos ({bloqueos.length})
                    </button>

                    <button
                        type="button"
                        onClick={cargarDatos}
                        disabled={cargando || guardando}
                        className="flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-[12px] font-bold text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                        <RefreshCcw className={`h-4 w-4 ${cargando ? "animate-spin" : ""}`} />
                        Recargar
                    </button>
                </div>
            </section>

            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="glass-card rounded-2xl p-5">
                    <div className="flex items-start justify-between">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                            <Calendar className="h-[18px] w-[18px]" />
                        </div>
                        <span className="mono rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700">
                            Hoy
                        </span>
                    </div>

                    <h3 className="mt-4 text-[30px] font-bold leading-none text-slate-800">
                        {citasHoy.length}
                    </h3>
                    <p className="mt-1 text-[12px] font-semibold text-slate-500">
                        Citas registradas hoy
                    </p>
                </div>

                <div className="glass-card rounded-2xl p-5">
                    <div className="flex items-start justify-between">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                            <Clock className="h-[18px] w-[18px]" />
                        </div>
                        <span className="mono rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                            Pendientes
                        </span>
                    </div>

                    <h3 className="mt-4 text-[30px] font-bold leading-none text-slate-800">
                        {citasPendientesHoy.length}
                    </h3>
                    <p className="mt-1 text-[12px] font-semibold text-slate-500">
                        Por confirmar o atender
                    </p>
                </div>

                <div className="glass-card rounded-2xl p-5">
                    <div className="flex items-start justify-between">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                            <CheckCircle2 className="h-[18px] w-[18px]" />
                        </div>
                        <span className="mono rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            Atendidas
                        </span>
                    </div>

                    <h3 className="mt-4 text-[30px] font-bold leading-none text-slate-800">
                        {citasAtendidasHoy.length}
                    </h3>
                    <p className="mt-1 text-[12px] font-semibold text-slate-500">
                        Pacientes atendidos hoy
                    </p>
                </div>

                <div className="glass-card rounded-2xl p-5">
                    <div className="flex items-start justify-between">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                            <BadgeDollarSign className="h-[18px] w-[18px]" />
                        </div>
                        <span className="mono rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                            Día
                        </span>
                    </div>

                    <h3 className="mt-4 text-[24px] font-bold leading-none text-slate-800">
                        {formatoMoneda(
                            ingresosPotencialesDia,
                            configuracion.simboloMoneda
                        )}
                    </h3>
                    <p className="mt-1 text-[12px] font-semibold text-slate-500">
                        Ingreso potencial del día
                    </p>
                </div>
            </section>

            <section className="mt-4 grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
                <div className="glass-card overflow-hidden rounded-2xl">
                    <div className="border-b border-black/[0.04] px-6 py-4">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <h3 className="text-[16px] font-bold text-slate-800">
                                    {citaEditandoId ? "Editar cita" : "Nueva cita"}
                                </h3>
                                <p className="mono mt-0.5 text-[10px] text-slate-400">
                                    Paciente, doctor, servicio, fecha y hora
                                </p>
                            </div>

                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                                <Plus className="h-[18px] w-[18px]" />
                            </div>
                        </div>
                    </div>

                    <form onSubmit={guardarCita} className="p-6">
                        <div>
                            <label className="mb-2 block text-xs font-bold text-slate-600">
                                Paciente
                            </label>

                            <div className="relative">
                                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 focus-within:border-teal-400 focus-within:ring-4 focus-within:ring-teal-100">
                                    <Search className="h-4 w-4 shrink-0 text-slate-400" />

                                    <input
                                        value={busquedaPacienteCita}
                                        onFocus={() => setSelectorPacienteAbierto(true)}
                                        onChange={(event) => {
                                            setBusquedaPacienteCita(event.target.value);
                                            setSelectorPacienteAbierto(true);

                                            if (formulario.pacienteId) {
                                                actualizarCampo("pacienteId", "");
                                            }
                                        }}
                                        placeholder="Escribir nombre, teléfono o cédula del paciente..."
                                        className="w-full bg-transparent text-[13px] font-medium outline-none placeholder:text-slate-400"
                                    />

                                    {pacienteSeleccionadoFormulario && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                actualizarCampo("pacienteId", "");
                                                setBusquedaPacienteCita("");
                                                setSelectorPacienteAbierto(true);
                                            }}
                                            className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-500 hover:bg-slate-200"
                                        >
                                            Cambiar
                                        </button>
                                    )}
                                </div>

                                {selectorPacienteAbierto && (
                                    <div className="absolute left-0 right-0 z-30 mt-2 max-h-72 overflow-y-auto rounded-3xl border border-slate-100 bg-white p-2 shadow-[0_20px_60px_rgba(15,23,42,0.18)]">
                                        {pacientesFiltradosFormulario.map((paciente) => (
                                            <button
                                                key={paciente.id}
                                                type="button"
                                                onClick={() => seleccionarPacienteCita(paciente)}
                                                className={`flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left hover:bg-teal-50 ${formulario.pacienteId === paciente.id
                                                    ? "bg-teal-50"
                                                    : "bg-white"
                                                    }`}
                                            >
                                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-600 to-cyan-600 text-[11px] font-black text-white">
                                                    {iniciales(paciente.nombre)}
                                                </div>

                                                <div className="min-w-0 flex-1">
                                                    <p className="truncate text-[13px] font-black text-slate-800">
                                                        {paciente.nombre}
                                                    </p>
                                                    <p className="mt-0.5 truncate text-[11px] font-semibold text-slate-400">
                                                        {paciente.telefono || "Sin teléfono"} ·{" "}
                                                        {paciente.cedula || "Sin cédula"}
                                                    </p>
                                                </div>

                                                {formulario.pacienteId === paciente.id && (
                                                    <CheckCircle2 className="h-4 w-4 text-teal-700" />
                                                )}
                                            </button>
                                        ))}

                                        {pacientesFiltradosFormulario.length === 0 && (
                                            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-5 text-center">
                                                <UserRound className="mx-auto h-7 w-7 text-slate-300" />
                                                <p className="mt-2 text-xs font-bold text-slate-500">
                                                    No encontramos pacientes con esa búsqueda.
                                                </p>
                                            </div>
                                        )}

                                        <button
                                            type="button"
                                            onClick={() => setSelectorPacienteAbierto(false)}
                                            className="mt-2 w-full rounded-2xl bg-slate-100 px-4 py-2.5 text-[11px] font-black text-slate-600 hover:bg-slate-200"
                                        >
                                            Cerrar lista
                                        </button>
                                    </div>
                                )}

                                {pacienteSeleccionadoFormulario && (
                                    <div className="mt-3 rounded-2xl bg-teal-50 p-4">
                                        <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-teal-700">
                                            Paciente seleccionado
                                        </p>
                                        <p className="mt-1 text-sm font-black text-teal-900">
                                            {pacienteSeleccionadoFormulario.nombre}
                                        </p>
                                        <p className="mt-1 text-xs font-semibold text-teal-700">
                                            {pacienteSeleccionadoFormulario.telefono || "Sin teléfono"} ·{" "}
                                            {pacienteSeleccionadoFormulario.cedula || "Sin cédula"}
                                        </p>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="mt-4 grid gap-4 md:grid-cols-2">
                            <div>
                                <label className="mb-2 block text-xs font-bold text-slate-600">
                                    Doctor
                                </label>
                                <select
                                    value={formulario.doctorId}
                                    onChange={(event) =>
                                        actualizarCampo("doctorId", event.target.value)
                                    }
                                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                                >
                                    <option value="">Seleccionar doctor</option>
                                    {doctoresActivos.map((doctor) => (
                                        <option key={doctor.id} value={doctor.id}>
                                            {doctor.nombre} · {doctor.especialidad}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="mb-2 block text-xs font-bold text-slate-600">
                                    Servicio
                                </label>
                                <select
                                    value={formulario.servicioId}
                                    onChange={(event) => seleccionarServicio(event.target.value)}
                                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                                >
                                    <option value="">Seleccionar servicio</option>
                                    {serviciosActivos.map((servicio) => (
                                        <option key={servicio.id} value={servicio.id}>
                                            {servicio.nombre} ·{" "}
                                            {formatoMoneda(servicio.precio, configuracion.simboloMoneda)}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="mt-4 grid gap-4 md:grid-cols-3">
                            <div>
                                <label className="mb-2 block text-xs font-bold text-slate-600">
                                    Fecha
                                </label>
                                <input
                                    value={formulario.fecha}
                                    onChange={(event) =>
                                        actualizarCampo("fecha", event.target.value)
                                    }
                                    type="date"
                                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                                />
                            </div>

                            <div>
                                <label className="mb-2 block text-xs font-bold text-slate-600">
                                    Hora
                                </label>
                                <input
                                    value={formulario.hora}
                                    onChange={(event) => actualizarCampo("hora", event.target.value)}
                                    type="time"
                                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                                />
                            </div>

                            <div>
                                <label className="mb-2 block text-xs font-bold text-slate-600">
                                    Costo
                                </label>
                                <input
                                    value={formulario.costo}
                                    onChange={(event) =>
                                        actualizarCampo("costo", event.target.value)
                                    }
                                    type="number"
                                    placeholder="0.00"
                                    className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                                />
                            </div>
                        </div>

                        <div className="mt-4">
                            <label className="mb-2 block text-xs font-bold text-slate-600">
                                Sillón / Consultorio (opcional)
                            </label>
                            <select
                                value={formulario.sillonId}
                                onChange={(event) =>
                                    actualizarCampo("sillonId", event.target.value)
                                }
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            >
                                <option value="">Sin sillón asignado</option>
                                {sillonesActivos.map((sillon) => (
                                    <option key={sillon.id} value={sillon.id}>
                                        {sillon.nombre}
                                        {sillon.ubicacion ? ` · ${sillon.ubicacion}` : ""}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="mt-4">
                            <label className="mb-2 block text-xs font-bold text-slate-600">
                                Recurrencia
                            </label>
                            <select
                                value={formulario.recurrencia}
                                onChange={(event) =>
                                    actualizarCampo("recurrencia", event.target.value)
                                }
                                disabled={Boolean(citaEditandoId)}
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                            >
                                <option>No repetir</option>
                                <option>Semanal</option>
                                <option>Quincenal</option>
                                <option>Mensual</option>
                            </select>

                            {formulario.recurrencia !== "No repetir" && !citaEditandoId && (
                                <p className="mt-2 rounded-2xl bg-purple-50 px-4 py-3 text-xs font-bold text-purple-700">
                                    Se crearán 12 citas {textoRecurrenciaPlural(formulario.recurrencia)}. Al repetir mensualmente, se usará el último día si el mes no tiene el día original. Si existe un choque de horario, no se guardará la serie.
                                </p>
                            )}

                            {citaEditandoId && (
                                <p className="mt-2 rounded-2xl bg-amber-50 px-4 py-3 text-xs font-bold text-amber-700">
                                    Al editar una cita, solo se modifica esta cita individual.
                                </p>
                            )}
                        </div>

                        <div className="mt-4">
                            <label className="mb-2 block text-xs font-bold text-slate-600">
                                Observaciones
                            </label>
                            <textarea
                                value={formulario.observaciones}
                                onChange={(event) =>
                                    actualizarCampo("observaciones", event.target.value)
                                }
                                rows={4}
                                placeholder="Motivo, indicaciones o detalles importantes..."
                                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                            />
                        </div>

                        <div className="mt-5 flex flex-wrap gap-2">
                            <button
                                disabled={guardando}
                                className="flex items-center gap-2 rounded-xl bg-gradient-to-br from-teal-600 to-cyan-600 px-5 py-3 text-[12px] font-bold text-white shadow-[0_4px_14px_rgba(13,148,136,0.35)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                <CalendarCheck className="h-4 w-4" />
                                {guardando
                                    ? "Guardando..."
                                    : citaEditandoId
                                        ? "Guardar cambios"
                                        : "Registrar cita"}
                            </button>

                            <button
                                type="button"
                                onClick={limpiarFormulario}
                                disabled={guardando}
                                className="rounded-xl bg-white px-5 py-3 text-[12px] font-bold text-slate-600 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                Limpiar
                            </button>
                        </div>
                    </form>
                </div>

                <div className="glass-card overflow-hidden rounded-2xl">
                    <div className="border-b border-black/[0.04] px-6 py-4">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                            <div>
                                <h3 className="text-[16px] font-bold text-slate-800">
                                    Agenda del día
                                </h3>
                                <p className="mono mt-0.5 text-[10px] text-slate-400">
                                    Vista diaria con control de estados
                                </p>
                            </div>

                            <div className="flex flex-col gap-2 md:flex-row">
                                <input
                                    value={fechaSeleccionada}
                                    onChange={(event) => setFechaSeleccionada(event.target.value)}
                                    type="date"
                                    className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                                />

                                <select
                                    value={estadoFiltro}
                                    onChange={(event) =>
                                        setEstadoFiltro(event.target.value as EstadoCitaSupabase | "Todos")
                                    }
                                    className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                                >
                                    <option>Todos</option>
                                    {estadosCita.map((estado) => (
                                        <option key={estado}>{estado}</option>
                                    ))}
                                </select>

                                {sillones.length > 0 && (
                                    <select
                                        value={sillonFiltro}
                                        onChange={(event) => setSillonFiltro(event.target.value)}
                                        className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[13px] font-medium outline-none focus:border-teal-400 focus:ring-4 focus:ring-teal-100"
                                    >
                                        <option value="Todos">Todos los sillones</option>
                                        <option value="SinAsignar">Sin sillón</option>
                                        {sillones.map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {s.nombre}
                                            </option>
                                        ))}
                                    </select>
                                )}
                            </div>
                        </div>

                        {bloqueosDelDia.length > 0 && (
                            <div className="mt-3 space-y-2 rounded-2xl border border-amber-200 bg-amber-50/80 p-3">
                                <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-800">
                                    <Ban className="h-3.5 w-3.5" />
                                    Bloqueos activos en esta fecha ({bloqueosDelDia.length})
                                </p>
                                <div className="space-y-1.5">
                                    {bloqueosDelDia.map((b) => {
                                        const doc = doctores.find((d) => d.id === b.doctor_id);
                                        const sil = b.sillon_id ? mapaSillones.get(b.sillon_id) : null;
                                        return (
                                            <div
                                                key={b.id}
                                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-[11px] font-semibold text-amber-900"
                                            >
                                                <span>
                                                    <strong>
                                                        {horaCorta(b.hora_inicio)} – {horaCorta(b.hora_fin)}
                                                    </strong>{" "}
                                                    · {b.motivo}
                                                    {doc ? ` · Dr(a). ${doc.nombre}` : ""}
                                                    {sil ? ` · ${sil.nombre}` : ""}
                                                    {!doc && !sil ? " · Toda la clínica" : ""}
                                                </span>
                                                <button
                                                    type="button"
                                                    disabled={guardando}
                                                    onClick={() => void quitarBloqueo(b.id)}
                                                    className="rounded-lg bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800 hover:bg-amber-200"
                                                >
                                                    Quitar
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
                            <Search className="h-4 w-4 text-slate-400" />
                            <input
                                value={busqueda}
                                onChange={(event) => setBusqueda(event.target.value)}
                                placeholder="Buscar por paciente, doctor, servicio o estado..."
                                className="w-full bg-transparent text-[13px] font-medium outline-none"
                            />
                        </div>
                    </div>

                    <div className="max-h-[780px] overflow-y-auto p-4">
                        <div className="space-y-3">
                            {cargando && (
                                <div className="rounded-3xl border border-teal-100 bg-teal-50 p-8 text-center">
                                    <Activity className="mx-auto h-8 w-8 animate-pulse text-teal-700" />
                                    <p className="mt-3 text-xs font-bold text-teal-700">
                                        Cargando agenda...
                                    </p>
                                </div>
                            )}

                            {!cargando &&
                                citasDelDia.map((cita) => (
                                    <div
                                        key={cita.id}
                                        className={`rounded-3xl border bg-white p-4 shadow-sm ${bordeEstado(
                                            cita.estado
                                        )}`}
                                    >
                                        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                                            <div className="flex gap-3">
                                                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-600 to-cyan-600 text-sm font-black text-white">
                                                    {iniciales(cita.pacienteNombre)}
                                                </div>

                                                <div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        {cita.pacienteId ? (
                                                            <Link
                                                                href={`/pacientes/${cita.pacienteId}`}
                                                                className="text-sm font-black text-slate-800 hover:text-teal-700 hover:underline"
                                                            >
                                                                {cita.pacienteNombre}
                                                            </Link>
                                                        ) : (
                                                            <h4 className="text-sm font-black text-slate-800">
                                                                {cita.pacienteNombre}
                                                            </h4>
                                                        )}

                                                        <span
                                                            className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${colorEstado(
                                                                cita.estado
                                                            )}`}
                                                        >
                                                            {cita.estado}
                                                        </span>

                                                        {textoCitaRecurrente(cita) && (
                                                            <span className="rounded-full bg-purple-50 px-2.5 py-1 text-[10px] font-bold text-purple-700">
                                                                {textoCitaRecurrente(cita)}
                                                            </span>
                                                        )}

                                                        {cita.confirmadaEn && (
                                                            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
                                                                Confirmada por paciente
                                                            </span>
                                                        )}

                                                        {cita.recordatorioEnviadoEn && (
                                                            <span className="rounded-full bg-teal-50 px-2.5 py-1 text-[10px] font-bold text-teal-700">
                                                                Recordatorio enviado
                                                            </span>
                                                        )}

                                                        {cita.sillonId && mapaSillones.get(cita.sillonId) && (
                                                            <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2.5 py-1 text-[10px] font-bold text-white">
                                                                <Armchair className="h-3 w-3" />
                                                                {mapaSillones.get(cita.sillonId)?.nombre}
                                                            </span>
                                                        )}

                                                        {cita.insumosDescontadosEn && (
                                                            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-bold text-indigo-700">
                                                                Insumos descontados
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div className="mt-2 grid gap-1 text-[12px] text-slate-500">
                                                        <p className="flex items-center gap-2">
                                                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                                                            {horaCorta(cita.hora)}
                                                        </p>

                                                        <p className="flex items-center gap-2">
                                                            <Stethoscope className="h-3.5 w-3.5 text-slate-400" />
                                                            {cita.servicioNombre}
                                                        </p>

                                                        <p className="flex items-center gap-2">
                                                            <UserRound className="h-3.5 w-3.5 text-slate-400" />
                                                            {cita.doctorNombre}
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="text-left md:text-right">
                                                <p className="text-xs font-bold text-slate-400">Costo</p>
                                                <p className="mt-1 text-sm font-black text-slate-800">
                                                    {formatoMoneda(cita.costo, configuracion.simboloMoneda)}
                                                </p>
                                            </div>
                                        </div>

                                        {cita.observaciones && (
                                            <div className="mt-4 rounded-2xl bg-slate-50 p-4">
                                                <p className="text-xs leading-5 text-slate-500">
                                                    {cita.observaciones}
                                                </p>
                                            </div>
                                        )}

                                        <div className="mt-4 flex flex-wrap gap-2">
                                            {(cita.estado === "Programada" ||
                                                cita.estado === "Confirmada" ||
                                                cita.estado === "Reagendada") && (
                                                    <button
                                                        type="button"
                                                        onClick={() => void enviarRecordatorioWhatsApp(cita)}
                                                        className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                                                        title="Enviar recordatorio con enlace de confirmación por WhatsApp"
                                                    >
                                                        <MessageCircle className="h-3.5 w-3.5" />
                                                        WhatsApp
                                                    </button>
                                                )}

                                            {cita.estado === "Programada" && (
                                                <button
                                                    onClick={() => cambiarEstadoCita(cita.id, "Confirmada")}
                                                    className="flex items-center gap-1.5 rounded-xl bg-blue-50 px-3 py-2 text-[11px] font-bold text-blue-700 hover:bg-blue-100"
                                                >
                                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                                    Confirmar
                                                </button>
                                            )}

                                            {(cita.estado === "Programada" ||
                                                cita.estado === "Confirmada") && (
                                                    <button
                                                        onClick={() => cambiarEstadoCita(cita.id, "En espera")}
                                                        className="flex items-center gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-700 hover:bg-amber-100"
                                                    >
                                                        <CalendarClock className="h-3.5 w-3.5" />
                                                        En espera
                                                    </button>
                                                )}

                                            {(cita.estado === "En espera" ||
                                                cita.estado === "Confirmada") && (
                                                    <button
                                                        onClick={() =>
                                                            cambiarEstadoCita(cita.id, "En atención")
                                                        }
                                                        className="flex items-center gap-1.5 rounded-xl bg-teal-50 px-3 py-2 text-[11px] font-bold text-teal-700 hover:bg-teal-100"
                                                    >
                                                        <Activity className="h-3.5 w-3.5" />
                                                        En atención
                                                    </button>
                                                )}

                                            {cita.estado !== "Atendida" &&
                                                cita.estado !== "Cobrada" &&
                                                cita.estado !== "Cancelada" &&
                                                cita.estado !== "No asistió" && (
                                                    <button
                                                        onClick={() => cambiarEstadoCita(cita.id, "Atendida")}
                                                        className="flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3 py-2 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                                                    >
                                                        <CalendarCheck className="h-3.5 w-3.5" />
                                                        Atendida
                                                    </button>
                                                )}

                                            {cita.estado === "Atendida" && puedeAccederRuta(perfil.rol, "/caja") && (
                                                <Link
                                                    href={`/caja?citaId=${encodeURIComponent(cita.id)}`}
                                                    className="flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                                                >
                                                    <CreditCard className="h-3.5 w-3.5" />
                                                    Cobrar
                                                </Link>
                                            )}

                                            <button
                                                disabled={cita.estado === "Cobrada" || guardando}
                                                onClick={() => editarCita(cita)}
                                                className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-[11px] font-bold text-slate-700 shadow-sm hover:bg-slate-50"
                                            >
                                                <Edit3 className="h-3.5 w-3.5" />
                                                Editar
                                            </button>

                                            {cita.estado !== "Cancelada" &&
                                                cita.estado !== "Cobrada" && (
                                                    <button
                                                        onClick={() =>
                                                            cambiarEstadoCita(cita.id, "Cancelada")
                                                        }
                                                        className="flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-[11px] font-bold text-red-700 hover:bg-red-100"
                                                    >
                                                        <XCircle className="h-3.5 w-3.5" />
                                                        Cancelar
                                                    </button>
                                                )}

                                            <button
                                                disabled={cita.estado === "Cobrada" || cita.estado === "Cancelada" || guardando}
                                                onClick={() => eliminarCita(cita.id)}
                                                className="flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-[11px] font-bold text-slate-500 hover:bg-slate-200"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                                Eliminar
                                            </button>
                                        </div>
                                    </div>
                                ))}

                            {!cargando && citasDelDia.length === 0 && (
                                <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-10 text-center">
                                    <Calendar className="mx-auto h-10 w-10 text-slate-300" />
                                    <h4 className="mt-3 text-sm font-black text-slate-700">
                                        No hay citas para esta fecha
                                    </h4>
                                    <p className="mt-1 text-xs text-slate-400">
                                        Crea una nueva cita usando el formulario de la izquierda.
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </section>

            <section className="mt-4 glass-card overflow-hidden rounded-2xl">
                <div className="border-b border-black/[0.04] px-6 py-4">
                    <div className="flex items-center gap-2">
                        <Filter className="h-4 w-4 text-teal-700" />
                        <h3 className="text-[16px] font-bold text-slate-800">
                            Vista rápida por estado
                        </h3>
                    </div>
                    <p className="mono mt-0.5 text-[10px] text-slate-400">
                        Resumen general de todas las citas registradas
                    </p>
                </div>

                <div className="grid gap-3 p-4 md:grid-cols-3 xl:grid-cols-5">
                    {estadosCita.map((estado) => {
                        const cantidad = citas.filter((cita) => cita.estado === estado).length;

                        return (
                            <button
                                key={estado}
                                onClick={() => setEstadoFiltro(estado)}
                                className="rounded-2xl border border-slate-100 bg-white p-4 text-left shadow-sm hover:border-teal-200 hover:bg-teal-50/40"
                            >
                                <span
                                    className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${colorEstado(
                                        estado
                                    )}`}
                                >
                                    {estado}
                                </span>

                                <p className="mt-4 text-2xl font-black text-slate-800">
                                    {cantidad}
                                </p>

                                <p className="mt-1 text-xs font-medium text-slate-400">
                                    cita(s)
                                </p>
                            </button>
                        );
                    })}
                </div>
            </section>

            {modalSillonesAbierto && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
                    <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                            <div>
                                <h3 className="text-lg font-black text-slate-900">
                                    Sillones y Consultorios
                                </h3>
                                <p className="text-xs font-semibold text-slate-500">
                                    Evitá traslapes físicos asignando sillón o cubículo a cada cita.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setModalSillonesAbierto(false)}
                                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        {perfil?.rol === "ADMIN" && (
                            <form onSubmit={guardarNuevoSillon} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                                <input
                                    type="text"
                                    value={nuevoSillonNombre}
                                    onChange={(e) => setNuevoSillonNombre(e.target.value)}
                                    placeholder="Ej: Sillón 2"
                                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold outline-none focus:border-teal-500"
                                />
                                <input
                                    type="text"
                                    value={nuevoSillonUbicacion}
                                    onChange={(e) => setNuevoSillonUbicacion(e.target.value)}
                                    placeholder="Ubicación (opcional)"
                                    className="rounded-xl border border-slate-200 px-3 py-2.5 text-xs font-semibold outline-none focus:border-teal-500"
                                />
                                <button
                                    type="submit"
                                    disabled={guardando}
                                    className="rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                                >
                                    Agregar
                                </button>
                                <div className="flex items-center gap-2 sm:col-span-3">
                                    <span className="text-[11px] font-bold text-slate-500">Color:</span>
                                    <input
                                        type="color"
                                        value={nuevoSillonColor}
                                        onChange={(e) => setNuevoSillonColor(e.target.value)}
                                        className="h-7 w-10 cursor-pointer rounded border border-slate-200"
                                    />
                                </div>
                            </form>
                        )}

                        <div className="mt-4 space-y-2">
                            {sillones.length === 0 && (
                                <p className="rounded-2xl border border-dashed border-slate-200 py-6 text-center text-xs font-semibold text-slate-400">
                                    Aún no hay sillones registrados.
                                </p>
                            )}
                            {sillones.map((s) => (
                                <div
                                    key={s.id}
                                    className="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3"
                                >
                                    <div className="flex items-center gap-3">
                                        <span
                                            className="h-3.5 w-3.5 rounded-full"
                                            style={{ backgroundColor: s.color || "#0d9488" }}
                                        />
                                        <div>
                                            <p className="text-xs font-black text-slate-800">
                                                {s.nombre}
                                            </p>
                                            <p className="text-[11px] text-slate-500">
                                                {s.ubicacion || "Sin ubicación"} · {s.estado}
                                            </p>
                                        </div>
                                    </div>
                                    {perfil?.rol === "ADMIN" && (
                                        <button
                                            type="button"
                                            disabled={guardando}
                                            onClick={() => void alternarSillon(s)}
                                            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                                        >
                                            {s.estado === "Activo" ? "Desactivar" : "Activar"}
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {modalBloqueosAbierto && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
                    <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                            <div>
                                <h3 className="text-lg font-black text-slate-900">
                                    Bloqueos de Horario
                                </h3>
                                <p className="text-xs font-semibold text-slate-500">
                                    Bloqueá almuerzos, vacaciones, reuniones o mantenimiento para evitar reservas en esos rangos.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setModalBloqueosAbierto(false)}
                                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <form onSubmit={guardarNuevoBloqueo} className="mt-4 space-y-3">
                            <div className="grid gap-3 sm:grid-cols-3">
                                <div>
                                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                                        Fecha
                                    </label>
                                    <input
                                        type="date"
                                        value={bloqueoFecha}
                                        onChange={(e) => setBloqueoFecha(e.target.value)}
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                                        Hora inicio
                                    </label>
                                    <input
                                        type="time"
                                        value={bloqueoHoraInicio}
                                        onChange={(e) => setBloqueoHoraInicio(e.target.value)}
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                                        Hora fin
                                    </label>
                                    <input
                                        type="time"
                                        value={bloqueoHoraFin}
                                        onChange={(e) => setBloqueoHoraFin(e.target.value)}
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                                    />
                                </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                                <div>
                                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                                        Doctor (vacío = todos)
                                    </label>
                                    <select
                                        value={bloqueoDoctorId}
                                        onChange={(e) => setBloqueoDoctorId(e.target.value)}
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                                    >
                                        <option value="">Todos los doctores</option>
                                        {doctoresActivos.map((d) => (
                                            <option key={d.id} value={d.id}>
                                                {d.nombre}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className="mb-1 block text-[11px] font-bold text-slate-600">
                                        Sillón (vacío = todos)
                                    </label>
                                    <select
                                        value={bloqueoSillonId}
                                        onChange={(e) => setBloqueoSillonId(e.target.value)}
                                        className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                                    >
                                        <option value="">Todos los sillones</option>
                                        {sillonesActivos.map((s) => (
                                            <option key={s.id} value={s.id}>
                                                {s.nombre}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="flex gap-2">
                                <input
                                    type="text"
                                    value={bloqueoMotivo}
                                    onChange={(e) => setBloqueoMotivo(e.target.value)}
                                    placeholder="Motivo: Almuerzo, Mantenimiento equipo, Vacaciones..."
                                    className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                                />
                                <button
                                    type="submit"
                                    disabled={guardando}
                                    className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-50"
                                >
                                    Bloquear horario
                                </button>
                            </div>
                        </form>

                        <div className="mt-5 space-y-2">
                            <p className="text-xs font-black text-slate-700">
                                Bloqueos activos ({bloqueos.length})
                            </p>
                            {bloqueos.length === 0 && (
                                <p className="rounded-2xl border border-dashed border-slate-200 py-6 text-center text-xs font-semibold text-slate-400">
                                    No hay bloqueos de horario registrados.
                                </p>
                            )}
                            {bloqueos.map((b) => {
                                const doc = doctores.find((d) => d.id === b.doctor_id);
                                const sil = b.sillon_id ? mapaSillones.get(b.sillon_id) : null;
                                return (
                                    <div
                                        key={b.id}
                                        className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-xs"
                                    >
                                        <div>
                                            <p className="font-black text-slate-800">
                                                {b.fecha} · {horaCorta(b.hora_inicio)} – {horaCorta(b.hora_fin)}
                                            </p>
                                            <p className="text-[11px] font-semibold text-slate-500">
                                                {b.motivo}
                                                {doc ? ` · Dr(a). ${doc.nombre}` : ""}
                                                {sil ? ` · ${sil.nombre}` : ""}
                                                {!doc && !sil ? " · Toda la clínica" : ""}
                                            </p>
                                        </div>
                                        <button
                                            type="button"
                                            disabled={guardando}
                                            onClick={() => void quitarBloqueo(b.id)}
                                            className="rounded-xl bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                                        >
                                            Cancelar bloqueo
                                        </button>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
        </AppShell>
    );
}