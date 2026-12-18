import {american} from './intake.mjs';
import {allocate} from './risk.mjs';
const lean=.005,bet=.02,tolerance=1e-12;
const nonempty=s=>typeof s==='string'&&s.trim().length>0;

// Round toward a better payable price so the displayed trigger clears the gap.
export function priceTarget(probability,push=0,gap=lean){
 if(probability<=gap)return null;
 const d=(1-push)/(probability-gap);
 if(!Number.isFinite(d)||d<=1)return null;
 if(d>=2)return '+'+Math.ceil((d-1)*100-tolerance);
 const n=Math.floor(100/(d-1)+tolerance);
 return n>100?'-'+n:'+100';
}

export function decide(contract,review,{now=new Date(),maxReviewMinutes=75}={}){
 const base={...contract,stakeCents:0,betEligible:false};
 const pending=reason=>({...base,status:'PENDING_REVIEW',reason});
 if(!review||review.selectionKey!==contract.key)return pending('Missing exact contract review');
 if(review.decisionAuthority===false)return pending('Research only');
 const fresh=t=>{const age=(+now-Date.parse(t))/60000;return age>=0&&age<=maxReviewMinutes;};
 if(!fresh(review.checkedAt))return pending('Review expired');
 if(!Array.isArray(review.sources)||!review.sources.length||review.sources.some(s=>
    !nonempty(s?.finding)||!/^https:\/\//.test(s.url)||(s.checkedAt!==undefined&&!fresh(s.checkedAt))))
   return pending('Missing or expired documented research');
 const p=review.probability,d=contract.decimal;
 if(!Number.isFinite(d)||d<=1||!Number.isFinite(p)||p<0||p>1||!nonempty(review.rationale))return pending('Missing forecast or price');
 const conditional=review.probabilityBasis==='CONDITIONAL_ON_NO_PUSH';
 if(review.probabilityBasis!==undefined&&!conditional&&review.probabilityBasis!=='UNCONDITIONAL')return pending('Unknown probability basis');
 const halfLine=Number.isFinite(contract.line)&&Number.isInteger(contract.line*2)&&!Number.isInteger(contract.line);
 const noPush=review.settlement?.pushRule==='NO_PUSH'||contract.market==='ml'||halfLine;
 const q=review.pushProbability??(noPush||conditional?0:undefined);
 if(!Number.isFinite(q)||q<0||q>=1||(noPush&&q!==0)||(!conditional&&p+q>1))return pending('Unsupported settlement');
 const refund=conditional?0:q;
 const breakEven=(1-refund)/d,gap=p-breakEven;
 const endpoint=review.conservativeProbability;
 const supported=Number.isFinite(endpoint)&&endpoint<=p&&endpoint>breakEven+tolerance&&
   nonempty(review.rangeRationale)&&review.sources.some(s=>s.url===review.rangeSourceUrl&&fresh(s.checkedAt));
 const personnel=review.personnelConfirmed===true;
 const positive=gap>tolerance;
 const target=priceTarget(p,refund);
 const status=!positive||(!target&&gap+tolerance<lean)?'PASS':gap+tolerance<lean||!personnel?'WAIT':'LEAN';
 const betEligible=status==='LEAN'&&gap+tolerance>=bet&&supported&&
   review.independentForecastConfirmed===true&&review.modelErrorCleared===true&&
   review.sources.every(s=>fresh(s.checkedAt))&&
   review.executable===true&&review.decimal===d&&review.line===contract.line&&
   review.observedAt===contract.observedAt&&fresh(contract.observedAt)&&
   Number.isFinite(review.playToDecimal)&&review.playToDecimal>1&&d>=review.playToDecimal;
 const reason=status==='PASS'?(positive?'No attainable LEAN price':'No positive probability gap'):status==='LEAN'?'Positive forecast gap':
   gap+tolerance<lean?'Recheck price':'Confirm personnel before reconsidering';
 return {...base,status,reason,betEligible,probability:p,probabilityBasis:conditional?'CONDITIONAL_ON_NO_PUSH':'UNCONDITIONAL',
   pushProbability:conditional&&review.pushProbability==null?null:q,breakEven,probabilityGap:gap,
   edge:conditional&&review.pushProbability==null?null:gap*d*(conditional?1-q:1),
   conservativeGap:supported?endpoint-breakEven:null,
   fairAmerican:p>0&&p<1-refund?american((1-refund)/p):null,
   recheckAmerican:status==='WAIT'&&gap+tolerance<lean?target:null,
   playToAmerican:betEligible?priceTarget(1/review.playToDecimal,0,0):null,
   rationale:review.rationale,sources:review.sources,checkedAt:review.checkedAt};
}
export function evaluate(board,reviews,options={}){
 const map=new Map(),keys=new Set();
 for(const r of reviews){if(map.has(r.selectionKey))throw Error('Duplicate review');map.set(r.selectionKey,r);}
 const games=board.games.map(g=>({...g,contracts:g.contracts.map(c=>{
   if(keys.has(c.key))throw Error('Duplicate contract key');
   keys.add(c.key);
   return decide(c,map.get(c.key),options);
 })}));
 const totalRiskCents=allocate(games,options.risk,options.now??new Date());
 const counts={BET:0,LEAN:0,WAIT:0,PASS:0,PENDING_REVIEW:0};
 for(const g of games)for(const c of g.contracts)counts[c.status]++;
 return {...board,games,counts,totalRiskCents};
}
