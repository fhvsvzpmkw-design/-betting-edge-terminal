import {receiptIntake,capturedRun} from '../tools/receipt-intake.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {startSlotReport,verifySlot} from '../tools/start-slot-report.mjs';
import {contractTriage,reconcileIntake} from '../tools/report-intake.mjs';
import {runCommand} from '../tools/report-run.mjs';
import {blobSha} from '../tools/extract-staged-report.mjs';
import {parseReportDocument} from '../tools/report-document-transport.mjs';

const operatingDate='2026-12-13',generatedAt='2026-12-13T15:02:00Z',triggerSource='report-task-recovery';
const pulse={operatingDate,canonicalSlot:2,slot:'main'};
const feed={generatedAt,quoteObservationVersion:1,bookmakers:['FanDuel','DraftKings'],collectionStartedAt:'2026-12-13T15:00:00Z',
  scheduleMeta:{...pulse,triggerSource,plannedPulseTime:'07:50',plannedReportTime:'08:00',triggerScheduledAt:'2026-12-13T14:50:00Z'},
  events:[{id:'test-event',eventId:'test-event',home:'Home',away:'Away',date:'2026-12-13T23:00:00Z',
    sport:{slug:'baseball'},league:{slug:'usa-mlb',name:'MLB'},bookmakers:{FanDuel:[{
      marketKey:'ml',updatedAt:'2026-12-12T16:20:00Z',observedAt:'2026-12-13T15:01:00Z',
      odds:[{home:1.9,away:2.1,selectionKeys:{home:'test-event|ml|home||',away:'test-event|ml|away||'}}]
    }]}}]};
