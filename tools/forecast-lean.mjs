import {nhlCorroborationApplies,inspectNhlCorroboration,buildNhlCorroboration,validateNhlCorroboration,
  nhlCorroborationPriceTarget,nhlCorroborationText,buildNhlPinnacleReview,nhlPinnacleReviewText} from './nhl-forecast-corroboration.mjs';
import {adaptiveResearchActive} from './strategy-research.mjs';
import {evaluate,matchCondition,loadProductionFramework} from './core-handicap-framework.mjs';
import {gameSelectionActive,forecastQualification,forecastLeanPriceTarget,LEAN_MIN_PROBABILITY_POINTS,BET_MIN_PROBABILITY_POINTS} from './game-selection-policy.mjs';

// A reviewed published probability can support an opinion without becoming
// an independently validated fair or acquiring BET/staking authority.
export const FORECAST_LEAN_FROM = '2026-10-01T12:00:00-07:00';
export const FORECAST_LEAN_DEFAULT_FROM = '2026-10-06T15:53:55-07:00';
export const FORECAST_LEAN_DEFAULT_MIN_POINTS = 1;
export const NHL_FORECAST_PRICE_WAIT_FROM = '2026-10-13T07:07:42-07:00';
const text = v => typeof v === 'string' && v.trim().length > 0;
const list = v => Array.isArray(v) ? v : [];
const close = (a,b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b)<1e-8;
const ensure = (ok,msg) => {if (!ok) throw new Error(`Forecast LEAN: ${msg}`);};
const nhlPriceOpinion = (report, rec) => Date.parse(report?.ts) >= Date.parse(NHL_FORECAST_PRICE_WAIT_FROM) &&
  rec?.coreAssessment?.context?.sport === 'NHL' && rec?.coreAssessment?.context?.marketDetail === 'full_game_moneyline';
const points = rec => 100 * (rec.probability - 1 / Number(rec.comparison?.priceDecimal));
function targetPrice(probability) {
  ensure(Number.isFinite(probability) && probability > FORECAST_LEAN_DEFAULT_MIN_POINTS / 100 && probability < 1,
    'forecast point must permit a finite one-point price condition');
  const decimal = 1 / (probability - FORECAST_LEAN_DEFAULT_MIN_POINTS / 100);
  const raw = decimal >= 2 ? (decimal - 1) * 100 : -100 / (decimal - 1);
  // Round toward a better offered price, so the visible threshold really clears one point.
  const american = Math.ceil(raw - 1e-9);
  return {decimal, american: american > 0 ? `+${american}` : String(american)};
}
const leanMinimum = report => gameSelectionActive(report) ? LEAN_MIN_PROBABILITY_POINTS : FORECAST_LEAN_DEFAULT_MIN_POINTS;
const waitPriceTarget = (report, rec, r) => gameSelectionActive(report) ? forecastLeanPriceTarget(r) :
  nhlCorroborationApplies(report,rec) ? nhlCorroborationPriceTarget(report,rec,r.recordId) : targetPrice(r.probability);
