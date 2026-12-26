import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {codes,nbaLineups} from '../v2/lineups.mjs';
function eastern(at){
 const pieces=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hour12:true,
 year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(at);
 return Object.fromEntries(pieces.map(p=>[p.type,p.value]));
}
async function currentBulletin(){
 // Use only a time already elapsed. Never substitute a different game day.
 const base=Math.floor(Date.now()/900000)*900000;
 for(let i=0;i<3;i++){
  const p=eastern(base-i*900000);
  const url='https://official.nba.com/referee/injury/Injury-Report_'+p.year+'-'+p.month+'-'+p.day+'_'+p.hour+'_'+p.minute+p.dayPeriod+'.pdf';
  const response=await fetch(url,{signal:AbortSignal.timeout(8000),redirect:'error'});
  if(!response.ok)continue;
  const bytes=Buffer.from(await response.arrayBuffer());
  if(bytes.length>5000000||bytes.subarray(0,5).toString()!=='%PDF-')continue;
  const body=execFileSync('pdftotext',['-layout','-','-'],{input:bytes,timeout:8000,encoding:'utf8'});
  if(!body.includes(p.month+'/'+p.day+'/'+p.year.slice(-2))||!body.includes(p.hour+':'+p.minute))continue;
  return {body,url,asOf:new Date().toISOString()};
 }
 throw Error('No current NBA league bulletin');
}
export function injurySection(g,body){
 const p=eastern(Date.parse(g.start));
 const tag=codes[g.away]+'@'+codes[g.home];
 const day=p.month+'/'+p.day+'/'+p.year;
 assert(codes[g.away]&&codes[g.home]&&body.includes(day),'Unverified NBA game date');
 const offsets=[...body.matchAll(/[A-Z]{3}@[A-Z]{3}/g)];
 const matches=offsets.filter(x=>x[0]===tag);
 assert(matches.length===1,'Ambiguous NBA matchup');
 const index=matches[0].index;
 const dates=[...body.slice(0,index).matchAll(/\b\d\d\/\d\d\/\d{4}\b/g)];
 // The league prints one ET time per group of matchups. A new game
 // date resets it. Do not use the PDF publication clock or a player note.
 const current=dates.at(-1);
 assert(current?.[0]===day,'Wrong NBA date');
 const group=body.slice(current.index+day.length,index+tag.length);
 const tips=[...group.matchAll(/\b(\d{2}:\d{2})\s*\(ET\)\s+[A-Z]{3}@[A-Z]{3}\b/g)];
 const row=group.slice(group.lastIndexOf('\n')+1,-tag.length).trim();
 assert(tips.at(-1)?.[1]===p.hour+':'+p.minute&&(!row||/^\d{2}:\d{2}\s*\(ET\)$/.test(row)),'Wrong NBA tip or date');
 const section=body.slice(index,offsets.find(x=>x.index>index)?.index);
 const teams=[g.away,g.home].map(t=>t.replace('Los Angeles Clippers','LA Clippers'));
 const sections=teams.map(t=>section.indexOf(t));
 assert(sections.every(i=>i>=0),'Missing NBA team');
 return teams.map((team,i)=>{
   const start=sections[i],other=sections[1-i];
   const block=section.slice(start+team.length,other>start?other:undefined);
   const rows=[...block.matchAll(/([A-Za-z.'’ -]+,\s*[A-Za-z.'’ -]+?)\s{2,}(Out|Questionable|Doubtful|Probable|Available)\b/gi)];
   const describe=m=>m[1].trim().replace(/\s+/g,' ')+' '+m[2];
   const names=rows.filter(m=>!/^available$/i.test(m[2])).slice(0,3).map(describe);
   if(names.length)return team+' — '+names.join(', ');
   const notSubmitted=/NOT YET SUBMITTED/i.test(block);
   // A named, explicitly Available player is a real status observation.
   // Do not infer availability for anyone absent from the bulletin.
   if(rows.length&&!notSubmitted)return team+' — '+rows.slice(0,3).map(describe).join(', ')+' (listed status only; not full lineup clearance)';
   if(!rows.length&&notSubmitted)return team+' has not submitted an injury report';
   throw Error('No reliable status text for '+team);
 }).join('. ')+'.';
}
export function basketball(){
 const lookup=nbaLineups();
 let bulletin;
 return async (g,rows)=>{
  assert(rows.every(r=>r.sourceField==='predictor.'+r.side+'Team.gameProjection'&&
    /^https:\/\/www\.espn\.com\/nba\/game\/_\/gameId\/\d+$/.test(r.url)&&r.url===rows[0].url),'Unverified ESPN forecast');
  bulletin??=currentBulletin();
  const [{body,url,asOf},lineups]=await Promise.all([bulletin,lookup({...g,league:'NBA',missing:['personnel']})]);
  const officialFact=injurySection(g,body);
  assert(lineups.length===1,'Missing NBA starters');
  const l=lineups[0],fact=l.finding;
  const starters=fact.split(' / ').map(s=>s.split(': ')[1]?.split(', '));
  assert(starters.length===2&&starters.every(s=>s?.length===5),'Incomplete NBA lineup');
  for(const m of officialFact.matchAll(/([\w'’-]+), [^,]+? (Out|Doubtful)\b/gi))
    assert(!starters.flat().some(n=>n.includes(' '+m[1])),'Unavailable player in projected lineup');
  return {origin:'NBA injury report',url,asOf,officialFact,fact:'RotoWire starting lineup — '+fact+'. '+officialFact+' The injury bulletin and starter list do not establish minutes or the final rotation.',
    fallback:{origin:'RotoWire',url:l.url,asOf:l.checkedAt,fact,sourceType:'REPORTING',independentOrigin:'RotoWire',directReporting:false},
    risk:'A change at point guard for '+g.away+' or '+g.home+' could shift ball handling and scoring. The model does not specify its rotation assumptions.',
    recheck:'Recheck injury availability, rotation and starter minutes for '+starters[0][0]+' and '+starters[1][0]+' before tip.'};
 };
}
