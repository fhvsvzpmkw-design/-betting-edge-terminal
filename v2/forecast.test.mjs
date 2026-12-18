import test from 'node:test';
import assert from 'node:assert/strict';
import {intake} from './intake.mjs';
import {researchReviews} from './intelligence.mjs';
import {evaluate} from './decisions.mjs';
import {goalies} from './goalies.mjs';
import {moneyline} from './forecast.mjs';
import feed from './fixtures/pinnacle-20261218.json' with {type:'json'};
import capture from './fixtures/intelligence-20261218.json' with {type:'json'};
const now=new Date(capture.collectedAt);
const board=intake(feed,{now:new Date(feed.generatedAt)});
const records=board.games.map(g=>({eventId:g.id,home:g.home,away:g.away,start:g.start,
 observations:capture.records.filter(r=>r.eventId===g.id),
 facts:['form','matchup','personnel','homeGoalie','awayGoalie'].map(kind=>({kind,checkedAt:now.toISOString(),url:'https://example.org',confirmed:false,finding:'Synthetic test only'}))}));
test('archived pairs reach exact moneylines only with documented facts',()=>{
 const {reviews}=researchReviews(board,records,{now});
 assert.equal(reviews.length,38);
 assert.ok(reviews.every(r=>r.selectionKey.includes('|ml|')&&r.sources.at(-1).evidenceRef&&!r.independentForecastConfirmed));
 const {counts}=evaluate(board,reviews,{now});
 assert.equal(counts.BET+counts.LEAN,0);
 assert.equal(counts.PENDING_REVIEW,82);
 assert.equal(researchReviews(board,records.map(r=>({...r,facts:r.facts.slice(0,3)})),{now}).reviews.length,24);
});
const g=board.games.find(g=>g.league==='NHL'&&moneyline(g,capture.records).length);
const rows=capture.records.filter(r=>r.eventId===g.id&&r.sourceId==='moneypuck');
test('missing, mixed and invalid source pairs rejected',()=>{
 for(const patch of [{probability:0.03},{line:1},{settlement:{}},{url:'https://example.org'},{observedAt:now.toISOString()},{side:rows[1].side}]){
   assert.deepEqual(moneyline(g,[{...rows[0],...patch},rows[1]]),[]);
 }
 assert.deepEqual(moneyline(g,rows.slice(1)),[]);
});
test('official NHL starters require matching game, teams and explicit starter flags',async()=>{
 const p={...g,eventId:g.id,missing:['homeGoalie','awayGoalie']};
 const box={id:rows[0].sourceGameId,startTimeUTC:g.start,gameState:'PRE',homeTeam:{name:{default:g.home}},awayTeam:{name:{default:g.away}},
 playerByGameStats:{homeTeam:{goalies:[{name:{default:'A'},starter:true}]},awayTeam:{goalies:[{name:{default:'B'},starter:false}]}}};
 const collect=()=>goalies(p,rows,{clock:()=>now,fetcher:async()=>({ok:true,json:async()=>box})});
 assert.deepEqual((await collect()).map(f=>f.kind),['homeGoalie']);
 box.gameState='LIVE';assert.deepEqual(await collect(),[]);
 box.gameState='PRE';box.awayTeam.name.default='Other';assert.deepEqual(await collect(),[]);
});
test('NHL personnel requires two full pregame rosters with named players and designated starters',async()=>{
 const p={...g,eventId:g.id,missing:['personnel']};
 const player=(_,i)=>({playerId:++offset,name:{default:'Player '+i}});
 let offset=0;
 const roster=()=>({forwards:Array.from({length:12},player),defense:Array.from({length:6},(_,i)=>player(null,i+12)),goalies:[{...player(null,18),starter:true},player(null,19)]});
 const box={id:rows[0].sourceGameId,startTimeUTC:g.start,gameState:'PRE',homeTeam:{name:{default:g.home}},awayTeam:{name:{default:g.away}},
 playerByGameStats:{homeTeam:roster(),awayTeam:roster()}};
 const collect=()=>goalies(p,rows,{clock:()=>now,fetcher:async()=>({ok:true,json:async()=>box})});
 assert.equal((await collect())[0].kind,'personnel');
 box.playerByGameStats.awayTeam.forwards.pop();
 assert.deepEqual(await collect(),[]);
});

import {projectionContext} from './forecast.mjs';
test('signed projection differences follow the chosen side, with no decision authority',()=>{
 const selected=board.games.find(g=>g.league==='NBA'&&projectionContext(g,capture.records).length===4);
 assert.ok(selected);
 const context=projectionContext(selected,capture.records);
 for(const market of ['spread','totals']){
   const [a,b]=selected.contracts.filter(c=>c.market===market).map(c=>context.find(r=>r.selectionKey===c.key));
   assert.ok(Math.abs(a.difference+b.difference)<1e-8);
   assert.equal(a.decisionAuthority,false);
   assert.equal(a.probability,undefined);
 }
 assert.deepEqual(projectionContext(selected,capture.records.map(r=>({...r,period:'FIRST_HALF'}))),[]);
 assert.deepEqual(projectionContext(selected,[...capture.records,...capture.records]),[]);
});
