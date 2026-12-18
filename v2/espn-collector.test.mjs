import test from 'node:test';
import assert from 'node:assert/strict';
import {espnCollector} from './espn-collector.mjs';
const start='2026-12-19T00:00:00Z',p={league:'NBA',home:'Home',away:'Away',start,missing:['matchup','form','personnel','homeGoalie']};
const teams=['home','away'].map((homeAway,i)=>({homeAway,team:{displayName:i?'Away':'Home'},records:[{summary:'10-5'}]}));
test('collector reuses source requests and never invents goalie confirmation',async()=>{
 let calls=0;const collect=espnCollector({clock:()=>new Date('2026-12-18T19:00:00Z'),fetcher:async url=>{calls++;return {ok:true,json:async()=>url.includes('scoreboard')?{events:[{id:'1',date:start,competitions:[{status:{type:{state:'pre'}},competitors:teams}]}]}:{lastFiveGames:teams.map(t=>({team:t.team,events:[{gameResult:'W',score:'100-90'}]})),injuries:teams.map(t=>({team:t.team,injuries:[]}))}};}});
 const facts=await collect(p);assert.equal(facts.length,3);assert.ok(facts.every(f=>!f.confirmed));await collect(p);assert.equal(calls,2);assert.deepEqual(await collect({...p,home:'Wrong'}),[]);
});
test('NBA requires five distinct named starters on each pregame team',async()=>{
 const players=teams.map(t=>({team:t.team,statistics:[{athletes:Array.from({length:5},(_,i)=>({starter:true,athlete:{displayName:t.team.displayName+i}}))}]}));
 const summary={boxscore:{players},header:{competitions:[{status:{type:{state:'pre'}}}]}};
 const collect=espnCollector({clock:()=>new Date('2026-12-18T19:00:00Z'),fetcher:async url=>({ok:true,json:async()=>url.includes('scoreboard')?{events:[{id:'1',date:start,competitions:[{status:{type:{state:'pre'}},competitors:teams}]}]}:summary})});
 assert.ok((await collect(p)).find(f=>f.kind==='personnel')?.confirmed);
 players[1].statistics[0].athletes.pop();
 assert.ok(!(await collect(p)).some(f=>f.kind==='personnel'&&f.confirmed));
});
