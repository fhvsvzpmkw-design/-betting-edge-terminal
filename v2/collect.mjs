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
 const espn=espnCollector(options);
 return async p=>{
   const results=await Promise.allSettled([espn(p),goalies(p,rows,options)]);
   return results.flatMap((r,i)=>{
     if(r.status==='fulfilled')return r.value;
     errors.push({eventId:p.eventId,source:i?'NHL':'ESPN',reason:String(r.reason)});
     return [];
   });
 };
}
