import {benchmark} from './results.mjs';
import {moneyline,nflSpread,projectionContext} from './forecast.mjs';
import {sourceObservations} from './source-adapter.mjs';
// Event-level research cache. No network or agent runtime dependency.
const timestamp=v=>Date.parse(v);
const validTime=(v,now)=>Number.isFinite(timestamp(v))&&timestamp(v)<=+now;
export function researchPlan(board,records=[],{now=new Date(),maxAgeMinutes=75}={}){
 const byId=new Map();
 for(const r of records){
  if(!r?.eventId||byId.has(r.eventId))throw Error('Invalid or duplicate event research');
  byId.set(r.eventId,r);
 }
 return board.games.map(g=>{
  const r=byId.get(g.id);
  const matched=r&&r.home===g.home&&r.away===g.away&&r.start===g.start;
  const facts=matched&&Array.isArray(r.facts)?r.facts.filter(f=>typeof f.finding==='string'&&f.finding.trim()&&typeof f.url==='string'&&/^https:\/\//.test(f.url)&&validTime(f.checkedAt,now)&&(+now-timestamp(f.checkedAt))/60000<=maxAgeMinutes):[];
  const required=['form','matchup','personnel',...(g.league==='NHL'?['homeGoalie','awayGoalie']:[])];
  const missing=required.filter(k=>!facts.some(f=>f.kind===k));
  return {benchmarks:matched?benchmark(g,r.history,now):[],eventId:g.id,home:g.home,away:g.away,start:g.start,facts,missing,complete:missing.length===0};
 });
}
export function researchReviews(board,records,options={}){
 const plan=researchPlan(board,records,options),byId=new Map(records.map(r=>[r.eventId,r]));
 const reviews=[];
 for(const p of plan){

  const game=board.games.find(g=>g.id===p.eventId);
  const r=byId.get(p.eventId);
  if(!r||r.home!==p.home||r.away!==p.away||r.start!==p.start)continue;
  const rows=sourceObservations({games:[game]},{schema:1,records:r.observations??[]},options);
  p.projections=projectionContext(game,rows);
  if(!p.complete)continue;
  const manual=r.forecasts??[];
  const generated=[...moneyline(game,rows),...nflSpread(game,rows)].filter(f=>!manual.some(m=>m.selectionKey===f.selectionKey));
  for(const f of [...manual,...generated]){
   if(!game.contracts.some(c=>c.key===f.selectionKey))continue;
   reviews.push({...f,sources:f.forecastSource?[...p.facts,f.forecastSource]:p.facts,personnelConfirmed:p.facts.filter(x=>['personnel','homeGoalie','awayGoalie'].includes(x.kind)).every(x=>x.confirmed===true)});
  }
 }
 return {plan,reviews};
}
