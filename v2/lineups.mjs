const url='https://www.rotowire.com/basketball/nba-lineups.php';
export const codes={
 'Atlanta Hawks':'ATL','Boston Celtics':'BOS','Brooklyn Nets':'BKN','Charlotte Hornets':'CHA',
 'Chicago Bulls':'CHI','Cleveland Cavaliers':'CLE','Dallas Mavericks':'DAL','Denver Nuggets':'DEN',
 'Detroit Pistons':'DET','Golden State Warriors':'GSW','Houston Rockets':'HOU','Indiana Pacers':'IND',
 'Los Angeles Clippers':'LAC','LA Clippers':'LAC','Los Angeles Lakers':'LAL','Memphis Grizzlies':'MEM',
 'Miami Heat':'MIA','Milwaukee Bucks':'MIL','Minnesota Timberwolves':'MIN','New Orleans Pelicans':'NOP',
 'New York Knicks':'NYK','Oklahoma City Thunder':'OKC','Orlando Magic':'ORL','Philadelphia 76ers':'PHI',
 'Phoenix Suns':'PHX','Portland Trail Blazers':'POR','Sacramento Kings':'SAC','San Antonio Spurs':'SAS',
 'Toronto Raptors':'TOR','Utah Jazz':'UTA','Washington Wizards':'WAS'
};
const format=(date,options)=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',...options}).format(date).replace(/\s+/g,' ');
export function parseLineups(html,p,checkedAt){
 const start=new Date(p.start);
 if(!codes[p.home]||!codes[p.away]||!(Date.parse(checkedAt)<+start))return [];
 const text=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
   .replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&#39;|&#x27;|&apos;/g,"'").replace(/\s+/g,' ');
 const date=format(start,{month:'long',day:'numeric',year:'numeric'});
 if(!text.includes('Starting lineups for '+date))return [];
 const time=format(start,{hour:'numeric',minute:'2-digit'})+' ET';
 const chunks=text.split(/(?=\b\d{1,2}:\d\d [AP]M ET\b)/);
 const matches=chunks.filter(c=>c.startsWith(time+' ')&&c.includes(' '+codes[p.away]+' '+codes[p.home]+' '));
 if(matches.length!==1)return [];
 const parts=matches[0].split(/\b(Expected|Confirmed) Lineup\b/);
 if(parts.length!==5)return [];
 const lineups=[];
 for(const i of [1,3]){
   const block=parts[i+1].split(/Projected Minutes|On\/Off Court Stats|MAY NOT PLAY|LINE |SPREAD |O\/U /)[0];
   const players=block.split(/\b(?:PG|SG|SF|PF|C)\s+/).slice(1).map(s=>s.trim());
   if(players.length!==5||new Set(players).size!==5||players.some(n=>!/^\p{L}[\p{L}.'’ -]{2,45}$/u.test(n)))return [];
   lineups.push((i===1?p.away:p.home)+' ('+parts[i]+'): '+players.join(', '));
 }
 return [{kind:'personnel',url,checkedAt,confirmed:parts[1]==='Confirmed'&&parts[3]==='Confirmed',finding:lineups.join(' / ')}];
}
export function nbaLineups({fetcher=fetch,clock=()=>new Date()}={}){
 let page;
 return async p=>{
   if(p.league!=='NBA'||!p.missing.includes('personnel'))return [];
   page??=(async()=>{
     const response=await fetcher(url,{signal:AbortSignal.timeout(12000)});
     if(!response.ok)throw Error('NBA lineup HTTP '+response.status);
     const html=await response.text();
     return {html,checkedAt:clock().toISOString()};
   })();
   const {html,checkedAt}=await page;
   return parseLineups(html,p,checkedAt);
 };
}
