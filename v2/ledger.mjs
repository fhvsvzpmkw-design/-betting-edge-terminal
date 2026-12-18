// Prospective evaluation only. Never turn a diagnostic estimate into a wager.
import {writeFileSync} from 'node:fs';
export function freezeResearch(report,path){
 const issuedAt=report.createdAt;
 const rows=[];
 if(report.totalRiskCents!==0||report.publicationState!=='UNISSUED')throw Error('Expected unissued research');
 for(const g of report.games){
   const plan=report.intelligence.find(p=>p.eventId===g.id);
   if(!(Date.parse(issuedAt)<Date.parse(g.start)))throw Error('Not pregame');
   for(const c of g.contracts){
     const benchmark=plan?.benchmarks.find(b=>b.selectionKey===c.key);
     rows.push({eventId:g.id,league:g.league,home:g.home,away:g.away,start:g.start,
       selectionKey:c.key,market:c.market,side:c.side,line:c.line,american:c.american,
       priceDecimal:c.decimal,observedAt:c.observedAt,status:c.status,reason:c.reason,
       forecast:c.probability==null?null:{probability:c.probability,pushProbability:c.pushProbability,
         basis:c.probabilityBasis,checkedAt:c.checkedAt,sources:c.sources.filter(s=>s.evidenceRef)},
       projection:c.projection??null,benchmark:benchmark??null});
   }
 }
 if(!rows.length||new Set(rows.map(r=>r.selectionKey)).size!==rows.length)throw Error('Invalid inventory');
 const ledger={schema:1,issuedAt,feedGeneratedAt:report.feedGeneratedAt,book:'Pinnacle',purpose:'RESEARCH_ONLY',rows};
 writeFileSync(path,JSON.stringify(ledger)+'\n',{flag:'wx'});
 return rows.length;
}

// Score one side per market to avoid counting a paired outcome twice.
export function gradeResearch(ledger,finals){
 if(ledger.purpose!=='RESEARCH_ONLY'||ledger.schema!==1)throw Error('Wrong ledger');
 const results=new Map();
 for(const f of finals){
   if(results.has(f.eventId))throw Error('Duplicate result');
   results.set(f.eventId,f);
 }
 const grades=[];
 for(const row of ledger.rows){
   if(!['home','over'].includes(row.side))continue;
   const f=results.get(row.eventId);
   if(!f||f.status!=='FINAL'||!/^https:\/\//.test(f.url)||f.home!==row.home||f.away!==row.away||
      f.start!==row.start||f.league!==row.league||!(Date.parse(ledger.issuedAt)<Date.parse(f.start))||
      !(Date.parse(f.start)<Date.parse(f.checkedAt))||!['NBA','NHL'].includes(f.league)||
      ![f.homeScore,f.awayScore].every(n=>Number.isInteger(n)&&n>=0)||f.homeScore===f.awayScore)continue;
   const margin=f.homeScore-f.awayScore;
   const value=row.market==='ml'?margin:row.market==='spread'?margin+row.line:f.homeScore+f.awayScore-row.line;
   const outcome=value>0?'win':value<0?'loss':'push';
   for(const [name,prediction] of [['source',row.forecast],['venue-results-v1',row.benchmark]]){
     if(!prediction||prediction.basis==='CONDITIONAL_ON_NO_PUSH')continue;
     const p=prediction.probability,q=prediction.pushProbability;
     if(![p,q].every(n=>Number.isFinite(n)&&n>=0)||p+q>1)continue;
     const loss=((p-Number(value>0))**2+(q-Number(value===0))**2+(1-p-q-Number(value<0))**2)/2;
     grades.push({selectionKey:row.selectionKey,league:f.league,market:row.market,name,outcome,halfBrier:loss,url:f.url});
   }
 }
 return grades;
}
