import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {startSlotReport,verifySlot} from '../tools/start-slot-report.mjs';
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
  const started=startSlotReport(opts);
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
  t.mock.timers.tick(80*60000);
  assert.equal(startSlotReport(opts).resumed,true);
  assert.deepEqual(fs.readFileSync(file),bytes);
  assert(!fs.existsSync(path.join(root,'data/history')));
  fs.appendFileSync(path.join(root,'data/live-odds.json'),' ');
  assert.throws(()=>startSlotReport(opts),/Uncommitted input/);
});
