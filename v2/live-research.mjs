import {benchmark,collectBenchmarks} from './results.mjs';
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
const coverage=result.plan.map(p=>({
 benchmarkSides:benchmark(board.games.find(g=>g.id===p.eventId),result.records.find(r=>r.eventId===p.eventId).history,end).length,
 eventId:p.eventId,home:p.home,away:p.away,missing:p.missing,
 unconfirmed:p.facts.filter(f=>['personnel','homeGoalie','awayGoalie'].includes(f.kind)&&!f.confirmed).map(f=>f.kind),
 forecasts:moneyline(board.games.find(g=>g.id===p.eventId),observations).length,
 goalies:p.facts.filter(f=>f.kind.endsWith("Goalie")).map(f=>f.finding),
 facts:p.facts.length
}));
const ready=coverage.filter(p=>!p.missing.length&&!p.unconfirmed.length&&p.forecasts===2).length;
const snapshotAgeMinutes=Math.round((+end-Date.parse(feed.generatedAt))/60000);
const summary={benchmarkSides:coverage.reduce((n,p)=>n+p.benchmarkSides,0),games:coverage.length,ready,snapshotAgeMinutes,
 pairedMoneylines:coverage.filter(p=>p.forecasts===2).length,
 confirmedGoalies:coverage.flatMap(p=>p.goalies).filter(x=>x.endsWith('(confirmed)')).length,
 personnelPending:coverage.filter(p=>p.unconfirmed.includes('personnel')||p.missing.includes('personnel')).length};
console.log(JSON.stringify({...summary,coverage,errors,observations:observations.length,publicationState:'RESEARCH_ONLY',feedGeneratedAt:feed.generatedAt},null,2));
if(snapshotAgeMinutes>75||snapshotAgeMinutes<0||!coverage.length||ready!==coverage.length||errors.length)process.exitCode=1;
