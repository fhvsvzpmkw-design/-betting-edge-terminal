import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare-worker/src/index-main-site.js';
const row={slot:'final_morning',date:'2026-12-29',ts:'2026-12-29T09:40:59-07:00',feedGeneratedAt:'2026-12-29T16:39:01.753Z',
 path:'data/history/runs/2026-12-29/final_morning-094059.json',recCount:1,counts:{bet:0,lean:1,wait:0,pass:0}};
const query=q=>worker.fetch(new Request('https://vigwirelabs.com/report'+q),{});
test('only indexed reports, with matching counts, feed and time',async t=>{
 const card={title:'Magic <script>',status:'LEAN',price:'+100',analysis:'Review',contrary:'Starter'};
 const run={...row,recs:[card],coverageSummary:{selections:{blocked:102}}};
 t.mock.method(globalThis,'fetch',async url=>{
  assert.equal(new URL(url).hostname,'raw.githubusercontent.com');
  return Response.json(String(url).endsWith('run-history.json')?{runs:[row]}:run);
 });
 for(const q of ['','?date=2026-12-29&time=09:30','?id=261229f094059']){
  const r=await query(q);assert.equal(r.status,200);
  const html=await r.text();
  assert.match(html,/102 unfinished/);assert.match(html,/Magic &lt;script&gt;/);
  assert.match(html,/vigscope\?id=261229f094059/);
 }
 assert.equal((await query('?date=2026-12-29&time=08:00')).status,404);
 assert.equal((await query('?date=2026-12-29')).status,400);
 assert.equal((await query('?id=')).status,400);
 for(const key of ['ts','slot','feedGeneratedAt','recs']){
  const v=run[key];run[key]=null;assert.equal((await query('')).status,503);run[key]=v;
 }
 card.status='BET';assert.equal((await query('')).status,503);
});
test('terminal reads current History without awaiting Pages builds',async t=>{
 const get=path=>worker.fetch(new Request('https://vigwirelabs.com/'+path+'?t=123'),{});
 const calls=[];
 t.mock.method(globalThis,'fetch',async u=>{
  calls.push(String(u));
  return Response.json({version:calls.length});
 });
 for(const path of ['data/live-odds.json', 'data/game-intelligence/current.json', 'data/v2/research.json', 'data/walters/nfl/current-week-terminal.json', 'data/pizza-plays.json','run-history.json',row.path,row.path.replace('/runs/','/research-fit/')]){
  const response=await get(path);
  assert.equal(response.headers.get('X-VigWire-Origin'),'github-main');
  assert.equal(calls.at(-1),'https://raw.githubusercontent.com/fhvsvzpmkw-design/-betting-edge-terminal/main/'+path);
  assert.equal((await response.json()).version,calls.length);
 }
 assert.equal((await get('data/history/staging/report-bundle.json')).headers.get('X-VigWire-Origin'),'github-pages');
});
test('specialty script and board use current main with distinct MIME types',async t=>{
 t.mock.method(globalThis,'fetch',async()=>new Response('body'));
 for(const [path,mime] of [['assets/special-desks-ui.js','text/javascript'],['data/crypto-specials.json','application/json']]){
  const r=await worker.fetch(new Request('https://vigwirelabs.com/'+path),{});
  assert.equal(r.headers.get('x-vigwire-origin'),'github-main');
  assert.equal(r.headers.get('content-type').split(';')[0],mime);
 }
});
