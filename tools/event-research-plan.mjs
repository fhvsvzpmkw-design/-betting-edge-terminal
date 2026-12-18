// Event-first research orchestration. Read-only: never creates a betting decision.
import {validCuratedRecord} from './curated-aggregation.mjs';
import {eventStrategyResearch} from './strategy-research.mjs';
import {opinionResearchBrief} from './opinion-research-brief.mjs';
import {unfinishedCandidateReviews} from './research-completion.mjs';
import {SLATE_FOCUSED_FROM} from './report-workload.mjs';
import {gameSelectionActive} from './game-selection-policy.mjs';
export const EVENT_RESEARCH_VERSION = '2026-10-25.1';
export const EVENT_RESEARCH_FROM = '2026-09-20T18:15:00-07:00';
export const SOURCE_AGGREGATION_FROM = '2026-10-06T17:05:06Z';
const list = value => Array.isArray(value) ? value : [];
const text = value => typeof value === 'string' ? value.trim() : '';
const time = value => typeof value === 'string' ? Date.parse(value) : NaN;
const pacificClock = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Vancouver',
  year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function localClock(value) {
  if (!Number.isFinite(time(value))) return null;
  const parts = Object.fromEntries(pacificClock.formatToParts(new Date(value)).map(part => [part.type,part.value]));
  return {date:`${parts.year}-${parts.month}-${parts.day}`,weekday:parts.weekday,minute:Number(parts.hour)*60+Number(parts.minute)};
}
function scheduleUrgency(event, asOf) {
  const issued=localClock(asOf),kickoff=localClock(event.eventDate);
  const unfinished=event.pending>0 || list(event.forecastReviews).length>0 || event.sourceReviewPending;
  // Sunday's early NFL board must be reviewed before its 10:00 PT deadline.
  // This orders existing research only; it cannot clear evidence or add picks.
  if (unfinished && event.sport==='NFL' && issued?.weekday==='Sun' && issued.minute<600 &&
      kickoff?.date===issued.date && kickoff.minute<=600 && time(event.eventDate)>time(asOf))
    return {code:'SUNDAY_EARLY_NFL',deadline:event.eventDate,
      minutesUntilStart:Math.floor((time(event.eventDate)-time(asOf))/60000)};
  return {code:'STANDARD_START_TIME'};
}
const producerReviewPlaceholder = value => /(?:CURRENT_CANDIDATE_REVIEW_REQUIRED|PRODUCER_CANDIDATE_ASSESSMENT_REQUIRED)/.test(String(value || ''));
const keyFor = row => text(row?.sport) && String(row?.eventId || '').trim() && Number.isFinite(time(row?.eventDate))
  ? JSON.stringify([row.sport, String(row.eventId), new Date(row.eventDate).toISOString()]) : null;
