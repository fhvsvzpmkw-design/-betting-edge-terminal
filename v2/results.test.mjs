import test from 'node:test';
import assert from 'node:assert/strict';
import {benchmark,collectBenchmarks} from './results.mjs';
const now=new Date('2026-12-18T20:00:00Z');
const game={league:'NHL',id:'1',home:'H',away:'A',start:'2026-12-19T01:00:00Z',contracts:[
 ['ml','home',null],['ml','away',null],['spread','home',-1.5],['spread','away',1.5],['totals','over',6],['totals','under',6]
].map(([market,side,line])=>({market,side,line,key:market+side}))};
const history=['home','away'].map(side=>({side,url:'https://site.api.espn.com/'+side,checkedAt:now.toISOString(),
 scores:[[4,2],[2,4],[3,2],[4,3],[5,2],[1,2]].map(([home,away],i)=>({home,away,id:side+i,date:'2026-12-0'+(i+1)}))}));
test('six distinct contracts, pushes and fair prices use completed results only',()=>{
 const rows=benchmark(game,history,now);
 assert.deepEqual(rows.map(r=>r.probability),[4/6,2/6,2/6,4/6,2/6,2/6]);
 assert.equal(rows[4].pushProbability,2/6);
 assert.equal(rows[4].fairAmerican,'+100');
 assert.ok(rows.every(r=>!r.decisionAuthority));
 assert.deepEqual(benchmark({...game,contracts:game.contracts.map(c=>({...c,decimal:5}))},history,now),rows);
});
test('stale, undersized and future results are excluded and shared games counted once',()=>{
 assert.deepEqual(benchmark(game,history,new Date(+now+76*60000)),[]);
 const copy=structuredClone(history);
 copy[0].scores[0].date='2026-12-20';
 assert.deepEqual(benchmark(game,copy,now),[]);
 copy[0].scores[0]=copy[1].scores[0];
 assert.equal(benchmark(game,copy,now)[0].sampleSize,11);
});
test('valid histories reused across line changes while failure remains isolated',async()=>{
 const record={...game,eventId:game.id,history};
 const opts={clock:()=>now,collect:async()=>{throw Error('offline')}};
 assert.deepEqual(await collectBenchmarks({games:[game]},[record],opts),[]);
 assert.equal((await collectBenchmarks({games:[game]},[{...record,history:[]}],opts)).length,1);
});

import {walkForward} from './validation.mjs';
test('historical comparison excludes target and later results, requires both teams',()=>{
 const copy=structuredClone(history);
 const score={id:'target',date:'2026-12-12',home:5,away:1};
 copy[0].scores.push(score);
 const evaluate=()=>walkForward({games:[game]},[{...game,eventId:game.id,history:copy}]).NHL;
 assert.equal(evaluate().games,0);
 copy[1].scores.push(score);
 const report=evaluate();
 assert.equal(report.games,1);
 assert.equal(report.model.moneylineBrier,0.1111);
 copy[1].scores.push({...score,id:'later',date:'2026-12-13'});
 assert.deepEqual(evaluate(),report);
});
import {brief} from './brief.mjs';
test('conflicting finals and results after the source check cannot enter history',()=>{
 const copy=structuredClone(history);
 copy[0].scores[0].id=copy[1].scores[0].id;
 copy[0].scores[0].home++;
 assert.deepEqual(benchmark(game,copy,now),[]);
 copy[0].scores[0].date=new Date(+now+1).toISOString();
 assert.deepEqual(benchmark(game,copy,new Date(+now+1000)),[]);
});
test('brief distinguishes actual projections from historical context, without issuing grades',()=>{
 const benchmarks=benchmark(game,history,now);
 const g=structuredClone(game);
 const report={publicationState:'UNISSUED',totalRiskCents:0,games:[g],feedGeneratedAt:now.toISOString(),
   intelligence:[{eventId:g.id,benchmarks,facts:[]}]};
 const note=brief(report).games[0].notes[0];
 assert.match(note.text,/Venue history .*H handicap -0.67 vs -1.5 .*Total 5.67 vs 6/);
 assert.equal(note.sources.length,3);
 g.contracts[2].projection={projectedLine:-2,url:'https://betbetter.world/',observedAt:now.toISOString()};
 const notes=brief(report).games[0].notes;
 assert.match(notes[0].text,/Bet Better projection .*H handicap -2 vs -1.5/);
 assert.doesNotMatch(notes[1].text,/handicap/);
 assert.match(notes[1].text,/Venue history .*Total/);
});