// Producer guidance only: current exact forecast comparisons still come from
// the bound-record/applicability validators. This does not create a decision.
import {familySignal} from './pinnacle-selector.mjs';
export function forecastLeanDefault(report, decision, comparisons = []) {
  if (gameSelectionActive(report)) {
    const exact=list(comparisons).filter(r=>close(r.priceDecimal,Number(decision?.feed?.priceDecimal)));
    const signal=decision?.book==='Pinnacle'||decision?.feed?.book==='Pinnacle'?familySignal(exact):null;
    const eligible=signal?exact.filter(r=>r.recordId===signal.representativeId):exact;
    const qualified=eligible.filter(r=>forecastQualification(r).lean);
    const waiting=eligible.filter(r=>forecastQualification(r).priceWait && list(decision?.forecastReview?.records).some(record=>{
      if(record.recordId!==r.recordId)return false;
      try {forecastLeanPriceTarget(record);return true;}catch{return false;}
    }));
    return {active:true,applies:qualified.length>0,flexible:false,decisionAuthority:false,
      minimumEdgeProbabilityPoints:LEAN_MIN_PROBABILITY_POINTS,betReviewMinimumProbabilityPoints:BET_MIN_PROBABILITY_POINTS,
      qualifyingRecordIds:qualified.map(r=>r.recordId),betReviewRecordIds:signal&&!signal.betReview?[]:eligible.filter(r=>forecastQualification(r).betReview).map(r=>r.recordId),
      waitApplies:!qualified.length&&waiting.length>0,waitingRecordIds:waiting.map(r=>r.recordId),
      recommendedStatus:qualified.length?'LEAN':waiting.length?'WAIT':null,
      ...(signal?{signal}:{}),
      instruction:signal?'Use the family median and the representative exact record. Review disagreement, current matchup and personnel. A supported fair and normal risk checks remain mandatory for BET. Record missing analysis separately.':'Use the current game forecast: 0.50 probability point supports LEAN review; 2.00 points triggers supported-fair BET review with a conservative endpoint above break-even and normal Core/risk clearance. An eligible supported LEAN is the default unless actual source-grounded contrary evidence invalidates the preference. A smaller positive gap can support a source-led price WAIT with a concrete 0.50-point trigger. Pinnacle is retained context and cannot qualify or veto the pick. Ordinary unconfirmed lineups or missing published confidence intervals alone do not reject a provisional zero-stake opinion. Review original opposing forecasts and material assumptions; never choose a source just for the desired answer or invent a range.'};
  }
  if (adaptiveResearchActive(report)) return {active:true,applies:false,flexible:true,
    minimumEdgeProbabilityPoints:null,recommendedStatus:null,decisionAuthority:false,
    qualifyingRecordIds:list(comparisons).filter(r=>r.direction==='SUPPORTS_PRICE' && close(r.priceDecimal,Number(decision?.feed?.priceDecimal))).map(r=>r.recordId),
    instruction:'Assess source quality, current applicability, strategy findings, recent performance and contrary evidence. A positive exact forecast can support a discretionary zero-stake LEAN without a fixed one-point gap, second source or available Pinnacle reference. Explain the opinion; retain uncertainty and meaningful rechecks. Source support never automatically assigns a status or stake.'};
  const active = Date.parse(report?.ts) >= Date.parse(FORECAST_LEAN_DEFAULT_FROM);
  const exact = list(comparisons).filter(row => row.direction === 'SUPPORTS_PRICE' &&
    Number.isFinite(row.edgeProbabilityPoints) && row.edgeProbabilityPoints >= FORECAST_LEAN_DEFAULT_MIN_POINTS &&
    close(row.priceDecimal, Number(decision?.feed?.priceDecimal)));
  const corroboration=inspectNhlCorroboration(report,decision);
  const applies = active && decision?.marketAssessment?.basis === 'QUALIFIED_PINNACLE' && exact.length > 0 &&
    (!corroboration.active || corroboration.eligible);
  const waitExact = nhlPriceOpinion(report, decision) ? list(comparisons).filter(row => row.direction === 'SUPPORTS_PRICE' &&
    Number.isFinite(row.edgeProbabilityPoints) && row.edgeProbabilityPoints > 0 && row.edgeProbabilityPoints < FORECAST_LEAN_DEFAULT_MIN_POINTS - 1e-8 &&
    close(row.priceDecimal, Number(decision?.feed?.priceDecimal))) : [];
  let waitRecords=waitExact.map(row=>row.recordId);
  if(corroboration.active) waitRecords=corroboration.supportingRecordIds.filter(id=>{
    try {nhlCorroborationPriceTarget(report,decision,id);return true;}catch{return false;}
  });
  const waitApplies = !applies && decision?.marketAssessment?.basis === 'QUALIFIED_PINNACLE' && waitRecords.length > 0;
  return {active, applies, minimumEdgeProbabilityPoints:FORECAST_LEAN_DEFAULT_MIN_POINTS,
    qualifyingRecordIds:applies ? corroboration.active ? corroboration.supportingRecordIds : exact.map(row => row.recordId) : [],
    ...(nhlPriceOpinion(report, decision) ? {waitApplies, waitingRecordIds:waitApplies ? waitRecords : []} : {}),
    ...(corroboration.active ? {corroboration:{active:true,policyId:corroboration.policyId,eligible:corroboration.eligible,
      approvedSourceIds:['moneypuck','dratings','dimers'],supportingSourceIds:corroboration.supportingSourceIds,
      conflictingSources:corroboration.conflictingSources}} : {}),
    recommendedStatus:applies ? 'LEAN' : waitApplies ? 'WAIT' : null,
    provisional:applies && (decision?.marketAssessment?.informationReview?.state === 'UNRESOLVED' ||
      decision?.coreAssessment?.context?.personnelSensitivity === 'UNRESOLVED'),
    decisionAuthority:false,
    instruction:corroboration.active ? 'NHL forecast LEAN requires two of MoneyPuck, DRatings and Dimers supporting the exact price, with at least one clearing 1.00 probability point. PuckCast remains research context. Author the source-bound Pinnacle disagreement review. WAIT requires a concrete two-source/one-point price condition; otherwise review PASS with INSUFFICIENT_CORROBORATION. Preserve actual contrary forecasts, uncertainty and personnel; agreement is not independence or BET authority.' : applies ? 'Default to a sourced zero-stake LEAN, visibly provisional when assumptions remain unresolved. A PASS needs a specific evidenced exception; Pinnacle disagreement, market dependence, missing intervals and ordinary unconfirmed lineups are limitations, not sufficient rejection reasons.' : waitApplies ? 'Author a zero-stake forecast price WAIT with createForecastWait. Name the current exact price/forecast condition for a one-point LEAN reassessment; preserve Pinnacle disagreement and unresolved personnel. No automatic promotion or wager.' : null};
}

