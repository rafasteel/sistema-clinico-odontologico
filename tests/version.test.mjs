import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const codigo=ts.transpileModule(readFileSync("src/app/api/version/route.ts","utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;

for(const revision of ["a".repeat(40),undefined,"valor-no-valido"]) {
    test(`Versión pública: ${revision ? revision.slice(0,16) : "sin revisión"}, sin secretos ni caché`,async()=>{
        const exports={};
        vm.runInNewContext(codigo,{exports,Response,process:{env:{VERCEL_GIT_COMMIT_SHA:revision,SUPABASE_SERVICE_ROLE_KEY:"secreto-que-no-debe-salir"}}});
        const respuesta=await exports.GET();
        assert.equal(respuesta.status,200);
        assert.equal(respuesta.headers.get("cache-control"),"no-store");
        assert.deepEqual(await respuesta.json(),{revision:revision?.length===40 ? revision : null});
    });
}
