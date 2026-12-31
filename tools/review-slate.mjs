// Compile the analyst's explicit contract reviews into an unfrozen report.
// Never selects a status, changes a quote, authorizes a bet or issues History.
import {exactLine} from '../v2/line-review.mjs';
import {validatePersonnelSemantics} from './personnel-semantic-gate.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import labels from '../assets/selection-label.js';
import {parseReportDocument} from './report-document-transport.mjs';
import {derivePrimarySelectionInventory} from './major-sport-market-coverage-gate.mjs';
import {attachForecastCoverage} from './forecast-evidence.mjs';
import {collectForecastLeads} from './forecast-lead-routing.mjs';
import {familySignal,reviewedRows} from './pinnacle-selector.mjs';
import {createSourceLedForecastLean,createSourceLedForecastWait} from './forecast-lean.mjs';
import {forecastLeanPriceTarget} from './game-selection-policy.mjs';
import {loadProductionFramework,matchCondition,evaluate} from './core-handicap-framework.mjs';
import {priceMovement,lineMovement} from './primary-lineage.mjs';
import {americanFromDecimal} from './pinnacle-sharp-benchmark.mjs';
import {blobSha} from './extract-staged-report.mjs';

const read=p=>JSON.parse(fs.readFileSync(p));
const time=Date.parse;
const text=s=>typeof s==='string' && s.trim().length>0;
const percent=p=>(100*p).toFixed(2)+'%';
const displayLine=q=>q.marketKey==='spread'&&q.side==='away'?-q.line:q.line;
const key=q=>[q.eventId,q.marketKey,q.side].join('|');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
// A permitted import is saved in forecastEvidence, not by mutating the
// receipt-bound game intelligence capture. Only exact-line source records
// may supplement that intake here; the existing moneyline route is untouched.
export function recordsForGame(sidecar,id){
  const records=sidecar.gameIntelligenceInputs.records.filter(r=>r.eventId===id);
  const imported=(sidecar.forecastEvidence?.records||[]).filter(r=>r.eventId===id&&
    r.sourceId==='dimers'&&r.kind==='OUTCOME_PROBABILITY'&&
    ['full_game_primary_spread','full_game_primary_puck_line','full_game_primary_total'].includes(r.marketDetail));
  for(const r of imported){
    const matches=records.filter(x=>x.recordId===r.recordId);
    if(!matches.length&&imported.filter(x=>x.recordId===r.recordId).length===1)records.push(r);
    else if(matches.some(x=>!isDeepStrictEqual(x,r))) {
      // Do not let a conflicting imported identity enter the candidate list.
      for(let i=records.length-1;i>=0;i--)if(records[i].recordId===r.recordId&&records[i].sourceId==='dimers')records.splice(i,1);
    }
  }
  return records;
}
function identities(sidecar,id){
  return [recordsForGame(sidecar,id),sidecar.gameIntelligenceInputs.facts.filter(r=>r.eventId===id)];
}
export function worksheet(state,feed){
  const {report,sidecar:s}=state, inputs=s.gameIntelligenceInputs;
  const games=[];
  for(const e of feed.events){
    const rows=s.primaryAnalysis.receipts.filter(x=>x.quote.eventId===e.id);
    if(!rows.length)continue;
    const [records,facts]=identities(s,e.id);
    const goalies=facts.filter(f=>f.kind==='STARTING_GOALIE').map(f=>f.details);
    const lineCandidates=[];
    for(const {quote:q} of rows){
      if(q.book!=='Pinnacle'||q.marketKey==='ml')continue;
      const r=exactLine({id:e.id,league:e.league?.name,home:e.home,away:e.away,start:e.date},
        {market:q.marketKey,key:q.selectionKey,side:q.side,line:displayLine(q),decimal:q.priceDecimal,observedAt:q.quoteObservedAt},
        records,report.ts);
      if(r&&time(r.observedAt)>=time(report.feedGeneratedAt))lineCandidates.push({
        key:q.selectionKey,recordId:r.recordId,probability:r.probability,basis:r.probabilityBasis,url:r.url,observedAt:r.observedAt});
    }
    games.push({lineCandidates,eventId:e.id,away:e.away,home:e.home,start:e.date,
      binding:hash([e.id,e.away,e.home,e.date,rows.map(x=>x.quote),records,facts]),
      goalies,personnelUpdates:facts.filter(f=>f.requiresCurrentApplicabilityReview),
      injuries:facts.filter(f=>f.kind==='INJURIES').map(f=>f.details),
      forecasts:records.map(r=>({recordId:r.recordId,kind:r.kind,source:r.sourceId,side:r.side,market:r.marketDetail,observedAt:r.observedAt,
        probability:r.probability,projection:r.projection,settlement:r.settlement,url:r.url})),
      contracts:rows.map(x=>({key:x.quote.selectionKey,price:americanFromDecimal(x.quote.priceDecimal),
        line:displayLine(x.quote),state:x.state,breakEven:percent(1/x.quote.priceDecimal)}))});
  }
  return {ts:report.ts,feedSha:s.provenance.feedBlobSha,games};
}
export function template(sheet){
  const games=Object.fromEntries(sheet.games.map(g=>[g.eventId,{
    binding:g.binding,checkedAt:null,asOf:null,url:null,origin:null,officialFact:null,fact:null,risk:null,
    recheck:null,goalies:{},conflict:null,reviewedWinnerIds:[],reviewedScoreIds:[],reviewedLineIds:[],otherWinnerReviews:[],
    decisions:Object.fromEntries(g.contracts.filter(c=>c.state==='BLOCKED').map(c=>[c.key,{status:null,reason:null,contrary:null}]))
  }]));
  return {feedSha:sheet.feedSha,games};
}
export function checkGame(g,n,report){
  assert.equal(n.binding,g.binding,'Game inputs changed. Check the new quote and evidence.');
  assert(time(n.checkedAt)>=time(report.feedGeneratedAt) && time(n.checkedAt)<=time(report.ts)
    && time(report.ts)<time(g.start) && time(n.checkedAt)<=Date.now(),'Check must follow intake and precede issuance and kickoff');
  if(n.fallback)assert(text(n.fallback.fact)&&/^https:\/\//.test(n.fallback.url)&&time(n.fallback.asOf)<=time(n.checkedAt),'Invalid secondary source');
  assert(text(n.origin)&&text(n.fact)&&text(n.recheck)&&text(n.risk)&&text(n.officialFact)&&/^https:\/\//.test(n.url)
    &&time(n.asOf)<=time(n.checkedAt),'Missing dated official review');
  const confirmed=g.goalies.filter(v=>v.status==='CONFIRMED');
  for(const v of confirmed)assert.equal(n.goalies?.[v.side],v.name,'Conflicting confirmed starter for '+v.team);
  if(g.goalies.length||g.forecasts?.some(r=>r.source==="moneypuck"))for(const side of ['home','away']){
    assert(text(n.goalies?.[side])&&n.fact.includes(n.goalies[side]),'Name both goalie assumptions');
    if(g.goalies.some(v=>v.side===side&&v.name!==n.goalies[side]))
      assert(text(n.conflict),'Explain differences from projected goalies');
  }
}
function movement(q,prior,price){
  if(!prior)return 'NEW SELECTION • No earlier same-day card. '+price;
  assert.equal(prior.book,q.book,'Different book needs manual comparison');
  const old=prior.price,priceText=priceMovement(old,price)+' '+old+' to '+price;
  if(q.marketKey==='ml')return priceText;
  const a=displayLine(prior.feed),b=displayLine(q);
  return lineMovement(q.side,a,b,q.marketKey)+' '+a+' to '+b+' • '+priceText;
}
function rawFor(records,sel,q,j,g,checkedAt){
  if(sel.marketClass!=='moneyline'&&j.lineForecastId){
    if(typeof j.lineForecastId!=='string'||q.book!=='Pinnacle')return;
    const r=exactLine({id:g.eventId,home:g.home,away:g.away,start:g.start,
      league:sel.sport==='NBA_WNBA'?'NBA':sel.sport},
      {market:q.marketKey,side:q.side,line:displayLine(q),key:q.selectionKey,decimal:q.priceDecimal,observedAt:q.quoteObservedAt},
      records,checkedAt);
    return r?.recordId===j.lineForecastId&&r.marketDetail===sel.marketDetail&&
      g.lineCandidates.some(a=>a.key===q.selectionKey&&a.recordId===r.recordId)?r:undefined;
  }
  const rows=records.filter(r=>r.marketDetail===sel.marketDetail && r.period==='FULL_GAME' &&
    (sel.marketClass==='moneyline'?r.side===sel.side&&['espn','moneypuck'].includes(r.sourceId):r.kind==='SCORE_CONTEXT'&&r.sourceId==='bet_better'));
  if(rows.length===1)return rows[0];
}
function revalidate(r,n,ts){
  return {recordId:r.recordId,forReportAt:ts,checkedAt:n.checkedAt,eventMatch:true,observedSnapshotReviewed:true,
    modelTimeLimitation:'The collection time is known. The model calculation time and final roster inputs are unknown.',
    freshnessStatus:'CURRENT',freshnessRationale:'Checked the pregame capture at '+r.observedAt+' for '+r.away+' at '+r.home+' against the current start and participants.',
    personnelStatus:'SUITABLE_PROJECTION',personnelRationale:n.fact===n.risk?n.fact:n.fact+' '+n.risk,
    settlementMatch:true,settlementRationale:r.marketDetail==='full_game_moneyline'?'Full-game two-way winner including overtime. No draw or push.':
      'Full game including overtime at '+r.line+'. '+(Number.isInteger(r.line)?'Push refunded, conditional on no push.':'Half line without push.'),
    provisionalUseRationale:'Whole-game pregame projection for directional review only. '+n.risk};
}
// Retire an earlier LEAN only when the same priced full-game contract has
// a previously eligible supporting forecast and a new, receipt-bound opposing
// comparison from the same publisher/model. A missing or incompatible prior
// record is unfinished research, never a generated exception.
export function priorLeanReversal({prior,quote,record,current,report,checkedAt}){
  const old=prior?.feed,comp=current?.comparison,from=time(report.feedGeneratedAt),checked=time(checkedAt),issue=time(report.ts);
  if(prior?.status!=='LEAN'||old?.book!=='Pinnacle'||quote.book!=='Pinnacle'||old.selectionKey!==quote.selectionKey||
    old.eventId!==quote.eventId||record.eventId!==quote.eventId||old.side!==quote.side||record.side!==quote.side||old.marketKey!=='ml'||quote.marketKey!=='ml'||old.line!=null||quote.line!=null||
    !(time(old.eventDate)===time(record.startTime)&&time(prior.ts)<from&&issue<time(record.startTime))||
    !(from<=time(record.observedAt)&&time(record.observedAt)<=checked&&checked<=issue&&issue-from<=75*60000)||
    !(from<=time(quote.quoteObservedAt)&&time(quote.quoteObservedAt)<=checked)||
    current?.eligibility!=='ELIGIBLE_EXACT'||current.recordId!==record.recordId||current.side!==quote.side||
    current.sourceId!==record.sourceId||current.modelFamily!==record.modelFamily||current.url!==record.url||
    !(time(record.observedAt)<=time(current.revalidatedAt)&&time(current.revalidatedAt)<=checked)||
    current.marketDetail!=='full_game_moneyline'||current.period!=='FULL_GAME'||comp?.direction!=='OPPOSES_PRICE'||
    comp.priceDecimal!==quote.priceDecimal||current.probability!==record.probability||!(record.probability>0&&record.probability<1)||
    !(record.probability<1/quote.priceDecimal))return;
  const earlier=(prior.forecastReview?.records||[]).filter(x=>x.eligibility==='ELIGIBLE_EXACT'&&x.side===old.side&&
    x.marketDetail===current.marketDetail&&x.period===current.period&&x.probabilityBasis==='UNCONDITIONAL'&&
    x.sourceId===current.sourceId&&x.modelFamily===current.modelFamily&&x.url===current.url&&
    x.comparison?.direction==='SUPPORTS_PRICE'&&x.comparison.priceDecimal===old.priceDecimal&&
    x.probability>1/old.priceDecimal&&x.probability<1&&
    time(old.quoteObservedAt)<=time(x.observedAt)&&time(x.observedAt)<=time(x.revalidatedAt)&&
    time(x.revalidatedAt)<=time(prior.ts)&&time(prior.ts)-time(old.quoteObservedAt)<=75*60000&&
    time(x.observedAt)<time(record.observedAt));
  if(earlier.length!==1)return;
  const before=earlier[0],oldEdge=(before.probability-1/old.priceDecimal)*100,newEdge=(record.probability-1/quote.priceDecimal)*100;
  if(before.recordId===record.recordId||!(oldEdge>0&&newEdge<0))return;
  return 'Reassessment of the same full-game moneyline using '+(current.publisher||current.sourceId)+' and Pinnacle: earlier '+percent(before.probability)+
    ' vs '+percent(1/old.priceDecimal)+' break-even at '+americanFromDecimal(old.priceDecimal)+' (+'+oldEdge.toFixed(2)+
    ' percentage points); current '+percent(record.probability)+' vs '+percent(1/quote.priceDecimal)+' break-even at '+
    americanFromDecimal(quote.priceDecimal)+' ('+newEdge.toFixed(2)+' percentage points). The earlier supporting margin is no longer present; decline the current price after reconsidering a zero-stake LEAN. The model calculation time is unknown.';
}
function construct({report,feed,sel,x,n,g,j,r,review,prior,framework,records}){
  const q=x.quote,ts=report.ts,t=n.checkedAt,id=q.eventId,price=americanFromDecimal(q.priceDecimal);
  const sport=r.sport,ml=sel.marketClass==='moneyline',total=sel.marketClass==='total';
  const context={sport,marketClass:sel.marketClass,marketDetail:sel.marketDetail,timing:'pregame',
    fairValueBasis:'UNAVAILABLE',bookDispersion:'NONE',liquidityRisk:'NORMAL',tailRisk:'NORMAL',
    directCalibration:'GAP',personnelSensitivity:'UNRESOLVED',independentCurrentSupport:'NONE',
    movementPrimaryEvidence:false,historicalDirectionalRecalibrationPrimary:false,coreTaxonomyVersion:'2026-09-20.1'};
  context.graduatedResearchIds=[...new Set(framework.graduatedResearchRules.filter(rule=>matchCondition(rule.when,context)).map(rule=>rule.priorId))].sort();
  const selectionKey=q.selectionKey, meta=sport+' | '+g.away+' @ '+g.home+' | '+ts.slice(0,10);
  const base={meta,book:q.book,price,feed:{...q,eventDate:g.start},move:movement(q,prior,price)};
  const title=labels.title(base);
  const exact=review.records.filter(a=>a.eligibility==='ELIGIBLE_EXACT');
  const model=exact.find(a=>a.recordId===r.recordId);
  const signal=familySignal(reviewedRows(review.records,new Map(records.map(a=>[a.recordId,a])),q));
  const status=j.status;
  assert(['LEAN','WAIT','PASS'].includes(status) && text(j.reason)&&text(j.contrary),'Explicit decision and two-sided judgment required');
  const priced=ml||r.kind==='OUTCOME_PROBABILITY';
  if(priced)assert(model?.comparison&&(ml||(exact.length===1&&['LEAN','WAIT'].includes(status))),'Explicit exact probability opinion required');
  else assert(status==='PASS' && r.kind==='SCORE_CONTEXT','Scores are context only');
  if(status!=='PASS')assert(signal.representativeId===r.recordId && (status==='LEAN'?signal.lean:signal.priceWait),'Price or model no longer supports proposed opinion');
  if(status==='PASS'&&prior?.status==='LEAN'&&j.reconcilePriorLean===true&&!text(j.exception)){
    assert(!signal.lean&&!signal.priceWait,'Current forecast still supports direction');
    const reversal=priorLeanReversal({prior,quote:q,record:r,current:model,report,checkedAt:n.checkedAt});
    assert(text(reversal),'Prior LEAN needs compatible current contrary evidence and earlier exact comparison');
    j={...j,exception:reversal};
  }
  if(status==='PASS' && (signal.lean||signal.priceWait||prior?.status==='LEAN'))assert(text(j.exception),'Review the opposing case before rejecting supported direction');
  const pname=priced?model.publisher:'Bet Better';
  const projection=total?r.projection?.total:r.projection?.homeSpread;
  const finding=priced?pname+' gives '+(ml?g[q.side]:title+(Number.isInteger(r.line)?' excluding pushes':''))+' '+percent(r.probability)+' against '+percent(1/q.priceDecimal)+' break-even at '+price+'.':
    'Bet Better projects '+(total?projection+' combined':g.home+' '+(projection>0?'+':'')+projection+' on the handicap scale')+'. '+title+' is priced at '+price+'.';
  const lid=id+':personnel',mid=selectionKey+':model',fid=id+':current';
  const risk=n.risk,check=n.recheck,limit=priced?(ml?'A published win estimate has uncertain roster inputs and no independently supported range.':'A published exact-line probability has uncertain roster inputs and no independently supported range.'):
    'A projected score provides no probability of covering this line.';
  const sourceEvidence=[{id:lid,title:n.origin,kind:'OFFICIAL',url:n.url,finding:n.officialFact,checkedAt:n.asOf,eventId:id,sport},
    {id:mid,title:pname,kind:'MODEL',url:r.url,finding,checkedAt:t,eventId:id,sport}];
  for(const [index,source] of (n.rosterSources||[]).entries()){
    assert(/^https:\/\/api-web\.nhle\.com\/v1\/roster\/[A-Z]{3}\/current$/.test(source.url)&&time(source.asOf)<=time(t)&&time(source.asOf)>=time(report.feedGeneratedAt));
    sourceEvidence.push({id:id+':roster:'+index,kind:'OFFICIAL',title:source.origin,url:source.url,finding:source.fact,checkedAt:source.asOf,eventId:id,sport});
  }
  for(const [index,source] of (n.injurySources||[]).entries()){
    assert(/^https:\/\/(www\.|site\.api\.)?espn\.com\//.test(source.url)&&time(source.asOf)<=time(t)&&time(source.asOf)>=time(report.feedGeneratedAt));
    sourceEvidence.push({id:id+':injury:'+index,kind:'REPORTING',title:source.origin,url:source.url,finding:source.fact,checkedAt:source.asOf,eventId:id,sport});
  }
  const factSource=n.fallback;
  if(factSource)sourceEvidence.push({id:fid,title:factSource.origin,kind:'REPORTING',url:factSource.url,finding:factSource.fact,checkedAt:factSource.asOf,eventId:id,sport});
  const infoIds=sourceEvidence.filter(a=>a.kind!=='MODEL').map(a=>a.id);
  const settlement=ml?'Two-way winner including overtime, with no draw.':'Full game including overtime. '+(Number.isInteger(q.line)?'A tie on the line refunds the stake.':'Half-point line with no push.');
  const historyFit={grade:'NR',priorIds:[],synthesisIds:[],clusterIds:[],finding:'No calibrated sample for this lineup and price.',application:'No historical adjustment.',limitation:'The matchup projection is provisional.',directness:'gap',transportability:'not_applicable'};
  const hist='NR — '+historyFit.finding+' '+historyFit.application+' '+historyFit.limitation;
  const informationReview={checkedAt:t,sourceIds:infoIds,state:'UNRESOLVED',impact:n.fact+' '+risk};
  const shortfall='Check the official '+(sport==='NHL'?'goalie and lineup':'injury and availability')+' update. '+check;
  const explanation=finding+' '+j.reason+' '+j.contrary+(prior?.status==='LEAN'&&status==='PASS'&&j.exception?' '+j.exception:'');
  const c={...base,title,hist,source:pname+' and '+n.origin,sourceEvidence,
    sourceShortfall:{reason:'SOURCE_UNAVAILABLE',missing:shortfall,impact:risk},personnelRequired:true,
    personnelEvidence:{stage2CheckedAt:t,dependencyTarget:sport==='NHL'?'Goalies and lineup':'Injury availability',
      dependencyRationale:risk,officialSources:[{origin:n.origin,url:n.url,fact:n.officialFact,asOf:n.asOf,sourceType:'LEAGUE',directReporting:true,independentOrigin:n.origin,
        finalRecheck:n.finalRecheck===true && time(n.asOf)>=time(report.feedGeneratedAt)}],
      fallbackSources:factSource?[factSource]:[],fallbackSourceCount:factSource?1:0,sourceShortfall:shortfall,
      facts:[n.fact],personnelState:'PARTIAL',sourceConflict:n.conflict?'MATERIAL':'NONE',conflictSummary:n.conflict||null,
      conflictResolution:n.conflict?n.fact:null,unresolved:[check],decisionSensitivity:risk,preStage2Fair:'NOT ESTABLISHED',postStage2Fair:'NOT ESTABLISHED',decisionImpact:'No stake. '+j.reason},
    waitQualification:null,waltersEvidence:{applicable:false,mode:'BET_AUTHORITY',availability:'NOT_APPLICABLE',originatedCandidate:false,contribution:'NONE',waltersFair:null,coreFairBeforeWalters:null,coreFairAfterWalters:null,comparisonState:'NOT_COMPARABLE',reviewImpact:sport+' is outside the NFL model.',betRationale:null},
    coreAssessment:{context,frameworkId:framework.frameworkId,...evaluate(framework,context),fairValueBasisRationale:limit,uncertaintyStatement:risk,rationale:explanation},
    cardEvidence:{schema:1,selectionKey,historyFit,findings:[
      {stance:'UNRESOLVED',sourceIds:infoIds,finding:n.fact,application:check,limitation:risk},
      {stance:'CONTRARY',sourceIds:[mid,...infoIds],finding:j.contrary,application:j.reason,limitation:limit}],decisionExplanation:explanation},
    forecastReview:review,forecastEvidenceIds:[...review.eligibleExactRecordIds,...review.contextRecordIds],fairValueEvidence:null,benchmarkComparison:null};
  let d;
  if(status==='PASS'){
    const rejection={selectionKey,priceDecimal:q.priceDecimal,recordId:r.recordId,modelSourceId:mid,side:q.side,line:q.line,
      ...(!ml?{projection}:{}),rationale:j.reason,contrary:j.contrary,reconsider:check};
    c.cardEvidence.findings.push({stance:'SUPPORT',sourceIds:[mid],finding,application:j.reason,limitation:limit});
    d={...c,status,stake:'$0',playTo:'NO BET',fair:'No fair established',analysis:explanation,edge:limit,support:finding,contrary:j.contrary,
      marketAssessment:{schema:1,basis:'SOURCE_LED_OPINION',selectionKey,informationReview,settlementRationale:settlement,limitations:limit,decisionRationale:explanation,rejection}};
  }else{
    const target=forecastLeanPriceTarget(model);
    const make=status==='LEAN'?createSourceLedForecastLean:createSourceLedForecastWait;
    d=make(report,c,{forecastRecordId:r.recordId,sourceIds:[mid],provisional:true,rationale:finding+' '+j.reason,uncertainty:risk,
      conflictReview:j.contrary,limitations:limit,recheckCondition:check+(status==='LEAN'?' Reassess below '+target.american+'.':''),
      settlementRationale:settlement,informationReview},framework);
  }
  const evidence={...d,selectionKey,displayText:hist,grade:'NR',priorIds:[],synthesisIds:[],clusterIds:[],mechanism:historyFit.application,
    limitation:historyFit.limitation,directness:'gap',transportability:'not_applicable'};
  const sourceIds=[mid,...infoIds],forecastRecordIds=exact.map(a=>a.recordId);
  const directionalReview={state:'REJECTED',checkedAt:t,rationale:j.reason,reasonKind:'CONTRARY_EVIDENCE',sourceIds,forecastRecordIds,
    provisionalAlternative:{considered:true,rationale:j.exception||j.reason},
    ...(j.exception?{leanDefaultException:{basis:'MATERIAL_CONTRARY_EVIDENCE',sourceIds,forecastRecordIds,rationale:j.exception,directionalImpact:j.reason}}:{}),
    ...(prior?.status==='LEAN'?{previousDecision:{reportTs:prior.ts,selectionKey:prior.feed.selectionKey,status:'LEAN',priceDecimal:prior.feed.priceDecimal},changedFinding:j.exception}:{})};
  const candidateAssessment={schema:1,selectionId:sel.selectionId,checkedAt:t,quote:q,priceChoiceRationale:'Only Pinnacle is in scope at '+price+'.',
    forecastDispositions:exact.map(a=>({recordId:a.recordId,disposition:'CONTEXT',rationale:j.reason+' '+limit})),forecastLeadDispositions:[],
    personnel:{state:'REVIEW_COMPLETED_UNRESOLVED',rationale:n.fact,sourceIds:infoIds,materialityExplanation:risk,remainingUncertainty:check,decisionImpact:j.reason},
    decision:{status,rationale:d.analysis,...(status==='PASS'?{directionalReview}:{}),betEligibility:{state:'NOT_APPLICABLE',rationale:limit}},
    priceCondition:priced?{state:'PRICE_THRESHOLD',basis:'FORECAST_BREAK_EVEN',recordId:r.recordId,priceDecimal:1/r.probability,hypothetical:true,rationale:'Model break-even only. '+risk}:
      {state:'NO_PRICE_ONLY_CHANGE',rationale:j.reason+' '+limit}};
  if(ml){
    for(const other of records.filter(a=>a.side===q.side && a.marketDetail===sel.marketDetail &&
        a.sourceId==='bet_better' && !a.settlement && n.otherWinnerReviews?.includes(a.recordId))){
      const sourceId=selectionKey+':score-model';
      const rationale='Bet Better gives '+g[q.side]+' '+percent(other.probability)+
        ' but does not specify overtime treatment in the captured field. Do not count it as a second full-game winner estimate.';
      sourceEvidence.push({id:sourceId,kind:'MODEL',title:'Bet Better',url:other.url,finding:rationale,checkedAt:t,eventId:id,sport});
      d.sourceEvidence=sourceEvidence;evidence.sourceEvidence=sourceEvidence;
      const lead=collectForecastLeads({report,selection:sel,receipt:x,feed,
        sidecar:{forecastEvidence:{records:[other]}}}).find(a=>a.recordId===other.recordId);
      if(lead)candidateAssessment.forecastLeadDispositions.push({leadId:lead.leadId,sourceIds:[sourceId],checkedAt:t,state:'REJECTED',
        objectionKind:'SETTLEMENT_UNRESOLVED',rationale,directionalReview:{state:'REJECTED',rationale}});
    }
  }
  return {decision:d,evidence,candidateAssessment};
}

export function compile(state,feed,notes,root=process.cwd()){
  assert(state.phase==='DRAFT'&&!state.frozen,'Only unfrozen drafts');
  const {report,sidecar:s}=structuredClone(state);
  const sheet=worksheet(state,feed);
  assert.equal(notes.feedSha,sheet.feedSha,'Review is for another snapshot');
  assert.equal(feed.generatedAt,report.feedGeneratedAt);
  assert.deepEqual(feed.bookmakers,['Pinnacle']);
  const universe=derivePrimarySelectionInventory(report,feed,read(path.join(root,'data/major-sport-market-coverage-v1.json')));
  const previous=new Map(),framework=loadProductionFramework(),pending=[],accepted=[],ready=[];
  for(const entry of read(path.join(root,'run-history.json')).runs.filter(x=>x.date===report.ts.slice(0,10)&&time(x.ts)<time(report.ts)).sort((a,b)=>time(a.ts)-time(b.ts))){
    const run=read(path.join(root,entry.path));
    for(const rec of run.recs)if(rec.feed)previous.set(key(rec.feed),{...rec,ts:entry.ts});
  }
  const receipts=s.primaryAnalysis.receipts;
  for(const g of sheet.games){
    const n=notes.games[g.eventId];
    if(!n?.checkedAt){pending.push([g.eventId,'Needs game review']);continue;}
    try{
      checkGame(g,n,report);
      const [records]=identities(s,g.eventId);
      const tasks=[];
      for(const sel of universe.selections.filter(a=>a.eventId===g.eventId)){
        const x=receipts.find(row=>row.selectionId===sel.selectionId);
        if(!x||x.state!=='BLOCKED'||x.blocker?.reason!=='RESEARCH_INCOMPLETE'||x.candidateDraft||x.decision||x.evidence)continue;
        const q=x.quote,j=n.decisions[q.selectionKey];
        if(!j?.status){pending.push([sel.selectionId,'No explicit decision']);continue;}
        const r=rawFor(records,sel,q,j,g,n.checkedAt);
        if(!r||!(time(r.observedAt)>=time(feed.generatedAt)&&time(r.observedAt)<=time(n.checkedAt))||
          time(r.startTime)!==time(g.start)||r.home!==g.home||r.away!==g.away||!['NHL','NBA'].includes(r.sport)){
          pending.push([sel.selectionId,'Missing current forecast for market']);continue;
        }
        if(r.kind==='SCORE_CONTEXT' && !n.reviewedScoreIds?.includes(r.recordId)){
          pending.push([sel.selectionId,'Check original score projection']);continue;
        }
        if(sel.marketClass!=='moneyline'&&r.kind==='OUTCOME_PROBABILITY'){
          if(!['LEAN','WAIT'].includes(j.status)||!n.reviewedLineIds?.includes(r.recordId)){
            pending.push([sel.selectionId,'Review exact line and settlement']);continue;
          }
          const reviews=s.forecastEvidence.revalidations;
          if(!reviews.some(a=>a.recordId===r.recordId&&a.forReportAt===report.ts))reviews.push(revalidate(r,n,report.ts));
        }
        if(sel.marketClass==='moneyline'){
          if(!(r.settlement?.includesOvertime===true&&r.settlement.pushRule==='NO_PUSH'&&r.probabilityBasis==='UNCONDITIONAL'&&n.reviewedWinnerIds?.includes(r.recordId))){
            pending.push([sel.selectionId,'Check original model and settlement']);continue;
          }
          const reviews=s.forecastEvidence.revalidations;
          if(!reviews.some(a=>a.recordId===r.recordId&&a.forReportAt===report.ts))reviews.push(revalidate(r,n,report.ts));
        }
        tasks.push({sel,x,n,g,j,r,prior:previous.get(key(q)),framework,records});
      }
      ready.push(...tasks);
    }catch(e){pending.push([g.eventId,e.message]);}
  }
  const coverage=attachForecastCoverage({report,sidecar:s,feed,universe});
  for(const task of ready){
    const {sel,x,n}=task;
    try{
      const row=coverage.selections.find(a=>a.selectionId===sel.selectionId);
      const {eligibleExactRecordIds,contextRecordIds,records,gapReasons}=row;
      const result=construct({...task,report,feed,review:{eligibleExactRecordIds,contextRecordIds,records,gapReasons}});
      validatePersonnelSemantics({...report,recs:[result.decision]},{...s,recommendations:[result.evidence]});
      result.evidence.ordinal=report.recs.length+1;
      report.recs.push(result.decision);
      s.recommendations.push(result.evidence);
      delete x.blocker;
      Object.assign(x,{state:'EVALUATED',checkedAt:n.checkedAt,...result});
      report.counts[result.decision.status.toLowerCase()]++;
      const p=s.coverageAudit.sports[sel.sport].primary,t=s.coverageAudit.totals;
      p.evaluated++;p.blocked--;t.primaryEvaluated++;t.primaryBlocked--;
      accepted.push(sel.selectionId);
    }catch(e){pending.push([sel.selectionId,e.message]);}
  }
  const a=s.coverageAudit.totals;
  report.summary=(a.primaryBlocked?'Analysis incomplete. ':'')+'Primary selections: '+a.primaryAvailable+' available; '+a.primaryEvaluated+' evaluated; '+a.primaryBlocked+' evidence-blocked; '+a.primaryUnavailable+' unavailable.';
  return {report,sidecar:s,accepted,pending};
}
// An explicit analyst confirmation after the actual controller retime.
// Recheck bindings and preserve original observation and review times.
export function confirm(state,feed,notes){
  assert(state.phase==='DRAFT'&&!state.frozen,'Only unfrozen drafts');
  const sheet=worksheet(state,feed), {report,sidecar}=structuredClone(state);
  assert(notes.feedSha===sheet.feedSha && feed.generatedAt===report.feedGeneratedAt && time(report.ts)<=Date.now());
  const updates=[];
  for(const g of sheet.games){
    const n=notes.games[g.eventId];
    if(!n?.checkedAt)continue;
    checkGame(g,n,report);
    const rows=sidecar.primaryAnalysis.receipts.filter(x=>x.state==='EVALUATED' && x.quote.eventId===g.eventId && x.checkedAt===n.checkedAt);
    if(!rows.length)continue;
    assert(state.events.some(x=>x.eventId===g.eventId&&x.command==='checkpoint'&&time(x.at)<=time(report.ts)),'Save and retime after the event review');
    for(const x of rows){
      assert.equal(x.decision.status,n.decisions[x.quote.selectionKey]?.status);
      const line=x.quote.marketKey!=='ml',j=n.decisions[x.quote.selectionKey];
      if(line&&x.decision.status==='PASS')continue;
      const records=recordsForGame(sidecar,g.eventId);
      const raw=line?rawFor(records,{sport:x.decision.coreAssessment.context.sport,marketDetail:x.decision.coreAssessment.context.marketDetail},x.quote,j,g,report.ts):
        records.find(r=>r.side===x.quote.side && n.reviewedWinnerIds?.includes(r.recordId));
      if(line)assert(raw&&n.reviewedLineIds?.includes(raw.recordId)&&
        (x.decision.forecastLean||x.decision.forecastWait)?.forecastRecordId===raw.recordId,'Recheck exact line forecast');
      assert(raw,'Recheck winner record');
      const original=sidecar.forecastEvidence.revalidations.find(v=>v.recordId===raw.recordId&&v.checkedAt===n.checkedAt);
      assert(original && hash(original)===hash(revalidate(raw,n,original.forReportAt)),'Reassess changed forecast inputs');
      updates.push(original);
    }
  }
  assert(updates.length,'No applicable reviewed forecasts');
  for(const v of updates)v.forReportAt=report.ts;
  return {report,sidecar,accepted:updates.map(v=>v.recordId),pending:[]};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const [, ,mode,checkpoint,input,output]=process.argv;
  const state=parseReportDocument(fs.readFileSync(checkpoint,'utf8'),'REPORT_CHECKPOINT');
  const bytes=fs.readFileSync('data/live-odds.json'), feed=JSON.parse(bytes);
  assert.equal(blobSha(bytes),state.identity.feedBlobSha);
  if(mode==='worksheet'||mode==='template'){
    const sheet=worksheet(state,feed);
    console.log(JSON.stringify(mode==='template'?template(sheet):sheet,null,2));
  }
  else{
    assert(['compile','confirm'].includes(mode)&&input&&output,'Use worksheet CHECKPOINT or compile CHECKPOINT NOTES NEW_TEMP_DIR');
    const result=(mode==='confirm'?confirm:compile)(state,feed,read(input));
    assert(!path.resolve(output).startsWith(process.cwd()+'/'),'Export drafts outside this checkout');
    fs.mkdirSync(output);
    for(const k of ['report','sidecar'])fs.writeFileSync(path.join(output,k+'.json'),JSON.stringify(result[k]),{flag:'wx'});
    console.log(JSON.stringify({counts:result.report.counts,accepted:result.accepted.length,pending:result.pending}));
  }
}
