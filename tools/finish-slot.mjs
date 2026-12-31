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
import {prepareEvidenceDraft} from './report-evidence-repair.mjs';
import {runPipeline} from './report-pipeline.mjs';
import {isDeepStrictEqual} from 'node:util';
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
  if(next?.checkedAt&&JSON.stringify(next.decisions)!==JSON.stringify(n.decisions)){
   const base=d=>Object.fromEntries(Object.entries(d).filter(([,j])=>!j?.lineForecastId));
   if(!different.length&&isDeepStrictEqual(base(next.decisions),base(n.decisions))){
    n.decisions=base(n.decisions);n.reviewedLineIds=[];
    held.push([id,'Optional exact-line recheck changed; retained stable baseline reviews']);
   }else different.push('decisions');
  }
  if(next?.checkedAt&&!different.length)continue;
  held.push([id,next?.checkedAt?'Changed comparison fields: '+different.join(', '):failures.get(id)||'No completed second-pass review']);
  changed.push(id);
  delete notes.games[id];
 }
 return changed;
}
function preflightExpansion(result){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'line-review-preflight-'));
 try{
  const draft=prepareEvidenceDraft({root:process.cwd(),report:structuredClone(result.report),sidecar:structuredClone(result.sidecar)});
  const report=path.join(dir,'report.json'),sidecar=path.join(dir,'sidecar.json');
  fs.writeFileSync(report,JSON.stringify(draft.report));
  fs.writeFileSync(sidecar,JSON.stringify(draft.sidecar));
  runPipeline({report,sidecar,mode:'normalize'});
  runPipeline({report,sidecar,mode:'validate'});
  return read(report);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const opinionIdentity=r=>[r.feed,r.status,r.stake,r.price,r.playTo,r.forecastLean?.forecastRecordId??r.forecastWait?.forecastRecordId??r.marketAssessment?.rejection?.recordId??null];
function retainsOpinions(before,after){
 return before.recs.every(r=>after.recs.some(x=>x.feed.selectionKey===r.feed.selectionKey&&isDeepStrictEqual(opinionIdentity(x),opinionIdentity(r))));
}
// Keep a complete baseline from the same pinned snapshot. Only introduce
// optional line records after the common candidate gates pass; any optional
// failure leaves the already supported moneyline/score partial unchanged.
export function chooseRecoveryCompile(state,feed,notes,{compileReview=compile,preflight=preflightExpansion}={}){
 const baseline=structuredClone(notes);
 let optional=0;
 for(const n of Object.values(baseline.games)){
  for(const [key,j] of Object.entries(n.decisions))if(j?.lineForecastId){delete n.decisions[key];optional++;}
  n.reviewedLineIds=[];
 }
 if(!optional)return {notes,result:compileReview(state,feed,notes)};
 const base=compileReview(state,feed,baseline);
 try{
  const expanded=compileReview(state,feed,notes);
  assert(expanded.accepted.length>base.accepted.length&&retainsOpinions(base.report,expanded.report),'Optional lines did not preserve the baseline');
  const checked=preflight(expanded);
  assert(retainsOpinions(expanded.report,checked)&&checked.recs.length===expanded.report.recs.length,'Optional line reviews did not survive preparation');
  return {notes,result:expanded};
 }catch(e){return {notes:baseline,result:base,held:'Optional line expansion held: '+e.message};}
}
export async function finish(checkpoint,feed,review){
 const state=()=>parseReportDocument(fs.readFileSync(checkpoint),'REPORT_CHECKPOINT');
 const initial=state();
 assert(initial.identity.feedBlobSha===blobSha(fs.readFileSync('data/live-odds.json'))&&initial.phase==='DRAFT'&&initial.revision===1&&!initial.report.recs.length,'Another producer owns this draft');
 let {notes,gaps}=await opinions(initial,feed,review);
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
  const chosen=chooseRecoveryCompile(state(),feed,notes);
  notes=chosen.notes;
  if(chosen.held)console.log(chosen.held);
  const result=chosen.result;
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
