import {readFileSync,writeFileSync,renameSync,mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {researchPlan} from './intelligence.mjs';
export function loadRecords(path){
 try{const v=JSON.parse(readFileSync(path,'utf8'));if(v.schema!==1||!Array.isArray(v.records))throw Error('Invalid research cache');return v.records;}catch(e){if(e.code==='ENOENT')return [];throw e;}
}
export function saveRecords(path,records){
 mkdirSync(dirname(path),{recursive:true});
 const temp=path+'.'+process.pid+'.tmp';
 writeFileSync(temp,JSON.stringify({schema:1,records},null,2)+'\n',{flag:'wx'});
 renameSync(temp,path);
}
export async function refreshResearch(board,previous,collect,{now=new Date(),maxAgeMinutes=75,clock=()=>now}={}){
 const plan=researchPlan(board,previous,{now,maxAgeMinutes});
 const records=[],errors=[];
 for(const p of plan){
  let facts=p.facts;
  const requested=[...new Set([...p.missing,...p.facts.filter(f=>['personnel','homeGoalie','awayGoalie'].includes(f.kind)&&f.confirmed!==true).map(f=>f.kind)])];
  if(requested.length){
   try{
    const incoming=await collect({eventId:p.eventId,league:board.games.find(g=>g.id===p.eventId).league,home:p.home,away:p.away,start:p.start,missing:requested});
    if(!Array.isArray(incoming))throw Error('Collector must return facts');
    const checked=researchPlan({games:board.games.filter(g=>g.id===p.eventId)},[{eventId:p.eventId,home:p.home,away:p.away,start:p.start,facts:incoming}],{now:clock(),maxAgeMinutes})[0];
    const accepted=checked.facts.filter(f=>requested.includes(f.kind)||(f.kind==="injuries"&&requested.includes("personnel")));
    facts=[...facts.filter(f=>!accepted.some(a=>a.kind===f.kind&&(a.url===f.url||a.kind.endsWith('Goalie')||a.kind==='personnel'&&a.confirmed===true)&&Date.parse(a.checkedAt)>=Date.parse(f.checkedAt))),...accepted];
   }catch(e){errors.push({eventId:p.eventId,reason:String(e.message??e)});}
  }
  const old=previous.find(r=>r.eventId===p.eventId&&r.home===p.home&&r.away===p.away&&r.start===p.start);
  records.push({eventId:p.eventId,home:p.home,away:p.away,start:p.start,facts,history:old?.history,forecasts:old?.forecasts??[]});
 }
 return {records,errors,plan:researchPlan(board,records,{now:clock(),maxAgeMinutes})};
}
