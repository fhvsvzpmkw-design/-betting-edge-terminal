import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {runPipeline,CANDIDATE_GATES} from '../tools/report-pipeline.mjs';
import {extractStagedReport,validateStagedBundle,blobSha} from '../tools/extract-staged-report.mjs';
import {runCommand} from '../tools/report-run.mjs';
import {parseReportDocument,serializeReportDocument} from '../tools/report-document-transport.mjs';
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'pipeline-test-'));
const write=(p,v)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,JSON.stringify(v,null,2)+'\n');};
try{
  fs.mkdirSync(path.join(temp,'data'),{recursive:true});fs.copyFileSync('data/main-schedule.json',path.join(temp,'data/main-schedule.json'));
  const report={ts:'2026-09-27T15:15:00-07:00',slot:'evening',label:'EVENING',feedGeneratedAt:'2026-09-27T22:05:00Z',recs:[],counts:{bet:0,lean:0,wait:0,pass:0},risk:0,bankroll:100};
  const sidecar={schema:3,provenance:{canonicalSlot:4,feedBlobSha:'a'.repeat(40)},reportReference:{ts:report.ts,slot:report.slot,feedGeneratedAt:report.feedGeneratedAt}};
  const r=path.join(temp,'report.json'),s=path.join(temp,'sidecar.json');write(r,report);write(s,sidecar);
  let calls=[];
  const execute=(_,args)=>{calls.push(args);return {status:0};};
  assert.equal(runPipeline({root:temp,report:r,sidecar:s,execute}).receipts.length,CANDIDATE_GATES.length);
  assert.deepEqual(calls.map(args=>[path.basename(args[0]),args[1]]),CANDIDATE_GATES);
  calls=[];
  assert.throws(()=>runPipeline({root:temp,report:r,sidecar:s,execute:(_,args)=>{calls.push(args);return {status:1,stderr:'synthetic gate failure'};}}),/synthetic gate failure/);
  assert.equal(calls.length,1,'fail before subsequent gates or publishing');
  calls=[];
  const diagnosis=runPipeline({root:temp,report:r,sidecar:s,mode:'diagnose',execute:(_,args)=>{
    calls.push(args);return {status:1,stderr:'independent missing input'};
  }});
  assert.equal(diagnosis.state,'FAIL');assert.equal(diagnosis.receipts.length,CANDIDATE_GATES.length);
  assert.equal(calls.length,CANDIDATE_GATES.length,'diagnose reveals all failures without issuing a report');
  assert.ok(diagnosis.receipts.every(x=>x.detail==='independent missing input'));
  assert.throws(()=>runPipeline({root:temp,report:r,sidecar:s,mode:'diagnose',execute:()=>{fs.appendFileSync(r,' ');return {status:1};}}),/mutated candidate/);write(r,report);
  for(const mode of ['validate','readback']){
    calls=[];
    assert.throws(()=>runPipeline({root:temp,report:r,sidecar:s,mode,execute:(_,args)=>{
      calls.push(path.basename(args[0]));
      return path.basename(args[0])==='major-sport-market-coverage-gate.mjs'
        ? {status:1,stderr:'incomplete primary coverage'} : {status:0};
    }}),/incomplete primary coverage/,`${mode} must enforce the coverage gate`);
    assert.equal(calls.at(-1),'major-sport-market-coverage-gate.mjs');
    assert.ok(!calls.includes('report-publication.mjs'),'failed coverage cannot reach publication');
  }
  assert.throws(()=>runPipeline({root:temp,report:r,sidecar:s,execute:()=>{fs.appendFileSync(r,' ');return {status:0};}}),/mutated candidate/);write(r,report);
  const checkpoint='data/report-production/checkpoints/test-run.json';
  const base={root:temp,checkpoint};
  let out=runCommand({...base,command:'start',report:r,sidecar:s});assert.equal(out.revision,1);
  assert.throws(()=>runCommand({...base,command:'start',report:r,sidecar:s}),/already exists/);
  assert.throws(()=>runCommand({...base,command:'checkpoint',report:r,sidecar:s,expectedRevision:0}),/Revision conflict/);
  write(r,{...report,ts:'2026-09-27T15:16:00-07:00'});
  assert.throws(()=>runCommand({...base,command:'checkpoint',report:r,sidecar:s,expectedRevision:1}),/identity/);write(r,report);
  assert.throws(()=>runCommand({...base,command:'freeze',expectedRevision:1}),/Prepare/);
  const timeCheckpoint='data/report-production/checkpoints/retime-test.json';
  runCommand({root:temp,checkpoint:timeCheckpoint,command:'start',report:r,sidecar:s});
  const advanced=runCommand({root:temp,checkpoint:timeCheckpoint,command:'retime',expectedRevision:1,at:'2026-09-27T15:18:00-07:00'});
  assert.equal(advanced.run.ts,'2026-09-27T15:18:00-07:00');assert.equal(advanced.phase,'DRAFT');
  const saved=parseReportDocument(fs.readFileSync(path.join(temp,timeCheckpoint)),'REPORT_CHECKPOINT');
  assert.equal(saved.report.feedGeneratedAt,report.feedGeneratedAt,'retime cannot restamp source feed');
  assert.deepEqual(saved.report.recs,report.recs);
  assert.throws(()=>runCommand({root:temp,checkpoint:timeCheckpoint,command:'retime',expectedRevision:2,at:report.ts}),/advance/);

  // A prepared checkpoint fixture isolates the state machine from analytical fixtures.
  const state=parseReportDocument(fs.readFileSync(path.join(temp,checkpoint)),'REPORT_CHECKPOINT');state.phase='PREPARED';
  fs.writeFileSync(path.join(temp,checkpoint),serializeReportDocument(state,'REPORT_CHECKPOINT'));
  const passing=()=>({state:'PASS',receipts:[{gate:'test',state:'PASS'}]});
  assert.throws(()=>runCommand({...base,command:'freeze',expectedRevision:1,pipeline:()=>{throw new Error('not qualified');}}),/not qualified/);
  assert.equal(runCommand({...base,command:'status'}).phase,'PREPARED');
  out=runCommand({...base,command:'freeze',expectedRevision:1,pipeline:passing});assert.equal(out.phase,'FROZEN');
  assert.throws(()=>runCommand({...base,command:'checkpoint',report:r,sidecar:s,expectedRevision:2}),/Frozen runs cannot/);
  out=runCommand({...base,command:'stage',expectedRevision:2,pipeline:passing});assert.equal(out.phase,'STAGED');
  const stage=path.join(temp,'data/history/staging/report-bundle.json');const frozen=fs.readFileSync(stage);
  assert.equal(blobSha(frozen),out.frozen.blobSha);
  runCommand({...base,command:'stage',expectedRevision:3,pipeline:passing});assert.deepEqual(fs.readFileSync(stage),frozen,'retry uses identical bytes');
  const tampered=parseReportDocument(fs.readFileSync(path.join(temp,checkpoint)),'REPORT_CHECKPOINT');tampered.report.bankroll=200;
  fs.writeFileSync(path.join(temp,checkpoint),serializeReportDocument(tampered,'REPORT_CHECKPOINT'));
  assert.throws(()=>runCommand({...base,command:'stage',expectedRevision:4,pipeline:passing}),/Frozen candidate bytes changed/);
  assert.throws(()=>runCommand({...base,checkpoint:'data/history/runs/evil.json',command:'start',report:r,sidecar:s}),/Checkpoint must/);
  const utcCheckpoint='data/report-production/checkpoints/utc-time.json';
  const utcReport={...report,ts:'2026-09-27T22:15:00Z'},utcSidecar={...sidecar,reportReference:{...sidecar.reportReference,ts:'2026-09-27T22:15:00Z'}};
  write(r,utcReport);write(s,utcSidecar);
  runCommand({root:temp,checkpoint:utcCheckpoint,command:'start',report:r,sidecar:s});
  assert.equal(runCommand({root:temp,checkpoint:utcCheckpoint,command:'retime',expectedRevision:1,at:'2026-09-27T22:18:00Z'}).phase,'DRAFT');
  const bundle=parseReportDocument(frozen,'STAGED_REPORT');validateStagedBundle(bundle,{root:temp});
  assert.throws(()=>validateStagedBundle({...bundle,candidateId:'wrong'},{root:temp}),/candidateId/);
  const git=args=>execFileSync('git',args,{cwd:temp,encoding:'utf8'}).trim();
  git(['init','-q']);git(['config','user.name','Test']);git(['config','user.email','test@example.invalid']);git(['add','.']);git(['commit','-qm','candidate A']);const first=git(['rev-parse','HEAD']);
  const newer=structuredClone(bundle);newer.report.bankroll=300;write(stage,newer);git(['add','.']);git(['commit','-qm','candidate B']);
  const extracted=extractStagedReport({root:temp,commit:first,outputDir:path.join(temp,'extract')});
  assert.equal(extracted.blobSha,blobSha(frozen));assert.equal(JSON.parse(fs.readFileSync(path.join(temp,'extract/report.json'))).bankroll,100,'queued A must not publish latest B');
  const workflow=fs.readFileSync('.github/workflows/report-history-staged.yml','utf8');
  assert.match(workflow,/TRIGGER_COMMIT: \$\{\{ github.sha \}\}/);
  assert.match(workflow,/CANDIDATE_COMMIT: \$\{\{ steps.candidate.outputs.candidate_commit \}\}/);
  assert.equal((workflow.match(/report-pipeline.mjs validate/g)||[]).length,2,'same checks initially and after rebase');
  assert.match(workflow,/report-pipeline.mjs readback/);
  const legacy=fs.readFileSync('.github/workflows/report-history.yml','utf8');
  assert.doesNotMatch(legacy,/report-publication.mjs publish|contents: write|git push/,'retired workflow cannot write History');
  console.log('PIPELINE: gate order/failures, revision conflicts, immutable freeze/retry, path isolation, exact-trigger extraction and one-writer wiring PASS');
}finally{fs.rmSync(temp,{recursive:true,force:true});}