const sha=blobSha(Buffer.from(JSON.stringify(feed)));
const receipt={schema:1,operatingDate,slots:{2:{slot:'main',triggerSource,generatedAt,feedBlobSha:sha,workflowRunId:'123'}}};
test('intake verifies active lane, current feed, receipt source, exact bytes and clock',()=>{
  const opts={pulse,feed,receipt,sha,now:new Date(Date.parse(generatedAt)+75*60000)};
  assert.equal(verifySlot(opts).workflowRunId,'123');
  for(const change of [{now:new Date(+opts.now+1)},{now:new Date(Date.parse(generatedAt)-1)},
    {pulse:{...pulse,canonicalSlot:3}},{pulse:{...pulse,canonicalSlot:4}},{receipt:null},{sha:'0'.repeat(40)},
    {receipt:{...receipt,operatingDate:'2026-12-12'}},{receipt:{...receipt,slots:{2:{...receipt.slots[2],triggerSource:'manual'}}}}])
    assert.throws(()=>verifySlot({...opts,...change}));
});
test('real controller produces one bound unfinished draft and reopens without refreshing clocks',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'slot-replay-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  t.mock.timers.enable({apis:['Date'],now:Date.parse(generatedAt)+60000});
  const put=(file,data)=>{
    const target=path.join(root,file);
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.writeFileSync(target,JSON.stringify(data));
  };
  for(const file of ['core','BETTING_EDGE_CONTRACT.md','BETTING_EDGE_SCHEDULED_REPORT_AUTHORITY.md','BETTING_EDGE_PERSONNEL_SWEEP.md',
    'data/main-schedule.json','data/major-sport-market-coverage-v1.json','research/research-library.json','research/manifest.json'])
    fs.cpSync(file,path.join(root,file),{recursive:true});
  put('data/ledger/public-ledger.json',{bankrollCad:42,validation:{status:'PASS'}});
  put('data/live-odds.json',feed);
  put('data/oddspapi-observer.json',{status:'unavailable'});
  put('data/odds-pull-receipts/'+operatingDate+'.json',receipt);
  const git=(...args)=>execFileSync('git',args,{cwd:root,stdio:'pipe'});
  git('init','-q');git('add','.');
  git('-c','user.name=Test','-c','user.email=test@example.invalid','-c','commit.gpgSign=false','commit','-qm','fixture');
  fs.symlinkSync(path.resolve('tools'),path.join(root,'tools'),'dir');
  const opts={root,reportTime:'08:00'};
  assert.throws(()=>startSlotReport({...opts,reportTime:'15:15'}),/Wrong feed/);
  assert.throws(()=>receiptIntake("invalid",root),/Invalid run ID/);
  assert.equal(receiptIntake("124",root),null);
  const initial=receiptIntake("123",root);
  assert.ok(initial);
  assert.equal(receiptIntake("123",root),null);
  const started=startSlotReport(opts);
  assert.equal(started.checkpoint,initial);
  assert.equal(started.phase,'DRAFT');
  assert.equal(started.research.unfinished,2);
  assert.equal(started.research.evaluated,0);
  assert.equal(started.completion.publicationState,'NOT_ISSUED');
  const file=path.join(root,started.checkpoint),bytes=fs.readFileSync(file);
  const state=parseReportDocument(bytes,'REPORT_CHECKPOINT');
  assert.equal(state.report.bankroll,42);
  assert.equal(state.report.recs.length,0);
  assert.equal(state.sidecar.coverageAudit.totals.primaryUnavailable,4);
  assert.equal(state.sidecar.primaryAnalysis.receipts[0].quote.quoteObservedAt,'2026-12-13T15:01:00Z');
  assert.equal(state.report.oddsSnapshot.feedBlobSha,sha);
  assert.equal(runCommand({root,command:'next',checkpoint:started.checkpoint}).workPlan.events.length,1);
  // The same receipt can gain research after the first empty checkpoint.
  const capture={schema:1,collectedAt:generatedAt,feedGeneratedAt:generatedAt,records:[{
    eventId:'test-event',sport:'MLB',home:'Home',away:'Away',startTime:feed.events[0].date,
    observedAt:generatedAt,sourceId:'fixture',recordId:'test-capture'}]};
  assert.equal(capturedRun(root),null);
  put('data/game-intelligence/current.json',{...capture,feedGeneratedAt:'2026-12-12T15:02:00Z'});
  assert.equal(capturedRun(root),null);
  put('data/game-intelligence/current.json',capture);
  assert.equal(capturedRun(root),'123');
  put('run-history.json',{runs:[{date:operatingDate,slot:'main'}]});
  assert.equal(receiptIntake('123',root),null);
  put('run-history.json',{runs:[]});
  const recovered=receiptIntake('123',root);
  assert.equal(recovered,initial.slice(0,-5)+'-capture.json');
  const second=parseReportDocument(fs.readFileSync(path.join(root,recovered)),'REPORT_CHECKPOINT');
  assert.equal(second.sidecar.gameIntelligenceInputs.records.length,1);
  assert.equal(second.report.recs.length,0);
  assert.equal(receiptIntake('123',root),null);
  assert.equal(startSlotReport(opts).checkpoint,recovered);
  t.mock.timers.tick(80*60000);
  assert.equal(capturedRun(root),null);
  assert.equal(receiptIntake("123",root),null);
  assert.equal(startSlotReport(opts).resumed,true);
  assert.deepEqual(fs.readFileSync(file),bytes);
  const triage=runCommand({command:'triage',root,checkpoint:started.checkpoint});
  assert.equal(triage.decisionAuthority,false);
  assert.equal(triage.contracts,2);
  assert.deepEqual(triage.events[0].rows.map(r=>r.options[0].odds).sort(),['+110','-111']);
  assert.deepEqual(fs.readFileSync(file),bytes);
  const retime={command:'retime-intake',root,checkpoint:started.checkpoint,expectedRevision:1,at:'2026-12-13T16:00:00-07:00'};
  assert.throws(()=>runCommand(retime),/future time/);
  const reviewed=structuredClone(state);
  reviewed.events.push({command:'checkpoint',eventId:'test-event'});
  assert.throws(()=>reconcileIntake({state:reviewed}),/untouched decisions/);
  const decided=structuredClone(state);
  decided.sidecar.primaryAnalysis.receipts[0].state='EVALUATED';
  assert.throws(()=>reconcileIntake({state:decided}),/untouched decisions/);
  t.mock.timers.setTime(Date.parse(retime.at));
  assert.throws(()=>runCommand({...retime,expectedRevision:2}),/Revision conflict/);
  assert.deepEqual(fs.readFileSync(file),bytes);
  const result=runCommand(retime);
  assert.equal(result.research.available,0);
  assert.deepEqual(result.lastEvent.removed,{startedEvents:['test-event'],selections:2});
  const saved=parseReportDocument(fs.readFileSync(file),'REPORT_CHECKPOINT');
  assert.deepEqual(saved.report.oddsSnapshot,state.report.oddsSnapshot);
  assert.deepEqual(saved.sidecar.gameIntelligenceInputs,state.sidecar.gameIntelligenceInputs);
  assert.equal(saved.sidecar.coverageAudit.totals.primaryUnavailable,0);
  assert.equal(saved.sidecar.reportReference.ts,retime.at);
  assert(!fs.existsSync(path.join(root,'data/history')));
  fs.appendFileSync(path.join(root,'data/live-odds.json'),' ');
  assert.throws(()=>startSlotReport(opts),/Uncommitted input/);
});

test('triage separates alternate lines, removes started games and never infers a decision',()=>{
  const selectionId='NFL|e|full_game_primary_spread|away';
  const quote={book:'FanDuel',line:-3,side:'away',priceDecimal:2,eventId:'e',selectionKey:'e|spread|away||-3'};
  const event={pending:1,eventId:'e',eventDate:'2026-12-13T23:00:00Z',selections:[
    {selectionId,marketDetail:'full_game_primary_spread',side:'away',quote,route:'GAME_FORECAST_RESEARCH',
      exactOptions:[{quote},{quote:{...quote,book:'DraftKings',line:-3.5,selectionKey:'e|spread|away||-3.5'}}]}],
    forecastReviews:[{recordId:'a',sourceId:'source',selectionIds:[selectionId],marketDetail:'full_game_primary_spread',side:'away',line:-3}]};
  const plan={events:[event]},before=structuredClone(plan);
  const out=contractTriage(plan,Date.parse(event.eventDate)-1);
  assert.deepEqual(out.events[0].rows[0].options.map(row=>row.pending),[['source'],[]]);
  assert.equal(out.contractsWithPendingCaptures,1);
  assert.equal(out.events[0].rows[0].status,undefined);
  assert.deepEqual(plan,before);
  assert.deepEqual(contractTriage(plan,Date.parse(event.eventDate)).started,['e']);
  quote.eventId='wrong';
  assert.throws(()=>contractTriage(plan,Date.parse(event.eventDate)-1),/identity/);
});
