#!/usr/bin/env node
// Producer intake only. The normal event, freeze, staging and publication gates still apply.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {strict as assert} from 'node:assert';
import {buildReportInputs} from './report-inputs.mjs';
import {slotForFeed} from './odds-slot-state.mjs';
import {plannedMainPulse} from './main-schedule.mjs';
import {blobSha} from './extract-staged-report.mjs';
import {loadRuntime} from './core-v14-publication-gate.mjs';
import {activeReportScope,derivePrimarySelectionInventory,validateCoverageAudit} from './major-sport-market-coverage-gate.mjs';
import {runCommand} from './report-run.mjs';

function localTimestamp(now) {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver',hourCycle:'h23',
    year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'longOffset'});
  const p=Object.fromEntries(parts.formatToParts(now).map(({type,value})=>[type,value]));
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second+p.timeZoneName.slice(3);
}

export function verifySlot({feed,sha,pulse,receipt,now,root}) {
  const age=now.getTime()-Date.parse(feed.generatedAt);
  assert(age>=0 && age<=75*60000,'Stale or future feed');
  assert([2,4,5].includes(pulse.canonicalSlot),'Inactive lane');
  const slot=slotForFeed(feed,root), row=receipt?.slots?.[pulse.canonicalSlot];
  assert(slot?.operatingDate===pulse.operatingDate && slot.canonicalSlot===pulse.canonicalSlot &&
    slot.slotName===pulse.slot && feed.scheduleMeta.triggerSource==='report-task-recovery','Wrong feed lane or source');
  assert(receipt?.schema===1 && receipt.operatingDate===pulse.operatingDate && row?.slot===pulse.slot &&
    row.triggerSource===feed.scheduleMeta.triggerSource && row.generatedAt===feed.generatedAt &&
    row.feedBlobSha===sha && /^[1-9]\d*$/.test(row.workflowRunId),'Missing or mismatched slot receipt');
  return row;
}

function coverage(report,inventory,policy,binding) {
  const sports={},totals={gamesInScope:0,gamesEvaluated:0,primaryRequired:0,primaryAvailable:0,primaryEvaluated:0,
    primaryBlocked:0,primaryUnavailable:0,propsReturned:0,propsScreened:0,seriousPropsDeepReviewed:0,propsExcludedByScope:0};
  for(const [sport,{gamesInScope,primary,propsReturned}] of Object.entries(inventory.sports)){
    sports[sport]={gamesInScope,gamesEvaluated:gamesInScope,primary:{...primary,evaluated:0,blocked:primary.available},
      props:{state:'PAUSED_BY_SCOPE',returned:propsReturned,screened:0,seriousDeepReviewed:0,excludedByScope:propsReturned}};
    totals.gamesInScope+=gamesInScope; totals.gamesEvaluated+=gamesInScope;
    totals.primaryRequired+=primary.required; totals.primaryUnavailable+=primary.unavailable;
    totals.primaryAvailable+=primary.available; totals.primaryBlocked+=primary.available;
    totals.propsReturned+=propsReturned; totals.propsExcludedByScope+=propsReturned;
  }
  const availabilityLimitations=Array.from(inventory.limitations,([id,reason])=>{
    const [sport,eventId,marketDetail,side]=id.split('|');
    return {sport,eventId,marketDetail,selections:[side],reason};
  });
  return {schema:1,authorityId:policy.authorityId,authorityPath:binding.path,authorityBlobSha:binding.blobSha,
    state:policy.coverageAudit.state,complete:true,evaluationOrder:policy.principles.evaluationOrder,
    scope:activeReportScope(report,policy),feedGeneratedAt:report.feedGeneratedAt,
    presentation:{mode:'UNBOUNDED_ANALYSIS_OUTPUT',allEvaluatedPublished:true,fillerAdded:0},sports,availabilityLimitations,totals};
}

