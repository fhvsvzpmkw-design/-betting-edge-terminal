import {collectBenchmarks} from './results.mjs';
import {combineRows,liveCollector} from './collect.mjs';
import {intake} from './intake.mjs';
import {run} from './run.mjs';
import {loadRecords,saveRecords,refreshResearch} from './research-store.mjs';
export async function researchRun({feed,cachePath,collect,collectResults,capture=null,now,policy={},clock=now?()=>now:()=>new Date()}){
 now=now??clock();

 const board=intake(feed,{now});
 const previous=loadRecords(cachePath);
 const errors=[];
 const live=!collect;
 collect??=liveCollector(combineRows(board,previous,capture,now),errors,{clock});
 const refreshed=await refreshResearch(board,previous,collect,{now,clock});
 if(live||collectResults)errors.push(...await collectBenchmarks(board,refreshed.records,{clock,collect:collectResults}));
 now=clock();
 const currentBoard=intake(feed,{now});
 const observations=combineRows(currentBoard,previous,capture,now);
 for(const record of refreshed.records)record.observations=observations.filter(o=>o.eventId===record.eventId);
 saveRecords(cachePath,refreshed.records);
 return {...run({feed,records:refreshed.records,now,policy}),researchErrors:[...errors,...refreshed.errors],observations};
}
