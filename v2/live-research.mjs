import {readFileSync} from 'node:fs';
import {researchRun} from './research-run.mjs';
const [feedPath,cachePath,capturePath]=process.argv.slice(2);
if(!feedPath||!cachePath)throw Error('Usage: node v2/live-research.mjs FEED CACHE [CAPTURE]');
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const result=await researchRun({feed:read(feedPath),cachePath,capture:capturePath?read(capturePath):null});
const coverage=result.intelligence.map(p=>({eventId:p.eventId,home:p.home,away:p.away,missing:p.missing,facts:p.facts.length}));
console.log(JSON.stringify({games:coverage.length,complete:coverage.filter(p=>!p.missing.length).length,coverage,errors:result.researchErrors,observations:result.observations.length,publicationState:result.publicationState},null,2));
if(!coverage.length||coverage.some(p=>p.missing.length)||result.researchErrors.length)process.exitCode=1;
