const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export async function goalies(p,rows,{fetcher=fetch,clock=()=>new Date()}={}){
 if(p.league!=='NHL'||!p.missing.some(k=>k.endsWith('Goalie')||k==='personnel'))return [];
 const ids=new Set(rows.filter(r=>r.eventId===p.eventId&&r.sourceId==='moneypuck'&&
   r.url==='https://moneypuck.com/moneypuck/predictions/'+r.sourceGameId+'.csv').map(r=>r.sourceGameId));
 const [id]=ids;
 if(ids.size!==1||!/^\d{10}$/.test(id))return [];
 const url='https://api-web.nhle.com/v1/gamecenter/'+id+'/boxscore';
 const response=await fetcher(url,{signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error('NHL HTTP '+response.status);
 const box=await response.json(),checkedAt=clock().toISOString();
 if(String(box.id)!==String(id)||!['FUT','PRE'].includes(box.gameState)||
    Date.parse(box.startTimeUTC)!==Date.parse(p.start)||Date.parse(checkedAt)>=Date.parse(p.start))return [];
 const facts=[],lineups=[],idsSeen=new Set();
 for(const side of ['home','away']){
   const key=side+'Team',kind=side+'Goalie',team=box[key];
   if(!team||normalize(team.name?.default??((team.placeName?.default??'')+' '+(team.commonName?.default??'')))!==normalize(p[side]))return [];
   const roster=box.playerByGameStats?.[key];
   const starters=roster?.goalies?.filter(g=>g.starter===true)??[];
   const skaters=[...(roster?.forwards??[]),...(roster?.defense??[])];
   if(box.gameState==='PRE'&&skaters.length===18&&roster?.goalies?.length===2&&starters.length===1){
     const players=[...skaters,...roster.goalies];
     players.forEach(a=>idsSeen.add(a.playerId));
     if(players.every(a=>a.playerId&&a.name?.default?.trim())&&new Set(players.map(a=>a.playerId)).size===20)
       lineups.push(p[side]+': '+players.map(a=>a.name.default).join(', '));
   }
   const name=starters[0]?.name?.default;
   if(p.missing.includes(kind)&&starters.length===1&&name?.trim())facts.push({kind,url,checkedAt,confirmed:true,finding:p[side]+' starting goalie: '+name});
 }
 if(p.missing.includes('personnel')&&lineups.length===2&&idsSeen.size===40)
   facts.push({kind:'personnel',url,checkedAt,confirmed:true,finding:'NHL pregame rosters — '+lineups.join(' / ')});
 return facts;
}
