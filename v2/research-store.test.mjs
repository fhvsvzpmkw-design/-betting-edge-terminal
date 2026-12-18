import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadRecords,saveRecords,refreshResearch} from './research-store.mjs';
const now=new Date('2026-12-18T19:00:00Z');
const board={games:[{id:'a',home:'H',away:'A',start:'2026-12-19T02:00:00Z',league:'NBA',contracts:[]}]};
const fact=kind=>({kind,finding:'Test fixture',url:'https://example.com',checkedAt:now.toISOString(),confirmed:true});
test('cache survives reload and avoids duplicate collection',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'v2-'));try{
 const path=join(dir,'cache.json');assert.deepEqual(loadRecords(path),[]);
 const first=await refreshResearch(board,[],async p=>p.missing.map(fact),{now});
 saveRecords(path,first.records);
 const next=await refreshResearch(board,loadRecords(path),async()=>{throw Error('Unexpected collection')},{now});
 assert.equal(next.errors.length,0);assert.equal(next.plan[0].complete,true);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('collection failure remains incomplete and recoverable',async()=>{
 const first=await refreshResearch(board,[],async()=>{throw Error('offline')},{now});
 assert.equal(first.errors.length,1);assert.equal(first.plan[0].complete,false);
 const next=await refreshResearch(board,first.records,async p=>p.missing.map(fact),{now});
 assert.equal(next.plan[0].complete,true);
});

test('live facts collected after start are accepted at completion',async()=>{
 let current=now;
 const result=await refreshResearch(board,[],async p=>{current=new Date(+now+1000);return p.missing.map(k=>({...fact(k),checkedAt:current.toISOString()}));},{now,clock:()=>current});
 assert.equal(result.plan[0].complete,true);
 assert.equal(result.plan[0].facts.length,3);
});

test('unconfirmed personnel is rechecked while other facts are reused',async()=>{
 const first=await refreshResearch(board,[],async p=>p.missing.map(k=>({...fact(k),confirmed:k!=='personnel'})),{now});
 const second=await refreshResearch(board,first.records,async p=>{assert.deepEqual(p.missing,['personnel']);return [fact('personnel')];},{now});
 assert.equal(second.errors.length,0);assert.equal(second.plan[0].facts.length,3);assert.equal(second.plan[0].facts.find(f=>f.kind==='personnel').confirmed,true);
});