function validateForecastPoint(report, rec, a, ids, {status, basis, from}) {
  if (a == null) return false;
  ensure(Date.parse(report.ts)>=Date.parse(from),'predates forward activation');
  ensure(rec.status===status && /^\$?0(?:\.0+)?$/.test(String(rec.stake)) && rec.playTo==='NO BET' && !rec.priceWatch,'opinion only; cannot authorize BET, stake or a wagering threshold');
  const sourceLed=adaptiveResearchActive(report) && rec.marketAssessment?.basis==='SOURCE_LED_OPINION';
  ensure((rec.marketAssessment?.basis==='QUALIFIED_PINNACLE'||sourceLed) && rec.fairValueEvidence==null,'requires an exact market or forward source-led assessment; cannot masquerade as adopted fair');
  ensure(a.schema===1 && a.basis===basis && a.selectionKey===rec.feed?.selectionKey,'requires exact selection identity');
  ensure((rec.coreAssessment?.context?.fairValueBasis==='MARKET_DERIVED_ONLY'||sourceLed&&rec.coreAssessment?.context?.fairValueBasis==='UNAVAILABLE') && rec.coreAssessment.betEligibleByModelError===false,'must retain honest non-adopted-fair Core classification and blocked BET authority');
  const at=Date.parse(a.checkedAt);
  ensure(Number.isFinite(at) && at>=Date.parse(report.feedGeneratedAt) && at<=Date.parse(report.ts),'requires current producer judgment');
  ensure(Date.parse(rec.feed?.eventDate)>Date.parse(report.ts),'requires an unstarted event');
  for (const k of ['rationale','uncertainty','conflictReview','limitations']) ensure(text(a[k]),`requires ${k}`);
  ensure(a.uncertaintyState==='UNQUANTIFIED' && a.independentFairClaimed===false,'must disclose unquantified forecast uncertainty');
  ensure(list(a.sourceIds).length>0 && a.sourceIds.every(id=>ids.get(id)?.kind==='MODEL'),'requires source-linked model evidence');
  const matches=list(rec.forecastReview?.records).filter(r=>r.recordId===a.forecastRecordId);
  ensure(matches.length===1,'requires one reviewed forecast record');
  const r=matches[0];
  ensure(r.eligibility==='ELIGIBLE_EXACT' && r.kind==='OUTCOME_PROBABILITY' && r.side===rec.feed.side && r.marketDetail===rec.coreAssessment.context.marketDetail,'requires an eligible exact outcome forecast');
  ensure(a.sourceIds.some(id=>ids.get(id)?.url===r.url),'model source URL must match the forecast');
  ensure(close(a.probability,r.probability) && a.probabilityBasis===r.probabilityBasis && a.probability>0 && a.probability<1,'published point/basis must be preserved');
  ensure(r.comparison?.direction==='SUPPORTS_PRICE' && close(r.comparison.priceDecimal,Number(rec.feed.priceDecimal)),'forecast point must support the exact current price');
  ensure(typeof a.provisional==='boolean','requires explicit provisional state');
  const unresolved=rec.marketAssessment.informationReview?.state==='UNRESOLVED' || rec.coreAssessment.context.personnelSensitivity==='UNRESOLVED';
  if (unresolved) ensure(a.provisional===true && text(a.recheckCondition),'unresolved material information requires provisional wording and a named recheck');
  ensure(String(rec.fair).startsWith(sourceLed?'Published forecast point: ':'Market reference: '),'forecast point and market reference must remain separately labelled');
  ensure(new RegExp(`\\b${status}\\b`).test(rec.analysis) && /no (?:bet|wager)/i.test(rec.analysis),'visible analysis must identify an opinion and no wager');
  if (a.provisional) ensure(/provisional/i.test(rec.analysis) && rec.analysis.includes(a.recheckCondition),'visible analysis must carry the provisional condition');
  ensure(rec.analysis.includes(a.uncertainty) && rec.analysis.includes(a.conflictReview),'uncertainty and disagreement must be visible');
  return true;
}

