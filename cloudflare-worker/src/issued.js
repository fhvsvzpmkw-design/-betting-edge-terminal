// A read-only view of the same public, append-only History used by the terminal.
const slots = {open:'06:00',main:'08:00',final_morning:'09:30',evening:'15:15',late:'18:15'};
const escape = value => String(value ?? '').replace(/[&<>"']/g,c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headers = {'Cache-Control':'no-store','Content-Type':'text/html; charset=utf-8',
  'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"};
function page(title,html,status=200){
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>VigScope · ${escape(title)}</title>
<style>body{background:#08121b;color:#edf5fc;font:17px/1.5 system-ui;max-width:44em;margin:2em auto;padding:0 1em}
b,a{color:#65ecd5}h1{font-size:1.4em}h2{font-size:1.12em;margin:.25em 0}article{border-top:1px solid #386072;padding:1em 0}small{color:#becfdc}p{margin:.5em 0 1em}</style>
<body><b>VIGSCOPE / BETTING EDGE</b><h1>${escape(title)}</h1>${html}</body></html>`,{status,headers});
}
async function read(url){
  const res=await fetch(String(url),{cache:'no-store',headers:{Accept:'application/json','User-Agent':'VigWire-Labs-Worker'},redirect:'manual'});
  if(!res.ok)throw Error('Unavailable history');
  return res.json();
}
export async function issued(url,historyUrl,shortId){
  const q=url.searchParams,id=q.get('id'),date=q.get('date'),time=q.get('time');
  const bySlot=q.has('date')||q.has('time');
  if((bySlot&&(q.has('id')||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Object.values(slots).includes(time)))||
     (q.has('id')&&!/^\d{6}[omfel]\d{6}$/.test(id)))
    return page('Invalid report link','Supply an issued ID or a Vancouver date and report time.',400);
  let stage='index';
  try{
    const {runs}=await read(historyUrl);
    stage='lookup';
    const matches=runs.filter(r=>bySlot?r.date===date&&slots[r.slot]===time:
      q.has('id')?shortId(r)===id:Boolean(shortId(r)));
    if(!matches.length)return page('No issued report for this window','Check again after publication. No earlier picks are substituted.',404);
    if(q.has('id')&&matches.length!==1)throw Error('Ambiguous ID');
    const row=matches.sort((a,b)=>Date.parse(b.ts)-Date.parse(a.ts))[0];
    if(!/^data\/history\/runs\/\d{4}-\d{2}-\d{2}\/[a-z_]+-\d{6}\.json$/.test(row.path)||
      !row.path.startsWith('data/history/runs/'+row.date+'/'+row.slot+'-')||!row.ts.startsWith(row.date+'T'))throw Error('Invalid entry');
    stage='archive';
    const run=await read(new URL(row.path,historyUrl));
    stage='validation';
    if(run.ts!==row.ts||run.slot!==row.slot||!row.feedGeneratedAt||run.feedGeneratedAt!==row.feedGeneratedAt||
       !Array.isArray(run.recs)||run.recs.length!==row.recCount)throw Error('Incomplete publication');
    const groups=['BET','LEAN','WAIT','PASS'].map(status=>run.recs.filter(c=>c.status===status));
    if(groups.flat().length!==row.recCount||groups.some((g,i)=>g.length!==row.counts[['bet','lean','wait','pass'][i]]))
      throw Error('Decision mismatch');
    const s=run.coverageSummary?.selections;
    stage='render';
    const cards=groups.slice(0,3).flat().map(c=>`<article><small>${escape(c.meta)}</small>
<h2><b>${escape(c.status)}</b> · ${escape(c.title)} · ${escape(c.price)}</h2>
${c.status==='BET'?'<strong>Issued stake '+escape(c.stake)+'</strong>':''}
<p>${escape(c.analysis)}</p><details><summary>Risk and opposing evidence</summary>${escape(c.contrary)}</details></article>`).join('');
    return page(row.date+' · '+slots[row.slot]+' Vancouver',
      `<small>Issued ${escape(row.ts)} · Archived prices at issue</small>
<p>${groups[0].length} BET · ${groups[1].length} LEAN · ${groups[2].length} WAIT · ${groups[3].length} PASS
${Number.isInteger(s?.blocked)?' · '+s.blocked+' unfinished':''}${s?.unavailable?' · '+escape(s.unavailable)+' unavailable':''}</p>
<p><a href="/vigscope?id=${shortId(row)}">Open full terminal and meters</a></p>${cards||'No BET, LEAN or WAIT issued.'}`);
  }catch{
    return page('Report unavailable','The issued record could not be verified ('+stage+'). Reload to retry.',503);
  }
}
