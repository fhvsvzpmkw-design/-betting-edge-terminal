// Rank research only. No model vote, probability median or price movement can issue a wager.
import {forecastQualification} from './game-selection-policy.mjs';
const median=values=>{
  const sorted=[...values].sort((a,b)=>a-b),i=sorted.length>>1;
  return sorted.length%2?sorted[i]:(sorted[i-1]+sorted[i])/2;
};
const list=x=>Array.isArray(x)?x:[];
const sign=x=>Math.abs(x)<1e-8?0:Math.sign(x);
const stamp=r=>Date.parse(r.forecastAt||r.observedAt)||0;
export function familySignal(rows){
  const contracts=new Map();
  for(const r of rows){
    if(!r.recordId||!r.sourceId||!r.modelFamily||r.modelFamily==='UNKNOWN'||r.marketDependence==='SYNDICATED_CATALOG'||
       !Number.isFinite(r.edgeProbabilityPoints)||!(r.priceDecimal>1)||!(r.probability>0&&r.probability<1))continue;
    const key=JSON.stringify([r.eventId,r.sport,Date.parse(r.startTime),r.marketDetail,r.period,r.side,r.line??null,r.priceDecimal,
      r.probabilityBasis,r.settlement?.pushRule==='NO_PUSH'?0:r.pushProbability??null,r.settlement?.pushRule,r.settlement?.includesOvertime]);
    if(!contracts.has(key))contracts.set(key,new Map());
    const sources=contracts.get(key),prior=sources.get(r.sourceId);
    if(!prior||stamp(r)>stamp(prior)||(stamp(r)===stamp(prior)&&String(r.recordId)<String(prior.recordId)))sources.set(r.sourceId,r);
  }
  const groups=[...contracts.values()].map(sources=>{
    const families=new Map();
    for(const r of sources.values()){
      if(!families.has(r.modelFamily))families.set(r.modelFamily,[]);
      families.get(r.modelFamily).push(r);
    }
    const votes=[...families.values()].map(group=>median(group.map(r=>r.edgeProbabilityPoints)));
    const n=votes.length,positive=votes.filter(v=>sign(v)>0).length,negative=votes.filter(v=>sign(v)<0).length;
    const edge=median(votes),split=positive>0&&negative>0;
    const qualifies=positive>n/2&&sign(edge)>0;
    const qualification=forecastQualification({direction:qualifies?'SUPPORTS_PRICE':'NEUTRAL',edgeProbabilityPoints:edge,priceDecimal:[...sources.values()][0].priceDecimal});
    const options=[...sources.values()].filter(r=>forecastQualification(r).lean===qualification.lean&&sign(r.edgeProbabilityPoints)>0)
      .sort((a,b)=>Math.abs(a.edgeProbabilityPoints-edge)-Math.abs(b.edgeProbabilityPoints-edge)||a.recordId.localeCompare(b.recordId));
    const basis=qualifies?options[0]:null;
    return {families:n,supporting:positive,opposing:negative,neutral:n-positive-negative,medianEdgePoints:edge,
      agreement:n>=2?100*Math.abs(positive-negative)/n:null,
      recordIds:[...sources.values()].map(r=>r.recordId).sort(),representativeId:basis?.recordId??null,
      split,lean:!!basis&&qualification.lean,priceWait:!!basis&&qualification.priceWait,
      betReview:!!basis&&qualification.betReview&&!split&&n>=2,
      route:!basis?(positive?'REVIEW_CONFLICT':'NO_FORECAST_EDGE'):qualification.lean?'LEAN_REVIEW':'PRICE_RECHECK'};
  }).sort((a,b)=>b.families-a.families);
  if(!groups.length||groups[0].families===groups[1]?.families)return {route:groups.length?'REVIEW_SETTLEMENT':'INCOMPLETE',
    families:0,agreement:null,medianEdgePoints:null,lean:false,priceWait:false,betReview:false,recordIds:[],representativeId:null};
  return {...groups[0],separateContracts:groups.length-1};
}

export function reviewedRows(reviews,raw,quote){
  return list(reviews).filter(r=>r.eligibility==='ELIGIBLE_EXACT'&&r.side===quote.side&&
    r.comparison?.priceDecimal===quote.priceDecimal&&raw.has(r.recordId)).map(r=>{
      const source=raw.get(r.recordId);
      return {...r,...r.comparison,eventId:source.eventId,sport:source.sport,startTime:source.startTime,
        pushProbability:source.pushProbability??null,settlement:source.settlement??null};
    });
}

export function forecastMeter(selections,sidecar){
  const raw=new Map(list(sidecar?.forecastEvidence?.records).map(r=>[r.recordId,r]));
  const coverage=new Map(list(sidecar?.forecastCoverage?.selections).map(r=>[r.selectionId,r]));
  const comparisons=[];
  for(const s of selections){
    const row=coverage.get(s.selectionId),quote=s.quotes[0];
    if(!row||row.selectionKey!==quote.selectionKey||String(row.eventId)!==String(s.eventId)||row.marketDetail!==s.marketDetail||
      row.side!==s.side||Date.parse(row.startTime)!==Date.parse(s.eventDate||s.startTime))continue;
    const signal=familySignal(reviewedRows(row.records,raw,quote));
    if(signal.agreement===null)continue;
    const {families,supporting,opposing,neutral,agreement,recordIds}=signal;
    comparisons.push({selectionId:s.selectionId,families,supporting,opposing,neutral,agreement,recordIds});
  }
  const pairs=comparisons.length,rawConfidence=selections.length?100*pairs/selections.length:0;
  const rawScore=pairs?comparisons.reduce((n,c)=>n+c.agreement,0)/pairs:50;
  return {source:'FORECAST_FAMILIES_V1',comparisons,pairs,identityEligible:selections.length,
    score:Math.round(rawScore),rawScore,confidence:Math.round(rawConfidence),rawConfidence,
    state:pairs?'MEASURED':'UNMEASURED',reason:pairs?null:'NEED_MULTIPLE_MODEL_FAMILIES'};
}

export function reviewContext(selection,quote,inputs,forecasts,at){
  const feedback=inputs?.strategyResearch?.feedback;
  const history=Date.parse(feedback?.asOf)<=Date.parse(at)?list(feedback?.sourceForm):[];
  const sourceForm=history.filter(r=>r.marketDetail===selection.marketDetail&&forecasts.some(f=>f.sourceId===r.sourceId&&f.sport===r.sport))
    .map(({sourceId,games,brier,recentGames,recentBrier})=>({sourceId,games,brier,recentGames,recentBrier}));
  const prior=list(inputs?.quoteHistory).filter(q=>q.book==='Pinnacle'&&String(q.eventId)===String(selection.eventId)&&
    Date.parse(q.startTime)===Date.parse(selection.eventDate||selection.startTime)&&q.side===quote.side&&q.marketDetail===selection.marketDetail&&
    Date.parse(q.observedAt)<Date.parse(quote.quoteObservedAt)&&q.priceDecimal>1).sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt))[0];
  const line=quote.marketKey==='spread'&&quote.side==='away'?-quote.line:quote.line;
  const movement=prior?{from:prior.observedAt,previousLine:prior.line,previousPrice:prior.priceDecimal,
    changePoints:(prior.line??null)===(line??null)?100*(1/quote.priceDecimal-1/prior.priceDecimal):null}:null;
  return {sourceForm,movement};
}
