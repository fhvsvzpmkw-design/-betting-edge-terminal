// V2 standalone Pinnacle intake. No legacy controller dependencies.
const markets={ml:['home','away'],spread:['home','away'],totals:['over','under']};
const dateKey=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
const require=(ok,msg)=>{if(!ok)throw new Error(msg)};
export function american(decimal){
  require(Number.isFinite(decimal)&&decimal>1,'Invalid decimal price');
  return decimal>=2?'+'+Math.round((decimal-1)*100):String(-Math.round(100/(decimal-1)));
}
export function intake(feed,{now=new Date(),maxAgeMinutes=75}={}){
  const at=+now,generated=Date.parse(feed.generatedAt);
  require(feed.source==='OddsPapi v4'&&feed.bookmakers?.length===1&&feed.bookmakers[0]==='Pinnacle','Pinnacle-only feed required');
  require(Number.isFinite(generated)&&generated<=at&&at-generated<=maxAgeMinutes*60000,'Invalid snapshot age');
  require(Array.isArray(feed.events),'Missing events');
  const games=[],seen=new Set();
  for(const event of feed.events){
    const start=Date.parse(event.date);
    if(!Number.isFinite(start)||start<=at||dateKey(new Date(start))!==dateKey(now))continue;
    if(!['NHL','NBA','WNBA','MLB','NFL','NCAAF','CFL'].includes(event.league?.name))continue;
    require(event.id&&event.home&&event.away&&!seen.has(event.id),'Invalid or duplicate event');
    seen.add(event.id);
    const contracts=[],unavailable=[];
    for(const [market,sides] of Object.entries(markets)){
      const rows=(event.bookmakers?.Pinnacle??[]).filter(m=>m.marketKey===market).flatMap(m=>(m.odds??[]).filter(o=>o.mainLine===true).map(o=>({m,o})));
      if(rows.length!==1){unavailable.push({market,reason:'MISSING_OR_AMBIGUOUS_PRIMARY'});continue}
      const {m,o}=rows[0],observed=Date.parse(m.observedAt);
      const prices=sides.map(s=>Number(o[s]));
      const keys=sides.map(s=>o.selectionKeys?.[s]);
      const line=market==='ml'?null:o.hdp;
      if(!Number.isFinite(observed)||observed>generated||generated-observed>30*60000||prices.some(p=>!Number.isFinite(p)||p<=1)||keys.some(k=>typeof k!=='string')||keys[0]===keys[1]||(market!=='ml'&&!Number.isFinite(line))){
        unavailable.push({market,reason:'INVALID_OR_STALE_QUOTE'});continue;
      }
      const overround=prices.reduce((sum,p)=>sum+1/p,0);
      sides.forEach((side,i)=>contracts.push({key:keys[i],market,side,line:market==='spread'&&side==='away'?-line:line,decimal:prices[i],american:american(prices[i]),breakEven:1/prices[i],marketProbability:(1/prices[i])/overround,observedAt:m.observedAt,changedAt:m.changeTimes?.[side]??m.updatedAt??null,status:'PENDING_REVIEW'}));
    }
    games.push({id:event.id,league:event.league.name,home:event.home,away:event.away,start:event.date,contracts,unavailable});
  }
  return {schema:1,source:feed.source,feedGeneratedAt:feed.generatedAt,createdAt:now.toISOString(),games};
}
