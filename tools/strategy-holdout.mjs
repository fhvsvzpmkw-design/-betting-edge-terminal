// Offline comparison only. No imports from this file in live producers.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {gradeStrategyTrials} from './strategy-research.mjs';

const split = Date.parse('2026-12-01T00:00:00Z');
const mean = a => a.length ? a.reduce((s,v)=>s+v,0)/a.length : null;
const event = t => JSON.stringify([t.eventId,t.startTime]);
const contract = t => JSON.stringify([event(t),t.sport,t.home,t.away,t.marketDetail,t.side,t.line,t.book]);
const cohort = t => [t.sport,t.source,t.marketDetail,t.ruleFingerprint].join('|');
const decisive = t => ['WIN','LOSS'].includes(t.outcome) && Number.isFinite(t.probability);
const error = t => Number(t.outcome==='WIN')-t.probability;

// Require a later, paired snapshot of the same contract, not a price-change timestamp.
export function indexLatePrices(captures) {
  const late = new Map();
  for(const c of captures){
    const at=Date.parse(c.feedGeneratedAt), captured=Date.parse(c.collectedAt);
    const pairs=Map.groupBy((c.quoteHistory||[]).filter(q=>at-Date.parse(q.observedAt)<=300000), contract);
    for(const [key, group] of pairs){
      const q=group[0], start=Date.parse(q.startTime);
      if(!(start-1800000<=Date.parse(q.observedAt) && at<=captured && captured<start)) continue;
      if(!['home','away'].includes(q.side) || group.length!==1) continue;
      const opposite=pairs.get(contract({...q,side:q.side==='home'?'away':'home',line:q.line==null?null:-q.line}));
      if(opposite?.length!==1 || q.observedAt!==opposite[0].observedAt || ![q,opposite[0]].every(p=>Number.isFinite(p.priceDecimal)&&p.priceDecimal>1&&Date.parse(p.observedAt)<=at)) continue;
      const p=opposite[0].priceDecimal/(q.priceDecimal+opposite[0].priceDecimal);
      const prev=late.get(key);
      if(!prev || at>prev.at) late.set(key,{at,p,stamp:Date.parse(q.observedAt)});
      else if(at===prev.at && p!==prev.p) prev.p=null;
    }
  }
  return t=>{
    const close=late.get(contract(t));
    return close?.p && close.stamp>Date.parse(t.observedAt) ? t.priceDecimal*close.p-1 : null;
  };
}

export function partition(rows, results) {
  const finals=new Map(results.map(r=>[event(r),Date.parse(r.verifiedAt)]));
  const train=[],holdout=[],excluded=[];
  for(const t of rows){
    assert(t.authority==='RESEARCH_ONLY' && Date.parse(t.observedAt)<Date.parse(t.startTime));
    if(t.state==='SETTLED' && Date.parse(t.startTime)<split && finals.get(event(t))<split) train.push(t);
    else if(t.state==='SETTLED' && Date.parse(t.observedAt)>=split) holdout.push(t);
    else excluded.push(t);
  }
  return {train,holdout,excluded};
}

// Shrink each source/sport's mean event residual toward zero with 50 neutral events.
export function fit(train){
  const offsets=new Map();
  for(const [key,group] of Map.groupBy(train.filter(decisive),cohort)){
    const events=Map.groupBy(group,event);
    const residuals=[...events.values()].map(g=>mean(g.map(error)));
    offsets.set(key,{events:events.size,bias:mean(residuals)*events.size/(events.size+50)});
  }
  return offsets;
}

