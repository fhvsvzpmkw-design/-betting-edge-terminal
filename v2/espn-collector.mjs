const paths={NBA:'basketball/nba',NHL:'hockey/nhl',NFL:'football/nfl',MLB:'baseball/mlb',WNBA:'basketball/wnba',NCAAF:'football/college-football'};
const norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function espnCollector({fetcher=fetch,clock=()=>new Date()}={}){
 const cache=new Map();
 async function json(url){if(!cache.has(url))cache.set(url,(async()=>{const r=await fetcher(url,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('ESPN HTTP '+r.status);return r.json();})());try{return await cache.get(url);}catch(e){cache.delete(url);throw e;}}
 return async function collect(p){
 const sport=paths[p.league];if(!sport)return [];
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(p.start)).replace(/-/g,'');
 const base='https://site.api.espn.com/apis/site/v2/sports/'+sport;
 const scoreboard=await json(base+'/scoreboard?dates='+day);
 const event=scoreboard.events?.find(e=>{const c=e.competitions?.[0];return c?.status?.type?.state==='pre'&&Math.abs(Date.parse(e.date)-Date.parse(p.start))<=15*60000&&['home','away'].every(side=>norm(c.competitors?.find(t=>t.homeAway===side)?.team?.displayName)===norm(p[side]));});
 if(!event)return [];
 const c=event.competitions[0],url=base+'/summary?event='+encodeURIComponent(event.id),s=await json(url),checkedAt=clock().toISOString(),facts=[];
 const add=(kind,finding,confirmed=false)=>{if(p.missing.includes(kind)&&finding)facts.push({kind,finding,url,checkedAt,confirmed});};
 const teams=c.competitors.map(t=>({name:t.team.displayName,records:t.records?.map(r=>r.summary).filter(Boolean)??[]}));
 if(teams.every(t=>t.records.length))add('matchup',teams.map(t=>t.name+': '+t.records.join(', ')).join('; '));
 const last=s.lastFiveGames;
 if(Array.isArray(last)&&last.length===2&&last.every(t=>Array.isArray(t.events)&&t.events.length))add('form',JSON.stringify(last.map(t=>({team:t.team?.displayName,results:t.events.map(e=>({result:e.gameResult,score:e.score,opponent:e.opponent?.displayName}))}))));
 const starters=['home','away'].map(side=>{
   const team=s.boxscore?.players?.find(t=>norm(t.team?.displayName)===norm(p[side]));
   const names=team?.statistics?.[0]?.athletes?.filter(a=>a.starter===true).map(a=>a.athlete?.displayName).filter(Boolean)??[];
   return [...new Set(names)];
 });
 if(['NBA','WNBA'].includes(p.league)&&starters.every(a=>a.length===5)&&s.header?.competitions?.[0]?.status?.type?.state==='pre')
   add('personnel',p.home+' starters: '+starters[0].join(', ')+'; '+p.away+' starters: '+starters[1].join(', '),true);
 else if(Array.isArray(s.injuries)&&s.injuries.length===2&&s.injuries.every(t=>Array.isArray(t.injuries)))add('personnel',JSON.stringify(s.injuries.map(t=>({team:t.team?.displayName,injuries:t.injuries.map(i=>({name:i.athlete?.displayName,status:i.status}))}))));
 // Injury lists do not establish confirmed lineups or starting goalies.
 return facts;
 };
}
