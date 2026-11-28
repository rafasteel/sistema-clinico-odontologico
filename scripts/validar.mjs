// Misma puerta de salida para desarrollo y CI. Se detiene en el primer fallo.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const raiz = fileURLToPath(new URL("../", import.meta.url));
const pruebas = readdirSync(new URL("../tests/", import.meta.url))
    .filter(nombre => nombre.endsWith(".test.mjs")).sort().map(nombre => `tests/${nombre}`);
const pasos = [
    ["Lint sin advertencias", ["node_modules/eslint/bin/eslint.js", ".", "--max-warnings=0"]],
    ["TypeScript", ["node_modules/typescript/bin/tsc", "--noEmit"]],
    ["Pruebas automatizadas", ["--test", ...pruebas]],
    ["Compilación de producción", ["node_modules/next/dist/bin/next", "build"]],
];

for (const [nombre, argumentos] of pasos) {
    console.log(`\n${nombre}`);
    const resultado = spawnSync(process.execPath, argumentos, { cwd: raiz, stdio: "inherit" });
    if (resultado.error) console.error(resultado.error.message);
    if (resultado.error || resultado.status !== 0) process.exit(resultado.status || 1);
}
console.log("\nValidación completa aprobada.");