export function validateForecastLean(report, rec, ids = new Map(list(rec?.sourceEvidence).map(s=>[s.id,s]))) {
  if (rec?.forecastLean == null) return false;
  ensure(rec.forecastWait == null, 'cannot carry both forecast LEAN and forecast WAIT');
  const valid = validateForecastPoint(report, rec, rec.forecastLean, ids, {status:'LEAN',basis:'REVIEWED_FORECAST_POINT',from:FORECAST_LEAN_FROM});
  if (gameSelectionActive(report)) {
    const r=list(rec.forecastReview.records).find(r=>r.recordId===rec.forecastLean.forecastRecordId);
    ensure(forecastQualification(r.comparison).lean,'forecast LEAN requires at least 0.50 probability point at the exact current price');
  }
  if (nhlPriceOpinion(report, rec) && !adaptiveResearchActive(report)) {
    const r = list(rec.forecastReview?.records).find(r => r.recordId === rec.forecastLean.forecastRecordId);
    ensure(r.probabilityBasis === 'UNCONDITIONAL' && points(r) >= FORECAST_LEAN_DEFAULT_MIN_POINTS - 1e-8,
      'NHL forecast LEAN requires at least one probability point; smaller positive gaps belong in forecast price WAIT');
  }
  validateNhlCorroboration(report,rec,rec.forecastLean);
  return valid;
}