function summarize(rows){
  const events=Map.groupBy(rows,event), n=events.size, roi=mean(rows.map(t=>t.units));
  const residuals=[...events.values()].map(g=>g.reduce((s,t)=>s+t.units-roi,0));
  const delta=n>=30 ? 1.96*Math.sqrt(n/(n-1)*residuals.reduce((s,v)=>s+v*v,0))/rows.length : null;
  const forecasts=rows.filter(decisive), late=rows.map(t=>t.clv).filter(Number.isFinite);
  return {entries:rows.length,events:n,units:rows.reduce((s,t)=>s+t.units,0),roi,
    cluster95:delta===null?null:[roi-delta,roi+delta],forecasts:forecasts.length,
    actualMinusPredicted:mean(forecasts.map(error)),brier:mean(forecasts.map(t=>error(t)**2)),
    proxyCount:late.length,meanClvProxy:mean(late),
    pinnacleContext:Object.fromEntries(Object.entries(Object.groupBy(rows,t=>t.pinnacleDirection||'UNAVAILABLE')).map(([k,v])=>[k,v.length]))};
}

function compare(rows){
  const forecasts=rows.filter(t=>t.methodId==='forecast_price');
  return {forecast:summarize(forecasts),gapHalfPoint:summarize(forecasts.filter(t=>t.probability-1/t.priceDecimal>=.005)),
    gapTwoPoints:summarize(forecasts.filter(t=>t.probability-1/t.priceDecimal>=.02)),
    follow:summarize(rows.filter(t=>t.methodId==='recent_form_follow')),
    fade:summarize(rows.filter(t=>t.methodId==='recent_form_fade'))};
}

export function evaluate(captures,performance){
  const {asOf,results,strategyLearning}=performance;
  const rows=gradeStrategyTrials(captures,results,asOf).rows;
  assert.deepEqual(rows.toSorted((a,b)=>a.trialId.localeCompare(b.trialId)),
    strategyLearning.rows.toSorted((a,b)=>a.trialId.localeCompare(b.trialId)), 'Frozen trial replay differs');
  const clv=indexLatePrices(captures);
  const {train,holdout,excluded}=partition(rows.map(t=>({...t,clv:clv(t)})),results);
  const offsets=fit(train);
  const adjusted=holdout.filter(t=>t.methodId==='forecast_price').map(t=>({...t,
    probability:Math.max(0,Math.min(1,t.probability+(offsets.get(cohort(t))?.bias??0)))}));
  return {asOf,split:new Date(split).toISOString(),decisionAuthority:false,replayed:rows.length,
    excluded:Object.fromEntries(Object.entries(Object.groupBy(excluded,t=>t.state==='SETTLED'?'crossesSplitOrVerifiedLate':t.state)).map(([k,v])=>[k,v.length])),
    method:'Frozen first observations. Fit only verified pre-split finals. Hold out entries observed from split. One hypothetical unit per entry. ROI and CLV in fractions. CLV proxy uses last later same-book two-way no-vig snapshot within 30 minutes of start. Actual closing prices unavailable. Correlated subsets, approximate event-cluster intervals only for 30+ events, no multiplicity correction.',
    train:compare(train),holdout:compare(holdout),offsets:Object.fromEntries(offsets),
    adjustedHoldout:summarize(adjusted),adjustedGapHalfPoint:summarize(adjusted.filter(t=>t.probability-1/t.priceDecimal>=.005)),
    forecastHoldoutBySport:Object.fromEntries(Object.entries(Object.groupBy(holdout.filter(t=>t.methodId==='forecast_price'),t=>t.sport)).map(([sport,g])=>[sport,summarize(g)]))};
}

if(import.meta.main){
  const dir='data/game-intelligence',read=f=>JSON.parse(fs.readFileSync(dir+'/'+f));
  const performance=read('performance.json');
  const captures=fs.readdirSync(dir+'/captures',{recursive:true}).sort().filter(f=>f.endsWith('.json')&&f>='2026-11-06')
    .map(f=>read('captures/'+f)).filter(c=>Date.parse(c.collectedAt)<=Date.parse(performance.asOf));
  console.log(JSON.stringify(evaluate(captures,performance),(_,v)=>typeof v==='number'?+v.toFixed(6):v,2));
}
