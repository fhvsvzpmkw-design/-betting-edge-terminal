// Collection, evidence and wager readiness answer different questions.
// A successful collection never grants selection or publication authority.
export function readiness(coverage,errors,rehearsal){
 const collected=coverage.filter(p=>!p.missing.length&&p.forecasts===2&&
   p.benchmarkSides===6&&p.personnelObserved&&p.goalieCoverage).length;
 const cleared=coverage.filter(p=>!p.missing.length&&!p.unconfirmed.length&&
   p.validatedSides===6&&p.forecasts===2&&p.personnelObserved&&p.goalieCoverage).length;
 const collectionPassed=coverage.length>0&&collected===coverage.length&&!errors.length;
 const rehearsalPassed=Boolean(rehearsal)&&rehearsal.PENDING_REVIEW===0&&
   ['BET','LEAN','WAIT','PASS'].reduce((sum,key)=>sum+rehearsal[key],0)===coverage.length*6;
 const accepted=collectionPassed&&cleared===coverage.length&&rehearsalPassed;
 return {collected,collectionPassed,cleared,rehearsalPassed,accepted};
}
