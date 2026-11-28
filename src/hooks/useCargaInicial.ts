"use client";
import { useEffect, useEffectEvent } from "react";

// La clave identifica el recurso (paciente, recibo o mes). El trabajo encolado
// se cancela al desmontar/cambiar la clave y evita la doble petición inicial de StrictMode.
// El evento lee el cargador del render actual sin volver a cargar por cada cambio de formulario.
export function useCargaInicial(cargar: () => Promise<unknown>, clave: string = "inicio", habilitada = true) {
    const ejecutar = useEffectEvent(cargar);
    useEffect(() => {
        if (!habilitada) return;
        const tarea = setTimeout(() => { void ejecutar(); }, 0);
        return () => clearTimeout(tarea);
    }, [clave, habilitada]);
}
