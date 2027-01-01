import test from 'node:test';
import assert from 'node:assert/strict';
import {select} from '../tools/slot-handoff.mjs';
import {blobSha} from '../tools/extract-staged-report.mjs';
import {hockey,opinions,nhlReader} from '../tools/slot-opinions.mjs';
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

test('large NHL slate rechecks fresh official data after a minute-long roster 429 and holds an actual goalie change',async()=>{
 const base=Date.now();let tick=base,pass=1,active=0,peak=0,limited=false,limitedAt=0;
 const calls=[],responses=new Map(),games=[];
 for(let i=0;i<11;i++){
  const id=String(2026020100+i),away='Away '+String.fromCharCode(65+i),home='Home '+String.fromCharCode(65+i);
  const codes=['A'+String.fromCharCode(65+i)+'A','H'+String.fromCharCode(65+i)+'A'];
  const g={eventId:id,away,home,start:new Date(base+3600000).toISOString()};
  const boxUrl='https://api-web.nhle.com/v1/gamecenter/'+id+'/boxscore';
  const box={id,startTimeUTC:g.start,gameState:'PRE',awayTeam:{abbrev:codes[0],name:{default:away}},homeTeam:{abbrev:codes[1],name:{default:home}}};
  responses.set(boxUrl,()=>pass===2&&i===10?{...box,playerByGameStats:{homeTeam:{goalies:[{starter:true,name:{default:home+' Reserve'}}]}}}:box);
  const sourceValues={preGameHomeTeamWinOverallScore:.5,preGameAwayTeamWinOverallScore:.5,roadTeamCode:codes[0],homeTeamCode:codes[1]};
  const rows=paired.map(side=>({side,sourceGameId:id,url:'https://moneypuck.com/moneypuck/predictions/'+id+'.csv',probability:.5,sourceValues,observedAt:new Date(base).toISOString()}));
  const facts=paired.map((side,j)=>{
   responses.set('https://api-web.nhle.com/v1/roster/'+codes[j]+'/current',()=>({goalies:['Starter','Reserve'].map(name=>({firstName:{default:g[side]},lastName:{default:name}}))}));
   return {kind:'STARTING_GOALIE',sourceId:'espn',details:{team:g[side],side,name:g[side]+' Starter'}};
  });
  games.push({g,rows,facts});
 }
 const mocked=async url=>{
  const time=tick;
  active++;peak=Math.max(peak,active);await new Promise(resolve=>setImmediate(resolve));active--;
  calls.push({url,time,pass});
  if(pass===2&&!limited&&url.includes('/roster/')){limited=true;limitedAt=time;return {url,status:429,ok:false,headers:new Headers({'Retry-After':'60'})};}
  return {url,status:200,ok:true,headers:new Headers(),json:async()=>responses.get(url)()};
 };
 const get=nhlReader({request:mocked,now:()=>tick,sleep:async delay=>{tick+=delay;}});
 const scan=async()=>{
  const notes={games:{}},gaps=[];
  await Promise.all(games.map(async ({g,rows,facts})=>{
   try{notes.games[g.eventId]={...await hockey(g,rows,facts,get),binding:g.eventId,checkedAt:'yes',decisions:{}};}
   catch(e){gaps.push([g.eventId,e.message]);}
  }));
  return {notes,gaps};
 };
 const first=await scan();assert.equal(Object.keys(first.notes.games).length,11);assert.equal(calls.length,33);
 pass=2;const second=await scan();const held=[];
 assert.equal(peak,1);
 const hit=calls.findIndex(x=>x.time===limitedAt);
 assert.equal(calls[hit+1].url,calls[hit].url);
 assert.ok(calls[hit+1].time>=limitedAt+60000);
 assert.ok(calls.slice(1).every((x,i)=>x.time-calls[i].time>=1250));
 assert.deepEqual(retainStable(first.notes,second.notes,second.gaps,held),[games[10].g.eventId]);
 assert.equal(Object.keys(first.notes.games).length,10);
 assert.match(held[0][1],/Goalie change requires review/);
 assert.equal(calls.filter(c=>c.pass===2&&c.url.endsWith('/boxscore')).length,11);
});
test('official NHL reader fails closed on long or repeated limits and deadline, then resumes fresh',async()=>{
 let now=Date.now(),count=0,status=429,retry='180';
 const url='https://api-web.nhle.com/v1/roster/VAN/current';
 const reader=nhlReader({now:()=>now,sleep:async ms=>{now+=ms;},request:async()=>{count++;return {url,status,ok:status===200,headers:new Headers({'Retry-After':retry}),json:async()=>({valid:true})};}});
 await assert.rejects(reader(url),/HTTP 429/);
 await assert.rejects(reader(url),/cooldown/);assert.equal(count,1);
 now+=180000;retry='1';
 await assert.rejects(reader(url),/HTTP 429/);assert.equal(count,3);
 status=200;
 await assert.rejects(reader(url,now+500),/deadline/);assert.equal(count,3);
 assert.deepEqual(await reader(url),{valid:true});assert.equal(count,4);
});
test('recheck diagnostics preserve exact fetch failures and comparison fields',()=>{
 const n={checkedAt:'now',binding:'one',fact:'starter',officialFact:'official',risk:'risk',recheck:'check',decisions:{key:{status:'LEAN'}}};
 const notes={games:{stable:n,limited:n,changed:n}},held=[];
 assert.deepEqual(retainStable(notes,{games:{stable:n,changed:{...n,officialFact:'updated',decisions:{}}}},[['limited','roster HTTP 429']],held),['limited','changed']);
 assert.deepEqual(held,[['limited','roster HTTP 429'],['changed','Changed comparison fields: officialFact, decisions']]);
});

