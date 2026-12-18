import test from 'node:test';
import assert from 'node:assert/strict';
import {decide,evaluate} from './decisions.mjs';
const now=new Date('2026-12-18T19:00:00Z'),options={now};
const c={key:'e|ml|home||',market:'ml',side:'home',line:null,observedAt:now.toISOString(),decimal:2};
const r={selectionKey:c.key,checkedAt:now.toISOString(),probability:.55,rationale:'Fixture only',sources:[{url:'https://example.com',finding:'Fixture only'}],personnelConfirmed:true,independentForecastConfirmed:true};
test('decision boundaries',()=>{assert.equal(decide(c,r,options).status,'LEAN');assert.equal(decide(c,{...r,personnelConfirmed:false},options).status,'WAIT');assert.equal(decide(c,{...r,independentForecastConfirmed:false},options).status,'LEAN');assert.equal(decide(c,{...r,probability:.49},options).status,'PASS');});
test('missing or stale research stays pending',()=>{assert.equal(decide(c,null,options).status,'PENDING_REVIEW');assert.equal(decide(c,{...r,checkedAt:'2026-12-17T19:00:00Z'},options).status,'PENDING_REVIEW');assert.equal(decide(c,{...r,sources:[]},options).status,'PENDING_REVIEW');});
test('push-adjusted expected return',()=>{assert.ok(Math.abs(decide({...c,market:'spread',line:2},{...r,probability:.5,pushProbability:.1},options).edge-.1)<1e-10);});
test('duplicate reviews rejected',()=>{assert.throws(()=>evaluate({games:[]},[r,r],options));});

test('probability gaps are separate from return for long prices and pushes',()=>{
 const long=decide({...c,decimal:5},{...r,probability:.204},options);
 assert.equal(long.status,'WAIT');
 assert.equal(long.recheckAmerican,'+403');
 assert.ok(Math.abs(long.edge-.02)<1e-10);
 assert.equal(decide(c,{...r,probability:.505},options).status,'LEAN');
 assert.equal(decide(c,{...r,probability:.5},options).status,'PASS');
 const total={...c,market:'totals',line:6};
 assert.equal(decide(total,r,options).status,'PENDING_REVIEW');
 const conditional=decide(total,{...r,probabilityBasis:'CONDITIONAL_ON_NO_PUSH'},options);
 assert.equal(conditional.edge,null);
 assert.equal(conditional.pushProbability,null);
 assert.equal(decide(c,{...r,decisionAuthority:false},options).status,'PENDING_REVIEW');
});
const supported={...r,decimal:2,line:null,observedAt:c.observedAt,conservativeProbability:.51,
 rangeRationale:'Fixture range',rangeSourceUrl:r.sources[0].url,sources:[{...r.sources[0],checkedAt:c.observedAt}],
 modelErrorCleared:true,executable:true,playToDecimal:1.99};
const game={id:'e',start:'2026-12-18T23:00:00Z',contracts:[c]};
const approval={eventId:'e',decimal:2,observedAt:c.observedAt,line:null,stakeCents:100};
const risk={bankrollCents:5000,remainingCents:150,perBetCents:100,openEventIds:[],cleared:true,
 checkedAt:c.observedAt,approvals:{[c.key]:approval}};
test('only current, supported and funded decisions can carry a stake',()=>{
 const run=(review={},limits={})=>evaluate({games:[game]},[{...supported,...review}],{now,risk:{...risk,...limits}});
 assert.equal(run().counts.BET,1);
 assert.equal(run().totalRiskCents,100);
 assert.equal(run({probability:.52}).counts.BET,1);
 for(const patch of [{probability:.519},{conservativeProbability:.5},{rangeRationale:''},{decimal:1.99},{playToDecimal:2.01},{modelErrorCleared:false},{personnelConfirmed:false},{independentForecastConfirmed:false}])
   assert.equal(run(patch).totalRiskCents,0);
 for(const patch of [{openEventIds:['e']},{remainingCents:99},{perBetCents:99},{checkedAt:'2026-12-17'},{approvals:{}},{bankrollCents:-1}])
   assert.equal(run({},patch).totalRiskCents,0);
});
test('rank conservative gaps, cap total risk and avoid stacking a game',()=>{
 const other={...c,key:'other',market:'spread',line:-1.5};
 const second={...c,key:'second'};
 const board={games:[{...game,contracts:[c,other]},{...game,id:'f',contracts:[second]}]};
 const reviews=[supported,{...supported,selectionKey:other.key,line:-1.5,conservativeProbability:.53},{...supported,selectionKey:second.key}];
 const approvals={...risk.approvals,other:{...approval,line:-1.5},second:{...approval,eventId:'f'}};
 const run=remainingCents=>evaluate(board,reviews,{now,risk:{...risk,approvals,remainingCents}});
 assert.equal(run(150).games[0].contracts[1].status,'BET');
 assert.equal(run(150).totalRiskCents,100);
 assert.equal(run(300).totalRiskCents,200);
});
test('contradictory two-sided opinions stay unresolved',()=>{
 const away={...c,key:'away',side:'away'};
 const report=evaluate({games:[{...game,contracts:[c,away]}]},[supported,{...supported,selectionKey:'away'}],{now,risk});
 assert.equal(report.counts.PENDING_REVIEW,2);
 assert.equal(report.totalRiskCents,0);
});
