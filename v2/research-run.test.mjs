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

test('paired observations survive cache reload but expire independently of facts',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'v2-pair-'));
 try{
  const cachePath=join(dir,'research.json');
  const sample=JSON.parse(readFileSync(new URL('./fixtures/intelligence-20261218.json',import.meta.url)));
  const game=feed.events.find(e=>e.league.name==='NBA'&&sample.records.some(r=>r.eventId===e.id&&r.sourceId==='espn'));
  const slate={...feed,events:[game]};
  const capture={schema:1,records:sample.records.filter(r=>r.eventId===game.id&&r.sourceId==='espn').map(r=>({...r,observedAt:new Date(+now-74*60000).toISOString()}))};
  const collect=async p=>p.missing.map(kind=>({kind,confirmed:true,finding:'Test only',url:'https://example.com',checkedAt:now.toISOString()}));
  const first=await researchRun({feed:slate,cachePath,collect,capture,now});
  assert.equal(first.counts.PENDING_REVIEW,4);
  const second=await researchRun({feed:slate,cachePath,collect,now:new Date(+now+30000)});
  assert.deepEqual(second.counts,first.counts);
  const third=await researchRun({feed:slate,cachePath,collect,now:new Date(+now+120000)});
  assert.equal(third.counts.PENDING_REVIEW,6);
  assert.equal(third.observations.length,0);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
