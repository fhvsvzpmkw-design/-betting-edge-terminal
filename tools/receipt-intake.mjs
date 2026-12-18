import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {slotForFeed} from './odds-slot-state.mjs';
import {startSlotReport} from './start-slot-report.mjs';

// Exact successful upstream run only. Never refresh, retime or publish a report.
export function receiptIntake(runId,root=process.cwd()){
  assert(/^[1-9]\d*$/.test(runId),'Invalid run ID');
  const read=file=>JSON.parse(fs.readFileSync(path.join(root,file)));
  const feed=read('data/live-odds.json');
  if(feed.scheduleMeta?.triggerSource!=='report-task-recovery')return null;
  const slot=slotForFeed(feed,root);
  if(!slot||![1,2,3,4,5].includes(slot.canonicalSlot))return null;
  const receipt=read('data/odds-pull-receipts/'+slot.operatingDate+'.json');
  if(receipt.slots?.[slot.canonicalSlot]?.workflowRunId!==String(runId))return null;
  const age=Date.now()-Date.parse(feed.generatedAt);
  if(age<0||age>75*60000)return null;
  const draft=startSlotReport({root,reportTime:slot.plannedReportTime});
  if(draft.resumed)return null;
  assert(draft.phase==='DRAFT'&&draft.completion.publicationState==='NOT_ISSUED'&&
    draft.research.evaluated===0,'Unexpected initial state');
  assert(/^data\/report-production\/checkpoints\/\d{8}-(open|main|final_morning|evening|late)-\d{4}-[a-f0-9]{40}\.json$/.test(draft.checkpoint));
  return draft.checkpoint;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const file=receiptIntake(process.argv[2]);
  if(file)process.stdout.write(file+'\n');
}