export function startSlotReport({root=process.cwd(),reportTime}) {
  const now=new Date(),pulse=plannedMainPulse({now,reportTime},root),ts=localTimestamp(now);
  const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
  const commit=git('rev-parse','HEAD');
  // An attempt points to exactly the durable bytes inspected, even on a shallow checkout.
  function read(file){
    const bytes=fs.readFileSync(path.join(root,file));
    assert.equal(blobSha(bytes),git('rev-parse',commit+':'+file),'Uncommitted input '+file);
    return bytes;
  }
  const feedPath='data/live-odds.json',bytes=read(feedPath),feed=JSON.parse(bytes),sha=blobSha(bytes);
  const receipt=JSON.parse(read('data/odds-pull-receipts/'+pulse.operatingDate+'.json'));

  const prefix=pulse.operatingDate.replaceAll('-','')+'-'+pulse.slot+'-'+reportTime.replace(':','')+'-';
  const checkpoint='data/report-production/checkpoints/'+prefix+sha+'.json';
  const dir=path.dirname(path.join(root,checkpoint));
  if(fs.existsSync(dir))for(const name of fs.readdirSync(dir).filter(n=>n.startsWith(prefix)&&n.endsWith('.json'))){
    const existing=path.join(path.dirname(checkpoint),name);
    const status=runCommand({command:'status',root,checkpoint:existing});
    if(status.run.feedBlobSha!==sha) continue;
    assert(status.run.slot===pulse.slot && status.run.canonicalSlot===pulse.canonicalSlot &&
      status.run.ts.slice(0,10)===pulse.operatingDate && status.oddsSnapshot?.feedBlobSha===sha &&
      status.oddsSnapshot.feedGeneratedAt===feed.generatedAt,'Saved checkpoint binding mismatch');
    return {checkpoint:existing,resumed:true,...status};
  }
  const row=verifySlot({feed,sha,pulse,receipt,now,root});
  read('data/main-schedule.json');
  const inputs=buildReportInputs({root,at:ts,reportTime});
  const {slot,feedGeneratedAt,canonicalSlot,scheduledLabel,coreVersion,coreProductionPath,coreProductionBlobSha}=inputs.report;
  const {observer,coverage:binding}=inputs.bindings;
  assert.equal(inputs.bindings.feed.blobSha,sha,'Feed changed during intake');
  assert.equal(blobSha(read(observer.path)),observer.blobSha,'Observer changed during intake');
  const policyBytes=read(binding.path),policy=JSON.parse(policyBytes);
  assert.equal(blobSha(policyBytes),binding.blobSha,'Coverage changed during intake');
  assert.equal(blobSha(read(coreProductionPath)),coreProductionBlobSha,'Core changed during intake');
  const {prod,waltersAuthority}=loadRuntime(root);
  const provenance={reportTimestamp:ts,canonicalSlot,coreVersion,coreProductionPath,coreProductionBlobSha,
    scheduleProfileId:inputs.report.scheduleProfileId,scheduleProfileName:inputs.report.scheduleProfileLabel,
    scheduleProfileSchema:inputs.report.scheduleProfileSchema,scheduledPulseTime:inputs.report.scheduledPulseTime,
    scheduledReportTime:inputs.report.scheduledReportTime,scheduledLabel,scheduledFeatured:inputs.report.featuredVigScope,
    productionContractOperational:true,productionContractVersion:'1.0',researchLibraryVersion:prod.researchLibrary.version,
    waltersMode:waltersAuthority.mode,feedPath,feedBlobSha:sha,pinnacleObserverPath:observer.path,pinnacleObserverBlobSha:observer.blobSha,
    oddsCollectionReadback:{checkoutCommit:commit,workflowRunId:row.workflowRunId,feedBlobSha:sha,observerBlobSha:observer.blobSha,feedGeneratedAt,canonicalSlot}};
  function bind(key,file){
    const data=read(file);
    provenance[key+'Path']=file;provenance[key+'BlobSha']=blobSha(data);
    return data;
  }
  const contract=bind('productionContract','BETTING_EDGE_CONTRACT.md').toString();
  assert(contract.includes('**Document status:** OPERATIONAL') && contract.includes('**Contract version:** 1.0'),'Contract drift');
  const authority=bind('scheduledReportAuthority','BETTING_EDGE_SCHEDULED_REPORT_AUTHORITY.md').toString();
  assert(authority.includes('**Status:** OPERATIONAL'),'Inactive authority');
  provenance.scheduledReportAuthorityVersion=authority.match(/\*\*Authority version:\*\* (\S+)/)[1];
  provenance.scheduledReportOperatingRevision=authority.match(/\*\*Operating revision:\*\* (\S+)/)[1];
  bind('personnelSweep','BETTING_EDGE_PERSONNEL_SWEEP.md');
  bind('coreFramework',prod.modelErrorFramework.path);
  bind('researchLibrary',prod.researchLibrary.path);
  bind('researchManifest',prod.researchLibrary.manifestPath);
  bind('waltersInterface',prod.walters.interfacePath);
  bind('waltersAuthority',prod.walters.authorityPath);
  const ledger=JSON.parse(bind('bankrollSource','data/ledger/public-ledger.json'));
  assert(ledger.validation?.status==='PASS' && Number.isFinite(ledger.bankrollCad) && ledger.bankrollCad>=0,'Unverified bankroll');
  const label=reportTime+' '+scheduledLabel,ref={ts,slot,feedGeneratedAt,label};
  const stem=pulse.operatingDate+'/'+slot+'-'+ts.slice(11,19).replaceAll(':','')+'.json';
  const report={...ref,bankroll:ledger.bankrollCad,risk:0,counts:{bet:0,lean:0,wait:0,pass:0},recs:[]};
  const inventory=derivePrimarySelectionInventory(report,feed,policy);
  const receipts=inventory.selections.map(({selectionId,eventId,quotes:[quote]})=>({
    selectionId,quote,state:'BLOCKED',blocker:{reason:'RESEARCH_INCOMPLETE',checkedAt:ts,
      missing:'Game and exact price review pending for '+selectionId,impact:'No decision or wager authorized.',
      attempts:[{id:selectionId+':slot-intake',eventId,checkedAt:ts,
        url:'https://github.com/fhvsvzpmkw-design/-betting-edge-terminal/blob/'+commit+'/'+feedPath,
        finding:'Bound '+quote.book+' '+quote.selectionKey+' from the slot feed. Research pending.'}]}}));
  const sidecar={schema:3,reportReference:{...ref,reportPath:'data/history/runs/'+stem,researchFitPath:'data/history/research-fit/'+stem},
    provenance,recommendations:[],primaryAnalysis:{schema:1,feedGeneratedAt,receipts},coverageAudit:coverage(report,inventory,policy,binding)};
  report.summary='ANALYSIS INCOMPLETE. Primary selections: '+receipts.length+' available; 0 evaluated; '+receipts.length+
    ' evidence-blocked; '+inventory.limitations.size+' unavailable.';
  validateCoverageAudit(report,sidecar,{root,feed});
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'slot-draft-'));
  try{
    const files={report:path.join(tmp,'report.json'),sidecar:path.join(tmp,'sidecar.json')};
    fs.writeFileSync(files.report,JSON.stringify(report));fs.writeFileSync(files.sidecar,JSON.stringify(sidecar));
    execFileSync(process.execPath,['tools/pinnacle-benchmark-publication-gate.mjs','normalize','--report',files.report,'--sidecar',files.sidecar],{cwd:root});
    const started=runCommand({command:'start',root,checkpoint,...files});
    const saved=runCommand({command:'status',root,checkpoint});
    assert.deepEqual(saved.run,started.run);
    return {...started,workload:inputs.workload,warnings:inputs.workloadWarnings};
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  try{
    const [flag,reportTime,...rest]=process.argv.slice(2);
    assert(flag==='--report-time' && reportTime && !rest.length,'Usage: start-slot-report.mjs --report-time HH:MM');
    const result=startSlotReport({reportTime});
    console.log(JSON.stringify({...result,next:'node tools/report-run.mjs next --checkpoint '+result.checkpoint},null,2));
  }catch(error){console.error(error.message);process.exitCode=1;}
}
