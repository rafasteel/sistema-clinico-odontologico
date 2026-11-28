import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cargarTypescript } from "../scripts/cargar-typescript.mjs";
const { fechaLegible }=cargarTypescript("src/lib/fechas.ts");

for(const zona of ["America/Guatemala","UTC","Pacific/Auckland"]) {
    test(`Fecha de vencimiento conserva el día en ${zona}`,()=>{
        const codigo=`import { cargarTypescript } from './scripts/cargar-typescript.mjs'; const {fechaLegible}=cargarTypescript('src/lib/fechas.ts'); console.log(JSON.stringify(['2099-01-01','2028-02-29'].map(fechaLegible)));`;
        const r=spawnSync(process.execPath,["--input-type=module","-e",codigo],{encoding:"utf8",env:{...process.env,TZ:zona}});
        assert.equal(r.status,0,r.stderr);
        assert.deepEqual(JSON.parse(r.stdout),["01 ene 2099","29 feb 2028"]);
    });
}
test("Fecha vacía o inválida se muestra sin inventar un día",()=>{
    assert.equal(fechaLegible(null),"Sin fecha"); assert.equal(fechaLegible(""),"Sin fecha");
    for(const valor of ["invalida","2027-02-29","2026-13-02"]) assert.equal(fechaLegible(valor),valor);
});
