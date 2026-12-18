import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {intake} from './intake.mjs';
import {sourceObservations} from './source-adapter.mjs';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const feed=read('./fixtures/pinnacle-20261218.json'),capture=read('./fixtures/intelligence-20261218.json');
const board=intake(feed,{now:new Date(feed.generatedAt)}),now=new Date(capture.collectedAt);
test('genuine capture matches slate without granting decision authority',()=>{
 const rows=sourceObservations(board,capture,{now});
 assert.ok(rows.length>0);assert.ok(rows.every(r=>r.decisionAuthority===false));
 console.log(JSON.stringify({observations:rows.length,events:new Set(rows.map(r=>r.eventId)).size,sources:[...new Set(rows.map(r=>r.sourceId))]}));
});
test('future, expired and mismatched evidence rejected',()=>{
 assert.equal(sourceObservations(board,capture,{now:new Date(feed.generatedAt)}).length,0);
 assert.equal(sourceObservations(board,capture,{now:new Date(+now+76*60000)}).length,0);
 assert.equal(sourceObservations(board,{...capture,records:capture.records.map(r=>({...r,home:'Wrong'}))},{now}).length,0);
});
