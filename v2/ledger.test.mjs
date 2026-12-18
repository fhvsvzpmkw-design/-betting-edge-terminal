import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {run} from './run.mjs';
import {freezeResearch,gradeResearch} from './ledger.mjs';
import feed from './fixtures/pinnacle-20261218.json' with {type:'json'};
test('the actual saved Pinnacle board freezes once without issuing decisions',()=>{
 const dir=mkdtempSync(join(tmpdir(),'rehearse-'));
 try{
   const report=run({feed,now:new Date(feed.generatedAt)}),path=join(dir,'ledger.json');
   assert.equal(freezeResearch(report,path),120);
   assert.equal(JSON.parse(readFileSync(path)).rows.length,120);
   assert.throws(()=>freezeResearch(report,path),/EEXIST/);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
const event={eventId:'e',league:'NHL',home:'A',away:'B',start:'2026-12-19T00:00:00Z'};
const final={...event,status:'FINAL',homeScore:4,awayScore:2,checkedAt:'2026-12-19T03:00:00Z',url:'https://example.com'};
const ledger={schema:1,purpose:'RESEARCH_ONLY',issuedAt:'2026-12-18T21:00:00Z',
 rows:[['ml','home',null],['ml','away',null],['spread','home',-2.5],['totals','over',6]].map(([market,side,line])=>({
   ...event,selectionKey:market+side,market,side,line,benchmark:{probability:.6,pushProbability:0}
 }))};
test('full-game grading counts each pair once and preserves refunds',()=>{
 const grades=gradeResearch(ledger,[final]);
 assert.deepEqual(grades.map(g=>g.outcome),['win','loss','push']);
 assert.ok(Math.abs(grades[0].halfBrier-.16)<1e-9);
 for(const patch of [{home:'wrong'},{status:'LIVE'},{homeScore:null},{checkedAt:ledger.issuedAt}])
   assert.deepEqual(gradeResearch(ledger,[{...final,...patch}]),[]);
 assert.throws(()=>gradeResearch(ledger,[final,final]),/Duplicate/);
});
