const dayOf=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver',year:'numeric',month:'2-digit',day:'2-digit'});
const normal=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function parseGoaliePage(html,p,url,checkedAt){
 const parts=html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,'')
  .replace(/<[^>]+>/g,'\n').replace(/&#x27;|&#39;|&apos;/g,"'").replace(/&nbsp;/g,' ')
  .split(/\n/).map(x=>x.trim()).filter(Boolean);
 const time=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/;
 const games=[];
 for(let i=1;i<parts.length;i++){
   if(!time.test(parts[i]))continue;
   const heading=parts.slice(Math.max(0,i-3),i).join(' ');
   if(!/\s+at\s+/i.test(heading))continue;
   games.push({i,heading});
 }
 const matches=games.filter(({i,heading})=>Date.parse(parts[i])===Date.parse(p.start)&&
   normal(heading).endsWith(normal(p.away+' at '+p.home)));
 if(matches.length!==1||Date.parse(checkedAt)>=Date.parse(p.start))return [];
 const {i}=matches[0],end=games.find(g=>g.i>i)?.i??parts.length;
 const players=[];
 for(let j=i+2;j<end;j++){
   if(!/^(Confirmed|Unconfirmed|Likely|Expected|Probable)$/i.test(parts[j]))continue;
   const name=parts[j-1],status=parts[j];
   if(!/^[\p{L}.'’-]+(?: [\p{L}.'’-]+){1,4}$/u.test(name))return [];
   const posted=parts[j+1];
   const confirmed=/^Confirmed$/i.test(status)&&time.test(posted)&&Date.parse(posted)<=Date.parse(checkedAt);
   players.push({name,status,confirmed});
 }
 if(players.length!==2||players[0].name===players[1].name)return [];
 return players.map(({name,status,confirmed},index)=>{
   const side=index?'home':'away';
   return {kind:side+'Goalie',url,checkedAt,confirmed,finding:p[side]+': '+name+' ('+(confirmed?'confirmed':status.toLowerCase()==='confirmed'?'confirmation time unavailable':status)+')'};
 }).filter(f=>p.missing.includes(f.kind));
}
export function dailyFaceoff({fetcher=fetch,clock=()=>new Date()}={}){
 const pages=new Map();
 return async p=>{
   if(p.league!=='NHL'||!p.missing.some(k=>k.endsWith('Goalie')))return [];
   const url='https://www.dailyfaceoff.com/starting-goalies/'+dayOf.format(new Date(p.start));
   if(!pages.has(url))pages.set(url,(async()=>{
     const r=await fetcher(url,{signal:AbortSignal.timeout(12000)});
     if(!r.ok)throw Error('Daily Faceoff HTTP '+r.status);
     const html=await r.text();
     return {html,checkedAt:clock().toISOString()};
   })());
   const {html,checkedAt}=await pages.get(url);
   return parseGoaliePage(html,p,url,checkedAt);
 };
}
