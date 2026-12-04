import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargarTypescript } from '../scripts/cargar-typescript.mjs';

function preparar({falloSolicitud=false,falloStorage=false,falloFinal=false,perdidaFinal=false,perdidaStorage=false,denegadoSilencioso=false,terminado=false}={}) {
    const llamadas=[];let estado=terminado?'Eliminado':'Activo',objeto=!terminado;
    const cliente={
        rpc:async(_,p)=>{
            llamadas.push(p.p_accion);assert.equal(p.p_documento,'doc');
            if(p.p_accion==='solicitar'){
                if(falloSolicitud)return {error:{message:'Sin permiso'}};
                if(estado==='Activo')estado='Eliminacion pendiente';
            }else{
                if(falloFinal)return {error:{message:'Fallo SQL'}};
                if(objeto)return {error:{message:'El archivo todavía existe'}};
                estado='Eliminado';
                if(perdidaFinal){perdidaFinal=false;throw Error('Respuesta perdida');}
            }
            return {data:{id:'doc',estado_documento:estado,storage_bucket:'documentos-pacientes',storage_path:'clinica/paciente/doc.pdf'},error:null};
        },
        storage:{from:bucket=>{assert.equal(bucket,'documentos-pacientes');return {remove:async rutas=>{
            llamadas.push('storage');assert.deepEqual(Array.from(rutas),['clinica/paciente/doc.pdf']);
            if(falloStorage)return {error:{message:'Storage no disponible'}};
            if(!denegadoSilencioso)objeto=false;
            if(perdidaStorage){perdidaStorage=false;throw Error('Respuesta perdida');}
            return {data:[],error:null};
        }};}}
    };
    const nuevo=()=>cargarTypescript('src/lib/supabase/documentosPacientes.ts',{
        '@/lib/supabase/client':{crearClienteSupabase:()=>cliente},
        '@/lib/supabase/perfil':{obtenerPerfilActual:()=>{throw Error('La autorización debe ocurrir en SQL');}},
    });
    return {nuevo,llamadas,estado:()=>estado,objeto:()=>objeto,recuperar:()=>{falloStorage=false;falloFinal=false;}};
}
test('B03 cliente: solicita antes de Storage y cierra después, sin DELETE directo',async()=>{
    const p=preparar();await p.nuevo().eliminarDocumentoPacienteSupabase('doc');assert.deepEqual(p.llamadas,['solicitar','storage','finalizar']);assert.equal(p.estado(),'Eliminado');
});
test('B03 cliente: un rechazo al solicitar nunca llega a Storage',async()=>{
    const p=preparar({falloSolicitud:true});await assert.rejects(p.nuevo().eliminarDocumentoPacienteSupabase('doc'),/Sin permiso/);assert.deepEqual(p.llamadas,['solicitar']);assert.equal(p.objeto(),true);
});
for(const modo of ['falloStorage','falloFinal','perdidaStorage','perdidaFinal']) test(`B03 cliente: ${modo} y recarga permiten retomar la misma intención`,async()=>{
    const p=preparar({[modo]:true});await assert.rejects(p.nuevo().eliminarDocumentoPacienteSupabase('doc'),/pendiente de confirmación/);
    p.recuperar();await p.nuevo().eliminarDocumentoPacienteSupabase('doc');assert.equal(p.estado(),'Eliminado');assert.equal(p.objeto(),false);
});
test('B03 cliente: remove sin filas no demuestra que el objeto fue eliminado',async()=>{
    const p=preparar({denegadoSilencioso:true});await assert.rejects(p.nuevo().eliminarDocumentoPacienteSupabase('doc'),/pendiente/);assert.equal(p.estado(),'Eliminacion pendiente');assert.equal(p.objeto(),true);
});
test('B03 cliente: doble envío comparte operación en curso',async()=>{
    const p=preparar(),lib=p.nuevo();const a=lib.eliminarDocumentoPacienteSupabase('doc'),b=lib.eliminarDocumentoPacienteSupabase('doc');assert.equal(a,b);await Promise.all([a,b]);assert.deepEqual(p.llamadas,['solicitar','storage','finalizar']);
});
test('B03 cliente: un documento ya cerrado solo verifica el estado autorizado',async()=>{
    const p=preparar({terminado:true});await p.nuevo().eliminarDocumentoPacienteSupabase('doc');assert.deepEqual(p.llamadas,['solicitar']);
});
test('B03 cliente: la lista del paciente conserva pendientes sin firmar URL y oculta eliminados',async()=>{
    const filtros=[],firmas=[];const rows=[{id:'activo',estado_documento:'Activo',storage_bucket:'documentos-pacientes',storage_path:'activo'}, {id:'pendiente',estado_documento:'Eliminacion pendiente',storage_path:'pendiente'}];
    const cadena={select:()=>cadena,eq:(...a)=>{filtros.push(a);return cadena;},neq:(...a)=>{filtros.push(a);return cadena;},order:()=>cadena,then:fn=>Promise.resolve({data:rows,error:null}).then(fn)};
    const lib=cargarTypescript('src/lib/supabase/documentosPacientes.ts',{
        '@/lib/supabase/client':{crearClienteSupabase:()=>({from:()=>cadena,storage:{from:()=>({createSignedUrl:async ruta=>{firmas.push(ruta);return {data:{signedUrl:'url'},error:null};}})}})},
        '@/lib/supabase/perfil':{obtenerPerfilActual:async()=>({perfil:{clinica_id:'clinica'}})},
    });
    const docs=await lib.listarDocumentosPacienteSupabase('paciente');assert.ok(filtros.some(a=>a[0]==='estado_documento'&&a[1]==='Eliminado'));
    assert.deepEqual(firmas,['activo']);assert.equal(docs[1].url_firmada,'');
});
