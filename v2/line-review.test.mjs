import test from 'node:test';
import assert from 'node:assert/strict';
import {exactLine,lineReview} from './line-review.mjs';
import {benchmark} from './results.mjs';
import {decide} from './decisions.mjs';

const at='2026-12-30T22:20:21Z',now=new Date(at);
const home='Home',away='Away',start='2026-12-31T00:00:00Z';
const history=['home','away'].map((side,i)=>({side,checkedAt:at,url:'https://site.api.espn.com/test/'+i,
 scores:Array.from({length:6},(_,j)=>({id:i*10+j+1,date:'2026-12-01T00:00:00Z',home:4,away:2}))}));
for(const league of ['NBA','NHL']){
 const contracts=['away','home','over','under'].map((side,i)=>{
   const market=i<2?'spread':'totals';
   return {side,market,key:['g',market,side,'',i<2?-1.5:6].join('|'),observedAt:at,
     decimal:2,american:'+100',line:i===0?1.5:i===1?-1.5:6};
 });
 const game={id:'g',league,home,away,start,contracts};
 const plan={eventId:'g',home,away,start,benchmarks:benchmark(game,history,now)};
 test(league+' uses the selected handicap, counts refunds, and cannot issue from history',()=>{
   const groups=lineReview(game,plan,at);
   assert.equal(groups.length,2);
   const [a,b,o,u]=groups.flatMap(g=>g.rows);
   assert.deepEqual([a.wins,b.wins,o.pushes,u.pushes],[0,12,12,12]);
   assert.equal(decide(contracts[0],a,{now}).status,'PENDING_REVIEW');
   assert.equal(lineReview(game,{...plan,away:'Other'},at).length,0);
   assert.equal(lineReview(game,plan,'2026-12-30T23:40:00Z').length,0);
   const changed=structuredClone(game);changed.contracts[0].line=-1.5;
   assert.deepEqual(lineReview(changed,plan,at).map(g=>g.market),['totals']);
 });
 for(const c of contracts){
   const total=c.market==='totals';
   const row={eventId:'g',sport:league,home,away,startTime:start,state:'PRE_GAME',period:'FULL_GAME',
    marketDetail:'full_game_primary_'+(total?'total':league==='NBA'?'spread':'puck_line'),
    kind:'OUTCOME_PROBABILITY',line:c.line,side:c.side,sourceId:'dimers',modelFamily:'CIPHER',
    marketDependence:'MARKET_INFLUENCE_DISCLOSED',recordId:'fixture',evidenceRef:'test',
    sourceField:'test',excerpt:'fixture',observedAt:at,probability:0.56,
    url:'https://www.dimers.com/'+league.toLowerCase()+'/news/test',
    settlement:{includesOvertime:true,pushRule:total?'REFUND':'NO_PUSH'},pushProbability:total?null:0,
    probabilityBasis:total?'CONDITIONAL_ON_NO_PUSH':'UNCONDITIONAL'};
   test(league+' '+c.side+' requires a unique exact capture with the right settlement',()=>{
     assert.equal(exactLine(game,c,[row],at),row);
     assert.equal(exactLine(game,c,[row,row],at),undefined);
     for(const change of [{line:c.line+1},{eventId:'other'},{home:away},{startTime:at},{period:'FIRST'},
      {observedAt:start},{kind:'SCORE_CONTEXT'},{url:'https://example.com/'},{settlement:{}},
      {probabilityBasis:total?'UNCONDITIONAL':'CONDITIONAL_ON_NO_PUSH'},{pushProbability:1}]){
       assert.equal(exactLine(game,c,[{...row,...change}],at),undefined);
     }
   });
 }
}
