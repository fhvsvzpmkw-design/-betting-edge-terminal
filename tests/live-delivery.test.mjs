import {test} from 'node:test';
import assert from 'node:assert/strict';
import {delivery} from '../tools/verify-live-delivery.mjs';
const row={date:'2026-12-30',slot:'main',path:'data/history/runs/2026-12-30/main-080400.json',ts:'2026-12-30T08:04:00-07:00',
 feedGeneratedAt:'2026-12-30T15:02:00Z',feedBlobSha:'abcd',recCount:1,counts:{bet:1,lean:0,wait:0,pass:0}};
const source=Buffer.from(JSON.stringify({...row,oddsSnapshot:{feedBlobSha:'abcd'},coverageSummary:{selections:{blocked:2}},
 recs:[{title:'A & B',meta:'home',price:'+101',stake:'$1',status:'BET'}]}));
const pizza=Buffer.from(JSON.stringify({source:{reportPath:row.path}}));
const html='<small>Issued '+row.ts+' ·</small><p>1 BET · 0 LEAN · 0 WAIT · 0 PASS · 2 unfinished</p><article><small>home</small><h2><b>BET</b> · A &amp; B · +101</h2><strong>Issued stake $1</strong></article>';
const check=(page=html,archive=source,desk=pizza)=>delivery({row,source,pizza,
 request:async url=>new Response(url.includes('report?')?page:url.includes('pizza-plays')?desk:archive)});
test('current report and desk require matched public content',async()=>{
 assert.match(await check(),/08:00 Vancouver/);
 for(const field of [row.ts,'1 BET','2 unfinished','+101','home','$1','A &amp; B'])await assert.rejects(check(html.replace(field,'old')));
 await assert.rejects(check(html,source,'{}'),/Pizza Plays/);
 await assert.rejects(check(html,'{}'),/bytes differ/);
});
