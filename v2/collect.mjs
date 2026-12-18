import {nbaLineups} from './lineups.mjs';
import {dailyFaceoff} from './daily-faceoff.mjs';
import {espnCollector} from './espn-collector.mjs';
import {goalies} from './goalies.mjs';
import {sourceObservations} from './source-adapter.mjs';

export function combineRows(board,previous,capture,now){
 const rows=sourceObservations(board,{schema:1,records:previous.flatMap(r=>r.observations??[])},{now});
 if(capture)rows.push(...sourceObservations(board,capture,{now}));
 const latest=new Map();
 for(const r of rows){
   const key=JSON.stringify([r.eventId,r.sourceId,r.kind,r.marketDetail,r.side,r.line]);
   const old=latest.get(key);
   if(!old||Date.parse(r.observedAt)>=Date.parse(old.observedAt))latest.set(key,r);
 }
 return [...latest.values()];
}
export function liveCollector(rows,errors,options={}){
 const espn=espnCollector(options),dfo=dailyFaceoff(options),nba=nbaLineups(options);
 return async p=>{
   const results=await Promise.allSettled([espn(p),goalies(p,rows,options),dfo(p),nba(p)]);
   return results.flatMap((r,i)=>{
     if(r.status==='fulfilled'){
       if(i===3&&results[0].value?.some(f=>f.kind==='personnel'&&f.confirmed))return [];
       return r.value.map(f=>i===0&&f.kind==='personnel'&&!f.confirmed&&
         (results[3].value?.length||results[1].value?.some(x=>x.kind==='personnel'))?{...f,kind:'injuries'}:f).filter(f=>{
         return i===1||!results[1].value?.some(x=>x.kind===f.kind);
       });
     }
     errors.push({eventId:p.eventId,source:['ESPN','NHL','Daily Faceoff','RotoWire'][i],reason:String(r.reason)});
     return [];
   });
 };
}
