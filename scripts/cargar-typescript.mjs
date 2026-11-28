// Herramientas locales: cargar el mismo código puro que usa la aplicación.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import ts from "typescript";
const require = createRequire(import.meta.url);
export function cargarTypescript(archivo, dependencias = {}, cache = new Map()) {
    archivo = resolve(archivo);
    if (cache.has(archivo)) return cache.get(archivo);
    const m = { exports: {} }; cache.set(archivo, m.exports);
    const codigo = ts.transpileModule(readFileSync(archivo, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    vm.runInNewContext(codigo, { exports: m.exports, module: m, crypto: webcrypto, TextEncoder, TextDecoder, Uint8Array, Blob, atob, btoa, Map, Set, setTimeout, clearTimeout,
        require: nombre => nombre in dependencias ? dependencias[nombre] : nombre.startsWith(".") ? cargarTypescript(resolve(dirname(archivo), `${nombre}.ts`), dependencias, cache) : require(nombre),
    }, { filename: archivo });
    return m.exports;
}
