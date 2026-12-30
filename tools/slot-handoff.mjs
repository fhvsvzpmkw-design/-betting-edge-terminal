// Select the collector by the persisted receipt, never by an approximate clock.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
import {slotForFeed} from './odds-slot-state.mjs';
import {blobSha,validateStagedBundle} from './extract-staged-report.mjs';
import {parseReportDocument} from './report-document-transport.mjs';
const read=file=>JSON.parse(fs.readFileSync(file));
export function select(bytes,history,receipts,now,owner,scheduled){
 const feed=JSON.parse(bytes);
 if(feed.scheduleMeta?.triggerSource!=='report-task-recovery')return;
 const lane=slotForFeed(feed);
 if(!lane||!['open','main','final_morning','evening','late'].includes(lane.slotName))return;
 const age=now-Date.parse(feed.generatedAt),date=lane.operatingDate;
 const row=receipts?.slots?.[lane.canonicalSlot];
 if(!(age>=0&&age<=75*60000)||!row||receipts.operatingDate!==date||receipts.schema!==1||
    !/^[1-9]\d*$/.test(row.workflowRunId)||row.feedBlobSha!==blobSha(bytes)||row.generatedAt!==feed.generatedAt||
    row.slot!==lane.slotName||owner&&owner!==row.workflowRunId||history.runs.some(r=>r.date===date&&r.slot===lane.slotName))return;
 const start=Date.parse(feed.scheduleMeta.triggerScheduledAt)+600000;
 if(scheduled&&Date.parse(scheduled)!==start)return;
 if(now<start||now-start>=90*60000)return;
 const prefix=date.replaceAll('-','')+'-'+lane.slotName+'-'+lane.plannedReportTime.replace(':','')+'-';
 return {date,prefix,run:row.workflowRunId,wait:Math.max(0,Math.ceil((start+6*60000-now)/1000))};
}
// Only call after select has matched a fresh unissued receipt. A matching
// frozen snapshot must never return to the producer, even during the grace period.
export function stagedAction(selected,bytes,staged,now=Date.now()){
 const bundle=parseReportDocument(staged,'STAGED_REPORT');
 const r=bundle.report;
 if(r?.oddsSnapshot?.feedBlobSha!==blobSha(bytes))return selected;
 validateStagedBundle(bundle);
 const f=JSON.parse(bytes),meta=f.scheduleMeta;
 if(r.feedGeneratedAt!==f.generatedAt||r.slot!==meta.slot||r.oddsSnapshot.canonicalSlot!==meta.canonicalSlot||
    !r.ts.startsWith(meta.operatingDate+'T')||Date.parse(r.ts)<Date.parse(f.generatedAt))
   throw Error('Staged receipt and candidate do not agree');
 if(!(now-Date.parse(r.ts)>=6*60000))return;
 return {expected_bundle:blobSha(staged)};
}
export function plan(){
 const bytes=fs.readFileSync('data/live-odds.json');
 const date=JSON.parse(bytes).scheduleMeta?.operatingDate;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return;
 const p='data/odds-pull-receipts/'+date+'.json';
 if(!fs.existsSync(p))return;
 const selected=select(bytes,read('run-history.json'),read(p),Date.now(),process.env.COLLECTOR,process.env.SLOT_START);
 if(!selected)return;
 const file='data/history/staging/report-bundle.json';
 if(fs.existsSync(file)){
  return stagedAction(selected,bytes,fs.readFileSync(file));
 }
 return selected;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const selected=plan();
 if(selected)for(const [k,v] of Object.entries(selected))fs.appendFileSync(process.env.GITHUB_OUTPUT,k+'='+v+'\n');
 else console.log('No matching unissued receipt requiring recovery');
}
