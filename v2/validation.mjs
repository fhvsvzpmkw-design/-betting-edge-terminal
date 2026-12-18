// Only grade games present in both venue histories. Require a full day
// between training and target tipoff to avoid using in-progress scores.
export function walkForward(board,records){
 const byLeague={};
 for(const game of board.games){
   const record=records.find(r=>r.eventId===game.id&&r.home===game.home&&r.away===game.away&&r.start===game.start);
   for(const h of record?.history??[]){
     const league=byLeague[game.league]??=new Map();
     for(const s of h.scores){
       const entry=league.get(s.id)??{s};
       if(entry.s.date!==s.date||entry.s.home!==s.home||entry.s.away!==s.away)entry.conflict=true;
       entry[h.side]=h.scores;
       league.set(s.id,entry);
     }
   }
 }
 const results={};
 for(const [league,events] of Object.entries(byLeague)){
   const rows=[];
   const all=[...events.values()].filter(e=>!e.conflict).map(e=>e.s);
   for(const {s,home,away,conflict} of events.values()){
     if(!home||!away||conflict)continue;
     const earlier=g=>g.id!==s.id&&Date.parse(g.date)<=Date.parse(s.date)-86400000;
     const recent=a=>a.filter(earlier).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,10);
     const a=recent(home),b=recent(away);
     if(Math.min(a.length,b.length)<6)continue;
     const sample=[...new Map([...a,...b].map(g=>[g.id,g])).values()];
     const score=games=>{
       const mean=f=>games.reduce((n,g)=>n+f(g),0)/games.length;
       return [(mean(g=>Number(g.home>g.away))-Number(s.home>s.away))**2,
         Math.abs(mean(g=>g.home-g.away)-(s.home-s.away)),
         Math.abs(mean(g=>g.home+g.away)-(s.home+s.away))];
     };
     rows.push({model:score(sample),baseline:score(all.filter(earlier))});
   }
   const metrics=k=>rows.length?Object.fromEntries(['moneylineBrier','marginMAE','totalMAE'].map((name,i)=>
     [name,Number((rows.reduce((n,r)=>n+r[k][i],0)/rows.length).toFixed(4))])):null;
   results[league]={games:rows.length,model:metrics('model'),priorSlateTeams:metrics('baseline')};
 }
 return results;
}