const sourcesOf = receipt => [
  ...list(receipt?.decision?.sourceEvidence), ...list(receipt?.evidence?.sourceEvidence),
  ...list(receipt?.candidateDraft?.decision?.sourceEvidence), ...list(receipt?.candidateDraft?.evidence?.sourceEvidence),
  ...list(receipt?.blocker?.attempts)
];
function usableSource(source, event, report) {
  if (!source || !text(source.id) || !['OFFICIAL', 'REPORTING'].includes(source.kind)) return false;
  if (String(source.eventId) !== String(event.eventId) || (source.sport && source.sport !== event.sport)) return false;
  if (source.eventDate && time(source.eventDate) !== time(event.eventDate)) return false;
  const observed = time(source.checkedAt || source.asOf);
  if (!Number.isFinite(observed) || !Number.isFinite(time(report.ts)) || observed > time(report.ts) || !text(source.finding || source.fact)) return false;
  try { const url = new URL(source.url); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password; }
  catch { return false; }
}
function signature(source) {
  return JSON.stringify([source.kind, String(source.eventId), source.url, source.checkedAt || source.asOf, source.finding || source.fact]);
}
function personnelBlocksOf(record) {
  return [
    record?.decision?.personnelEvidence, record?.evidence?.personnelEvidence,
    record?.candidateDraft?.decision?.personnelEvidence, record?.candidateDraft?.evidence?.personnelEvidence
  ].filter(Boolean);
}
function currentOfficialPersonnelSource(source, report, sport) {
  if (!source || !text(source.url) || !text(source.fact || source.finding)) return false;
  // Reporting and model pages remain useful leads; they must not suppress the
  // actual league/team check merely because a draft put them in officialSources.
  try {
    const host=new URL(source.url).hostname.toLowerCase();
    if(source.sourceType==='REPORTING'||/\bespn\b/i.test(source.origin||'')||
      ['espn.com','moneypuck.com','dratings.com','dimers.com','rotowire.com','covers.com'].some(domain=>host===domain||host.endsWith(`.${domain}`)))return false;
  }catch{return false;}
  const observed = time(source.asOf || source.checkedAt), issued = time(report.ts);
  if (!Number.isFinite(observed) || !Number.isFinite(issued) || observed > issued) return false;
  // Odds observation and personnel observation are separate clocks. A new
  // price snapshot does not make recent, same-event official facts disappear.
  // This is a reuse lead; final dependency/materiality gates still own clearance.
  const window={MLB:120,NHL:240,NBA_WNBA:180,NFL:180,NCAAF:180,CFL:180,SOCCER:90}[sport]||90;
  if (issued-observed > window*60000) return false;
  try { const url = new URL(source.url); return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password; }
  catch { return false; }
}
function personnelSourceView(source) {
  return {url:source.url, origin:source.origin || source.title || null, asOf:source.asOf || source.checkedAt,
    fact:source.fact || source.finding, finalRecheck:source.finalRecheck === true};
}
function routeFor(row, receipt, report) {
  const forward=gameSelectionActive(report);
  if(row.opinionReview?.required && !row.opinionReview.complete)return 'DIRECTIONAL_OPINION_REVIEW';
  if(row.quarterbackFollowUp?.required && !row.quarterbackFollowUp.complete)return 'QB_STARTER_FOLLOW_UP';
  if (row.forecastLeadReview?.required && !row.forecastLeadReview.complete) return 'FORECAST_CAPTURE_REVIEW';
  if(forward && row.gamePassReviewRequired && row.reviewState!=='COMPLETE')return 'GAME_FORECAST_RESEARCH';
  if (row.state === 'EVALUATED' && ['BET', 'LEAN', 'WAIT', 'PASS'].includes(row.status) && !((row.promising || row.reviewRequired) && row.reviewState === 'UNFINISHED')) return 'COMPLETED';
  if (receipt?.cardEvidenceDetachment || receipt?.blocker?.progress?.stage === 'CARD_EVIDENCE_REBUILD') return 'REPAIR_EXACT_EVIDENCE';
  const options = [row, ...list(row.options)];
  const directionalFinding = list(receipt?.decision?.cardEvidence?.findings).some(finding => finding.stance === 'SUPPORT') ||
    list(receipt?.candidateDraft?.decision?.cardEvidence?.findings).some(finding => finding.stance === 'SUPPORT');
  if (receipt?.researchRouting?.requiresDeepReview === true || row.promising || directionalFinding || options.some(option =>
    option.nativeFairComparison?.supportsPointReview === true || !forward && (option.marketComparison?.direction === 'FAVORABLE' || Number(option.marketComparison?.edgeProbabilityPoints) > 0) ||
    list(option.forecastComparisons).some(forecast => forecast.direction === 'SUPPORTS_PRICE'))) return 'DEEP_REVIEW';
  // A negative screen is permission to REVIEW a PASS, never an automatic PASS.
  // Producer-identified close calls, contrary model findings and material uncertainty
  // must be escalated after the shared event scan; no numerical betting buffer is added.
  if(forward)return 'GAME_FORECAST_RESEARCH';
  if (options.some(option => Number.isFinite(option.marketComparison?.edgeProbabilityPoints) && option.marketComparison.edgeProbabilityPoints < 0)) return 'MARKET_PASS_REVIEW';
  return 'REFERENCE_OR_FORECAST_RESEARCH';
}
const actionFor = route => ({
  DIRECTIONAL_OPINION_REVIEW: 'Review the exact supporting forecast and any earlier LEAN. Separate BET eligibility from directional judgment; assess a zero-stake provisional LEAN and its named recheck. Record the source-linked material objection and changed finding, or correct the decision. See docs/GAME_DAY_COVERAGE_REPAIR.md.',
  FORECAST_CAPTURE_REVIEW: 'A published exact probability is already recorded in source notes. Inspect that source field, embed its real forecastCapture, preserve observation/model times, and complete current applicability plus BET/LEAN review. If unusable, record a source-linked specific rejection. Never treat missing structured evidence as no forecast found.',
  QB_STARTER_FOLLOW_UP: 'Perform current team and targeted quarterback starter research; capture a named expected/confirmed starter or actual source-search shortfall. Then review the exact market. See docs/QUARTERBACK_FOLLOW_UP.md.',
  COMPLETED: 'Preserve the completed exact-selection decision and normal publication validation.',
  REPAIR_EXACT_EVIDENCE: 'Rebuild the exact-selection evidence binding before reassessment; never use a different selection card as a substitute.',
  DEEP_REVIEW: 'Use the event package, disposition applicable forecasts and directional findings, resolve material inputs, then assess the exact paired market under existing Core rules.',
  MARKET_PASS_REVIEW: 'Finish the shared event scan and selection-specific applicability check. A justified unfavorable market comparison may conclude PASS without an exhaustive exact-probability search. Escalate close calls, contradictory forecasts or decision-sensitive facts; do not auto-PASS.',
  REFERENCE_OR_FORECAST_RESEARCH: 'Reuse the event scan, then obtain a compatible exact reference or defensible sourced forecast. Missing reference is not proof of no value.',
  GAME_FORECAST_RESEARCH: 'Assess the current game forecast, matchup, personnel and native fair at the exact offered contract. For Pinnacle use the offered price and family signal. Check current matchup, lineup sensitivity, price changes and past source accuracy before deciding. Review an eligible 0.50-point forecast advantage for LEAN and 2.00 points for supported-fair BET with conservative-bound/Core/risk clearance. Smaller positive gaps may receive a source-led price WAIT; unfinished research remains incomplete.',
  IDENTITY_REVIEW: 'Resolve exact sport, event and start-time identity before sharing research.'
}[route]);

