import {brief} from './brief.mjs';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {run} from './run.mjs';
import {researchRun} from './research-run.mjs';
import {loadRecords} from './research-store.mjs';
import {combineRows} from './collect.mjs';
import {intake} from './intake.mjs';
import {dispatch} from './dispatch.mjs';
import {freezeResearch} from './ledger.mjs';
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const day=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver'}).format(at);
const cache=root=>join(root,'data/v2/research.json');
const capture=root=>{
 const p=join(root,'data/game-intelligence/current.json');
 return existsSync(p)?read(p):null;
};
export function projectV2({root,feed,at,reportTime,eventId=null}){
 const now=new Date(at),route=dispatch('vigscope',day(now),reportTime);
 const base={route,engine:'V2',decisionAuthority:false,publicationState:'UNISSUED'};
 try{
   const board=intake(feed,{now});
   const saved=loadRecords(cache(root));
   const rows=combineRows(board,saved,capture(root),now);
   const records=board.games.map(g=>{
     const old=saved.find(r=>r.eventId===g.id&&r.start===g.start&&r.home===g.home&&r.away===g.away);
     return {eventId:g.id,start:g.start,home:g.home,away:g.away,facts:old?.facts??[],
       history:old?.history,observations:rows.filter(o=>o.eventId===g.id)};
   });
   const report=run({feed,records,now});
   const games=report.games.filter(g=>eventId===null||String(g.id)===String(eventId)).map(g=>{
     const p=report.intelligence.find(p=>p.eventId===g.id);
     return {eventId:g.id,lineReview:p.lineReview??[],missing:p.missing,unconfirmed:p.facts.filter(f=>
       ['personnel','homeGoalie','awayGoalie'].includes(f.kind)&&!f.confirmed).map(f=>f.kind),
       ...(eventId!==null?{facts:p.facts,contracts:g.contracts,unavailable:g.unavailable}:
          {pending:g.contracts.filter(c=>c.status==='PENDING_REVIEW').length})};
   });
   return {...base,state:!games.length?'NO_MATCHING_EVENTS':report.complete?'REVIEWED':'PARTIAL',
     feedGeneratedAt:feed.generatedAt,counts:report.counts,games};
 }catch(e){return {...base,state:'INPUT_ERROR',error:e.message};}
}
export async function collectForProduction(root,output){
 const feed=read(join(root,'data/live-odds.json'));
 const observer=read(join(root,'data/oddspapi-observer.json'));
 if(observer.primaryBook!=='Pinnacle'||observer.status!=='ok'||observer.generatedAt!==feed.generatedAt)
   throw Error('Mismatched Pinnacle observer');
 const board=intake(feed);
 if(!board.games.length)return {state:'NO_UPCOMING_GAMES'};
 const cachePath=cache(root);
 const report=await researchRun({feed,cachePath,capture:capture(root)});
 if(report.totalRiskCents||report.counts.BET)throw Error('Collection cannot issue stakes');
 const rows=freezeResearch(report,join(output,'pregame.json'));
 // Share event facts only. Use original dated observations from the canonical capture on each read.
 const records=loadRecords(cachePath).map(({eventId,start,home,away,facts,history})=>({eventId,start,home,away,facts,history}));
 writeFileSync(cachePath,JSON.stringify({schema:1,records,brief:brief(report)})+'\n');
 const summary={engine:'V2',feedGeneratedAt:feed.generatedAt,rows,counts:report.counts,
   games:report.games.length,errors:report.researchErrors,publicationState:report.publicationState};
 writeFileSync(join(output,'summary.json'),JSON.stringify(summary));
 return summary;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [output]=process.argv.slice(2);
 if(!output)throw Error('Specify an unused diagnostics directory');
 console.log(JSON.stringify(await collectForProduction(process.cwd(),output)));
}
