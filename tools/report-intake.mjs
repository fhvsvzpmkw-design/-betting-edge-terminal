import {americanFromDecimal} from './pinnacle-sharp-benchmark.mjs';
import assert from 'node:assert/strict';
import {activeReportScope,derivePrimarySelectionInventory,validateCoverageAudit} from './major-sport-market-coverage-gate.mjs';

export function coverage(report,inventory,policy,binding) {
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

// Only for a delayed intake before the first event is worked. Preserve every
// source observation, quote and trace. No resolved decision can be discarded.
export function reconcileIntake({state,at,feed,policy,binding,root}) {
  const {report,sidecar}=state,receipts=sidecar.primaryAnalysis?.receipts;
  assert(report.oddsSnapshot && state.phase==='DRAFT' && !state.frozen &&
    !state.events.some(event=>event.eventId) && !Object.keys(state.gameAssessments||{}).length &&
    report.recs?.length===0 && sidecar.recommendations?.length===0 && report.risk===0 &&
    Array.isArray(receipts) && receipts.every(row=>row.state==='BLOCKED' &&
      row.blocker?.reason==='RESEARCH_INCOMPLETE' && !row.candidateDraft && !row.decision && !row.evidence),
    'Intake reconciliation requires untouched decisions. Reconcile reviewed drafts manually.');
  validateCoverageAudit(report,sidecar,{root,feed});
  const next={...report,ts:at},inventory=derivePrimarySelectionInventory(next,feed,policy);
  const remaining=new Set(inventory.selections.map(row=>row.selectionId));
  const kept=receipts.filter(row=>remaining.has(row.selectionId));
  const removed=receipts.filter(row=>!remaining.has(row.selectionId));
  const previous=derivePrimarySelectionInventory(report,feed,policy);
  const dates=new Map(previous.selections.map(row=>[row.selectionId,Date.parse(row.eventDate)]));
  assert(removed.every(row=>dates.get(row.selectionId)<=Date.parse(at)),'Refusing to drop an unstarted selection');
  assert.equal(kept.length,remaining.size,'Retiming would omit a current selection');
  const audit=coverage(next,inventory,policy,binding);
  const summary='ANALYSIS INCOMPLETE. Primary selections: '+kept.length+' available; 0 evaluated; '+kept.length+
    ' evidence-blocked; '+inventory.limitations.size+' unavailable.';
  const primaryAnalysis={...sidecar.primaryAnalysis,receipts:kept};
  validateCoverageAudit({...next,summary},{...sidecar,coverageAudit:audit,primaryAnalysis},{root,feed});
  Object.assign(sidecar,{coverageAudit:audit,primaryAnalysis});
  report.summary=summary;
  return {startedEvents:[...new Set(removed.map(row=>row.quote.eventId))],selections:removed.length};
}


// Present each exact contract once. Reuse the existing routing queue, never infer
// a fair or settlement from unreviewed probabilities or the benchmark.
export function contractTriage(plan,now=Date.now()){
  const events=[],started=[],observations=new Set();
  let contracts=0,matched=0;
  for(const event of plan.events){
    if(!event.pending && !event.forecastReviews?.length)continue;
    const {eventId,eventDate,label,sport}=event;
    assert(Number.isFinite(Date.parse(eventDate)),'Triage requires event start time');
    if(Date.parse(eventDate)<=now){started.push(eventId);continue;}
    const reviews=event.forecastReviews||[];
    const rows=event.selections.filter(row=>row.route!=='COMPLETED').map(row=>{
      const {selectionId,route}=row;
      const quotes=new Map();
      for(const quote of [row.quote,...(row.exactOptions||[]).map(option=>option.quote)].filter(Boolean)){
        assert(String(quote.eventId)===String(eventId) && quote.side===row.side && ['Pinnacle','DraftKings','FanDuel'].includes(quote.book),'Triage quote identity mismatch');
        const odds=americanFromDecimal(quote.priceDecimal);
        assert(odds && quote.selectionKey && quote.book,'Triage requires an exact executable quote');
        const key=JSON.stringify([quote.book,quote.selectionKey]);
        const at=quote.quoteObservedAt;
        const pending=reviews.filter(r=>r.selectionIds?.includes(selectionId) && r.marketDetail===row.marketDetail &&
          r.side===row.side && (r.line??null)===(quote.line??null)).map(r=>r.sourceId);
        const candidate={book:quote.book,selectionKey:quote.selectionKey,line:quote.line,odds,observedAt:at,pending};
        if(quotes.has(key))assert.deepEqual(quotes.get(key),candidate,'Conflicting quote identity');
        quotes.set(key,candidate);
      }
      contracts++;
      const options=[...quotes.values()];
      if(options.some(option=>option.pending.length))matched++;
      return {selectionId,route,options,...(row.signal?{signal:row.signal}:{})};
    });
    const sources=new Map();
    for(const r of reviews){
      const key=JSON.stringify([r.sourceId,r.url,r.observedAt]);
      if(!sources.has(key))sources.set(key,{sourceId:r.sourceId,url:r.url,observedAt:r.observedAt,records:0});
      sources.get(key).records++;
      observations.add(r.recordId);
    }
    events.push({eventId,eventDate,label,sport,personnel:event.personnelFollowUp?.state,
      sources:[...sources.values()],rows});
  }
  return {asOf:plan.asOf,decisionAuthority:false,started,contracts,contractsWithPendingCaptures:matched,
    pendingCaptures:observations.size,events,warnings:plan.warnings,
    instruction:'Snapshot prices. Spread lines use home orientation. Pending sources require current applicability, settlement, personnel and price review. Inspect next --event-id for full evidence. Reconcile started games before issue.'};
}
