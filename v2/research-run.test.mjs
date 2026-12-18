import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {researchRun} from './research-run.mjs';
const feed=JSON.parse(readFileSync(new URL('./fixtures/pinnacle-20261218.json',import.meta.url)));
const now=new Date(feed.generatedAt);
test('real slate research queue, persistence and reuse without invented decisions',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'v2-real-'));
 try{
 const cachePath=join(dir,'research.json');let calls=0;
 const collect=async p=>{calls++;if(calls>20)assert.deepEqual(p.missing,p.league==="NHL"?["personnel","homeGoalie","awayGoalie"]:["personnel"]);return p.missing.map(kind=>({kind,finding:'Synthetic integration fixture, not real evidence',url:'https://example.com',checkedAt:now.toISOString(),confirmed:false}));};
 const first=await researchRun({feed,cachePath,collect,now});
 assert.equal(calls,20);assert.equal(first.intelligence.length,20);assert.ok(first.intelligence.every(p=>p.complete));assert.equal(first.counts.PENDING_REVIEW,120);
 const second=await researchRun({feed,cachePath,collect,now:new Date(+now+60000)});
 assert.deepEqual(second.researchErrors,[]);assert.equal(calls,40);assert.equal(second.counts.PENDING_REVIEW,120);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
