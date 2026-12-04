import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';

test('B07: migrar preserva los importes anteriores sin crear ventas, cuentas ni asignaciones',async()=>{
    const db=await PGlite.create();const clinica=randomUUID(),paciente=randomUUID();
    try{
        await db.exec(readFileSync('tests/fixtures/esquema-antes-fase2.sql','utf8'));
        const archivos=readdirSync('supabase/migrations').filter(n=>/_fase_[2345]_|_segunda_auditoria_/.test(n)).sort();
        const actual=archivos.find(n=>n.endsWith('_segunda_auditoria_fase_5_atencion_cobros.sql'));
        for(const file of archivos){if(file===actual)break;await db.exec(readFileSync(`supabase/migrations/${file}`,'utf8'));}
        await db.query("insert into clinicas(id,nombre) values($1,'Legado')",[clinica]);await db.query("insert into pacientes(id,clinica_id,nombre) values($1,$2,'Legado')",[paciente,clinica]);
        await db.query("insert into tratamientos(clinica_id,paciente_id,nombre,total,abonado,actualizado_en) values($1,$2,'Legado',100,30,'2000-01-01T00:00:00Z')",[clinica,paciente]);
        await db.exec(readFileSync(`supabase/migrations/${actual}`,'utf8'));
        const t=(await db.query("select total,abonado,abonado_historico,actualizado_en='2000-01-01T00:00:00Z'::timestamptz as fecha_conservada from tratamientos")).rows[0];assert.equal(t.total,'100.00');assert.equal(t.abonado,'30.00');assert.equal(t.abonado_historico,'30.00');assert.equal(t.fecha_conservada,true);
        assert.equal((await db.query('select count(*)::int n from ventas')).rows[0].n,0);assert.equal((await db.query('select count(*)::int n from cuentas_cobrar')).rows[0].n,0);
    }finally{await db.close();}
});
