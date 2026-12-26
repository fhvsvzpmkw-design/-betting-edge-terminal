import test from 'node:test';
import assert from 'node:assert/strict';
import {select} from '../tools/slot-handoff.mjs';
import {blobSha} from '../tools/extract-staged-report.mjs';
import {hockey,opinions} from '../tools/slot-opinions.mjs';
import {injurySection} from '../tools/slot-basketball.mjs';
import {finish,retainStable} from '../tools/finish-slot.mjs';
import {plannedMainPulse} from '../tools/main-schedule.mjs';

const paired=['away','home'];
const date='2026-12-21';
for(const [i,reportTime] of ['06:00','08:00','09:30','15:15','18:15'].entries()){
 test('recovery binds only one real receipt for '+reportTime,()=>{
  const start=date+'T'+reportTime+':00-07:00',at=Date.parse(start);
  const slot=plannedMainPulse({now:new Date(at),reportTime});
  const generatedAt=new Date(at+6*60000).toISOString();
  const bytes=Buffer.from(JSON.stringify({generatedAt,scheduleMeta:{triggerSource:'report-task-recovery',triggerScheduledAt:slot.scheduledAt,operatingDate:date,
   canonicalSlot:i+1,slot:slot.slot,plannedReportTime:reportTime,plannedPulseTime:slot.pulseTime||new Date(at-600000-7*3600000).toISOString().slice(11,16)}}));
  const row={feedBlobSha:blobSha(bytes),generatedAt,workflowRunId:'7788',slot:slot.slot};
  const check=(patch={},runs=[],now=at+8*60000,owner='7788',scheduled=start)=>select(bytes,{runs},{schema:1,operatingDate:date,slots:{[i+1]:{...row,...patch}}},now,owner,scheduled);
  assert.equal(check()?.run,'7788');
  assert.equal(check()?.date,date);
  assert.equal(check({feedBlobSha:'a'.repeat(40)}),undefined);
  assert.equal(check({},[{date,slot:slot.slot}]),undefined);
  assert.equal(check({},[],at+5*60000),undefined);
  assert.equal(check({},[],at+82*60000),undefined);
  assert.equal(check({},[],undefined,'7789'),undefined);
  assert.equal(check({},[],undefined,undefined,new Date(at+60000).toISOString()),undefined);
 });
}
test('NHL checks official identity, projected pair, status changes and alternatives',async()=>{
 const g={away:'Away',home:'Home',start:'2026-12-22T00:00Z'};
 const id='2026020123',box={id,gameState:'FUT',startTimeUTC:g.start,awayTeam:{name:{default:g.away},abbrev:'AAA'},homeTeam:{name:{default:g.home},abbrev:'BBB'}};
 const rows=paired.map(side=>({side,sourceGameId:id,url:'https://moneypuck.com/moneypuck/predictions/'+id+'.csv',probability:0.5,sourceValues:{preGameHomeTeamWinOverallScore:0.5,preGameAwayTeamWinOverallScore:0.5,homeTeamCode:'BBB',roadTeamCode:'AAA'}}));
 const facts=paired.map(side=>({kind:'STARTING_GOALIE',sourceId:'espn',details:{team:g[side],side,name:g[side]+' Starter'}}));
 const get=async url=>url.endsWith('/boxscore')?box:{goalies:['Starter','Alternate'].map(name=>({firstName:{default:url.includes('/AAA/')?'Away':'Home'},lastName:{default:name}}))};
 const check=()=>hockey(g,rows,facts,get);
 assert.match((await check()).risk,/Away Alternate/);
 box.gameState='LIVE';await assert.rejects(check,/game mismatch/);
 box.gameState='PRE';box.playerByGameStats={homeTeam:{goalies:[{starter:true,name:{default:'Home Alternate'}}]}};
 await assert.rejects(check,/Goalie change/);
 delete box.playerByGameStats;facts.pop();await assert.rejects(check,/Missing goalie/);
});
test('NBA bulletin requires both teams, game day, matchup and time',()=>{
 const g={away:'Cleveland Cavaliers',home:'Chicago Bulls',start:'2026-12-22T00:30Z'};
 const body='12/21/2026    07:30 (ET)    CLE@CHI   Cleveland Cavaliers   Player, Example    Out    Injury\n Chicago Bulls  NOT YET SUBMITTED';
 assert.match(injurySection(g,body),/Example Out/);
 for(const change of ['CLE@CHI','12/21/2026','07:30','Chicago Bulls'])assert.throws(()=>injurySection(g,body.replace(change,'')));
});
test('an unsupported game never creates an opinion, stake or default pass',async()=>{
 const {notes}=await opinions({report:{ts:'2026-12-21T06:00:00-07:00'},sidecar:{gameIntelligenceInputs:{records:[],facts:[]},
  provenance:{feedBlobSha:'example'},primaryAnalysis:{receipts:[{state:'BLOCKED',quote:{eventId:'game',priceDecimal:2,selectionKey:'key'}}]}}},{events:[{id:'game'}]});
 assert.equal(notes.games.game.checkedAt,null);
 assert.equal(notes.games.game.decisions.key.status,null);
 assert.equal(typeof finish,'function');
});

