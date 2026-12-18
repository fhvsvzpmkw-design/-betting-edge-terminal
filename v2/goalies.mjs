const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
export async function goalies(p,rows,{fetcher=fetch,clock=()=>new Date()}={}){
 if(p.league!=='NHL'||!p.missing.some(k=>k.endsWith('Goalie')))return [];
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
 const facts=[];
 for(const side of ['home','away']){
   const key=side+'Team',kind=side+'Goalie',team=box[key];
   if(!team||normalize(team.name?.default??((team.placeName?.default??'')+' '+(team.commonName?.default??'')))!==normalize(p[side]))return [];
   const starters=box.playerByGameStats?.[key]?.goalies?.filter(g=>g.starter===true)??[];
   const name=starters[0]?.name?.default;
   if(p.missing.includes(kind)&&starters.length===1&&name?.trim())facts.push({kind,url,checkedAt,confirmed:true,finding:p[side]+' starting goalie: '+name});
 }
 return facts;
}
