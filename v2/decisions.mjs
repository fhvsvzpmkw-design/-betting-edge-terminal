// Pure decision engine. Forecasts must be supplied by actual research.
export function decide(contract,review,{now=new Date(),leanEdge=.02,betEdge=.05,maxReviewMinutes=75}={}){
 const pending=reason=>({...contract,status:'PENDING_REVIEW',reason});
 if(!review||review.selectionKey!==contract.key)return pending('Missing exact contract review');
 const age=(+now-Date.parse(review.checkedAt))/60000;
 if(!Number.isFinite(age)||age<0||age>maxReviewMinutes)return pending('Review expired');
 if(!Array.isArray(review.sources)||!review.sources.length||review.sources.some(s=>!s.finding||!/^https:\/\//.test(s.url)))return pending('Missing documented research');
 if(!Number.isFinite(review.probability)||review.probability<0||review.probability>1||!review.rationale)return pending('Missing forecast');
 const push=review.pushProbability??0;
 if(!Number.isFinite(push)||push<0||push+review.probability>1)return pending('Invalid outcome distribution');
 const edge=review.probability*contract.decimal+push-1;
 const status=edge<leanEdge?'PASS':review.personnelConfirmed!==true?'WAIT':edge>=betEdge&&review.independentForecastConfirmed===true?'BET':'LEAN';
 return {...contract,status,edge,probability:review.probability,pushProbability:push,rationale:review.rationale,sources:review.sources,checkedAt:review.checkedAt};
}
export function evaluate(board,reviews,options={}){
 const map=new Map();
 for(const r of reviews){if(map.has(r.selectionKey))throw Error('Duplicate review');map.set(r.selectionKey,r)}
 const games=board.games.map(g=>({...g,contracts:g.contracts.map(c=>decide(c,map.get(c.key),options))}));
 const counts={BET:0,LEAN:0,WAIT:0,PASS:0,PENDING_REVIEW:0};
 for(const g of games)for(const c of g.contracts)counts[c.status]++;
 return {...board,games,counts};
}
