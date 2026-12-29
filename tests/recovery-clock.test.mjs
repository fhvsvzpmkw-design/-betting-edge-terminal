import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker from '../cloudflare-worker/src/index-main-site.js';
import {verify} from '../tools/verify-recovery-clock.mjs';
const [morning,other,,firstFinal,secondFinal]=JSON.parse(fs.readFileSync('cloudflare-worker/wrangler.jsonc')).triggers.crons;
test('only post-report wakes reach the guarded workflow, including next UTC day',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async (url,req)=>{calls.push({url,body:JSON.parse(req.body)});return {ok:true}});
  const env={GITHUB_ACTIONS_TOKEN:'test-only'};
  const clock=t.mock.method(Date,'now');
  for(const [hour,minutes,slot,cron] of [[13,[12,37],1,morning],[15,[12,37],2,morning],[16,[42],3,firstFinal],[17,[7],3,secondFinal],[22,[27,52],4,other],[1,[27,52],5,other]]){
    for(const minute of minutes){
      const scheduledTime=Date.UTC(2026,11,hour===1?15:14,hour,minute);
      clock.mock.mockImplementation(()=>scheduledTime+1000);
      const event={scheduledTime,cron};
      const before=calls.length;
      await worker.scheduled({...event,cron:'* * * * *'},env);
      await worker.scheduled({...event,scheduledTime:scheduledTime-60000},env);
      assert.equal(calls.length,before);
      assert.equal((await worker.scheduled(event,{GITHUB_PRIVATE_TOKEN:'ledger-only'})).dispatched,false);
      await worker.scheduled(event,env);
      assert.equal(calls.length,before+1);
      const {url,body}=calls.at(-1);
      assert.match(url,/odds-refresh.yml\/dispatches$/);
      assert.equal(body.ref,'main');
      assert.equal(body.inputs.trigger_mode,'missing_slot_check');
      const at=body.inputs.scheduled_at;
      const lane=verify(at,new Date(Date.now()));
      assert.equal(lane.operatingDate,'2026-12-14');
      assert.equal(lane.canonicalSlot,slot);
      for(const offset of [-1,16*60000,24*3600000])assert.throws(()=>verify(at,new Date(scheduledTime+offset)));
      clock.mock.mockImplementation(()=>scheduledTime+11*60000);
      await worker.scheduled(event,env);
      assert.equal(calls.length,before+1);
    }
  }
  assert.throws(()=>verify('bad'));
});
test('closeout can only dispatch the read-only workflow',async t=>{
  const scheduledTime=Date.parse('2026-12-15T02:58:00Z');
  t.mock.method(Date,'now',()=>scheduledTime);
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,req)=>{calls.push({url,body:JSON.parse(req.body)});return {ok:true}});
  await worker.scheduled({scheduledTime,cron:'58 2 * * *'},{GITHUB_ACTIONS_TOKEN:'test-only'});
  assert.equal(calls.length,1);
  assert.match(calls[0].url,/vigscope-closeout.yml\/dispatches$/);
  assert.deepEqual(Object.keys(calls[0].body.inputs),['scheduled_at']);
});