import {priorLeanReversal} from '../tools/review-slate.mjs';
test('a prior LEAN reversal needs the same contract and exact current contrary forecast',()=>{
 // Minimal fixture of the saved Dec 27 morning and Main comparisons.
 // Personnel reads remain part of the existing compiler validation.
 const eventId='id1100013273720088',selectionKey=eventId+'|ml|home||',eventDate='2026-12-28T00:00:00.000Z';
 const identity={sourceId:'espn',publisher:'ESPN',modelFamily:'ESPN_MATCHUP_PREDICTOR',
  url:'https://www.espn.com/nba/game/_/gameId/401910202',marketDetail:'full_game_moneyline',period:'FULL_GAME',side:'home',probabilityBasis:'UNCONDITIONAL'};
 const oldQuote={book:'Pinnacle',eventId,selectionKey,marketKey:'ml',line:null,side:'home',priceDecimal:1.478,eventDate,quoteObservedAt:'2026-12-27T16:35:15.427Z'};
 const previousPoint={...identity,recordId:'previous',eligibility:'ELIGIBLE_EXACT',probability:.7,observedAt:'2026-12-27T16:35:25.371Z',
  revalidatedAt:'2026-12-27T16:36:33.282Z',comparison:{priceDecimal:1.478,direction:'SUPPORTS_PRICE'}};
 const prior={status:'LEAN',ts:'2026-12-27T09:36:48-07:00',feed:oldQuote,forecastReview:{records:[previousPoint]}};
 const quote={...oldQuote,priceDecimal:1.609,quoteObservedAt:'2026-12-27T22:20:21.255Z'};
 const record={...identity,eventId,startTime:eventDate,recordId:'current',probability:.601,observedAt:'2026-12-27T22:20:31.416Z'};
 const current={...record,eligibility:'ELIGIBLE_EXACT',revalidatedAt:'2026-12-27T22:21:50Z',comparison:{priceDecimal:1.609,direction:'OPPOSES_PRICE'}};
 const input={prior,quote,record,current,report:{ts:'2026-12-27T15:21:51-07:00',feedGeneratedAt:'2026-12-27T22:20:21.255Z'},checkedAt:'2026-12-27T22:21:50Z'};
 const finding=priorLeanReversal(input);
 assert.match(finding,/70\.00% vs 67\.66% break-even at -209/);
 assert.match(finding,/60\.10% vs 62\.15% break-even at -164/);
 assert.match(finding,/decline the current price after reconsidering a zero-stake LEAN/);
 for(const patch of [
  {prior:undefined},{prior:{...prior,status:'PASS'}},{prior:{...prior,forecastReview:{records:[]}}},
  {prior:{...prior,forecastReview:{records:[previousPoint,previousPoint]}}},
  {prior:{...prior,forecastReview:{records:[{...previousPoint,eligibility:'INELIGIBLE'}]}}},
  {prior:{...prior,forecastReview:{records:[{...previousPoint,observedAt:'2026-12-27T15:37:36Z'}]}}},
  {prior:{...prior,forecastReview:{records:[{...previousPoint,modelFamily:'OTHER'}]}}},
  {record:{...record,observedAt:'2026-12-27T22:19:00Z'}},
  {current:{...current,eligibility:'CONTEXT_ONLY'}},
  {current:{...current,revalidatedAt:'2026-12-27T22:20:00Z'}},
  {current:{...current,comparison:{...current.comparison,direction:'SUPPORTS_PRICE'}}},
  {current:{...current,comparison:{...current.comparison,priceDecimal:1.7}}},
  {quote:{...quote,selectionKey:'different'}},{quote:{...quote,quoteObservedAt:'2026-12-27T22:19:00Z'}},
  {report:{...input.report,ts:'2026-12-27T16:40:00-07:00'}}
 ])assert.equal(priorLeanReversal({...input,...patch}),undefined);
});

