// Verify what a reader receives, independently of scheduler notifications.
import assert from 'node:assert/strict';
import {readFileSync,appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const slots={open:'06:00',main:'08:00',final_morning:'09:30',evening:'15:15',late:'18:15'};
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function verifyPage(row,report,html){
 assert.equal(row.ts,report.ts,'Wrong report time');
 assert.equal(row.slot,report.slot,'Wrong slot');
 assert.equal(row.feedGeneratedAt,report.feedGeneratedAt,'Wrong observation time');
 assert.ok(row.feedBlobSha&&row.feedBlobSha===report.oddsSnapshot?.feedBlobSha,'Wrong snapshot');
 assert.equal(row.recCount,report.recs.length,'Card count changed');
 assert.ok(html.includes('Issued '+row.ts+' ·'),'Public page is stale');
 const totals=['BET','LEAN','WAIT','PASS'].map(status=>{
   const n=report.recs.filter(r=>r.status===status).length;
   assert.equal(n,row.counts[status.toLowerCase()],'Wrong '+status+' count');
   return n+' '+status;
 });
 assert.ok(html.includes('<p>'+totals.join(' · ')),'Public counts changed');
 const expected=report.recs.filter(c=>c.status!=='PASS');
 const cards=html.match(/<article>[\s\S]*?<\/article>/g)??[];
 assert.equal(cards.length,expected.length,'Missing or unexpected public cards');
 for(const c of expected){
   const heading='<h2><b>'+c.status+'</b> · '+escape(c.title)+' · '+escape(c.price)+'</h2>';
   const i=cards.findIndex(card=>card.includes(heading)&&card.includes('<small>'+escape(c.meta)+'</small>')&&
      (c.status!=='BET'||card.includes('Issued stake '+escape(c.stake)+'</strong>')));
   assert.ok(i>=0,'Card identity, price or stake mismatch');
   cards.splice(i,1);
 }
 const pending=report.coverageSummary?.selections?.blocked;
 if(Number.isInteger(pending))assert.ok(html.includes(' · '+pending+' unfinished'),'Unfinished count missing');
 return totals.join(' / ')+' / '+(pending??'unknown')+' unfinished';
}
export async function delivery({row,source,pizza,request=fetch}){
 assert.ok(slots[row.slot]&&/^\d{4}-\d{2}-\d{2}$/.test(row.date));
 assert.match(row.path,/^data\/history\/runs\/\d{4}-\d{2}-\d{2}\/[a-z_]+-\d{6}\.json$/);
 const url='https://vigwirelabs.com/report?date='+row.date+'&time='+slots[row.slot];
 const read=async path=>{
   const r=await request(path,{cache:'no-store',signal:AbortSignal.timeout(18000)});
   assert.ok(r.ok,'Public read failed '+r.status);
   return r;
 };
 const [page,archive,special]=await Promise.all([read(url),read('https://vigwirelabs.com/'+row.path),read('https://vigwirelabs.com/data/pizza-plays.json')]);
 const bytes=Buffer.from(await archive.arrayBuffer());
 assert.ok(bytes.equals(source),'Published report bytes differ from main');
 const summary=verifyPage(row,JSON.parse(bytes),await page.text());
 assert.equal(JSON.parse(pizza).source?.reportPath,row.path,'Local specialty report mismatch');
 assert.ok(Buffer.from(await special.arrayBuffer()).equals(pizza),'Public Pizza Plays differs from main');
 return row.date+' '+slots[row.slot]+' Vancouver · '+summary+' · '+url;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const read=p=>JSON.parse(readFileSync(p));
 const row=read('run-history.json').runs.sort((a,b)=>Date.parse(b.ts)-Date.parse(a.ts))[0];
 const pizza=readFileSync('data/pizza-plays.json');
 for(let attempt=0;attempt<9;attempt++){
  try{
   const result=await delivery({row,source:readFileSync(row.path),pizza});
   console.log(result);
   if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,result+'\n');
   break;
  }catch(error){
   if(attempt===8)throw error;
   console.log('Rechecking publication',attempt+1,error.message);
   await new Promise(resolve=>setTimeout(resolve,15000));
  }
 }
}