/**
 * Plan ALL available selections, separately from the positive-candidate shortlist.
 * Source packages contain immutable review leads, not inherited personnel clearance,
 * probabilities, stances, card text, or current-run research-completion claims.
 */
export function buildEventResearchPlan({report = {}, sidecar = {}, candidateAssessment = {}, forecastCoverage = {}, priorReceipts = new Map(), checkpointResearch = new Map()} = {}) {
  const inventory = list(candidateAssessment.selections), receipts = list(sidecar.primaryAnalysis?.receipts);
  const candidatePending=new Set(unfinishedCandidateReviews({ts:report.ts,feedGeneratedAt:report.feedGeneratedAt},
    {primaryAnalysis:sidecar.primaryAnalysis,candidateAssessment}).map(row=>row.selectionId));
  const expandedSourceReview = time(report.ts) >= time(SOURCE_AGGREGATION_FROM);
  const groups = new Map(), warnings = [], seen = new Set();
  for (const row of inventory) {
    if (seen.has(row.selectionId)) { warnings.push(`Duplicate inventory selection ${row.selectionId}; resolve identity before use.`); continue; }
    seen.add(row.selectionId);
    const identity = keyFor(row), eventKey = identity || `INVALID:${row.selectionId}`;
    if (!groups.has(eventKey)) groups.set(eventKey, {eventKey, sport:row.sport, eventId:row.eventId,
      eventDate:row.eventDate, label:row.eventLabel || null, selections:[], sourceMap:new Map(), personnelMap:new Map(), conflicts:new Set()});
    const event = groups.get(eventKey), matches = receipts.filter(receipt => receipt.selectionId === row.selectionId);
    const receipt = matches.length === 1 ? matches[0] : null;
    if (matches.length > 1) warnings.push(`Duplicate receipts for ${row.selectionId}; no research reuse or completion inferred.`);
    const route = !identity || matches.length > 1 ? 'IDENTITY_REVIEW' : routeFor(row, receipt, report);
    if (!event.label && row.eventLabel) event.label = row.eventLabel;
    const recordedMissing=receipt?.blocker?.missing || row.blocker?.missing;
    event.selections.push({selectionId:row.selectionId, marketDetail:row.marketDetail, side:row.side,
      ...(row.signal?{signal:row.signal,grahamFairHandoff:row.grahamFairHandoff}:{}),
      candidateReviewPending:candidatePending.has(row.selectionId),
      producerReviewPending:candidatePending.has(row.selectionId) ||
        row.state!=='EVALUATED' && producerReviewPlaceholder(recordedMissing || list(row.missingResearch).join(',')),
      state:row.state, status:row.status || null, route, reviewState:row.reviewState || null, missingResearch:list(row.missingResearch), quote:row.quote || null, assessedQuote:row.assessedQuote || null,
      exactOptions:list(row.options).map(option => ({quote:option.quote, marketComparison:option.marketComparison || null,
        forecastAggregation:option.forecastAggregation||null})),
      priceComparison:row.marketComparison || null, nativeFairComparison:row.nativeFairComparison || null, blocker:row.blocker || receipt?.blocker?.reason || null,
      forecastAggregation:row.forecastAggregation||null,quarterbackFollowUp:row.quarterbackFollowUp || null,
      opinionReview:row.opinionReview || null,nextAction:actionFor(route), producerRoutingRationale:receipt?.researchRouting?.rationale || null});
    event.selections.at(-1).forecastCaptureReviews = list(row.forecastLeadReview?.leads).filter(lead => lead.state === 'REVIEW_REQUIRED');
    if (identity && matches.length <= 1) event.selections.at(-1).opinionResearch = opinionResearchBrief({report,row,receipt,
      prior:priorReceipts instanceof Map ? priorReceipts.get(row.selectionId) : null,inputs:sidecar.gameIntelligenceInputs});
    if (!identity || matches.length > 1) continue;
    const collect = (record, priorReportPath = null, checkpoint = null) => {
      for (const block of personnelBlocksOf(record)) for (const source of list(block?.officialSources)) {
        if (!currentOfficialPersonnelSource(source, report,event.sport)) continue;
        const view={...personnelSourceView(source),priorReportPath,...(checkpoint?{priorCheckpointPath:checkpoint.checkpointPath,checkpointBlobSha:checkpoint.checkpointBlobSha,issued:false}:{}),requiresCurrentApplicabilityReview:true};
        event.personnelMap.set(JSON.stringify([view.url,view.asOf,view.fact]),view);
      }
      for (const source of sourcesOf(record)) {
        if (!usableSource(source, event, report)) continue;
        const existing = event.sourceMap.get(source.id);
        if (existing && priorReportPath && !existing.priorReportPath) continue;
        if (existing && !priorReportPath && existing.priorReportPath) {
          event.sourceMap.set(source.id, {source:structuredClone(source), priorReportPath:null, requiresCurrentApplicabilityReview:true});
        } else if (existing && signature(existing.source) !== signature(source)) event.conflicts.add(source.id);
        else if (!existing) event.sourceMap.set(source.id, {source:structuredClone(source), priorReportPath,
          ...(checkpoint?{priorCheckpointPath:checkpoint.checkpointPath,checkpointBlobSha:checkpoint.checkpointBlobSha,issued:false}:{}),
          requiresCurrentApplicabilityReview:true});
      }
    };
    collect(receipt);
    const prior = priorReceipts instanceof Map ? priorReceipts.get(row.selectionId) : null;
    for (const entry of prior ? [...list(prior.researchHistory), prior] : []) {
      const priorDate = entry?.row?.decision?.feed?.eventDate || entry?.row?.candidateDraft?.decision?.feed?.eventDate || entry?.row?.eventDate;
      if (time(priorDate) === time(row.eventDate)) collect(entry.row, entry.reportPath || null);
    }
    for(const entry of list(checkpointResearch.get(row.selectionId))) {
      if(time(entry.row?.decision?.feed?.eventDate)===time(row.eventDate))collect(entry.row,null,entry);
    }
  }
  const events = [...groups.values()].map(event => {
    for (const id of event.conflicts) { event.sourceMap.delete(id); warnings.push(`Conflicting source ID ${id} in ${event.eventKey}; source not shared.`); }
    const pending = event.selections.filter(row => row.route !== 'COMPLETED');
    for(const fact of list(sidecar.gameIntelligenceInputs?.facts)){
      if(fact.kind!=='OFFICIAL_PERSONNEL'||fact.sourceKind!=='OFFICIAL'||fact.sport!==event.sport||String(fact.eventId)!==String(event.eventId)||time(fact.startTime)!==time(event.eventDate))continue;
      const source={url:fact.url,origin:'Official league personnel observation',asOf:fact.observedAt,fact:JSON.stringify(fact.details)};
      if(!currentOfficialPersonnelSource(source,report,event.sport))continue;
      event.personnelMap.set(JSON.stringify([source.url,source.asOf,source.fact]),{...source,requiresCurrentApplicabilityReview:true,fromPinnedDossier:true});
    }
    const currentOfficialPersonnelSources = [...event.personnelMap.values()];
    const personnelFollowUp = pending.length === 0
      ? {required:false,state:'NOT_REQUIRED',sources:currentOfficialPersonnelSources,instruction:'No pending exact selection requires a new personnel review.'}
      : currentOfficialPersonnelSources.length
        ? {required:false,state:'CURRENT_OFFICIAL_CHECK_RECORDED',sources:currentOfficialPersonnelSources,
            instruction:'Recent official personnel facts are recorded for this exact event. Preserve their observation times, review current applicability and any changed dependencies, and perform only the remaining material checks. A new odds pull alone does not require repeating unchanged event research.'}
        : {required:true,state:'CURRENT_OFFICIAL_CHECK_REQUIRED',sources:[],
            instruction:'Perform and record a current authoritative league/team personnel check, or document a real dependency-specific source shortfall and assess its decision sensitivity under the personnel gate. Reporting leads alone are not personnel clearance; a source does not have to postdate the odds pull.'};
    // Surface the existing coverage module's fallbacks in the event work plan.
    // One source retrieval can answer several sides; listing it is not execution.
    const forecastRows = list(forecastCoverage.selections).filter(row => String(row.eventId) === String(event.eventId) &&
      (row.sport === event.sport || (event.sport === 'NBA_WNBA' && ['NBA','WNBA'].includes(row.sport))) &&
      time(row.startTime) === time(event.eventDate));
    // A completed market decision must not hide captured forecasts still
    // awaiting applicability review. Share latest source fields once per event;
    // neither this queue nor a capture establishes eligibility or a decision.
    const latestForecasts=new Map();
    for(const row of forecastRows)for(const record of list(row.records)){
      if(!record.recordId||!Number.isFinite(time(record.observedAt))||time(record.observedAt)>time(report.ts)||
        list(record.reasons).some(reason=>['EVENT_MISMATCH','OBSERVATION_TIME_INELIGIBLE','MODEL_FAMILY_CONFLICT','MARKET_DEPENDENCE_CONFLICT','SOURCE_NOT_REGISTERED','SOURCE_PROVENANCE_INCOMPLETE'].includes(reason)))continue;
      const key=JSON.stringify([record.sourceId,record.kind,record.marketDetail,record.period,record.side,record.line??null]);
      const prior=latestForecasts.get(key);
      if(!prior||time(record.observedAt)>time(prior.observedAt))latestForecasts.set(key,record);
    }
    const forecastReviews=[...latestForecasts.values()].filter(record=>list(record.reasons).includes('CURRENT_REVALIDATION_REQUIRED')).map(record=>({
      recordId:record.recordId,sourceId:record.sourceId,modelFamily:record.modelFamily,url:record.url,
      kind:record.kind,probability:record.probability,probabilityBasis:record.probabilityBasis,
      marketDetail:record.marketDetail,period:record.period,side:record.side,line:record.line??null,
      forecastAt:record.forecastAt,observedAt:record.observedAt,limitation:record.limitation,
      selectionIds:forecastRows.filter(row=>row.marketDetail===record.marketDetail&&row.side===record.side&&
        (record.marketDetail==='full_game_moneyline'||row.line===record.line)).map(row=>row.selectionId),
      requiresCurrentApplicabilityReview:true,
      nextAction:'Inspect the immutable captured field and named current personnel/settlement assumptions. Append an actual current-report revalidation or record a concrete applicability shortfall; preserve original model and observation times. Then reassess agreement/conflict at each exact price.'
    }));
    const sourceQueue = new Map();
    // One eligible ESPN point must not hide the rest of the event's source
    // coverage. Research each applicable source once per game, then reuse it.
    for (const row of forecastRows.filter(row => expandedSourceReview || !list(row.eligibleExactRecordIds).length)) {
      for (const source of list(row.nextRoutes)) {
        if (!sourceQueue.has(source.sourceId)) sourceQueue.set(source.sourceId, {...source, selectionIds:[], questions:[]});
        const queued = sourceQueue.get(source.sourceId);
        queued.selectionIds.push(row.selectionId);
        queued.questions.push({selectionId:row.selectionId, marketDetail:row.marketDetail, side:row.side, line:row.line, role:source.role});
      }
    }
    // One event-level follow-up, chosen from existing routes. Never launch a second odds request.
    const targeted=event.selections.filter(s=>s.signal&&s.route!=='COMPLETED'&&
      (s.signal.split||s.signal.families===1&&(s.signal.lean||s.signal.priceWait)));
    for(const s of targeted){
      const existing=new Set(list(forecastRows.find(r=>r.selectionId===s.selectionId)?.records)
        .filter(r=>r.eligibility==='ELIGIBLE_EXACT').map(r=>r.modelFamily));
      const next=[...sourceQueue.values()].find(q=>q.modelFamily&&!existing.has(q.modelFamily)&&
        q.marketDependence!=='SYNDICATED_CATALOG'&&q.questions.some(x=>x.selectionId===s.selectionId&&x.role==='EXACT_CANDIDATE'));
      if(next){
        next.priorityReason='Check a distinct model family for the same full-game price and settlement. Reuse the result across this game.';
        break;
      }
    }
    const curatedPicks=list(sidecar.gameIntelligenceInputs?.curatedPicks).filter(row=>validCuratedRecord(row,null,report.ts)&&
      String(row.eventId)===String(event.eventId)&&time(row.startTime)===time(event.eventDate)&&
      (row.sport===event.sport||event.sport==='NBA_WNBA'&&['NBA','WNBA'].includes(row.sport)));
    const curatedResearch={records:curatedPicks,originCount:new Set(curatedPicks.map(row=>row.originId)).size,
      instruction:'Use the captured outside models and public expert picks first. Preserve origin, native units, original line/price and strongest contrary view. Resolve only consequential source/personnel gaps, then author the existing exact-price decision. Missing source probability does not erase a sourced pick; never invent its probability or treat consensus as betting authority.'};
    const forecastRetrieval = {state:'RETRIEVAL_QUEUE_NOT_EXECUTED',
      selectionsWithoutExactForecast:forecastRows.filter(row => !list(row.eligibleExactRecordIds).length).length,
      attempts:forecastRows.flatMap(row => list(row.attempts).map(attempt => ({selectionId:row.selectionId,...attempt}))),
      nextSources:[...sourceQueue.values()].sort((a,b)=>Number(!!b.priorityReason)-Number(!!a.priorityReason)),
      instruction:time(report.ts)>=time(SLATE_FOCUSED_FROM)?'Use captured opinions and saved game research first. Open an additional source only for a named decision-changing gap or conflict. Record actual access limits once; do not repeat the whole catalogue. Preserve current exact-price and source-applicability checks.':'Start with captured curated opinions and existing forecast records. Use remaining source routes for a consequential gap or conflict, including when ESPN is already present. Respect documented collection/reuse limits. Record real access/field gaps, capture permitted numeric findings and compare agreement plus contrary evidence at each exact price. Assess BET first, then LEAN, WAIT or PASS; listing a source is not completed retrieval.'};
    return {eventKey:event.eventKey, sport:event.sport, eventId:event.eventId, eventDate:event.eventDate,
      label:event.label || `${event.sport} event ${event.eventId}`, available:event.selections.length,
      completed:event.selections.length-pending.length, pending:pending.length,
      producerReviewPending:pending.filter(row=>row.producerReviewPending).length,
      candidateReviewsPending:pending.filter(row=>row.candidateReviewPending).length,
      sharedResearchRequired:pending.length>0, personnelFollowUp, researchPackage:{state:'REVIEW_LEADS_ONLY', sources:[...event.sourceMap.values()],
        instructions:'Review current personnel, matchup, weather/rest and relevant forecast leads once for this event. Preserve source times; map the finding, application and limitation separately to each exact selection.'},
      sourceReviewPending:expandedSourceReview && sourceQueue.size>0 && time(report.ts)<time(SLATE_FOCUSED_FROM),
      forecastRetrieval, forecastReviews, curatedResearch,
      opinionResearch:event.selections.map(row => row.opinionResearch).filter(Boolean),
      strategyResearch:eventStrategyResearch({sport:event.sport,eventId:event.eventId,startTime:event.eventDate},
        sidecar.gameIntelligenceInputs?.strategyResearch,list(sidecar.gameIntelligenceInputs?.facts).filter(f=>String(f.eventId)===String(event.eventId))),
      selections:event.selections};
  }).map(event => ({...event,scheduleUrgency:scheduleUrgency(event,report.ts)}))
    .sort((a,b) => Number(b.scheduleUrgency.code==='SUNDAY_EARLY_NFL')-Number(a.scheduleUrgency.code==='SUNDAY_EARLY_NFL') ||
      (a.scheduleUrgency.code==='SUNDAY_EARLY_NFL' && b.scheduleUrgency.code==='SUNDAY_EARLY_NFL'
        ? Number(b.producerReviewPending>0)-Number(a.producerReviewPending>0) : 0) ||
      Number(b.candidateReviewsPending>0)-Number(a.candidateReviewsPending>0) ||
      (time(a.eventDate) || Infinity)-(time(b.eventDate) || Infinity) || a.eventKey.localeCompare(b.eventKey));
  const rows = events.flatMap(event => event.selections), pending = rows.filter(row => row.route !== 'COMPLETED');
  const routes = {};
  for (const row of rows) routes[row.route] = (routes[row.route] || 0) + 1;
  const sports = {};
  for (const event of events) {
    const sport = sports[event.sport] ||= {available:0,completed:0,pending:0,events:0};
    sport.available += event.available; sport.completed += event.completed; sport.pending += event.pending; sport.events++;
  }
  const earlyNfl=events.filter(event=>event.scheduleUrgency.code==='SUNDAY_EARLY_NFL');
  const sundayNfl={state:earlyNfl.length?'EARLY_KICKOFF_REVIEW_REQUIRED':'NO_EARLY_KICKOFF_REVIEW',
    events:earlyNfl.length,pendingSelections:earlyNfl.reduce((sum,event)=>sum+event.pending,0),
    nextEventId:earlyNfl[0]?.eventId || null};
  if(earlyNfl.length)warnings.push(`Sunday early NFL review remains unfinished: ${sundayNfl.pendingSelections} selections across ${earlyNfl.length} events before kickoff. Complete this queue before later games; generic candidate-review blockers are unfinished producer work.`);
  if (Number.isFinite(time(report.ts)) && new Intl.DateTimeFormat('en-US',{timeZone:'America/Vancouver',weekday:'long'}).format(new Date(report.ts)) === 'Saturday' &&
      sports.NCAAF?.available > 0 && sports.NCAAF.completed === 0)
    warnings.push('College Game Day coverage is unfinished: available NCAAF selections have zero completed decisions. Finish event reviews; missing cards do not establish no value.');
  return {schema:1, version:EVENT_RESEARCH_VERSION, effectiveFrom:EVENT_RESEARCH_FROM, asOf:report.ts,
    mode:'RESEARCH_ORCHESTRATION_ONLY', decisionAuthority:false, state:inventory.length ? 'FULL_INVENTORY_PLANNED' : 'NO_INVENTORY',
    sports, sundayNfl, counts:{available:rows.length, events:events.length, completed:rows.length-pending.length, pending:pending.length,
      researchIncomplete:pending.filter(row => row.blocker?.reason === 'RESEARCH_INCOMPLETE' || row.blocker === 'RESEARCH_INCOMPLETE').length,
      eventScansPending:events.filter(event => event.pending>0).length, routes}, events,
    forecastReviewCounts:{events:events.filter(event=>event.forecastReviews.length).length,records:events.reduce((sum,event)=>sum+event.forecastReviews.length,0)},
    sourceCoverageReviewCounts:{events:events.filter(event=>event.sourceReviewPending).length,
      sourceEventRoutes:events.filter(event=>event.sourceReviewPending).reduce((sum,event)=>sum+event.forecastRetrieval.nextSources.length,0)},
    summary:`${rows.length-pending.length} completed decisions; ${pending.length} selections still require assessment across ${events.filter(event => event.pending>0).length} events. An empty positive shortlist does not mean research is complete or no value exists.`,
    warnings, limitations:[
      'All routes are research instructions, not betting decisions. No grade, stake, fair value or price is changed.',
      'Shared sources never transfer a probability, personnel clearance or directional stance between different selections.',
      'A market PASS needs an actual current event review and exact-selection rationale, not merely missing forecasts.',
      'Complete unrelated selections may publish while real unfinished work remains separately visible.'
    ]};
}

