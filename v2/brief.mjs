// Public pregame research has no grades, stake, or authority to change History.
export function brief(report){
 if(report.publicationState!=='UNISSUED'||report.totalRiskCents!==0)throw Error('Unexpected issued input');
 return {schema:1,feedGeneratedAt:report.feedGeneratedAt,createdAt:report.createdAt,
   games:report.games.map(g=>{
     const plan=report.intelligence.find(p=>p.eventId===g.id);
     const notes=[];
     const add=(text,sources)=>notes.push({text,sources:sources.map(({url,checkedAt})=>({url,checkedAt}))});
     const best=g.contracts.filter(c=>Number.isFinite(c.probabilityGap)&&c.sources?.some(s=>s.evidenceRef))
       .sort((a,b)=>b.probabilityGap-a.probabilityGap)[0];
     if(best)add(best.rationale+' At '+best.american+' the break-even rate is '+(100*best.breakEven).toFixed(1)+'%.',
       [...best.sources,{checkedAt:best.observedAt,url:null}]);
     const comparisons=new Map();
     for(const c of g.contracts){
       if(!((c.market==='spread'&&c.side==='home')||(c.market==='totals'&&c.side==='over')))continue;
       const b=plan.benchmarks?.find(r=>r.selectionKey===c.key);
       const projected=c.projection?.projectedLine;
       const external=Number.isFinite(projected);
       const value=external?projected:b?.historicalMean;
       if(!Number.isFinite(value)||!Number.isFinite(c.line))continue;
       const label=external?'Bet Better projection':'Venue history ('+b.sampleSize+' games, unadjusted)';
       const sources=external?[{url:c.projection.url,checkedAt:c.projection.observedAt}]:b.sources;
       if(!comparisons.has(label))comparisons.set(label,{lines:[],sources:[]});
       const group=comparisons.get(label);
       const spread=c.market==='spread';
       const fmt=n=>(spread&&n>0?'+':'')+Number(n.toFixed(2));
       group.lines.push((spread?g.home+' handicap':'Total')+' '+fmt(value)+' vs '+fmt(c.line));
       group.sources.push(...sources);
     }
     for(const [label,{lines,sources}] of comparisons)
       add(label+' · '+lines.join(' / ')+' (Pinnacle lines). No cover probability.',
         [...new Map(sources.map(s=>[s.url+'|'+s.checkedAt,s])).values(),{url:null,checkedAt:report.feedGeneratedAt}]);
     if(plan.lineReview?.length){
       const sources=plan.lineReview[0].rows[0].sources;
       add('Pooled home and road results at today’s lines (W–L–push). These are sample counts, not team records.',sources);
       for(const group of plan.lineReview)add(group.text,[...group.rows[0].sources,
         {url:null,checkedAt:group.rows[0].observedAt}]);
     }
     const form=plan.facts.find(f=>f.kind==='form');
     if(form){
       try{
         const teams=JSON.parse(form.finding);
         const lines=[g.away,g.home].map(team=>{
           const results=teams.find(t=>t.team===team)?.results;
           if(!results?.length||!results.every(r=>['W','L','T'].includes(r.result)))return null;
           return team+' '+results.map(r=>r.result).join('');
         });
         if(lines.every(Boolean))add('Recent form · '+lines.join(' / '),[form]);
       }catch{ /* A non-structured observation stays in the analyst record. */ }
     }
     for(const kind of ['awayGoalie','homeGoalie']){
       const f=plan.facts.find(f=>f.kind===kind);
       if(f)add(f.finding,[f]);
     }
     const personnel=plan.facts.filter(f=>f.kind==='personnel');
     const pending=[];
     if(!personnel.length||personnel.some(f=>f.confirmed!==true))pending.push('lineups');
     if(g.league==='NHL'&&['homeGoalie','awayGoalie'].some(k=>!plan.facts.some(f=>f.kind===k&&f.confirmed===true)))pending.push('starting goalies');
     if(pending.length)add('Still to confirm · '+pending.join(' and '),[{checkedAt:report.createdAt,url:null}]);
     return {eventId:g.id,home:g.home,away:g.away,start:g.start,notes};
   })};
}
