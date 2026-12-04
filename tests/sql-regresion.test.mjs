import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {crearBaseEnsayo} from '../scripts/ensayar-restauracion.mjs';

test('Regresión SQL completa sobre el esquema actual, con Storage simulado local',async()=>{
    const db=await crearBaseEnsayo();
    try{
        for(const file of readdirSync('supabase/tests').filter(n=>n.endsWith('.sql')).sort()){
            try{
                const resultados=await db.exec(readFileSync(`supabase/tests/${file}`,'utf8'));
                const conteos=resultados.flatMap(r=>r.rows).filter(r=>'pruebas_correctas' in r);
                assert.ok(conteos.length>0,`Falta resultado de ${file}`);
                assert.ok(conteos.every(r=>Number(r.pruebas_correctas)>0),file);
            }catch(e){throw Error(`${file}: ${e.message}`,{cause:e});}
        }
    }finally{await db.close();}
});
