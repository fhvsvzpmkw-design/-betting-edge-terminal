// Limited recovery for untouched scheduled drafts. No stake, automatic PASS,
// assumed starter confirmation, fair line or substitution of a different price.
import {basketball} from './slot-basketball.mjs';
import assert from 'node:assert/strict';
import {forecastQualification} from './game-selection-policy.mjs';
import {worksheet,template} from './review-slate.mjs';
const ms=Date.parse;
const clean=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]/g,'');
const sides=['away','home'];
// The league endpoint can rate-limit the two full personnel passes. Queue
// fresh reads across both passes rather than reusing an earlier response.
export function nhlReader({request=fetch,now=Date.now,sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 let queue=Promise.resolve(),available=0;
 // Keep both passes below 60 starts/minute. A league cooldown belongs
 // to the whole queue, not an immediate rejection of every remaining game.
 const spacing=1250,maxRetryWait=90000;
 const read=async (url,deadline)=>{
  for(let attempt=0;attempt<2;attempt++){
   const delay=Math.max(0,available-now());
   if(delay>maxRetryWait)throw Error(url+' NHL cooldown (HTTP 429)');
   if(now()+delay>=deadline)throw Error(url+' NHL read deadline');
   if(delay)await sleep(delay);
   const timeout=Math.min(10000,deadline-now());
   if(timeout<=0)throw Error(url+' NHL read deadline');
   available=now()+spacing;
   const res=await request(url,{signal:AbortSignal.timeout(timeout),redirect:'follow',headers:{accept:'application/json'}})
     .catch(e=>{throw Error(url+' '+(e.cause?.code||e.cause?.message||e.message));});
   assert(new URL(res.url).origin==='https://api-web.nhle.com','Unexpected official data origin');
   if(!res.ok&&res.body)await res.body.cancel().catch(()=>{});
   if(res.status===429){
    const header=res.headers.get('Retry-After');
    const wait=header&&/^\d+$/.test(header)?Number(header)*1000:header?Date.parse(header)-now():15000;
    available=Math.max(available,now()+Math.max(spacing,Number.isFinite(wait)?wait:15000));
    if(attempt===0&&available-now()<=maxRetryWait&&available<deadline)continue;
   }
   if(!res.ok)throw Error(url+' HTTP '+res.status);
   const result=await res.json();
   if(now()>=deadline)throw Error(url+' NHL read deadline');
   return result;
  }
 };
 return (url,deadline=now()+120000)=>{
  const cutoff=Math.min(deadline,now()+120000);
  const task=queue.then(()=>read(url,cutoff));
  queue=task.catch(()=>{});
  return task;
 };
}
const json=nhlReader();
export async function hockey(g,rows,facts,get=json){
 const [r]=rows;
 const id=String(r.sourceGameId);
 assert(/^\d{10}$/.test(id)&&rows.every(x=>String(x.sourceGameId)===id&&
 x.url==='https://moneypuck.com/moneypuck/predictions/'+id+'.csv'&&
 Number(x.sourceValues?.[x.side==='home'?'preGameHomeTeamWinOverallScore':'preGameAwayTeamWinOverallScore'])===x.probability),'Missing original MoneyPuck pair');
 const url='https://api-web.nhle.com/v1/gamecenter/'+id+'/boxscore';
 const deadline=Math.min(ms(g.start)-180000,...rows.map(r=>ms(r.observedAt)+75*60000).filter(Number.isFinite));
 const box=await get(url,deadline);
 assert(String(box.id)===id&&['FUT','PRE'].includes(box.gameState)&&ms(box.startTimeUTC)===ms(g.start),'NHL game mismatch');
 const goalies={},sources=[],official=[],other=[];
 for(const side of sides){
   const key=side+'Team',club=box[key],code=club.abbrev;
   assert(/^[A-Z]{3}$/.test(code)&&code===r.sourceValues[side==='home'?'homeTeamCode':'roadTeamCode']&&
    clean(club.name?.default||club.placeName?.default+' '+club.commonName?.default)===clean(g[side]),'NHL club mismatch');
   const projected=facts.filter(x=>x.kind==='STARTING_GOALIE'&&x.sourceId==='espn'&&x.details.side===side&&x.details.team===g[side]);
   assert(projected.length===1&&projected[0].details.name,'Missing goalie projection');
   const p=projected[0],name=p.details.name;
   const matches=n=>clean(n)===clean(name)||clean(n)===clean(name[0]+name.split(' ').slice(1).join(''));
   const list=box.playerByGameStats?.[key]?.goalies||[];
   const starts=list.filter(x=>x.starter===true);
   assert(starts.length<=1&&(!starts.length||matches(starts[0].name.default)),'Goalie change requires review');
   if(list.length)assert(list.some(x=>matches(x.name.default)),'Goalie off game roster');
   const rosterUrl='https://api-web.nhle.com/v1/roster/'+code+'/current';
   const roster=await get(rosterUrl,deadline);
   const names=roster.goalies.map(x=>x.firstName.default+' '+x.lastName.default);
   assert(names.some(matches),'Projected goalie off team roster');
   const alternatives=names.filter(n=>!matches(n));
   assert(alternatives.length,'Missing alternative');
   other.push(alternatives.join(' or '));
   goalies[side]=name;
   sources.push({url:rosterUrl,origin:'NHL '+code+' roster',fact:code+' lists goalies '+names.join(', ')+'.',asOf:new Date().toISOString()});
   official.push(code+' '+(starts.length?'lists '+name+' as starter':'has no designated starting goalie in the box score'));
 }
 const asOf=new Date().toISOString();
 const injurySources=facts.filter(x=>x.kind==='INJURIES'&&x.sourceId==='espn'&&sides.some(k=>g[k]===x.details.team));
 for(const source of injurySources){
  const players=source.details.players.filter(x=>x.name&&x.status);
  assert(!players.some(x=>Object.values(goalies).some(n=>clean(n)===clean(x.name))),'Goalie on injury report');
  if(players.length)sources.push({origin:'ESPN injury report',url:source.url,asOf:source.observedAt,
    fact:source.details.team+' injury report: '+players.slice(0,2).map(x=>x.name+' ('+x.status+')').join(', ')+'.'});
 }
 const fact='ESPN goalie projections for '+g.away+' at '+g.home+' are '+goalies.away+' and '+goalies.home+'.';
 const p=facts.find(x=>x.kind==='STARTING_GOALIE'&&x.sourceId==='espn');
 return {goalies,origin:'NHL Gamecenter',url,asOf,officialFact:official.join('. ')+'. The game roster alone does not establish the final lineup or all scratches.',fact,
  rosterSources:sources.filter(x=>x.origin!=='ESPN injury report'),injurySources:sources.filter(x=>x.origin==='ESPN injury report'),fallback:{url:p.url,asOf:p.observedAt,origin:'ESPN',fact,sourceType:'REPORTING',independentOrigin:'ESPN',directReporting:false},
  risk:'A switch to '+other[0]+' for '+g.away+' or '+other[1]+' for '+g.home+' could change the matchup. MoneyPuck does not establish which goalie pairing it priced.',
  recheck:'Verify '+goalies.away+' and '+goalies.home+' at warmups and check the final lineup for scratches.'};
}
// Native point projections can oppose a contract. Never translate them into win odds.
export function adverseProjection(q,r){
 const total=q.marketKey==='totals';
 if(!Number.isFinite(q.line)||!(total?['over','under']:q.marketKey==='spread'?sides:[]).includes(q.side))return;
 const field=total?'total':'home_margin',value=total?r.projection?.total:r.projection?.homeSpread;
 if(!Number.isFinite(value)||r.sourceField!==field||!String(r.sourceValues?.[field]??'').trim()||
    value!==Number(r.sourceValues[field])*(total?1:-1))return;
 const gap=(total?value-q.line:q.line-value)*(['home','over'].includes(q.side)?1:-1);
 if(gap<0)return -gap;
}
function scoreReviews(g,rows,quotes,personnel,sport,decisions){
 const ids=[];
 for(const q of quotes){
  const total=q.marketKey==='totals';
  if(q.eventId!==g.eventId||q.book!=='Pinnacle'||!(q.priceDecimal>1)||!['spread','totals'].includes(q.marketKey)||
    !(ms(q.quoteObservedAt)<=Date.now()&&Date.now()-ms(q.quoteObservedAt)<=75*60000))continue;
  const detail='full_game_primary_'+(total?'total':sport==='NHL'?'puck_line':'spread');
  const models=rows.filter(x=>x.marketDetail===detail&&x.sport===sport&&x.sourceId==='bet_better'&&x.kind==='SCORE_CONTEXT'&&
   x.period==='FULL_GAME'&&x.state==='PRE_GAME'&&x.url==='https://betbetter.world/predicted-scores/'+sport.toLowerCase());
  if(models.length!==1)continue;
  const [r]=models,gap=adverseProjection(q,r);
  if(!gap)continue;
  const side=total?q.side+' '+q.line:g[q.side]+' '+(q.side==='home'?q.line:-q.line);
  const units=sport==='NHL'?'goals':'points';
  decisions[q.selectionKey]={status:'PASS',reason:'The projection falls '+gap.toFixed(2)+' '+units+' against '+side+
    '. I would leave this side alone at the current line.',contrary:'The projected margin could reverse with a lineup change. '+personnel.risk};
  ids.push(r.recordId);
 }
 return ids;
}
export async function opinions(state,feed,review){
 const nba=basketball();
 const sheet=worksheet(state,feed),notes=template(sheet),inputs=state.sidecar.gameIntelligenceInputs;
 const gaps=[];
 await Promise.all(sheet.games.map(async g=>{
  try{
   const rows=inputs.records.filter(x=>x.eventId===g.eventId);
   const exact=rows.filter(x=>x.marketDetail==='full_game_moneyline'&&x.settlement?.includesOvertime===true);
   assert(exact.length===2&&sides.every(side=>exact.some(r=>r.side===side))&&
    Math.abs(exact[0].probability+exact[1].probability-1)<0.0001,'Missing or competing full-game probabilities');
   const eligible=x=>x.home===g.home&&x.away===g.away&&ms(x.startTime)===ms(g.start)&&
    ms(x.observedAt)>=ms(feed.generatedAt)&&ms(x.observedAt)<=Date.now()&&Date.now()-ms(x.observedAt)<=75*60000;
   assert(exact.every(r=>eligible(r)&&r.sport===exact[0].sport&&({NHL:'moneypuck',NBA:'espn'})[r.sport]===r.sourceId&&r.state==='PRE_GAME'&&r.period==='FULL_GAME'&&
    r.probability>0&&r.probability<1&&r.probabilityBasis==='UNCONDITIONAL'&&r.settlement.pushRule==='NO_PUSH'),'Outside verified NHL or NBA route');
   assert(ms(g.start)>Date.now()+180000,'Too close to start');
   const facts=inputs.facts.filter(x=>x.eventId===g.eventId&&eligible(x));
   const personnel=await (review||(exact[0].sport==='NBA'?nba:hockey))(g,exact,facts);
   const decisions={};
   for(const r of exact){
    const key=g.eventId+'|ml|'+r.side+'||';
    const q=state.sidecar.primaryAnalysis.receipts.find(x=>x.quote.selectionKey===key)?.quote;
    assert(q?.book==='Pinnacle'&&q.side===r.side&&q.eventId===g.eventId&&q.marketKey==='ml'&&
      q.line==null&&q.priceDecimal>1&&ms(q.quoteObservedAt)<=Date.now()&&Date.now()-ms(q.quoteObservedAt)<=75*60000,'Unverified Pinnacle moneyline');
    const edge=(r.probability-1/q.priceDecimal)*100;
    const signal=forecastQualification({edgeProbabilityPoints:edge,priceDecimal:q.priceDecimal,direction:edge>0?'SUPPORTS_PRICE':'NEUTRAL'});

    const opponent=exact.find(x=>x.side!==r.side);
    const alt=rows.find(x=>x.sourceId==='bet_better'&&x.side===r.side&&x.marketDetail===r.marketDetail&&eligible(x)&&x.probability>0&&x.probability<1);
    const injury=personnel.injurySources?.find(x=>x.fact.startsWith(g[r.side]+' '));
    const contrary=(injury?injury.fact+' ':'')+g[opponent.side]+' still has a '+(100*opponent.probability).toFixed(1)+'% chance in the same model.'+
      (alt?' Bet Better shows '+(100*alt.probability).toFixed(1)+'% for '+g[r.side]+' with unclear overtime treatment.':'');
    if(!signal.lean&&!signal.priceWait){
     if(edge<0)decisions[key]={status:'PASS',reconcilePriorLean:true,reason:g[r.side]+' falls '+(-edge).toFixed(2)+
      ' percentage points short of break-even. The forecast favors declining this price.',contrary:
      g[r.side]+' can still win if the lineup shifts in its favor. '+personnel.risk};
     continue;
    }
    decisions[key]={status:signal.lean?'LEAN':'WAIT',reason:g[r.side]+' clears the current break-even price by '+edge.toFixed(2)+' percentage points. '+
       (signal.lean?'Keep this provisional until the lineup check.':'The margin is below the half-point threshold.'),contrary};
   }
   assert(Object.values(decisions).filter(x=>x.status!=='PASS').length<=1,'Competing supported directions');
   const reviewedScoreIds=scoreReviews(g,rows.filter(eligible),state.sidecar.primaryAnalysis.receipts.map(x=>x.quote),personnel,exact[0].sport,decisions);
   Object.assign(notes.games[g.eventId],personnel,{checkedAt:new Date().toISOString(),decisions,
     reviewedScoreIds,reviewedWinnerIds:exact.map(x=>x.recordId),otherWinnerReviews:rows.filter(x=>eligible(x)&&x.sourceId==='bet_better'&&x.marketDetail==='full_game_moneyline'&&!x.settlement&&x.probability>0&&x.probability<1).map(x=>x.recordId)});
  }catch(e){gaps.push([g.eventId,e.message]);}
 }));
 return {notes,gaps};
}
