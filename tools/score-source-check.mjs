// Read public fixture metadata only. This command cannot write a report or request odds.
import {readFileSync} from 'node:fs';
import {parseCsv,betBetterUrl,parseBetBetter} from './collect-game-intelligence.mjs';
import {loadForecastSourceRegistry} from './forecast-evidence.mjs';
const capture=JSON.parse(readFileSync('data/game-intelligence/current.json'));
const registry=loadForecastSourceRegistry(process.cwd());
for(const sport of ['NHL','NBA']){
 const games=[...new Map(capture.records.filter(r=>r.sport===sport).map(r=>[r.eventId,r])).values()];
 if(!games.length)continue;
 const response=await fetch(betBetterUrl(sport),{signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error(sport+' HTTP '+response.status);
 const csv=await response.text(),rows=parseCsv(csv),at=new Date().toISOString();
 const matched=games.filter(g=>parseBetBetter(rows,g,at,registry).length);
 const fixtures=rows.slice(0,24).map(r=>[r.date_utc,r.time_utc,r.away_team,r.home_team,r.locked].map(s=>String(s??'').slice(0,55)));
 console.log('COVERAGE',JSON.stringify({sport,rows:rows.length,events:games.length,matched:matched.length,fixtures}));
}
