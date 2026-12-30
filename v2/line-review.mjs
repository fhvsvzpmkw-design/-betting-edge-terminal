// Only comparisons with actual final scores. Never pass these rows to decide().
import {american} from './intake.mjs';
const fmt=n=>(n>0?'+':'')+n;

export function lineReview(game,plan,at){
 if(!['NHL','NBA'].includes(game.league)||plan?.eventId!==game.id||
    plan.start!==game.start||plan.home!==game.home||plan.away!==game.away||
    !(Date.parse(at)<Date.parse(game.start)))return [];
 const groups=[];
 for(const market of ['spread','totals']){
  const spread=market==='spread';
  const pair=game.contracts.filter(c=>c.market===market);
  if(pair.length!==2)continue;
  const rows=[];
  for(const side of spread?['away','home']:['over','under']){
   const c=pair.find(x=>x.side===side);
   if(!c||!Number.isFinite(c.line)||!Number.isInteger(c.line*2)||(!spread&&c.line<=0)||
      !Number.isFinite(c.decimal)||c.decimal<=1||american(c.decimal)!==c.american||
      !(Date.parse(c.observedAt)<=Date.parse(at)&&Date.parse(at)-Date.parse(c.observedAt)<=75*60000))break;
   const canonical=spread&&side==='away'?-c.line:c.line;
   if(c.key!==[game.id,market,side,'',canonical].join('|'))break;
   const matches=plan.benchmarks.filter(b=>b.selectionKey===c.key&&b.model==='venue-results-v1'&&
    b.market===market&&b.side===side&&b.line===c.line&&b.decisionAuthority===false);
   if(matches.length!==1)break;
   const b=matches[0],n=b.sampleSize;
   if(!Number.isInteger(n)||n<6||n>20||!Number.isFinite(b.historicalMean)||
      !Array.isArray(b.sources)||b.sources.length!==2||b.sources.some(s=>typeof s?.url!=='string'||!s.url.startsWith('https://site.api.espn.com/')||
       !(Date.parse(s.checkedAt)<=Date.parse(at)&&Date.parse(at)-Date.parse(s.checkedAt)<=75*60000)))break;
   const wins=Math.round(b.probability*n),pushes=Math.round(b.pushProbability*n),losses=n-wins-pushes;
   if(![wins,losses,pushes].every(x=>Number.isInteger(x)&&x>=0)||
      wins/n!==b.probability||pushes/n!==b.pushProbability||(!Number.isInteger(c.line)&&pushes))break;
   const label=spread?game[side]+' '+fmt(c.line):(side==='over'?'Over ':'Under ')+c.line;
   rows.push({selectionKey:c.key,side,line:c.line,price:c.american,observedAt:c.observedAt,
    label,wins,losses,pushes,sampleSize:n,breakEvenExcludingPushes:1/c.decimal,
    sources:b.sources,decisionAuthority:false});
  }
  if(rows.length!==2)continue;
  const [a,b]=rows;
  if(a.line!==(spread?-b.line:b.line)||a.wins!==b.losses||a.losses!==b.wins||
     a.pushes!==b.pushes||JSON.stringify(a.sources)!==JSON.stringify(b.sources))continue;
  const label=spread?(game.league==='NHL'?'Puck line':'Spread'):'Total';
  const text=label+' · '+rows.map(x=>x.label+' ('+x.price+') '+x.wins+'–'+x.losses+'–'+x.pushes).join(' / ');
  groups.push({market,text,rows,decisionAuthority:false});
 }
 return groups;
}

// Read permitted original captures only. No fetching, synthesis or fair-value authority.
export function exactLine(game,c,rows,at){
 if(!['NBA','NHL'].includes(game.league)||!['spread','totals'].includes(c.market)||
   !Number.isFinite(c.line)||!Number.isInteger(2*c.line)||!(Date.parse(at)<Date.parse(game.start)))return;
 const total=c.market==='totals',integer=Number.isInteger(c.line);
 if(!(total?['over','under']:['away','home']).includes(c.side)||(total&&c.line<=0))return;
 const homeLine=c.side==='away'?-c.line:c.line;
 if(c.key!==[game.id,c.market,c.side,'',homeLine].join('|')||!Number.isFinite(c.decimal)||c.decimal<=1)return;
 const detail='full_game_primary_'+(total?'total':game.league==='NBA'?'spread':'puck_line');
 const found=rows.filter(r=>r?.eventId===game.id&&r.kind==='OUTCOME_PROBABILITY'&&
   r.period==='FULL_GAME'&&r.marketDetail===detail&&r.side===c.side&&r.line===c.line);
 if(found.length!==1)return;
 const [r]=found,ts=Date.parse(r.observedAt),priceAt=Date.parse(c.observedAt);
 if(r.sourceId!=='dimers'||r.modelFamily!=='CIPHER'||r.marketDependence!=='MARKET_INFLUENCE_DISCLOSED'||
    r.state!=='PRE_GAME'||r.sport!==game.league||r.home!==game.home||r.away!==game.away||
    Date.parse(r.startTime)!==Date.parse(game.start)||typeof r.url!=='string'||!r.url.startsWith('https://www.dimers.com/'+r.sport.toLowerCase()+'/')||
    ![r.recordId,r.evidenceRef,r.sourceField,r.excerpt].every(v=>typeof v==='string'&&v.trim())||!Number.isFinite(r.probability)||!(r.probability>0&&r.probability<1)||
    !(priceAt<=ts&&ts<=Date.parse(at)&&Date.parse(at)-priceAt<=75*60000)||
    (r.forecastAt!=null&&!(Date.parse(r.forecastAt)<=ts))||
    r.settlement?.includesOvertime!==true||r.settlement.pushRule!==(integer?'REFUND':'NO_PUSH')||
    r.probabilityBasis!==(integer?'CONDITIONAL_ON_NO_PUSH':'UNCONDITIONAL')||
    (integer?r.pushProbability!=null&&!(Number.isFinite(r.pushProbability)&&r.pushProbability>=0&&r.pushProbability<1):r.pushProbability!==0))return;
 return r;
}