import {checkNhlSource} from '../tools/check-nhl-source.mjs';
test('source probe uses fixture identity without promoting an expired forecast',async()=>{
 const game={sport:'NHL',sourceGameId:'2026020637',startTime:'2026-12-30T21:00:00Z',
   observedAt:'2026-12-30T13:00:00Z',sourceValues:{roadTeamCode:'WSH',homeTeamCode:'NYI'}};
 const now=Date.parse('2026-12-30T19:00:00Z');
 const box={id:game.sourceGameId,startTimeUTC:game.startTime,gameState:'FUT',awayTeam:{abbrev:'WSH'},homeTeam:{abbrev:'NYI'}};
 const get=async(url,end)=>{assert.equal(end,now+90000);return url.endsWith('boxscore')?box:
   {goalies:[{firstName:{default:'First'},lastName:{default:'Last'}}]};};
 assert.match(await checkNhlSource(game,get,now),/not evaluated/);
 assert.equal(game.observedAt,'2026-12-30T13:00:00Z');
 box.homeTeam.abbrev='NYR';
 await assert.rejects(checkNhlSource(game,get,now),/club changed/);
 await assert.rejects(checkNhlSource(game,get,Date.parse(game.startTime)),/Upcoming/);
});

import {reviewLineCandidates} from '../tools/slot-opinions.mjs';
import {recordsForGame} from '../tools/review-slate.mjs';
import {chooseRecoveryCompile} from '../tools/finish-slot.mjs';

