import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {buildReportInputs} from './report-inputs.mjs';
import {runCommand} from './report-run.mjs';
import {parseReportDocument} from './report-document-transport.mjs';
import {opinions} from './slot-opinions.mjs';
import {compile,confirm} from './review-slate.mjs';
import {verifySlot} from './start-slot-report.mjs';
import {plannedMainPulse} from './main-schedule.mjs';
import {blobSha} from './extract-staged-report.mjs';
import {start} from '../v2/start.mjs';
const read=p=>JSON.parse(fs.readFileSync(p));
function local(){
 const dt=new Date();
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'longOffset'}).formatToParts(dt);
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second+p.timeZoneName.slice(3);
}
async function nextClock(){
 await new Promise(resolve=>setTimeout(resolve,1030-Date.now()%1000));
 return local();
}
// Compare the complete judgment before saving any decisions. One lineup
// change cannot invalidate other games or leave orphaned receipts.
export function retainStable(notes,repeated,gaps=[],held=[]){
 const failures=new Map(gaps);
 const changed=[];
 for(const [id,n] of Object.entries(notes.games)){
  if(!n.checkedAt)continue;
  const next=repeated.games[id];
  const different=next?.checkedAt?['binding','fact','officialFact','risk','recheck'].filter(k=>next[k]!==n[k]):[];
  if(next?.checkedAt&&JSON.stringify(next.decisions)!==JSON.stringify(n.decisions))different.push('decisions');
  if(next?.checkedAt&&!different.length)continue;
  held.push([id,next?.checkedAt?'Changed comparison fields: '+different.join(', '):failures.get(id)||'No completed second-pass review']);
  changed.push(id);
  delete notes.games[id];
 }
 return changed;
}
export async function finish(checkpoint,feed,review){
 const state=()=>parseReportDocument(fs.readFileSync(checkpoint),'REPORT_CHECKPOINT');
 const initial=state();
 assert(initial.identity.feedBlobSha===blobSha(fs.readFileSync('data/live-odds.json'))&&initial.phase==='DRAFT'&&initial.revision===1&&!initial.report.recs.length,'Another producer owns this draft');
 const {notes,gaps}=await opinions(initial,feed,review);
 console.log('Unfinished games',gaps);
 assert(Object.values(notes.games).some(n=>n.checkedAt),'No supported reviews');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'slot-review-'));
 let revision=initial.revision;
 const advance=(command,extra={})=>{
  const result=runCommand({command,checkpoint,expectedRevision:revision,...extra});
  revision=result.revision;
  console.log(command,revision,result.counts);
  return result;
 };
 const save=(result,extra)=>{
  const report=path.join(dir,'report.json'),sidecar=path.join(dir,'sidecar.json');
  fs.writeFileSync(report,JSON.stringify(result.report));
  fs.writeFileSync(sidecar,JSON.stringify(result.sidecar));
  return advance('checkpoint',{report,sidecar,...extra});
 };
 try{
  const repeated=await opinions(state(),feed,review);
  const held=[];
  retainStable(notes,repeated.notes,repeated.gaps,held);
  console.log('Games held for changed or unavailable evidence',held);
  advance('retime-intake',{at:await nextClock()});
  const result=compile(state(),feed,notes);
  console.log('Reviewed',result.accepted,'Gaps',result.pending.filter(x=>x[1]!=='No explicit decision').slice(0,12));
  assert(result.accepted.length,'No eligible exact decisions');
  save(result,{reviewBatch:'changed'});
  advance('retime',{at:await nextClock()});
  const current=state();
  for(const card of current.report.recs){
   const id=card.feed.eventId,n=notes.games[id],again=repeated.notes.games[id];
   assert(again?.checkedAt&&again.binding===n.binding&&again.fact===n.fact&&again.officialFact===n.officialFact&&again.risk===n.risk&&
    again.decisions[card.feed.selectionKey]?.status===card.status,'Review changed before issue');
  }
  save(confirm(current,feed,notes),{});
  const prepared=advance('prepare');
  const errors=prepared.preparation?.diagnostics?.receipts?.filter(r=>r.ok===false||r.state==='FAIL');
  if(errors?.length)console.error(JSON.stringify(errors).slice(0,3200));
  const cards=state().report.recs;
  assert(cards.length&&cards.every(c=>(['LEAN','WAIT'].includes(c.status)||(c.status==='PASS'&&c.marketAssessment?.rejection?.recordId))&&c.stake==='$0')&&state().report.risk===0,'Only validated opinions can issue');
  advance('freeze');
  return advance('stage');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
export function target(runId){
 const bytes=fs.readFileSync('data/live-odds.json'),feed=JSON.parse(bytes);
 const {operatingDate:date,plannedReportTime:reportTime}=feed.scheduleMeta;
 const plan=start(date,reportTime);
 if(plan.action==='VERIFY_ISSUED')return null;
 const pulse=plannedMainPulse({now:new Date(),reportTime});
 const receipt=read('data/odds-pull-receipts/'+date+'.json');
 const row=verifySlot({feed,sha:blobSha(bytes),pulse,receipt,now:new Date(),root:process.cwd()});
 const observer=read('data/oddspapi-observer.json');
 assert(row.workflowRunId===runId&&observer.status==='ok'&&observer.primaryBook==='Pinnacle'&&observer.generatedAt===feed.generatedAt);
 assert(feed.source==='OddsPapi v4'&&feed.bookmakers.length===1&&feed.bookmakers[0]==='Pinnacle');
 assert(plan.action==='RESUME'&&plan.checkpoints.length===1,'Need one exact checkpoint');
 const checkpoint=plan.checkpoints[0];
 assert(checkpoint.endsWith(row.feedBlobSha+'.json')||checkpoint.endsWith(row.feedBlobSha+'-capture.json'));
 return {checkpoint,feed};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const item=target(process.argv[2]);
 if(item){
  const draft=parseReportDocument(fs.readFileSync(item.checkpoint),'REPORT_CHECKPOINT');
  if(draft.phase==='DRAFT'&&draft.revision===1&&!draft.report.recs.length&&draft.sidecar.primaryAnalysis.receipts.length===0){
   const {workload}=buildReportInputs({at:local(),reportTime:item.feed.scheduleMeta.plannedReportTime});
   if(workload?.state==='NO_UPCOMING_GAMES'){
    const message='No remaining games for '+item.feed.scheduleMeta.operatingDate+' at '+item.feed.scheduleMeta.plannedReportTime+' PT. History unchanged.';
    console.log(message);
    if(process.env.GITHUB_STEP_SUMMARY)fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,message+'\n');
    process.exit(0);
   }
   throw Error('Empty draft requires review: '+(workload?.state||'unknown slate'));
  }
  const result=await finish(item.checkpoint,item.feed);
  assert(result.phase==='STAGED');
  fs.appendFileSync(process.env.GITHUB_OUTPUT,'checkpoint='+item.checkpoint+'\n');
 }
}