// Small producer-facing execution view. The full audit remains available; a
// large repeated per-selection evidence payload must not hide the next work.
export function buildResearchWorkPlan(plan = {}, {eventId = null} = {}) {
  const capturedReviews = list(plan.events).reduce((count,event) => count + list(event.forecastReviews).length,0);
  const workloadByEvent=new Map(list(plan.workload?.assessments).map(row=>[row.eventId,row]));
  const events = list(plan.events).filter(event => event.pending > 0 || list(event.forecastReviews).length > 0 || event.sourceReviewPending || time(plan.asOf)<time(SLATE_FOCUSED_FROM)&&list(event.opinionResearch).length > 0).map(event => ({
    eventId:event.eventId, sport:event.sport, eventDate:event.eventDate, label:event.label,scheduleUrgency:event.scheduleUrgency,
    pending:event.pending, completed:event.completed,producerReviewPending:event.producerReviewPending || 0,candidateReviewsPending:event.candidateReviewsPending || 0,sourceReviewPending:event.sourceReviewPending===true,
    sourceLeads:list(event.researchPackage?.sources).map(({source, priorReportPath,priorCheckpointPath,checkpointBlobSha,issued}) => ({
      id:source.id, url:source.url, observedAt:source.checkedAt || source.asOf,
      finding:source.finding || source.fact, priorReportPath,
      ...(priorCheckpointPath?{priorCheckpointPath,checkpointBlobSha,issued}:{}),requiresCurrentApplicabilityReview:true})),
    personnelFollowUp:event.personnelFollowUp || null,
    forecastReviews:list(event.forecastReviews),curatedResearch:event.curatedResearch,strategyResearch:event.strategyResearch,
    opinionResearch:list(event.opinionResearch),
    selections:list(event.selections).filter(row => row.route !== 'COMPLETED').map(row => ({
      ...(row.signal?{signal:row.signal,grahamFairHandoff:row.grahamFairHandoff,nativeFairComparison:row.nativeFairComparison}:{}),
      selectionId:row.selectionId, route:row.route, reviewState:row.reviewState,missingResearch:list(row.missingResearch),recordedBlocker:row.blocker||null,quote:row.quote, comparison:row.priceComparison,
      forecastAggregation:row.forecastAggregation||null,quarterbackFollowUp:row.quarterbackFollowUp || null,
      opinionReview:row.opinionReview || null,forecastCaptureReviews:list(row.forecastCaptureReviews), nextAction:row.nextAction})),
    forecastSources:list(event.forecastRetrieval?.nextSources).map(source => ({
      ...(source.priorityReason?{priorityReason:source.priorityReason}:{}),sourceId:source.sourceId,urls:source.urls,questions:source.questions,collectionMode:source.collectionMode,
      automatedReuse:source.automatedReuse,usageUrl:source.usageUrl,notes:source.notes})),
    nextAction:workloadByEvent.get(String(event.eventId))?.nextAction || (event.forecastReviews?.length ? 'Review the captured forecast fields and current applicability before repeating source discovery or treating this event as fully reviewed. Completed market cards remain publishable under their own evidence rules.' : event.personnelFollowUp?.required ? event.personnelFollowUp.instruction : event.sourceReviewPending ? event.forecastRetrieval.instruction :
      'Revalidate named event facts, review captured forecasts and any qualified market comparison, then finish the exact source-led opinion or supported market/fair assessment before opening another event. Escalate decision-changing news and record genuine remaining gaps.'
    )
  }));
  if (eventId !== null && !events.some(event => String(event.eventId) === String(eventId))) throw new Error('No pending event matches --event-id');
  const outputEvents = eventId !== null ? events.filter(event => String(event.eventId) === String(eventId)) : events.map(event => ({
    eventId:event.eventId, sport:event.sport, eventDate:event.eventDate, label:event.label,scheduleUrgency:event.scheduleUrgency, pending:event.pending, completed:event.completed,producerReviewPending:event.producerReviewPending,candidateReviewsPending:event.candidateReviewsPending,
    sourceLeadCount:event.sourceLeads.length, personnelFollowUpState:event.personnelFollowUp?.state || null,
    routes:event.selections.reduce((counts,row) => ({...counts,[row.route]:(counts[row.route] || 0)+1}),{}),
    nextForecastSources:event.forecastSources.map(source => source.sourceId),
    capturedForecastsAwaitingReview:event.forecastReviews.length,curatedOrigins:event.curatedResearch?.originCount||0,
    positiveForecastOpportunities:event.opinionResearch.length,sourceReviewPending:event.sourceReviewPending,nextAction:event.nextAction
  }));
  return {schema:1, mode:'RESEARCH_WORK_PLAN', decisionAuthority:false, counts:plan.counts,sports:plan.sports,sundayNfl:plan.sundayNfl,
    nextEventId:(outputEvents.find(event=>event.pending>0) || outputEvents[0])?.eventId || null,forecastReviewCounts:plan.forecastReviewCounts,
    sourceCoverageReviewCounts:plan.sourceCoverageReviewCounts,
    reviewCompletionState:plan.counts?.pending > 0 ? 'DECISIONS_PENDING' : capturedReviews > 0 ? 'CAPTURED_FORECAST_REVIEW_PENDING' : 'COMPLETE',
    capturedForecastReviewsPending:capturedReviews,
    completionState:plan.counts?.available > 0 && plan.counts?.completed === 0 ? 'NO_COMPLETED_DECISIONS' :
      plan.counts?.pending > 0 ? 'PARTIAL' : 'COMPLETE',
    instructions:[
      'Scan the full inventory, then follow nextEventId and scheduleUrgency: complete Sunday early NFL reviews before later games, otherwise use start-time order. Research leads are not completed research.',
      'Missing independent forecasts or calibrated intervals do not block the qualified market LEAN/PASS route.',
      'Review already captured forecast points first, including events with completed market decisions. Append real applicability checks; this queue does not certify eligibility or block publication. A missing BET bound is not a failed retrieval.',
      ...(time(plan.asOf)>=time(SLATE_FOCUSED_FROM)?['Use workload.assessments to reuse saved game research and investigate changed inputs. Source catalogues are optional routes for consequential gaps, not an exhaustive reading list. Recheck original source clocks, current applicability and every exact quote.']:['Review remaining applicable source routes once per event even with ESPN present. Combine compatible forecasts and contrary evidence at each price; assess possible BETs before LEAN, WAIT or PASS. Access limitations do not veto completed unrelated cards.']),
      'When no decisions are completed, diagnose the failed source-to-decision step explicitly; never describe this as no value found.'
    ], detailInstruction:'Repeat candidates --work-plan --event-id EVENT_ID for exact quotes, original source leads and source questions for one pending event.',
    ...(plan.workload?{workload:{...plan.workload,assessments:eventId===null?plan.workload.assessments:
      list(plan.workload.assessments).filter(row=>String(row.eventId)===String(eventId))}}:{}),events:outputEvents, warnings:list(plan.warnings)};
}
