import {american} from './intake.mjs';
const paths={NBA:'basketball/nba',NHL:'hockey/nhl'};
const clean=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const day=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver'}).format(d).replaceAll('-','');
export function resultsCollector({fetcher=fetch,clock=()=>new Date()}={}){
 const cache=new Map();
 async function get(url){
   if(!cache.has(url))cache.set(url,(async()=>{
     const r=await fetcher(url,{signal:AbortSignal.timeout(12000)});
     if(!r.ok)throw Error('ESPN schedule HTTP '+r.status);
     return r.json();
   })());
   return cache.get(url);
 }
 return async game=>{
   const sport=paths[game.league];
   if(!sport)return [];
   const base='https://site.api.espn.com/apis/site/v2/sports/'+sport;
   const board=await get(base+'/scoreboard?dates='+day(new Date(game.start)));
   const events=board.events.filter(e=>Date.parse(e.date)===Date.parse(game.start)&&
     e.competitions?.[0]?.status?.type?.state==='pre'&&['home','away'].every(side=>
       e.competitions[0].competitors.some(t=>t.homeAway===side&&clean(t.team.displayName)===clean(game[side]))));
   if(events.length!==1)return [];
   const teams=events[0].competitions[0].competitors;
   return Promise.all(['home','away'].map(async side=>{
     const id=teams.find(t=>t.homeAway===side).team.id;
     if(!/^\d+$/.test(id))throw Error('Invalid team ID');
     const url=base+'/teams/'+id+'/schedule?seasontype=2';
     const schedule=await get(url);
     if(String(schedule.team?.id)!==String(id))throw Error('Team schedule mismatch');
     const scores=[];
     for(const e of schedule.events??[]){
       const c=e.competitions?.[0];
       if(c?.status?.type?.completed!==true||c.neutralSite===true||!e.id||
          !(Date.parse(e.date)<Math.min(+clock(),Date.parse(game.start)))||e.id===events[0].id)continue;
       const pair=['home','away'].map(s=>c.competitors.find(t=>t.homeAway===s));
       if(String(pair[side==='home'?0:1]?.team?.id)!==String(id))continue;
       const [home,away]=pair.map(t=>t?.score?.value);
       if([home,away].every(n=>Number.isInteger(n)&&n>=0)&&home!==away)
         scores.push({id:e.id,date:e.date,home,away});
     }
     return {side,url,scores,checkedAt:clock().toISOString()};
   }));
 };
}

// Venue-specific empirical benchmark. The posted handicap is a settlement
// boundary only. No prices, book probabilities or projected scores enter.
export function benchmark(game,history,now){
 if(!paths[game.league]||!Array.isArray(history)||history.length!==2||!(+now<Date.parse(game.start)))return [];
 const sample=new Map(),sources=[];
 for(const side of ['home','away']){
   const h=history.find(r=>r?.side===side);
   const age=+now-Date.parse(h?.checkedAt);
   if(!(age>=0&&age<=75*60000)||!Array.isArray(h.scores)||typeof h.url!=='string'||!h.url.startsWith('https://site.api.espn.com/'))return [];
   const games=new Map();
   for(const s of h.scores){
     if(!s?.id||!(Date.parse(s.date)<Date.parse(h.checkedAt))||
       ![s.home,s.away].every(x=>Number.isInteger(x)&&x>=0)||s.home===s.away)continue;
     const id=String(s.id),prior=games.get(id)??sample.get(id);
     if(prior&&(prior.home!==s.home||prior.away!==s.away||Date.parse(prior.date)!==Date.parse(s.date)))return [];
     games.set(id,s);
   }
   const recent=[...games.values()].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,10);
   if(recent.length<6)return [];
   for(const s of recent)sample.set(String(s.id),s);
   sources.push({url:h.url,checkedAt:h.checkedAt,eventIds:recent.map(s=>s.id)});
 }
 const scores=[...sample.values()];
 const mean=side=>scores.reduce((sum,s)=>sum+s[side],0)/scores.length;
 const home=mean('home'),away=mean('away');
 return game.contracts.flatMap(c=>{
   if(c.market!=='ml'&&(!Number.isFinite(c.line)||!Number.isInteger(2*c.line)))return [];
   const outcomes=scores.map(({home,away})=>{
     if(c.market==='totals')return (home+away-c.line)*(c.side==='over'?1:-1);
     return (home-away)*(c.side==='home'?1:-1)+(c.market==='spread'?c.line:0);
   });
   const wins=outcomes.filter(n=>n>0).length,pushes=outcomes.filter(n=>n===0).length;
   const decimal=wins?(scores.length-pushes)/wins:null;
   return [{selectionKey:c.key,market:c.market,side:c.side,line:c.line,model:'venue-results-v1',
     ...(c.market==='ml'?{}:{historicalMean:c.market==='totals'?home+away:
       c.side==='home'?away-home:home-away}),
     probability:wins/scores.length,pushProbability:pushes/scores.length,sampleSize:scores.length,
     fairAmerican:decimal>1?american(decimal):null,sources,decisionAuthority:false}];
 });
}

export async function collectBenchmarks(board,records,{clock=()=>new Date(),collect=resultsCollector({clock})}={}){
 const errors=[];
 for(const g of board.games){
   if(!paths[g.league])continue;
   const r=records.find(x=>x.eventId===g.id&&x.home===g.home&&x.away===g.away&&x.start===g.start);
   if(!r)continue;
   try{
     if(!benchmark(g,r.history,clock()).length)r.history=await collect(g);
   }catch(e){errors.push({eventId:g.id,source:'ESPN results',reason:String(e)});}
 }
 return errors;
}
