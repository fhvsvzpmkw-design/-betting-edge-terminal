import {intake} from './intake.mjs';
import {run} from './run.mjs';
import {loadRecords,saveRecords,refreshResearch} from './research-store.mjs';
export async function researchRun({feed,cachePath,collect,now=new Date(),policy={}}){
 const board=intake(feed,{now});
 const previous=loadRecords(cachePath);
 const refreshed=await refreshResearch(board,previous,collect,{now});
 saveRecords(cachePath,refreshed.records);
 return {...run({feed,records:refreshed.records,now,policy}),researchErrors:refreshed.errors};
}
