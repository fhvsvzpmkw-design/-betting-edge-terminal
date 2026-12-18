import {espnCollector} from './espn-collector.mjs';
import {sourceObservations} from './source-adapter.mjs';
import {intake} from './intake.mjs';
import {run} from './run.mjs';
import {loadRecords,saveRecords,refreshResearch} from './research-store.mjs';
export async function researchRun({feed,cachePath,collect=espnCollector(),capture=null,now=new Date(),policy={}}){
 const board=intake(feed,{now});
 const previous=loadRecords(cachePath);
 const refreshed=await refreshResearch(board,previous,collect,{now});
 const observations=capture?sourceObservations(board,capture,{now}):[];
 for(const record of refreshed.records)record.observations=observations.filter(o=>o.eventId===record.eventId);
 saveRecords(cachePath,refreshed.records);
 return {...run({feed,records:refreshed.records,now,policy}),researchErrors:refreshed.errors,observations};
}
