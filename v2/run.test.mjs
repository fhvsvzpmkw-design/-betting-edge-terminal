import test from 'node:test';
import assert from 'node:assert/strict';
import {run} from './run.mjs';
const now=new Date('2026-12-18T19:00:00Z');
const feed={source:'OddsPapi v4',bookmakers:['Pinnacle'],generatedAt:'2026-12-18T18:55:00Z',events:[{id:'e',home:'Home',away:'Away',date:'2026-12-19T02:00:00Z',league:{name:'NHL'},bookmakers:{Pinnacle:[{marketKey:'ml',observedAt:'2026-12-18T18:54:59Z',odds:[{mainLine:true,home:'1.8',away:'2.1',selectionKeys:{home:'e|ml|home||',away:'e|ml|away||'}}]}]}}]};
test('no agents required for honest pending inventory',()=>{const r=run({feed,now});assert.equal(r.counts.PENDING_REVIEW,2);assert.equal(r.work.length,1);assert.equal(r.complete,false);assert.equal(r.publicationState,'UNISSUED');});
test('partial research preserves supported decision',()=>{const r=run({feed,now,reviews:[{selectionKey:'e|ml|away||',checkedAt:now.toISOString(),probability:.52,rationale:'Test fixture',sources:[{url:'https://example.com',finding:'Fixture'}],personnelConfirmed:true,independentForecastConfirmed:true}]});assert.equal(r.counts.LEAN,1);assert.equal(r.totalRiskCents,0);assert.equal(r.counts.PENDING_REVIEW,1);assert.equal(r.work[0].pending.length,1);});
test('empty and missing primary markets cannot pass as a complete slate',()=>{
 assert.equal(run({feed:{...feed,events:[]},now}).complete,false);
 const incomplete=structuredClone(feed);
 incomplete.events[0].bookmakers.Pinnacle=[];
 assert.equal(run({feed:incomplete,now}).complete,false);
});