test('fallback reviews only original exact line captures and respects whole-line refunds',()=>{
 const at='2026-12-31T01:21:27Z',feedAt='2026-12-31T01:20:17Z',obs='2026-12-31T01:20:29Z';
 for(const scenario of [{sport:'NBA',market:'spread',side:'away',line:-3.5,basis:'UNCONDITIONAL',push:0},
  {sport:'NHL',market:'totals',side:'over',line:6,basis:'CONDITIONAL_ON_NO_PUSH',push:null}]){
  const {sport,market,side,line,basis,push}=scenario,g={eventId:'g',away:'Away',home:'Home',start:'2026-12-31T03:00:00Z'};
  const total=market==='totals',other=total?'under':'home',url='https://www.dimers.com/'+sport.toLowerCase()+'/news/test';
  const quotes=[side,other].map(s=>({eventId:g.eventId,book:'Pinnacle',marketKey:market,side:s,line,priceDecimal:2,quoteObservedAt:feedAt,
   selectionKey:['g',market,s,'',line].join('|')}));
  const r={eventId:g.eventId,sport,home:g.home,away:g.away,startTime:g.start,kind:'OUTCOME_PROBABILITY',marketDetail:'full_game_primary_'+(total?'total':'spread'),
   side,line:total?line:-line,period:'FULL_GAME',sourceId:'dimers',modelFamily:'CIPHER',marketDependence:'MARKET_INFLUENCE_DISCLOSED',
   url,recordId:'test',sourceField:'test',evidenceRef:'fixture',excerpt:'fixture',limitation:'test only',state:'PRE_GAME',
   probability:.56,observedAt:obs,probabilityBasis:basis,pushProbability:push,settlement:{includesOvertime:true,pushRule:total?'REFUND':'NO_PUSH'}};
  r.capture={sourceUrl:url,observedAt:obs,pageState:'PRE_GAME',publishedProbability:.56,evidenceRef:r.evidenceRef,probabilityField:r.sourceField,eventLabel:'Away @ Home'};
  g.lineCandidates=[{key:quotes[0].selectionKey,recordId:r.recordId}];
  const run=(rows,raw,decisions={})=>({ids:reviewLineCandidates(g,rows,quotes,{risk:'Lineup can change'},sport,raw,decisions,at,feedAt),decisions});
  const valid=run([r],[structuredClone(r)]);
  assert.deepEqual(valid.ids,['test']);
  assert.equal(valid.decisions[quotes[0].selectionKey].status,'LEAN');
  assert.equal(valid.decisions[quotes[0].selectionKey].lineForecastId,'test');
  assert.match(valid.decisions[quotes[0].selectionKey].reason,/6\.00 percentage points/);
  if(total)assert.match(valid.decisions[quotes[0].selectionKey].reason,/push refunded/);
  assert.equal(valid.decisions[quotes[1].selectionKey],undefined);
  assert.deepEqual(run([],[]).ids,[]);
  assert.deepEqual(run([r],[]).ids,[],'no original evidence');
  assert.deepEqual(run([r],[{...r,probability:.6}]).ids,[],'contradictory immutable record');
  assert.deepEqual(run([{...r,line:r.line+1}],[r]).ids,[],'wrong line');
  assert.deepEqual(run([{...r,observedAt:'2026-12-31T01:19:00Z'}],[r]).ids,[],'stale');
  assert.deepEqual(run([r],[r],{[quotes[0].selectionKey]:{status:'PASS'}}).ids,[],'native score contradiction');
  const reverse={...r,recordId:'opposite',side:other,line:total?line:-r.line};
  g.lineCandidates.push({key:quotes[1].selectionKey,recordId:reverse.recordId});
  assert.deepEqual(run([r,reverse],[r,reverse]).ids,[],'do not select competing supported directions');
  const onlyImport={gameIntelligenceInputs:{records:[]},forecastEvidence:{records:[r]}};
  assert.deepEqual(recordsForGame(onlyImport,'g'),[r]);assert.deepEqual(onlyImport.gameIntelligenceInputs.records,[]);
 }
});

test('optional line expansion cannot suppress an already supported partial',()=>{
 const ml={feed:{selectionKey:'ml'},status:'LEAN',stake:'$0',price:'-110',playTo:'NO BET'},line={...ml,feed:{selectionKey:'spread'}};
 const notes={games:{g:{decisions:{ml:{status:'LEAN'},spread:{status:'LEAN',lineForecastId:'source'}},reviewedLineIds:['source']}}};
 const compileReview=(_s,_f,n)=>{const extra=n.games.g.decisions.spread;return {accepted:extra?['ml','spread']:['ml'],report:{recs:extra?[ml,line]:[ml]}};};
 const fail=chooseRecoveryCompile({}, {},notes,{compileReview,preflight:()=>{throw Error('line-specific gate');}});
 assert.deepEqual(fail.result.accepted,['ml']);assert.match(fail.held,/line-specific gate/);
 assert.equal(fail.notes.games.g.decisions.spread,undefined);
 assert.equal(notes.games.g.decisions.spread.lineForecastId,'source','do not mutate original');
 const ok=chooseRecoveryCompile({}, {},notes,{compileReview,preflight:r=>r.report});
 assert.deepEqual(ok.result.accepted,['ml','spread']);
 const drift=chooseRecoveryCompile({}, {},notes,{compileReview:(_s,_f,n)=>n.games.g.decisions.spread?{accepted:['spread','ml'],report:{recs:[{...ml,status:'WAIT'},line]}}:compileReview(_s,_f,n),preflight:r=>r.report});
 assert.deepEqual(drift.result.accepted,['ml']);assert.match(drift.held,/preserve the baseline/);
});
test('a changed optional line recheck holds that market without discarding stable moneyline',()=>{
 const core={checkedAt:'now',binding:'one',fact:'same',officialFact:'same',risk:'same',recheck:'same'};
 const ml={status:'LEAN'},line={status:'WAIT',lineForecastId:'raw'};
 const notes={games:{g:{...core,decisions:{ml,line},reviewedLineIds:['raw']}}},held=[];
 const other={games:{g:{...core,decisions:{ml}}}};
 assert.deepEqual(retainStable(notes,other,[],held),[]);
 assert.deepEqual(notes.games.g.decisions,{ml});
 assert.deepEqual(notes.games.g.reviewedLineIds,[]);
 assert.match(held[0][1],/retained stable baseline/);
});

