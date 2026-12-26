import fs from 'node:fs';
import {verifyRunnerEnvelope,verifySelectedReport,needsBuild,deliveryCheckOccurrence,verifyScheduledReport,retryablePublisherRun} from './vigscope-delivery-check.mjs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {plannedMainPulse} from './main-schedule.mjs';
import {parseReportDocument} from './report-document-transport.mjs';
import {validateStagedBundle,blobSha} from './extract-staged-report.mjs';

const read=path=>JSON.parse(fs.readFileSync(path));
const api=(...args)=>execFileSync('gh',['api',...args],{encoding:'utf8'});
const now=new Date();
const occurrence=process.env.GITHUB_EVENT_NAME==='schedule'
  ?deliveryCheckOccurrence(process.env.VIGSCOPE_CHECK_CRON,now):null;
const lane=occurrence?plannedMainPulse({reportTime:occurrence.reportTime,now:occurrence.scheduledCheckAt}):null;
const history=read('run-history.json').runs;
const scheduledIssue=lane?history.findLast(r=>r.date===lane.operatingDate&&r.slot===lane.slot):null;
const feed=fs.readFileSync('data/live-odds.json');
const sha=blobSha(feed);
async function remote(path){
  assert(/^(data\/[a-zA-Z0-9._/-]+|run-history.json|runner\.html|assets\/(report-dashboard-vigscope|runner-core-runtime)\.js)$/.test(path)&&!path.includes('..'));
  const res=await fetch('https://vigwirelabs.com/'+path+'?verify='+Date.now(),{signal:AbortSignal.timeout(20000)});
  assert(res.ok,path+' HTTP '+res.status);
  return Buffer.from(await res.arrayBuffer());
}
async function verify(){
  const index=JSON.parse(await remote('run-history.json'));
  const latest=history.at(-1);
  const row=verifySelectedReport(index,latest);
  const exact=scheduledIssue?verifyScheduledReport(index,scheduledIssue):null;
  const files=new Set([row.path,row.researchFitPath,'data/live-odds.json','assets/report-dashboard-vigscope.js','assets/runner-core-runtime.js','runner.html']);
  const research=read('data/v2/research.json');
  if(research.brief?.schema===1&&research.brief.feedGeneratedAt===JSON.parse(feed).generatedAt)
    files.add('data/v2/research.json');
  if(exact){files.add(exact.path);files.add(exact.researchFitPath);}
  for(const path of files){
    // Compare the committed object ID without checking out four GB of archived reports.
    const expected=execFileSync('git',['rev-parse','--verify','HEAD:'+path],{encoding:'utf8'}).trim();
    const actual=await remote(path);
    if(path==='runner.html'&&blobSha(actual)!==expected){
      const source=execFileSync('git',['show','HEAD:runner.html']);
      const origin=await fetch('https://fhvsvzpmkw-design.github.io/-betting-edge-terminal/runner.html?verify='+Date.now(),{signal:AbortSignal.timeout(20000)});
      assert(origin.ok,'Runner origin unavailable');
      const bytes=Buffer.from(await origin.arrayBuffer());
      assert.equal(blobSha(bytes),expected,'runner.html differs at origin');
      verifyRunnerEnvelope(source.toString(),bytes.toString(),actual.toString());
      console.log('Verified runner HTML and origin with Cloudflare insertion');
      continue;
    }
    assert.equal(blobSha(actual),expected,path+' differs on public site');
    console.log('Verified public bytes',path);
  }
  console.log('Latest verified issue',latest.id);
  if(exact)console.log('Verified scheduled issue',exact.id);
}
function retryPublisher(){
  const path='data/history/staging/report-bundle.json';
  if(!fs.existsSync(path))return;
  const raw=fs.readFileSync(path);
  const bundle=parseReportDocument(raw,'STAGED_REPORT');
  const report=bundle.report;
  const age=(now-Date.parse(report?.ts))/60000;
  if(!(age>=0&&age<60)||report.slot!==lane.slot||report.ts.slice(0,10)!==lane.operatingDate||
    report.oddsSnapshot?.feedBlobSha!==sha)return;
  validateStagedBundle(bundle);
  const base='repos/'+process.env.GITHUB_REPOSITORY;
  // The standby producer dispatches the publisher; push-only lookup
  // misses that recovery route. Match exact bytes, not the latest job alone.
  const runs=JSON.parse(api(base+'/actions/workflows/report-history-staged.yml/runs?branch=main&per_page=20')).workflow_runs;
  const run=retryablePublisherRun(runs,{issuedAt:report.ts,expectedBlob:blobSha(raw),
    blobAt:sha=>JSON.parse(api(base+'/contents/'+path+'?ref='+sha)).sha});
  if(!run)return;
  const job=JSON.parse(api(base+'/actions/runs/'+run.id+'/jobs')).jobs.find(j=>j.name==='publish');
  const failed=job?.steps?.find(s=>['failure','timed_out'].includes(s.conclusion));
  if(!['Check out main','Set up Node','Commit payload, sidecar and index together','Remote read-back gate'].includes(failed?.name))return;
  api('-X','POST',base+'/actions/runs/'+run.id+'/rerun-failed-jobs');
  console.log('Requested one exact publisher retry',run.id);
}
if(lane){
  console.log('Checking scheduled issue',lane.operatingDate,lane.slot,occurrence.scheduledCheckAt.toISOString());
  if(!scheduledIssue){
    console.error('::error::No issued report for '+lane.operatingDate+' '+lane.slot);
    process.exitCode=1;
    retryPublisher();
  }
}
// Bot-written data can land after the last Pages build. Request at most one
// build, never displace a pending deployment or rebuild a superseded revision.
function recoverDeployment(){
  if(!['workflow_run','schedule'].includes(process.env.GITHUB_EVENT_NAME))return;
  const base='repos/'+process.env.GITHUB_REPOSITORY;
  const main=JSON.parse(api(base+'/commits/main')).sha;
  const head=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
  if(main!==head)return;
  const last=JSON.parse(api(base+'/pages/builds/latest'));
  if(!needsBuild({main,head,last}))return;
  buildRequested=true;
  const result=JSON.parse(api('-X','POST',base+'/pages/builds'));
  console.log('Requested Pages refresh',result.status);
}
let buildRequested=false;
const deadline=Date.now()+12*60_000;
for(let attempt=0;;attempt++){
  try{await verify();break}
  catch(error){
    console.warn(error.message);
    if(!buildRequested && attempt%3===2 && /differs|HTTP 404/.test(error.message)){
      try{recoverDeployment()}catch{console.warn('Pages refresh unavailable. Continuing independent checks.')}
    }
    if(Date.now()+30000>=deadline)throw error;
    await new Promise(resolve=>setTimeout(resolve,30000));
  }
}