// Forward reports retain source evidence once, rather than duplicating derived research plans.
const {compactEvidenceAudit}=await import('../tools/report-evidence-repair.mjs');
const full={version:'test',reportTs:'2026-09-27T15:15:00-07:00',forecastCoverage:{totals:{captured:2},selections:[{largeDerived:'x'.repeat(10000)}]},candidateAssessment:{counts:{available:2},selections:[{selectionId:'exact'}]},eventResearchPlan:{counts:{events:1},events:[{largeDerived:'x'.repeat(10000)}]},blockedReview:{stillBlockedCount:2},cardReview:{issueCounts:{}},warnings:[]};
const frozen=JSON.stringify(full),compact=compactEvidenceAudit(full);
assert.equal(JSON.stringify(full),frozen);
assert.deepEqual(compact.candidateAssessment,{available:2});assert.equal(compact.blockedReview.stillBlockedCount,2);
assert.ok(JSON.stringify(compact).length<JSON.stringify(full).length/10);


// The actual workflow commit loop is exercised against a local bare remote.
// Only expensive validation subprocesses are stubbed; Git ancestry, commits,
// restore, fast-forward pushes and the atomic report/sidecar/index are real.
const {classifyPublicationRace}=await import('../tools/report-publication-race.mjs');
const race=fs.mkdtempSync(path.join(os.tmpdir(),'report-publish-race-'));
try{
  const workflow=fs.readFileSync('.github/workflows/report-history-staged.yml','utf8');
  const commitStep=workflow.split('      - name: Commit payload, sidecar and index together\n')[1].split('      - name: Remote read-back gate\n')[0];
  const script=commitStep.split('        run: |\n')[1].split('\n').map(line=>line.replace(/^          /,'')).join('\n');
  const remote=path.join(race,'remote.git'),seed=path.join(race,'seed'),pub=path.join(race,'publisher'),other=path.join(race,'other');
  const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  git(race,'init','--bare','-q',remote);git(race,'init','-q','-b','main',seed);
  const setup=dir=>{git(dir,'config','user.name','Test');git(dir,'config','user.email','test@example.invalid')};
  setup(seed);
  const reportPath='data/history/runs/2026-12-29/evening-152321.json',sidecarPath='data/history/research-fit/2026-12-29/evening-152321.json';
  const log=path.join(race,'validation.log');
  const payload='exact frozen report\n',sidecar='exact frozen sidecar\n';
  const writeText=(root,file,bytes)=>{const target=path.join(root,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes)};
  writeText(seed,'run-history.json','prior index\n');
  writeText(seed,'tools/report-publication-race.mjs',fs.readFileSync('tools/report-publication-race.mjs'));
  writeText(seed,'tools/report-pipeline.mjs',`import fs from 'node:fs';fs.appendFileSync(process.env.LOG,process.argv[2]+'\\n');`);
  writeText(seed,'tools/report-publication.mjs',`import fs from 'node:fs';import path from 'node:path';fs.appendFileSync(process.env.LOG,'publish\\n');
    for(const [file,bytes] of [[process.env.REPORT_PATH,${JSON.stringify(payload)}],[process.env.SIDECAR_PATH,${JSON.stringify(sidecar)}]]){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,bytes);}
    fs.appendFileSync('run-history.json','new exact issue\\n');`);
  writeText(seed,'tools/vigscope-meter-telemetry-gate.mjs',`import fs from 'node:fs';fs.appendFileSync(process.env.LOG,'meter\\n');`);
  git(seed,'add','.');git(seed,'commit','-qm','validated base');const base=git(seed,'rev-parse','HEAD');
  git(seed,'remote','add','origin',remote);git(seed,'push','-q','-u','origin','main');
  git(remote,'symbolic-ref','HEAD','refs/heads/main');
  git(race,'clone','-q',remote,pub);git(race,'clone','-q',remote,other);setup(pub);setup(other);
  const stage=()=>{writeText(pub,reportPath,payload);writeText(pub,sidecarPath,sidecar);fs.appendFileSync(path.join(pub,'run-history.json'),'new exact issue\n');};
  const run=()=>execFileSync('bash',['-c',script],{cwd:pub,env:{...process.env,REPORT_PATH:reportPath,SIDECAR_PATH:sidecarPath,REPORT_TS:'2026-12-29T15:23:21-07:00',LOG:log},encoding:'utf8',stdio:['ignore','pipe','pipe']});
  const advance=(file,bytes)=>{writeText(other,file,bytes);git(other,'add',file);git(other,'commit','-qm','concurrent output');git(other,'push','-q','origin','main');return git(other,'rev-parse','HEAD');};
  stage();
  const moved=advance('data/history/graham-pinnacle-value.json','independent Graham output\n');
  advance('data/v2/research.json','independent V2 output\n');
  git(pub,'fetch','-q','origin','main');
  assert.equal(classifyPublicationRace({root:pub,base,head:moved}).safe,true);
  writeText(other,'data/characters/guy-laflame/current-edition.json','third independent Guy output\n');
  git(other,'add','.');git(other,'commit','-qm','competing writer during push');
  const marker=path.join(race,'race-once'),hook=path.join(pub,'.git/hooks/pre-push');
  fs.writeFileSync(hook,`#!/bin/sh
if [ ! -e "${marker}" ]; then
  touch "${marker}"
  unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_PREFIX
  git -C "${other}" push -q origin main || exit 1
fi
`);fs.chmodSync(hook,0o755);
  run();
  assert.equal(fs.readFileSync(log,'utf8'),'readback\nreadback\n','rejected push must retry against the original validated base without repeating history');
  assert.ok(fs.existsSync(marker),'competing push really occurred');
  const published=git(pub,'rev-parse','HEAD');
  assert.equal(git(remote,'rev-parse','refs/heads/main'),published);
  assert.equal(git(remote,'show','main:'+reportPath),'exact frozen report');
  assert.equal(git(remote,'show','main:'+sidecarPath),'exact frozen sidecar');
  assert.equal(git(remote,'show','main:data/v2/research.json'),'independent V2 output');
  assert.equal(git(remote,'show','main:data/history/graham-pinnacle-value.json'),'independent Graham output');
  assert.equal(git(remote,'show','main:data/characters/guy-laflame/current-edition.json'),'third independent Guy output');
  assert.equal(git(remote,'show','main:run-history.json'),'prior index\nnew exact issue');

  // Rewind only the disposable fixture to exercise a changed validated input.
  git(pub,'reset','--hard',base);git(pub,'push','-q','--force','origin','HEAD:main');
  git(other,'reset','--hard',base);fs.writeFileSync(log,'');
  stage();
  const newHead=advance('run-history.json','new concurrent history\n');
  git(pub,'fetch','-q','origin','main');
  assert.equal(classifyPublicationRace({root:pub,base,head:newHead}).safe,false);
  run();
  assert.equal(fs.readFileSync(log,'utf8'),'history\nnormalize\nvalidate\npublish\nmeter\n','changed history must repeat every gate and bundle build');
  assert.equal(git(remote,'show','main:run-history.json'),'new concurrent history\nnew exact issue');
  assert.equal(git(remote,'show','main:'+sidecarPath),'exact frozen sidecar');

  // Any unknown input, receipt, source capture, code or mode change fails closed.
  git(other,'fetch','-q','origin','main');git(other,'reset','--hard','origin/main');const checked=git(other,'rev-parse','HEAD');
  for(const file of ['data/odds-pull-receipts/2026-12-29.json','data/game-intelligence/current.json','tools/report-pipeline.mjs','data/ledger/public-ledger.json']){
    const changed=advance(file,'changed validation input\n');
    assert.equal(classifyPublicationRace({root:other,base:checked,head:changed}).safe,false,file);
  }
  assert.equal(classifyPublicationRace({root:other,base:git(other,'rev-parse','HEAD'),head:checked}).safe,false,'non-descendant head must never carry validation');
  console.log('PUBLICATION RACE: independent fast-forward preserves exact three files; changed history repeats all gates; unknown inputs fail closed');
}finally{fs.rmSync(race,{recursive:true,force:true});}