import {auditSelectionContinuity} from '../tools/selection-continuity.mjs';
import {auditMoneylineLineage} from '../tools/moneyline-lineage.mjs';
import {mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';

for (const hour of ['09:30','15:15']) test('Dec 31 unfinished moneyline continuity '+hour, t=>{
  const root=mkdtempSync(tmpdir()+'/ml-gap-');
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const eventId='id1100013273720154', eventDate='2027-01-01T01:00:00.000Z';
  const quote={eventId,marketKey:'ml',side:'home',selectionKey:eventId+'|ml|home||'};
  const rec={status:'LEAN',feed:{...quote,eventDate},coreAssessment:{context:{sport:'NBA'}}};
  const previous={ts:'2026-12-31T08:04:41-07:00',recs:[rec]};
  const ts='2026-12-31T'+hour+':00-07:00';
  const report={ts,feedGeneratedAt:ts,recs:[]};
  const feed={generatedAt:ts,events:[{id:eventId,date:eventDate}]};
  const blocked={state:'BLOCKED',blocker:{reason:'RESEARCH_INCOMPLETE'},quote};
  writeFileSync(root+'/run-history.json',JSON.stringify({runs:[{ts:previous.ts,path:'prior.json'}]}));
  function check(receipts,ok){
    writeFileSync(root+'/prior.json',JSON.stringify(previous));
    const sidecar={primaryAnalysis:{receipts}};
    for(const audit of [auditSelectionContinuity,auditMoneylineLineage]){
      const result=audit({root,previous,report,sidecar,feed});
      assert.equal(result.ok,ok,JSON.stringify(result));
      if(ok)assert.match(result.diagnostics[0].state,/INCOMPLETE/);
    }
    assert.deepEqual(report.recs,[]);
  }
  check([blocked],true);
  check([],false);
  check([blocked,blocked],false);
  for(const patch of [{quote:{...quote,side:'away'}},{quote:{...quote,selectionKey:'other'}},{state:'EVALUATED'},{blocker:{reason:'OTHER'}},{decision:{}}])check([{...blocked,...patch}],false);
  for(const status of ['BET','WAIT']){rec.status=status;check([blocked],false);}
});

import {unavailableMoneylineLean} from '../tools/moneyline-lineage.mjs';
test('Empty Pinnacle book requires paired coverage and exact prior zero-stake LEAN',()=>{
  const eventId='id123', date='2027-01-01T02:00:00Z', ts='2027-01-01T01:20:00Z';
  const event={id:eventId,eventId,date,status:'pending',sport:{slug:'basketball'},league:{slug:'usa-nba',name:'NBA'},bookmakers:{Pinnacle:[]}};
  const feed={source:'OddsPapi v4',generatedAt:ts,bookmakers:['Pinnacle'],events:[event]};
  const rec={status:'LEAN',stake:'$0',feed:{eventId,eventDate:date,marketKey:'ml',book:'Pinnacle',side:'away',selectionKey:eventId+'|ml|away||'}};
  const oddsSnapshot={feedBlobSha:'b'.repeat(40)};
  const report={ts,feedGeneratedAt:ts,oddsSnapshot,recs:[]};
  const rows=['home','away'].map(side=>({eventId,sport:'NBA_WNBA',marketDetail:'full_game_moneyline',selections:[side],reason:'MARKET_NOT_RETURNED'}));
  const sidecar={oddsSnapshot,provenance:oddsSnapshot,primaryAnalysis:{receipts:[]},coverageAudit:{complete:true,state:'COMPLETE',feedGeneratedAt:ts,availabilityLimitations:rows}};
  const check=()=>unavailableMoneylineLean(rec,report,sidecar,feed);
  assert.equal(check(),true);
  for(const status of ['BET','WAIT'])assert.equal(unavailableMoneylineLean({...rec,status},report,sidecar,feed),false);
  for(const [obj,key,value] of [[rec,'stake','$1'],[feed,'generatedAt',date],[event,'date',ts],[event.bookmakers,'Pinnacle',[{}]],[rows[0],'selections',['away']],[rows[1],'reason','OTHER'],[sidecar.primaryAnalysis,'receipts',[{quote:{eventId}}]]]){
    const old=obj[key];obj[key]=value;assert.equal(check(),false);obj[key]=old;
  }
});
