// Offline event-weighted sensitivity check of the Dec 1 holdout. No production imports this.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fit,indexLatePrices} from './strategy-holdout.mjs';
import {gradeStrategyTrials} from './strategy-research.mjs';

const week=7*86400000;
const origin=Date.parse('2026-11-13T00:00:00Z');
const event=t=>JSON.stringify([t.eventId,t.startTime]);
const key=t=>[t.sport,t.source,t.marketDetail,t.ruleFingerprint].join('|');
const mean=a=>a.length?a.reduce((a,b)=>a+b,0)/a.length:null;
const methods=['forecast_price','recent_form_follow','recent_form_fade'];

function summary(rows){
  const late=rows.map(t=>t.clv).filter(Number.isFinite);
  const decisive=rows.filter(t=>Number.isFinite(t.probability)&&['WIN','LOSS'].includes(t.outcome));
  const n=rows.length,roi=mean(rows.map(t=>t.units));
  const delta=n>=30?1.96*Math.sqrt(rows.reduce((s,t)=>s+(t.units-roi)**2,0)/(n*(n-1))):null;
  return {events:n,roi,approximate95:delta===null?null:[roi-delta,roi+delta],proxyCount:late.length,clvProxy:mean(late),
    brier:mean(decisive.map(t=>(t.probability-Number(t.outcome==='WIN'))**2))};
}

function scores(rows){
  const [forecast,follow,fade]=methods.map(id=>rows.filter(t=>t.methodId===id));
  const adjusted=forecast.map(t=>({...t,probability:t.corrected}));
  const clears=t=>t.probability-1/t.priceDecimal>=.005;
  return {raw:summary(forecast),corrected:summary(adjusted),
    rawHalfPoint:summary(forecast.filter(clears)),correctedHalfPoint:summary(adjusted.filter(clears)),
    follow:summary(follow),fade:summary(fade)};
}

export function walkForward(rows,results,asOf){
  const end=Date.parse(asOf);
  assert(Number.isFinite(end)&&end>origin);
  const finals=new Map(results.filter(r=>r.state==='FINAL'&&!r.special&&
    Date.parse(r.startTime)<Date.parse(r.verifiedAt)&&Date.parse(r.verifiedAt)<=end)
    .map(r=>[event(r),Date.parse(r.verifiedAt)]));
  // Choose one entry per method/game before looking at grades, even if pending.
  const first=new Map();
  for(const t of rows.toSorted((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt)||a.trialId.localeCompare(b.trialId))){
    assert(t.authority==='RESEARCH_ONLY'&&Date.parse(t.observedAt)<Date.parse(t.startTime)&&Date.parse(t.observedAt)<=end);
    if(!methods.includes(t.methodId)) continue;
    const id=[t.methodId,event(t)].join('|');
    if(!first.has(id)) first.set(id,t);
  }
  const settled=t=>t.state==='SETTLED'&&finals.has(event(t));
  const folds=[],out=[];
  for(let cut=origin;cut<end;cut+=week){
    // Entire historical training population, with one mean residual per game in fit().
    const train=rows.filter(t=>t.methodId==='forecast_price'&&settled(t)&&finals.get(event(t))<cut);
    const weights=fit(train);
    const eligible=[...first.values()].filter(t=>Date.parse(t.observedAt)>=cut&&Date.parse(t.observedAt)<cut+week);
    const test=eligible.filter(settled).map(t=>({...t,corrected:
      Math.min(1,Math.max(0,t.probability+(weights.get(key(t))?.bias??0)))}));
    folds.push({from:new Date(cut).toISOString(),partial:cut+week>end,trainingEvents:new Set(train.map(event)).size,
      unsettled:eligible.length-test.length,...scores(test)});
    out.push(...test);
  }
  const scored=folds.filter(f=>!f.partial&&f.raw.brier!==null);
  return {asOf,decisionAuthority:false,replayed:rows.length,
    design:'Weekly expanding fit on prior verified finals only. Earliest recorded entry per game per method, trial ID breaks simultaneous ties before grading. Event-weighted sensitivity check on overlapping historical data. No independent new sample. One hypothetical unit per entry. Last fold may be partial. CLV is a 30-minute paired snapshot proxy only. No Pinnacle filtering. Descriptive normal ROI intervals for 30+ games assume independence and omit multiplicity adjustments.',
    completeScoredWeeks:scored.length,improvedBrierWeeks:scored.filter(f=>f.corrected.brier<f.raw.brier).length,
    pooled:scores(out),pinnacleContext:Object.fromEntries(Object.entries(Object.groupBy(out.filter(t=>t.methodId==='forecast_price'),
      t=>t.pinnacleDirection||'UNAVAILABLE')).map(([k,v])=>[k,v.length])),folds};
}

if(import.meta.main){
  const dir='data/game-intelligence',read=f=>JSON.parse(fs.readFileSync(dir+'/'+f));
  const {results,asOf,strategyLearning}=read('performance.json');
  const captures=fs.readdirSync(dir+'/captures',{recursive:true}).sort().filter(f=>f.endsWith('.json')&&f>='2026-11-06')
    .map(f=>read('captures/'+f)).filter(c=>Date.parse(c.collectedAt)<=Date.parse(asOf));
  const rows=gradeStrategyTrials(captures,results,asOf).rows;
  const order=(a,b)=>a.trialId.localeCompare(b.trialId);
  assert.deepEqual(rows.toSorted(order),strategyLearning.rows.toSorted(order),'Frozen trial replay differs');
  const clv=indexLatePrices(captures);
  console.log(JSON.stringify(walkForward(rows.map(t=>({...t,clv:clv(t)})),results,asOf),(_,v)=>typeof v==='number'?+v.toFixed(6):v,2));
}
