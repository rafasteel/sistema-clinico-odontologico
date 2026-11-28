import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as esperar } from "node:timers/promises";
import { cargarTypescript } from "../scripts/cargar-typescript.mjs";

// Ciclo mínimo de efectos: commit, limpieza, render con nuevas dependencias.
// Los temporizadores son reales; comprobamos si se llamó al cargador público.
function montar() {
    let actual, dependencias, pendiente, limpiar;
    const evento = () => actual();
    const react = {
        useEffectEvent(fn) { actual=fn; return evento; },
        useEffect(fn, deps) {
            if (!dependencias || deps.some((d,i)=>!Object.is(d,dependencias[i]))) {
                pendiente=fn; dependencias=deps;
            }
        },
    };
    const { useCargaInicial }=cargarTypescript("src/hooks/useCargaInicial.ts",{react});
    function CargaInicial({ cargar, clave, habilitada }) {
        useCargaInicial(cargar,clave,habilitada);
        return null;
    }
    return {
        render(fn, clave, habilitada) {
            CargaInicial({cargar:fn,clave,habilitada});
            if (pendiente) { limpiar?.(); limpiar=pendiente(); pendiente=undefined; }
        },
        desmontar() { limpiar?.(); limpiar=undefined; dependencias=undefined; },
    };
}

test("Carga inicial: montaje, limpieza y remontaje de StrictMode consultan una sola vez",async()=>{
    const h=montar();let llamadas=0;const cargar=async()=>{llamadas++;};
    h.render(cargar);h.desmontar();h.render(cargar);await esperar(10);
    assert.equal(llamadas,1);h.desmontar();
});
test("Carga inicial: cambiar paciente antes de ejecutar cancela la consulta del anterior",async()=>{
    const h=montar(), consultas=[];
    h.render(async()=>{consultas.push("A");},"A");
    h.render(async()=>{consultas.push("B");},"B");await esperar(10);
    assert.deepEqual(consultas,["B"]);h.desmontar();
});
test("Carga inicial: editar el formulario no recarga y el trabajo pendiente lee el último render",async()=>{
    const h=montar(), consultas=[];
    h.render(async()=>{consultas.push("viejo");},"paciente");
    h.render(async()=>{consultas.push("actual");},"paciente");await esperar(10);
    h.render(async()=>{consultas.push("edición");},"paciente");await esperar(10);
    assert.deepEqual(consultas,["actual"]);h.desmontar();
});
test("Carga inicial: recurso deshabilitado o desmontado no inicia consultas",async()=>{
    const h=montar();let llamadas=0;const cargar=async()=>{llamadas++;};
    h.render(cargar,"paciente",false);await esperar(10);assert.equal(llamadas,0);
    h.render(cargar,"paciente",true);h.desmontar();await esperar(10);assert.equal(llamadas,0);
    h.render(cargar,"paciente",true);await esperar(10);assert.equal(llamadas,1);h.desmontar();
});
