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
  for(const [time,slot] of [['15:07',2],['22:21',4],['01:21',5],['13:07',undefined],['16:37',undefined],['15:03',undefined],['16:01',undefined]])
    assert.equal(due(new Date('2026-12-14T'+time+':00Z'))?.canonicalSlot,slot);
});
test('never repeat an owned attempt or override manual data',()=>{
  const {request}=plan();
  assert.equal(request.canonicalSlot,2);
  assert.match(plan({previous:request}),/owns/);
  assert.match(plan({feed:{generatedAt:now.toISOString(),scheduleMeta:{triggerSource:'manual'}}}),/manual/);
  assert.match(plan({history:{runs:[{date:'2026-12-14',slot:'main'}]}}),/issued/);
  assert.throws(()=>plan({feed:{}}));
});
test('opening schedules acquire once at the Vancouver pulse, including UTC rollover',()=>{
  for(const [time,cron,slot] of [['14:50','50 14 * * *',2],['22:05','5 22,1 * * *',4],['01:05','5 22,1 * * *',5]]){
    const at=new Date('2026-12-'+(slot===5?'15':'14')+'T'+time+':00Z');
    assert.equal(due(new Date(+at-1),cron),undefined);
    assert.equal(due(at),undefined);
    const {request,resolved}=plan({now:at,cron});
    assert.equal(request.operatingDate,'2026-12-14');
    assert.equal(request.scheduledAt,at.toISOString());
    assert.equal(request.canonicalSlot,slot);
    assert.equal(resolved.requestTriggerSource,'report-task-recovery');
    for(const offset of [0,17,42]){
      const later=new Date(+at+offset*60000);
      assert.match(plan({now:later,cron:offset?'':cron,previous:request}),/owns/);
    }
    assert.equal(due(new Date(+at+66*60000),cron),undefined);
    assert.match(plan({now:at,cron,previous:{mode:'manual',requestedAt:at.toISOString()}}),/manual/);
  }
});
test('existing slot receipt blocks spending',()=>{
  fs.mkdirSync(root+'/data/odds-pull-receipts',{recursive:true});
  fs.writeFileSync(root+'/data/odds-pull-receipts/2026-12-14.json',JSON.stringify({schema:1,operatingDate:'2026-12-14',slots:{2:{}}}));
  assert.match(plan(),/receipted/);
  fs.rmSync(root,{recursive:true});
});