export function validateForecastWait(report, rec, ids = new Map(list(rec?.sourceEvidence).map(s=>[s.id,s]))) {
  const a = rec?.forecastWait;
  if (a == null) return false;
  const forward=gameSelectionActive(report);
  ensure(rec.forecastLean == null && (forward ? /^full_game_/.test(rec.coreAssessment?.context?.marketDetail||'') : nhlPriceOpinion(report, rec)), forward?'forecast price WAIT requires a supported full-game opinion':'forecast price WAIT is forward-only NHL full-game moneyline opinion');
  validateForecastPoint(report, rec, a, ids, {status:'WAIT',basis:'REVIEWED_FORECAST_PRICE_WAIT',from:NHL_FORECAST_PRICE_WAIT_FROM});
  const r = list(rec.forecastReview.records).find(r => r.recordId === a.forecastRecordId), edge = forward ? r.comparison.edgeProbabilityPoints : points(r);
  const corroborated=nhlCorroborationApplies(report,rec);
  const target=waitPriceTarget(report,rec,r), minimum=leanMinimum(report);
  ensure((forward || r.probabilityBasis === 'UNCONDITIONAL') && edge > 0 && (corroborated || edge < minimum - 1e-8),
    'forecast price WAIT requires a positive gap below the active LEAN threshold or an unresolved historical corroboration price condition');
  ensure(close(a.currentEdgeProbabilityPoints, edge) && a.targetEdgeProbabilityPoints === minimum &&
    close(a.targetPriceDecimal, target.decimal) && a.targetPriceAmerican === target.american, 'forecast WAIT price/edge threshold arithmetic must match the original point');
  ensure(a.targetKind === 'LEAN_REASSESSMENT' && text(a.recheckCondition) && rec.analysis.includes(a.recheckCondition) &&
    a.recheckCondition.includes(a.targetPriceAmerican), 'forecast WAIT must visibly name the exact price condition for LEAN reassessment');
  if (a.provisional) ensure(text(a.personnelRecheckCondition) && a.recheckCondition.includes(a.personnelRecheckCondition),
    'provisional forecast WAIT must preserve the producer-named unresolved personnel recheck');
  const w = rec.waitQualification;
  ensure(w?.mode === 'FORECAST_PRICE_WAIT' && w.actionableIfResolved === false && w.leanReassessmentIfResolved === true &&
    w.forecastRecordId === a.forecastRecordId && list(w.independentSignals).length === 0 &&
    list(w.blockers).length > 0 && w.blockers.every(text) && text(w.rationale), 'forecast WAIT must retain opinion-only qualification without claiming independent wagering support');
  ensure(rec.cardEvidence?.waitCondition?.trigger === a.recheckCondition, 'forecast WAIT card evidence must preserve the price-growth trigger');
  validateNhlCorroboration(report,rec,a,{waiting:true});
  return true;
}

export function validateForecastLeanDirections(report) {
  const groups=new Map();
  for (const rec of list(report?.recs).filter(r=>r.status==='LEAN' || (r.status==='WAIT' && r.forecastWait != null))) {
    const f=rec.feed||{}, key=[rec.coreAssessment?.context?.sport,f.eventId,Date.parse(f.eventDate),f.marketKey,f.line??''].join('|');
    const g=groups.get(key)||{sides:new Set(),forecastOpinion:false};
    g.sides.add(f.side);g.forecastOpinion ||= rec.forecastLean!=null || rec.forecastWait!=null;groups.set(key,g);
  }
  for (const g of groups.values()) if (g.forecastOpinion) ensure(g.sides.size===1,'select one directional preference per exact paired contract; retain disagreement in analysis');
}

/** Producer-supplied judgment is mandatory; this never auto-promotes cards. */
function createSourceLedForecastOpinion(report, rec, judgment, framework, waiting) {
  ensure(adaptiveResearchActive(report),'source-led opinions predate activation');
  const r=list(rec.forecastReview?.records).find(r=>r.recordId===judgment?.forecastRecordId);
  ensure(r,'reviewed record required');
  const next=structuredClone(rec),context={...next.coreAssessment?.context,fairValueBasis:'UNAVAILABLE',independentCurrentSupport:'NONE'};
  context.graduatedResearchIds=[...new Set(framework.graduatedResearchRules.filter(rule=>matchCondition(rule.when,context)).map(rule=>rule.priorId))];
  next.coreAssessment={...next.coreAssessment,frameworkId:framework.frameworkId,context,...evaluate(framework,context),
    fairValueBasisRationale:'A reviewed published point supports an opinion; no independent fair is adopted.',
    uncertaintyStatement:judgment.uncertainty,rationale:judgment.rationale};
  next.fairValueEvidence=null;
  next.fair=`Published forecast point: ${(r.probability*100).toFixed(2)}% (independent fair unavailable)`;
  next.marketAssessment={schema:1,basis:'SOURCE_LED_OPINION',selectionKey:next.feed?.selectionKey,
    probabilityBasis:r.probabilityBasis,informationReview:judgment.informationReview||rec.marketAssessment?.informationReview,
    settlementRationale:judgment.settlementRationale||rec.marketAssessment?.settlementRationale,
    limitations:judgment.limitations,decisionRationale:judgment.rationale};
  if(next.pinnacleBenchmark?.state!=='QUALIFIED')next.benchmarkComparison=null;
  return waiting ? createForecastWait(report,next,judgment) : createForecastLean(report,next,judgment);
}

