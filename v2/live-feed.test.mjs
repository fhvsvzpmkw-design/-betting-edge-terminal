import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {run} from './run.mjs';
const feed=JSON.parse(readFileSync(new URL('./fixtures/pinnacle-20261218.json',import.meta.url)));
const now=new Date(feed.generatedAt);
test('actual Pinnacle snapshot: eligible events and primary market integrity',()=>{
 const report=run({feed,now});
 const date=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver'}).format(new Date(t));
 const eligible=feed.events.filter(e=>['NHL','NBA','NFL'].includes(e.league.name)&&Date.parse(e.date)>+now&&date(e.date)===date(now));
 assert.equal(report.games.length,eligible.length);
 assert.ok(report.games.length>0);
 const keys=new Set();
 for(const g of report.games){
  for(const c of g.contracts){assert.ok(!keys.has(c.key));keys.add(c.key);assert.ok(c.decimal>1);assert.match(c.american,/^[+-]\d+$/);assert.equal(c.status,'PENDING_REVIEW');}
  for(const m of ['ml','spread','totals']){
   const pair=g.contracts.filter(c=>c.market===m);
   assert.ok(pair.length===2||g.unavailable.some(u=>u.market===m));
   if(pair.length===2){assert.ok(Math.abs(pair.reduce((s,c)=>s+c.marketProbability,0)-1)<1e-10);if(m==='spread')assert.equal(pair[0].line+pair[1].line,0);if(m==='totals')assert.equal(pair[0].line,pair[1].line);}
  }
 }
 assert.ok(keys.size>0);assert.equal(report.counts.PENDING_REVIEW,keys.size);
 console.log(JSON.stringify({events:report.games.length,contracts:keys.size,unavailable:report.games.reduce((s,g)=>s+g.unavailable.length,0)}));
});
