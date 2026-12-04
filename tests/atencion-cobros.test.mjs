import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cargarTypescript} from '../scripts/cargar-typescript.mjs';

test('B07 cliente: crear y cambiar estado delegan al RPC compartido, sin escrituras directas de importes',async()=>{
    const llamadas=[];
    const lib=cargarTypescript('src/lib/supabase/perfilPaciente.ts',{
        '@/lib/supabase/client':{crearClienteSupabase:()=>{throw Error('No debe escribir la tabla directamente');}},
        '@/lib/supabase/perfil':{},'@/lib/supabase/operaciones':{ejecutarOperacionClinica:async(op,d)=>{llamadas.push({op,d});return {id:'plan'};}},
    });
    await lib.crearTratamientoSupabase({paciente_id:'paciente',nombre:' Plan ',total:100});await lib.cambiarEstadoTratamientoSupabase('plan','En proceso');
    assert.equal(llamadas[0].op,'tratamiento.crear');assert.equal(llamadas[0].d.abonado,0);assert.equal(llamadas[0].d.nombre,'Plan');assert.equal(llamadas[1].op,'tratamiento.estado');
});
test('B07 cliente: una entrada de abonado se conserva para que el servidor la rechace, sin descartarla silenciosamente',async()=>{
    const lib=cargarTypescript('src/lib/supabase/perfilPaciente.ts',{'@/lib/supabase/client':{},'@/lib/supabase/perfil':{},'@/lib/supabase/operaciones':{ejecutarOperacionClinica:async(_,d)=>{assert.equal(d.abonado,20);throw Error('Registrá los pagos desde Caja');}}});
    await assert.rejects(lib.crearTratamientoSupabase({paciente_id:'p',nombre:'Plan',abonado:20}),/Caja/);
});
test('B07 cliente: selección financiera completa, error de permisos y respuesta inválida',async()=>{
    let respuesta={data:Array.from({length:1205},(_,id)=>({id,por_facturar:10})),error:null};
    const lib=cargarTypescript('src/lib/supabase/tratamientosCobro.ts',{'@/lib/supabase/client':{crearClienteSupabase:()=>({rpc:async nombre=>{assert.equal(nombre,'listar_tratamientos_cobro');return respuesta;}})}});
    assert.equal((await lib.listarTratamientosCobroSupabase()).length,1205);
    respuesta={data:null,error:{message:'No autorizado'}};await assert.rejects(lib.listarTratamientosCobroSupabase(),/No autorizado/);
    respuesta={data:null,error:null};await assert.rejects(lib.listarTratamientosCobroSupabase(),/No se pudieron/);
});
