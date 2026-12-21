// Read-only coordinator. Only the collector may spend and only the publisher may issue.
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseReportDocument} from '../tools/report-document-transport.mjs';
import {dispatch} from './dispatch.mjs';
import {plannedMainPulse} from '../tools/main-schedule.mjs';
import {buildScheduledOddsRunRequest} from '../tools/odds-run-request.mjs';
import {blobSha} from '../tools/extract-staged-report.mjs';

export function start(date,time,{root=process.cwd(),now=new Date()}={}){
 const route=dispatch('vigscope',date,time);
 const pulse=plannedMainPulse({now,reportTime:time},root);
 const read=p=>JSON.parse(readFileSync(join(root,p)));
 const result=(action,info={})=>({route,action,...info});
 if(date!==pulse.operatingDate||pulse.canonicalSlot!==route.slot)throw Error('Wrong operating date or lane');
 const issued=read('run-history.json').runs.find(r=>r.date===date&&r.slot===pulse.slot);
 if(issued)return result('VERIFY_ISSUED',{path:issued.path});
 const dir='data/report-production/checkpoints';
 const prefix=[date.replaceAll('-',''),pulse.slot,time.replace(':',''),''].join('-');
 const saved=existsSync(join(root,dir))?readdirSync(join(root,dir)).filter(n=>n.startsWith(prefix)&&n.endsWith('.json')):[];
 if(saved.length){
   // Suppress only the matching untouched original once its recovery exists.
   const active=saved.filter(n=>{
     if(n.endsWith('-capture.json')||!saved.includes(n.slice(0,-5)+'-capture.json'))return true;
     const original=parseReportDocument(readFileSync(join(root,dir,n)),'REPORT_CHECKPOINT');
     return original.phase!=='DRAFT'||original.revision!==1;
   });
   return result('RESUME',{checkpoints:active.map(n=>join(dir,n))});
 }
 const receipt='data/odds-pull-receipts/'+date+'.json';
 const receipts=existsSync(join(root,receipt))?read(receipt):null;
 if(receipts&&(receipts.schema!==1||receipts.operatingDate!==date||!receipts.slots))throw Error('Invalid receipt');
 const row=receipts?.slots[route.slot];
 const bytes=readFileSync(join(root,'data/live-odds.json')),feed=JSON.parse(bytes);
 const age=+now-Date.parse(feed.generatedAt);
 const previous=read('data/odds-run-request.json');
 const own=previous.operatingDate===date&&previous.canonicalSlot===route.slot;
 const manual=feed.scheduleMeta?.triggerSource==='manual'&&age>=0&&age<=4500000&&
   new Intl.DateTimeFormat('en-CA',{timeZone:route.timezone}).format(new Date(feed.generatedAt))===date;
 if(row||manual){
   if(row&&(row.feedBlobSha!==blobSha(bytes)||row.generatedAt!==feed.generatedAt||row.slot!==pulse.slot))
     return result('RECOVER_RECEIPT',{row});
   const observer=read('data/oddspapi-observer.json');
   if(!(age>=0&&age<=4500000&&feed.source==='OddsPapi v4'&&feed.bookmakers?.length===1&&
     feed.bookmakers[0]==='Pinnacle'&&observer.primaryBook==='Pinnacle'&&observer.status==='ok'&&observer.generatedAt===feed.generatedAt))
     return result('CHECK_INPUTS',{row});
   return result(manual?'BIND_MANUAL':'START_DRAFT',{row,feedGeneratedAt:feed.generatedAt});
 }
 if(own||previous.mode==='manual'&&+now-Date.parse(previous.requestedAt)<=4500000||
    feed.scheduleMeta?.operatingDate===date&&feed.scheduleMeta.canonicalSlot===route.slot)
   return result('TRACE_ATTEMPT',{requestId:previous.requestId});
 const delay=(+now-Date.parse(pulse.scheduledAt))/60000-10;
 if(delay<0||delay>65)return result('OUTSIDE_WINDOW');
 return result('REQUEST_ONCE',{request:buildScheduledOddsRunRequest({now,root,reportTime:time})});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
 console.log(JSON.stringify(start(...process.argv.slice(2,4)),null,2));