export function createSourceLedForecastLean(report, rec, judgment, framework=loadProductionFramework()) {
  return createSourceLedForecastOpinion(report,rec,judgment,framework,false);
}

export function createSourceLedForecastWait(report, rec, judgment, framework=loadProductionFramework()) {
  ensure(gameSelectionActive(report),'source-led price WAIT predates the forward selection policy');
  return createSourceLedForecastOpinion(report,rec,judgment,framework,true);
}

/** Producer-supplied judgment is mandatory; this never auto-promotes cards. */
export function createForecastLean(report, rec, judgment) {
  const r=list(rec.forecastReview?.records).find(r=>r.recordId===judgment?.forecastRecordId);
  ensure(r,'reviewed record required');
  const next=structuredClone(rec);
  if (next.forecastWait != null) {
    next.waitQualification = null;
    if (next.cardEvidence) delete next.cardEvidence.waitCondition;
  }
  delete next.forecastWait;
  next.status='LEAN';next.stake='$0';next.playTo='NO BET';delete next.priceWatch;
  next.forecastLean={schema:1,basis:'REVIEWED_FORECAST_POINT',selectionKey:rec.feed.selectionKey,
    checkedAt:report.ts,forecastRecordId:r.recordId,probability:r.probability,probabilityBasis:r.probabilityBasis,
    uncertaintyState:'UNQUANTIFIED',independentFairClaimed:false,...judgment};
  // Canonical identity and the observed model point cannot be overridden by judgment.
  Object.assign(next.forecastLean,{schema:1,basis:'REVIEWED_FORECAST_POINT',selectionKey:rec.feed.selectionKey,
    checkedAt:report.ts,forecastRecordId:r.recordId,probability:r.probability,probabilityBasis:r.probabilityBasis,
    uncertaintyState:'UNQUANTIFIED',independentFairClaimed:false});
  const a=next.forecastLean;
  next.analysis=`${a.provisional?'PROVISIONAL ':''}LEAN — ${a.rationale} ${a.uncertainty} ${a.conflictReview} ${a.provisional?a.recheckCondition:''} No wager; below BET strength.`;
  attachNhlCorroboration(report,next,a,judgment);
  next.edge=`${r.publisher} published ${(r.probability*100).toFixed(2)}% for this exact selection. This is a forecast point, not an independently established fair or profit estimate.`;
  next.support=next.edge;
  next.contrary=`${a.uncertainty} ${a.conflictReview} ${a.limitations}`;
  next.coreAssessment.rationale=next.analysis;
  next.marketAssessment.decisionRationale=next.analysis;
  if (next.cardEvidence) {
    next.cardEvidence.decisionExplanation=next.analysis;
    next.cardEvidence.findings.push({stance:'SUPPORT',sourceIds:a.sourceIds,finding:next.edge,
      application:a.rationale,limitation:a.limitations});
  }
  validateForecastLean(report,next);
  return next;
}

