import assert from 'node:assert/strict';
import test from 'node:test';
import {walkForward} from '../tools/strategy-walk-forward.mjs';

const asOf='2026-11-24T00:00Z';
const entry=(id,d)=>({methodId:'forecast_price',authority:'RESEARCH_ONLY',eventId:id,trialId:id,
  sport:'NBA',source:'s',marketDetail:'full_game_moneyline',ruleFingerprint:'v1',
  observedAt:'2026-11-'+d+'T00:00Z',startTime:'2026-11-'+d+'T10:00Z',
  state:'SETTLED',probability:.6,outcome:'LOSS',units:-1,priceDecimal:2});
const final=t=>({...t,state:'FINAL',verifiedAt:t.startTime.replace('10:00','18:00')});
const a=entry('a',11),b=entry('b',13),c=entry('c',20);
test('strict verification cutoff and later expanding fit, fixed boundaries',()=>{
  const r=walkForward([a,b,c],[{...final(a),verifiedAt:b.observedAt},final(b),final(c)],asOf);
  assert.deepEqual(r.folds.map(f=>[f.partial,f.trainingEvents,f.raw.events]),[[false,0,1],[true,2,1]]);
  assert.equal(r.folds[0].corrected.brier,.36);
  assert.equal(r.folds[1].corrected.brier,(.6-1.2/52)**2);
  assert.equal(r.pooled.raw.events,2);
  assert.equal(r.decisionAuthority,false);
});
test('later or better book cannot replace first pending observation',()=>{
  const later={...b,trialId:'z',outcome:'WIN',units:1};
  const r=walkForward([later,{...b,state:'PENDING'}],[final(b)],asOf);
  assert.equal(r.folds[0].unsettled,1);
  assert.equal(r.pooled.raw.roi,null);
  assert.equal(walkForward([later,b],[final(b)],asOf).pooled.raw.roi,-1);
});
test('special, future and unverified results are excluded, invalid entry rejected',()=>{
  const r=walkForward([a,b,c],[{...final(a),special:true},{...final(c),verifiedAt:'2026-11-25T00:00Z'}],asOf);
  assert.equal(r.folds[1].trainingEvents,0);
  assert.equal(r.pooled.raw.events,0);
  assert.throws(()=>walkForward([{...c,observedAt:c.startTime}],[],asOf));
});
