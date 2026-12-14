import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {plannedMainPulse} from './main-schedule.mjs';
import {parseReportDocument} from './report-document-transport.mjs';
import {validateStagedBundle,blobSha} from './extract-staged-report.mjs';

const read=path=>JSON.parse(fs.readFileSync(path));
const api=(...args)=>execFileSync('gh',['api',...args],{encoding:'utf8'});
const now=new Date();
const lane=['18:15','15:15','08:00'].map(reportTime=>plannedMainPulse({reportTime,now}))
  .find(p=>now-Date.parse(p.scheduledAt)>=600000);
const history=read('run-history.json').runs;
const feed=fs.readFileSync('data/live-odds.json');
const sha=blobSha(feed);
async function remote(path){
  assert(/^(data\/[a-zA-Z0-9._/-]+|run-history.json|assets\/report-dashboard-vigscope.js)$/.test(path)&&!path.includes('..'));
  const res=await fetch('https://vigwirelabs.com/'+path+'?verify='+Date.now(),{signal:AbortSignal.timeout(20000)});
  assert(res.ok,path+' HTTP '+res.status);
  return Buffer.from(await res.arrayBuffer());
}
async function verify(){
  const index=JSON.parse(await remote('run-history.json'));
  const latest=history.at(-1);
  const row=index.runs.find(r=>r.id===latest.id);
  assert.deepEqual(row,latest,'Public index differs from latest issued history');
  for(const path of [row.path,row.researchFitPath,'data/live-odds.json','assets/report-dashboard-vigscope.js']){
    assert.equal(blobSha(await remote(path)),blobSha(fs.readFileSync(path)),path+' differs on public site');
    console.log('Verified public bytes',path);
  }
  console.log('Latest verified issue',latest.id);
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
  const runs=JSON.parse(api(base+'/actions/workflows/report-history-staged.yml/runs?branch=main&event=push&per_page=1')).workflow_runs;
  const run=runs[0];
  if(!run||run.run_attempt!==1||!['failure','timed_out'].includes(run.conclusion)||
    Date.parse(run.created_at)<Date.parse(report.ts)||!/^\w{40}$/.test(run.head_sha))return;
  const file=JSON.parse(api(base+'/contents/'+path+'?ref='+run.head_sha));
  if(file.sha!==blobSha(raw))return;
  const job=JSON.parse(api(base+'/actions/runs/'+run.id+'/jobs')).jobs.find(j=>j.name==='publish');
  const failed=job?.steps?.find(s=>['failure','timed_out'].includes(s.conclusion));
  if(!['Check out main','Set up Node','Commit payload, sidecar and index together','Remote read-back gate'].includes(failed?.name))return;
  api('-X','POST',base+'/actions/runs/'+run.id+'/rerun-failed-jobs');
  console.log('Requested one exact publisher retry',run.id);
}
if(lane && process.env.GITHUB_EVENT_NAME==='schedule'){
  const issued=history.some(r=>r.date===lane.operatingDate&&r.slot===lane.slot);
  if(!issued){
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
  if(main!==execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim())return;
  const last=JSON.parse(api(base+'/pages/builds/latest'));
  if(!['built','errored'].includes(last.status)||last.commit===main)return;
  const result=JSON.parse(api('-X','POST',base+'/pages/builds'));
  console.log('Requested Pages refresh',result.status);
}
for(let attempt=0;attempt<12;attempt++){
  try{await verify();break}
  catch(error){
    console.warn(error.message);
    if(attempt===2 && /differs/.test(error.message)){
      try{recoverDeployment()}catch{console.warn('Pages refresh unavailable. Continuing independent checks.')}
    }
    if(attempt===11)throw error;
    await new Promise(resolve=>setTimeout(resolve,30000));
  }
}