/** A current small positive forecast gap is a price watch for a LEAN, never a bet. */
export function createForecastWait(report, rec, judgment) {
  const r = list(rec.forecastReview?.records).find(r => r.recordId === judgment?.forecastRecordId);
  ensure(r, 'reviewed record required');
  const target = waitPriceTarget(report,rec,r), next = structuredClone(rec), minimum=leanMinimum(report);
  next.status = 'WAIT'; next.stake = '$0'; next.playTo = 'NO BET'; delete next.priceWatch; delete next.forecastLean;
  next.forecastWait = {...judgment, schema:1,basis:'REVIEWED_FORECAST_PRICE_WAIT',selectionKey:rec.feed.selectionKey,
    checkedAt:report.ts,forecastRecordId:r.recordId,probability:r.probability,probabilityBasis:r.probabilityBasis,
    uncertaintyState:'UNQUANTIFIED',independentFairClaimed:false,currentEdgeProbabilityPoints:gameSelectionActive(report)?r.comparison.edgeProbabilityPoints:points(r),
    targetKind:'LEAN_REASSESSMENT',targetEdgeProbabilityPoints:minimum,
    targetPriceDecimal:target.decimal,targetPriceAmerican:target.american};
  const a = next.forecastWait;
  if (a.provisional) {
    ensure(text(judgment?.recheckCondition), 'provisional forecast WAIT needs a producer-named personnel recheck');
    a.personnelRecheckCondition = judgment.recheckCondition;
  }
  a.recheckCondition = nhlCorroborationApplies(report,next)
    ? `Recheck ${rec.title} at ${a.targetPriceAmerican} or better with the two bound approved forecasts, or after a fresh applicable forecast update establishes two of MoneyPuck, DRatings and Dimers above break-even with at least one at 1.00 probability point at the current price. Reassess Pinnacle and goalie/personnel applicability; reaching the condition permits review only and does not authorize a wager.`
    : gameSelectionActive(report) ? `Recheck ${rec.title} at ${a.targetPriceAmerican} or better with this forecast, or when a fresh applicable forecast gives at least ${minimum.toFixed(2)} probability point at the current price. Reassess the forecast and material personnel assumptions; reaching the condition does not authorize a wager.`
    : `Recheck ${rec.title} at ${a.targetPriceAmerican} or better with this forecast, or when a fresh applicable forecast gives at least 1.00 probability point at the current price. Reassess Pinnacle and goalie/personnel applicability; reaching the condition does not authorize a wager.`;
  if (a.provisional) a.recheckCondition += ` ${a.personnelRecheckCondition}`;
  next.analysis = `WAIT — ${a.rationale} ${a.provisional?'Provisional forecast opinion. ':''}${a.uncertainty} ${a.conflictReview} ${a.recheckCondition} No wager; waiting for a meaningful LEAN gap.`;
  attachNhlCorroboration(report,next,a,judgment,{waiting:true});
  next.edge = nhlCorroborationApplies(report,next)
    ? `${r.publisher} published ${(r.probability*100).toFixed(2)}%; current forecast gap ${a.currentEdgeProbabilityPoints.toFixed(2)} probability points. Two-source corroboration and the 1.00-point LEAN condition are not both met.`
    : `${r.publisher} published ${(r.probability*100).toFixed(2)}%; current forecast gap ${a.currentEdgeProbabilityPoints.toFixed(2)} probability points, below the ${minimum.toFixed(2)}-point LEAN threshold.`;
  next.support = next.edge; next.contrary = `${a.uncertainty} ${a.conflictReview} ${a.limitations}`;
  next.waitQualification = {mode:'FORECAST_PRICE_WAIT',actionableIfResolved:false,leanReassessmentIfResolved:true,
    forecastRecordId:r.recordId,independentSignals:[],blockers:[nhlCorroborationApplies(report,next)?'NHL two-source corroboration / 1.00-point condition incomplete':`Forecast price gap below ${minimum.toFixed(2)} probability point`],rationale:a.recheckCondition};
  next.coreAssessment.rationale = next.analysis; next.marketAssessment.decisionRationale = next.analysis;
  if (next.cardEvidence) {
    next.cardEvidence.decisionExplanation = next.analysis;
    next.cardEvidence.waitCondition = {trigger:a.recheckCondition,checkSource:r.url,
      remainingBetRequirements:'Fresh source, quote, material personnel and supported independent-fair/range, Core, staking and exposure review. This trigger permits LEAN reassessment only.'};
    next.cardEvidence.findings.push({stance:'SUPPORT',sourceIds:a.sourceIds,finding:next.edge,application:a.rationale,limitation:a.limitations});
  }
  validateForecastWait(report,next);
  return next;
}

function attachNhlCorroboration(report,rec,assessment,judgment,options={}) {
  if(!nhlCorroborationApplies(report,rec)) return;
  assessment.corroboration=buildNhlCorroboration(report,rec,assessment.forecastRecordId,options);
  assessment.sourceIds=[...new Set([...list(assessment.sourceIds),...assessment.corroboration.sourceIds])];
  assessment.pinnacleReview=buildNhlPinnacleReview(report,rec,judgment?.pinnacleReview);
  rec.analysis+=` ${nhlCorroborationText(rec,assessment)} ${nhlPinnacleReviewText(assessment.pinnacleReview)}`.trimEnd();
}

