import {readiness} from './readiness.mjs';
import {walkForward} from './validation.mjs';
import {researchReviews} from './intelligence.mjs';
import {evaluate} from './decisions.mjs';
import {collectBenchmarks} from './results.mjs';
import {readFileSync} from 'node:fs';
import {intake} from './intake.mjs';
import {loadRecords,saveRecords,refreshResearch} from './research-store.mjs';
import {liveCollector,combineRows} from './collect.mjs';
import {moneyline} from './forecast.mjs';
import {sourceObservations} from './source-adapter.mjs';
const [feedPath,cachePath,capturePath]=process.argv.slice(2);
if(!feedPath||!cachePath)throw Error('Usage: node v2/live-research.mjs FEED CACHE [CAPTURE]');
const read=p=>JSON.parse(readFileSync(p,'utf8')),feed=read(feedPath),now=new Date();
const historical=intake(feed,{now:new Date(feed.generatedAt)});
const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver'}).format(t);
const board={games:historical.games.filter(g=>Date.parse(g.start)>+now&&day(new Date(g.start))===day(now))};
const previous=loadRecords(cachePath),errors=[],capture=capturePath?read(capturePath):null;
const rows=combineRows(board,previous,capture,now);
const result=await refreshResearch(board,previous,liveCollector(rows,errors),{now,clock:()=>new Date()});
errors.push(...result.errors,...await collectBenchmarks(board,result.records));
const end=new Date();
const observations=sourceObservations(board,{schema:1,records:rows},{now:end});
for(const record of result.records)record.observations=observations.filter(r=>r.eventId===record.eventId);
saveRecords(cachePath,result.records);
const {plan,reviews}=researchReviews(board,result.records,{now:end});
const validated=new Set(reviews.filter(r=>r.independentForecastConfirmed===true).map(r=>r.selectionKey));
const coverage=plan.map(p=>({
 personnelObserved:p.facts.some(f=>f.kind==='personnel'&&(f.confirmed===true||f.url.startsWith('https://www.rotowire.com/')))||
   (board.games.find(g=>g.id===p.eventId).league==='NHL'&&p.facts.some(f=>f.kind==='personnel')),
 goalieCoverage:board.games.find(g=>g.id===p.eventId).league!=='NHL'||['homeGoalie','awayGoalie'].every(k=>p.facts.some(f=>f.kind===k)),
 validatedSides:board.games.find(g=>g.id===p.eventId).contracts.filter(c=>validated.has(c.key)).length,
 benchmarkSides:p.benchmarks.length,
 eventId:p.eventId,home:p.home,away:p.away,missing:p.missing,
 unconfirmed:p.facts.filter(f=>['personnel','homeGoalie','awayGoalie'].includes(f.kind)&&!f.confirmed).map(f=>f.kind),
 forecasts:moneyline(board.games.find(g=>g.id===p.eventId),observations).length,
 goalies:p.facts.filter(f=>f.kind.endsWith("Goalie")).map(f=>f.finding),
 facts:p.facts.length
}));
let rehearsal=null;
try{
 const current=intake(feed,{now:end});
 if(current.games.length===coverage.length)rehearsal=evaluate(current,reviews,{now:end}).counts;
}catch(e){
 if(e.message!=='Invalid snapshot age')throw e;
}
const audit=readiness(coverage,errors,rehearsal);
const snapshotAgeMinutes=Math.round((+end-Date.parse(feed.generatedAt))/60000);
const summary={rehearsal,walkForward:walkForward(board,result.records),benchmarkSides:coverage.reduce((n,p)=>n+p.benchmarkSides,0),games:coverage.length,audit,snapshotAgeMinutes,
 pairedMoneylines:coverage.filter(p=>p.forecasts===2).length,
 confirmedGoalies:coverage.flatMap(p=>p.goalies).filter(x=>x.endsWith('(confirmed)')).length,
 nbaLineups:plan.filter(p=>p.facts.some(f=>f.url.startsWith('https://www.rotowire.com/'))).length,
 personnelPending:coverage.filter(p=>p.unconfirmed.includes('personnel')||p.missing.includes('personnel')).length};
console.log(JSON.stringify({...summary,coverage,errors,observations:observations.length,publicationState:'RESEARCH_ONLY',feedGeneratedAt:feed.generatedAt},null,2));
if(!audit.accepted)process.exitCode=1;