import {adverseProjection} from '../tools/slot-opinions.mjs';
import fs from 'node:fs';
import vm from 'node:vm';
test('grouped NBA times carry only within the game date and time group',()=>{
 const g={away:'Cleveland Cavaliers',home:'Chicago Bulls',start:'2026-12-22T00:30Z'};
 const group='Injury Report 10:15 AM\n12/21/2026  07:30 (ET)   NYK@BKN   New York Knicks\n Brooklyn Nets\n';
 const row='                        CLE@CHI   Cleveland Cavaliers   Player, Example    Out    Injury\n Chicago Bulls  NOT YET SUBMITTED';
 assert.match(injurySection(g,group+row),/Example Out/);
 for(const change of ['12/22/2026  ','08:00 (ET)  ','08:00 (ET)  MIA@ORL\n','12/21/2026  '])
  assert.throws(()=>injurySection(g,group+change+row));
});
test('adverse score context uses the home line convention and cannot grade pushes or missing projections',()=>{
 const spread={projection:{homeSpread:-3},sourceValues:{home_margin:'3'},sourceField:'home_margin'};
 const total={projection:{total:6},sourceValues:{total:'6'},sourceField:'total'};
 const gap=(side,line,r=spread)=>adverseProjection({side,line,marketKey:r===total?'totals':'spread'},r);
 assert.equal(gap('home',-4),1);assert.equal(gap('away',-4),undefined);
 assert.equal(gap('away',1.5),4.5);assert.equal(gap('home',-3),undefined);
 assert.equal(gap('over',6.5,total),0.5);assert.equal(gap('under',5.5,total),0.5);
 assert.equal(gap('over',null,total),undefined);assert.equal(gap('under',6,total),undefined);
 spread.sourceValues.home_margin='-3';assert.equal(gap('home',-4),undefined);
});
test('readout separates pending and blocked without rewriting an issued report',()=>{
 const source=fs.readFileSync('assets/runner-core-runtime.js','utf8');
 const read=vm.runInNewContext(source.slice(source.indexOf('function coverageSummaryState('),source.indexOf('function coverageReasonText('))+';coverageReadout',{txt:String});
 const sourceInfo={feedBlobSha:'a'.repeat(40),feedGeneratedAt:'2026-12-21T16:35:19Z'};
 const run={feedGeneratedAt:sourceInfo.feedGeneratedAt,instrumentTelemetry:{source:sourceInfo},
 summary:'Primary selections: 96 available; 8 evaluated; 88 evidence-blocked; 0 unavailable.',
 coverageSummary:{source:sourceInfo,schema:1,scope:'RETAINED_SAME_DAY_PREGAME_EVENTS',games:16,
 selections:{required:96,available:96,evaluated:8,blocked:88,unavailable:0},decisions:{bet:0,lean:8,pass:0,wait:0},
 unavailableReasons:[],discoveryOmissions:[],blockers:Array(88).fill({reason:'RESEARCH_INCOMPLETE'})}};
 assert.match(read(run),/88 pending review; 0 evidence-blocked/);
 run.coverageSummary.blockers[0]={reason:'CONFLICTING_EVIDENCE'};
 assert.match(read(run),/87 pending review; 1 evidence-blocked/);
 run.coverageSummary.blockers.pop();assert.equal(read(run),run.summary);
});

test('a failed recheck isolates the changed game before checkpointing',()=>{
 const n={checkedAt:'now',binding:'one',fact:'starter',decisions:{key:{status:'LEAN'}}};
 const notes={games:{stable:n,missing:n,changed:n}};
 const repeated={games:{stable:{...n,checkedAt:'later'},changed:{...n,fact:'reserve'}}};
 assert.deepEqual(retainStable(notes,repeated),['missing','changed']);
 assert.deepEqual(Object.keys(notes.games),['stable']);
});

test('NBA bulletin accepts an explicit Available-only team without inferring a cleared lineup',()=>{
 const g={away:'Miami Heat',home:'Boston Celtics',start:'2026-12-25T19:30Z'};
 // Minimal layout fixture for the published 25 Dec 2026, 11:30 AM ET bulletin.
 const first='12/25/2026  02:30 (ET)  MIA@BOS  Miami Heat     Wiggins, Andrew    Available    Injury';
 const second='\n Boston Celtics    Williams, Amari    Out    Injury';
 const result=injurySection(g,first+second);
 assert.match(result,/Miami Heat — Wiggins, Andrew Available \(listed status only; not full lineup clearance\)/);
 assert.match(result,/Boston Celtics — Williams, Amari Out/);
 assert.match(injurySection(g,first.replace('Available','Questionable')+second),/Andrew Questionable/);
 assert.match(injurySection(g,first.replace('Wiggins, Andrew    Available    Injury','NOT YET SUBMITTED')+second),/Miami Heat has not submitted/);
 assert.throws(()=>injurySection(g,first.replace('Available','Unclear')+second),/No reliable status text/);
 assert.throws(()=>injurySection(g,first.replace('Wiggins, Andrew    Available    Injury','')+second),/No reliable status text/);
 assert.throws(()=>injurySection(g,first+' NOT YET SUBMITTED'+second),/No reliable status text/);
 assert.throws(()=>injurySection(g,first+second.replace('Williams, Amari    Out    Injury','')),/No reliable status text/);
});
