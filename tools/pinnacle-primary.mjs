import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {qualifyMarket,validateObserver} from './pinnacle-sharp-benchmark.mjs';

const sports={NHL:'ice-hockey',NBA:'basketball',WNBA:'basketball',MLB:'baseball',BOXING:'boxing',
  NFL:'american-football',NFL_PRESEASON:'american-football',CFL:'american-football',NCAAF:'american-football'};
const token=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const clocks={moneyline:'Winner',spreads:'Handicap',totals:'Total'};
function convertMarket(f,m,o,id,league){
  const kind=/^line\/[^/]+\/[^/]+\/[^/]+\/[^/]+\/0\/(moneyline|spreads|totals)$/.exec(m.bookmakerMarketId)?.[1];
  if(!kind)return;
  if(league==='NHL'&&(Number(f.sportId)!==15||m.definition?.marketName!==clocks[kind]+' (incl. overtime and penalties)'||
    m.definition.period!=='result'||String(m.definition.marketId)!==String(m.marketId)))return;
  const pair=qualifyMarket({market:m,generatedAt:o.generatedAt,primaryMatch:f.primaryMatch,quoteObservationVersion:1,
    bookmakerIsActive:f.pinnacle.bookmakerIsActive===true,suspended:f.pinnacle.suspended});
  if(pair.state!=='QUALIFIED')return;
  const [name,marketKey]=({moneyline:['ML','ml'],spreads:['Spread','spread'],totals:['Totals','totals']})[kind];
  const sides=kind==='totals'?['over','under']:['home','away'];
  const row={mainLine:true,selectionKeys:{}},changeTimes={},times=[];
  for(const q of pair.pairedOutcomes){
    const parts=String(q.bookmakerOutcomeId).split('/'),side=parts.pop();
    if(q.playerId!=='0'||!sides.includes(side)||side in row)return;
    if(kind==='moneyline'){if(parts.length)return;}
    else{
      if(parts.length!==1||!/^[-+]?\d+(?:\.\d+)?$/.test(parts[0]))return;
      const line=Number(parts[0]);
      if(!Number.isSafeInteger(line*2)||(kind==='totals'&&line<=0)||('hdp' in row&&row.hdp!==line))return;
      row.hdp=line;
    }
    row[side]=String(q.price);
    row.selectionKeys[side]=[id,marketKey,side,'',row.hdp??''].join('|');
    changeTimes[side]=q.quoteChangedAt;
    times.push(q.quoteObservedAt);
  }
  if(times[0]!==times[1])return;
  row.identity={selectionKeys:row.selectionKeys};
  const updatedAt=Object.values(changeTimes).filter(x=>Number.isFinite(Date.parse(x))).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]??null;
  return {name,marketKey,identity:{marketKey},observedAt:times[0],updatedAt,changeTimes,odds:[row],
    bookmakerMarketId:m.bookmakerMarketId,marketId:m.marketId};
}
export function buildPrimary(o,asOf=new Date()){
  if(o?.primaryBook!=='Pinnacle'||o.source!=='OddsPapi v4'||o.status!=='ok'||o.quoteObservationVersion!==1||
     o.requestedBookmaker!=='pinnacle'||!validateObserver(o,{asOf}).ok)throw Error('No validated live OddsPapi Pinnacle acquisition: '+o?.status);
  const events=[],seen=new Set(),now=Date.parse(o.generatedAt);
  for(const f of o.fixtures){
    const date=f.startTime,start=Date.parse(date),id=String(f.fixtureId),eventKey='oddspapi:'+id;
    const league=o.tournaments.find(t=>t.id===Number(f.tournamentId))?.key,sportKey=sports[league];
    if(!sportKey||!(start>now&&start<=now+30*3600000)||f.statusName!=='Upcoming')continue;
    const home=f.participant1Name,away=f.participant2Name;
    if(!home||!away||home===away||!/^[-a-zA-Z0-9_]+$/.test(id)||seen.has(id)||f.primaryMatch?.eventKey!==eventKey||f.primaryMatch.eventId!==id)throw Error('Invalid Pinnacle fixture binding');
    seen.add(id);
    const leagueKey=(league==='CFL'?'canada-':'usa-')+token(league);
    const candidates=f.pinnacle.markets.map(m=>convertMarket(f,m,o,id,league)).filter(Boolean);
    const markets=candidates.filter(m=>candidates.filter(v=>v.marketKey===m.marketKey).length===1);
    events.push({id,eventId:id,eventKey,home,away,date,status:'pending',sport:{slug:sportKey,name:sportKey},
      league:{slug:leagueKey,name:league},identity:{eventId:id,eventKey,sportKey,leagueKey,homeKey:token(home),awayKey:token(away),startTime:date},
      bookmakers:{Pinnacle:markets}});
  }
  if(!events.some(e=>e.bookmakers.Pinnacle.length))throw Error('No eligible upcoming Pinnacle markets. Do not issue a replacement snapshot.');
  return {schema:5,identitySchema:1,quoteObservationVersion:1,collectionStartedAt:o.collectionStartedAt,generatedAt:o.generatedAt,
    generatedAtVancouver:new Date(now).toLocaleString('sv-SE',{timeZone:'America/Vancouver'})+' America/Vancouver',
    source:'OddsPapi v4',bookmakers:['Pinnacle'],horizonHours:30,maxMarketAgeMinutes:30,events,deepMarkets:[],baseballProps:[],
    selectedSports:[...new Set(events.map(e=>e.sport.slug))],requestsUsed:o.diagnostics.billableRequestsThisRun,
    coverageStatus:o.coverageStatus,diagnostics:o.diagnostics,errors:o.diagnostics.errors.map(message=>({stage:'events',message}))};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const feed=buildPrimary(JSON.parse(fs.readFileSync('data/oddspapi-observer.json','utf8')));
  fs.writeFileSync('data/live-odds.json',JSON.stringify(feed,null,2)+'\n');
  console.log('Pinnacle fixtures',feed.events.length,feed.coverageStatus);
}
