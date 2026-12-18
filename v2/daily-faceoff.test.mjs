import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyFaceoff} from './daily-faceoff.mjs';
const p={league:'NHL',home:'Home Team',away:'Away Team',start:'2026-12-19T00:00:00.000Z',missing:['awayGoalie','homeGoalie']};
const html='<div>Away Team at Home Team</div><time>'+p.start+'</time><p>First Goalie</p><b>Unconfirmed</b><p>Second Goalie</p><b>Confirmed</b><time>2026-12-18T17:00:00.000Z</time>';
test('date page is reused, ordering and confirmation stay separate',async()=>{
 let calls=0;
 const collect=dailyFaceoff({clock:()=>new Date('2026-12-18T19:00:00Z'),fetcher:async url=>{
   calls++;assert.ok(url.endsWith('/2026-12-18'));return {ok:true,text:async()=>html};
 }});
 const facts=await collect(p);
 assert.deepEqual(facts.map(f=>[f.kind,f.confirmed]),[['awayGoalie',false],['homeGoalie',true]]);
 assert.deepEqual(await collect({...p,home:'Wrong'}),[]);
 assert.equal(calls,1);
});
