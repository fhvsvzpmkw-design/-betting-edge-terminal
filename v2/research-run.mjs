import {espnCollector} from './espn-collector.mjs';
import {sourceObservations} from './source-adapter.mjs';
import {intake} from './intake.mjs';
import {run} from './run.mjs';
import {loadRecords,saveRecords,refreshResearch} from './research-store.mjs';
export async function researchRun({feed,cachePath,collect,capture=null,now,policy={},clock=now?()=>now:()=>new Date()}){
 now=now??clock();
 collect=collect??espnCollector({clock});
 const board=intake(feed,{now});
 const previous=loadRecords(cachePath);
 const refreshed=await refreshResearch(board,previous,collect,{now,clock});
 now=clock();
 intake(feed,{now});
 const observations=capture?sourceObservations(board,capture,{now}):[];
 for(const record of refreshed.records)record.observations=observations.filter(o=>o.eventId===record.eventId);
 saveRecords(cachePath,refreshed.records);
 return {...run({feed,records:refreshed.records,now,policy}),researchErrors:refreshed.errors,observations};
}
