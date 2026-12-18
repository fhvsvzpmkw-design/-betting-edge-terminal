import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {due,reserve} from '../tools/slot-watchdog.mjs';
const now=new Date('2026-12-14T15:07:00Z');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'slot-'));
fs.mkdirSync(root+'/data');
fs.copyFileSync('data/main-schedule.json',root+'/data/main-schedule.json');
const plan=extra=>reserve({root,now,history:{runs:[]},previous:{},feed:{generatedAt:'2026-12-13T15:00:00Z'},...extra});
test('only current active slots including late across UTC midnight',()=>{
  for(const [time,slot] of [['15:07',2],['22:21',4],['01:21',5],['13:07',1],['16:37',3],['17:02',3],['15:03',undefined],['16:01',undefined]])
    assert.equal(due(new Date('2026-12-14T'+time+':00Z'))?.canonicalSlot,slot);
});
test('no scheduled reservation at any active pulse or report time',()=>{
  for(const [time,slot] of [['12:50',1],['14:50',2],['16:20',3],['22:05',4],['01:05',5]]){
    const pulse=Date.parse('2026-12-'+(slot===5?'15':'14')+'T'+time+':00Z');
    for(const offset of [0,10,14])assert.equal(due(new Date(pulse+offset*60000)),undefined);
    for(const offset of [17,42]){
      const at=new Date(pulse+offset*60000);
      const {request}=plan({now:at});
      assert.equal(request.canonicalSlot,slot);
      assert.equal(request.operatingDate,'2026-12-14');
      assert.match(plan({now:at,previous:request}),/owns/);
    }
  }
});
test('never repeat an owned attempt or override manual data',()=>{
  const {request}=plan();
  assert.equal(request.canonicalSlot,2);
  assert.match(plan({previous:request}),/owns/);
  assert.match(plan({feed:{generatedAt:now.toISOString(),scheduleMeta:{triggerSource:'manual'}}}),/manual/);
  assert.match(plan({history:{runs:[{date:'2026-12-14',slot:'main'}]}}),/issued/);
  assert.throws(()=>plan({feed:{}}));
});
test('existing slot receipt blocks spending',()=>{
  fs.mkdirSync(root+'/data/odds-pull-receipts',{recursive:true});
  fs.writeFileSync(root+'/data/odds-pull-receipts/2026-12-14.json',JSON.stringify({schema:1,operatingDate:'2026-12-14',slots:{2:{}}}));
  assert.match(plan(),/receipted/);
  fs.rmSync(root,{recursive:true});
});