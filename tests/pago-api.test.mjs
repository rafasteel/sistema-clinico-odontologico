import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { cargarTypescript } from "../scripts/cargar-typescript.mjs";

const codigo=ts.transpileModule(readFileSync("src/app/api/super-admin/registrar-pago/route.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const solicitudId="11111111-1111-4111-8111-111111111111";
function preparar({sesion=true,fallo=null}={}) {
    const llamadas=[];let verificado=false;
    const exports={};
    vm.runInNewContext(codigo,{exports,require:nombre=>{
        if(nombre==="next/server") return {NextResponse:{json:Response.json}};
        assert.equal(nombre,"@/lib/supabase/serverAdmin");
        return {crearClienteSupabaseSesion:token=>{
            assert.equal(token,"sesion");return {
                auth:{getUser:async token=>{assert.equal(token,"sesion");verificado=true;return {data:{user:sesion?{id:"usuario"}:null},error:null};}},
                from:()=>{throw Error("No debe hacer escrituras independientes");},
                rpc:async(nombre,args)=>{assert.equal(verificado,true);llamadas.push({nombre,args});return {data:{ok:true,pago:{id:"pago"}},error:fallo};},
            };
        }};
    }});
    return {llamadas,enviar:async(body={solicitudId,clinicaId:"clinica",monto:25},token="Bearer sesion",raw=false)=>{
        const r=await exports.POST(new Request("http://localhost/api/super-admin/registrar-pago",{method:"POST",headers:token?{Authorization:token}:{},body:raw?body:JSON.stringify(body)}));
        return {status:r.status,cache:r.headers.get("cache-control"),body:await r.json()};
    }};
}
for(const token of ["","sesion","Basic sesion","Bearer uno dos"]) test(`B02 API: cabecera inválida ${token||"ausente"}`,async()=>{
    const p=preparar();assert.equal((await p.enviar(undefined,token)).status,401);assert.equal(p.llamadas.length,0);
});
test("B02 API: verifica Auth antes de delegar",async()=>{
    const p=preparar({sesion:false});assert.equal((await p.enviar()).status,401);assert.equal(p.llamadas.length,0);
});
for(const body of [null,[],{}, {solicitudId:"invalido"}]) test(`B02 API: rechaza solicitud sin UUID ${JSON.stringify(body)}`,async()=>{
    const p=preparar();assert.equal((await p.enviar(body)).status,400);assert.equal(p.llamadas.length,0);
});
test("B02 API: JSON incorrecto no genera solicitudes ni pagos",async()=>{
    const p=preparar();assert.equal((await p.enviar("{",undefined,true)).status,400);assert.equal(p.llamadas.length,0);
});
test("B02 API: reintenta el RPC con la misma identidad y sin service_role",async()=>{
    const p=preparar();const a=await p.enviar(),b=await p.enviar();assert.deepEqual(a,b);assert.equal(a.cache,"no-store");assert.equal(a.status,200);
    assert.equal(p.llamadas.length,2);
    for(const l of p.llamadas) {assert.equal(l.nombre,"registrar_pago_suscripcion");assert.equal(l.args.p_solicitud,solicitudId);assert.equal(l.args.p_datos.solicitudId,undefined);}
});
for(const [code,status] of [["42501",403],["22023",400],["22P02",400],["PT404",404],["P0001",500]]) test(`B02 API: propaga rechazo ${code} como ${status}`,async()=>{
    const p=preparar({fallo:{code,message:"Detalle interno"}});const r=await p.enviar();assert.equal(r.status,status);assert.equal(r.body.ok,false);
    if(status===500) assert.equal(JSON.stringify(r.body).includes("Detalle interno"),false);
});
test("B05 cliente: pide un único recibo y conserva secuencia y horas completas",async()=>{
    const r={abono:{id:"abono",orden_cobro:2,hora:"10:00:00.000002"},cuenta:{id:"cuenta"},abonosCuenta:[{orden_cobro:1},{orden_cobro:2}]};
    const finanzas=cargarTypescript("src/lib/supabase/finanzas.ts",{
        "@/lib/supabase/client":{crearClienteSupabase:()=>({rpc:async(nombre,args)=>{assert.equal(nombre,"obtener_recibo_abono");assert.equal(args.p_abono_id,"abono");return {data:r,error:null};},from:()=>{throw Error("No debe recorrer cuentas");}})},
        "@/lib/supabase/perfil":{},"@/lib/supabase/operaciones":{},
    });
    assert.equal(await finanzas.obtenerReciboAbonoSupabase("abono"),r);
});
