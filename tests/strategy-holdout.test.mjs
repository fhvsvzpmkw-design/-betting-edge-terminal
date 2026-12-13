import test from 'node:test';
import assert from 'node:assert/strict';
import {fit,indexLatePrices,partition} from '../tools/strategy-holdout.mjs';

const t={sport:'NFL',eventId:'1',marketDetail:'full_game_primary_spread',home:'A',away:'B',side:'home',line:3,book:'A',priceDecimal:2.1,
  authority:'RESEARCH_ONLY',observedAt:'2026-11-30T18:00Z',startTime:'2026-11-30T20:00Z',state:'SETTLED',probability:.6,outcome:'WIN'};
test('exclude late verification, pending grades and entries crossing the split',()=>{
  const early={...t,verifiedAt:'2026-11-30T23:00Z'},late={...early,verifiedAt:'2026-12-01T03:00Z'};
  const next={...t,eventId:'2',startTime:'2026-12-01T20:00Z'},entry={...next,observedAt:'2026-12-01T01:00Z'};
  assert.deepEqual(partition([t,next,entry],[early]),{train:[t],holdout:[entry],excluded:[next]});
  assert.equal(partition([t],[late]).train.length,0);
  assert.equal(partition([{...entry,state:'PENDING'}],[]).holdout.length,0);
  assert.throws(()=>partition([{...t,observedAt:t.startTime}],[]));
});
test('source correction shrinks and averages within event first',()=>{
  const [offset]=fit([t,{...t,book:'B'},{...t,eventId:'2',outcome:'LOSS'}]).values();
  assert.equal(offset.events,2);
  assert.ok(Math.abs(offset.bias+.2/52)<1e-8);
});
test('late price requires paired exact pregame quotes, discards carried history',()=>{
  const q={...t,observedAt:'2026-11-30T19:40Z',priceDecimal:1.9},other={...q,side:'away',line:-3};
  const c={feedGeneratedAt:'2026-11-30T19:41Z',collectedAt:'2026-11-30T19:42Z',quoteHistory:[t,q,other]};
  const proxy=indexLatePrices([c]);
  assert.ok(Math.abs(proxy(t)-.05)<1e-8);
  for(const change of [{book:'B'},{eventId:'2'},{line:3.5},{observedAt:q.observedAt}])assert.equal(proxy({...t,...change}),null);
  for(const change of [{collectedAt:t.startTime},{quoteHistory:[q,other,other]},{quoteHistory:[q,{...other,line:3}]},
    {quoteHistory:[q,{...other,observedAt:t.observedAt}]}])assert.equal(indexLatePrices([{...c,...change}])(t),null);
});
