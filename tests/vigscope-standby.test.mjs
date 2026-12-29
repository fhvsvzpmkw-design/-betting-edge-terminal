import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {verify} from '../tools/verify-recovery-clock.mjs';

const yaml=fs.readFileSync('.github/workflows/vigscope-standby.yml','utf8');
const [plan,wake]=yaml.split('        run: |\n').slice(1,3).map(block=>
  block.split('\n      - name:')[0].replace(/^          /gm,''));
const schedules=Array.from(yaml.matchAll(/cron: '([^']+)'/g),m=>m[1]);
function run(script,epoch,env){
  // Reproduce runner UTC date on both sides of midnight without a network call.
  const day=new Date(epoch*1000).toISOString().slice(0,10);
  const dir=fs.mkdtempSync(os.tmpdir()+'/standby-');
  try {
  if(env.START)fs.writeFileSync(dir+'/standby-targets',env.START+'\n');
  return spawnSync('bash',['-c',script.replaceAll('>> "$GITHUB_OUTPUT"','').replaceAll('today ',day+' ')
    .replaceAll('$(date -u +%s)',String(epoch)).replaceAll('$(date +%s)',String(epoch))],
    {env:{RUNNER_TEMP:dir,PATH:process.env.PATH,GITHUB_REPOSITORY:'example/fixture',...env},encoding:'utf8'});
  } finally { fs.rmSync(dir,{recursive:true,force:true}); }
}
test('standby clock binds the intended report before or after midnight and rejects expired starts',()=>{
  for(const [i,time] of ['13:00','16:30','15:00','22:15','01:15'].entries()){
    const at='2026-12-16T'+time+'Z',start=Date.parse(at)/1000;
    for(const delta of [-118,-55,0,15,47,48]){
      for(const event of ['schedule','push']){
        const result=run(plan,start+delta*60,{GITHUB_EVENT_NAME:event,SCHEDULE:schedules[i],MESSAGE:'Arm standby '+at});
        if(delta>47){
          const next=['15:00','22:15','16:30','01:15','13:00'][i];
          const candidate=Date.parse((i===3?'2026-12-17':'2026-12-16')+'T'+next+'Z')/1000;
          if(event==='push'||candidate-start-delta*60>18600)assert.doesNotMatch(result.stdout,/start=/);
          else assert.ok(result.stdout.includes('start='+candidate));
          assert.doesNotMatch(result.stdout,new RegExp('start='+start));
          continue;
        }
        assert.equal(result.status,0,result.stderr);
        assert.ok(result.stdout.includes('start='+start));
        assert.equal(result.stdout.includes('audit=true'),i===4 || (event==='schedule'&&i===3&&delta>=-130));
      }
    }
    const plain=run(plan,start,{GITHUB_EVENT_NAME:'push',MESSAGE:'Routine maintenance'});
    assert.doesNotMatch(plain.stdout,/start=/);
    const mock='sleep(){ :; }\ngh(){ echo "$@"; }\n';
    const output=run(mock+wake,start,{START:String(start)});
    assert.equal(output.status,0,output.stderr);
    const calls=output.stdout.trim().split('\n').filter(line=>line.startsWith('api '));
    assert.equal(calls.length,3);
    for(const [n,offset] of [5,12,37].entries()){
      const stamp=new Date((start+offset*60)*1000).toISOString();
      assert.ok(calls[n].includes('inputs[scheduled_at]='+stamp));
      assert.ok(calls[n].includes('inputs[trigger_mode]=missing_slot_check'));
      assert.equal(verify(stamp,new Date(stamp)).canonicalSlot,[1,3,2,4,5][i]);
    }
  }
});

test('a failed dispatch cannot cancel later checks or silently pass',()=>{
  const start=Date.parse('2026-12-16T01:15Z')/1000;
  for(const failed of ['1','2','3','all']){
    const mock='n=0\nsleep(){ :; }\ngh(){ n=$((n+1)); echo "attempt $n"; [[ "$FAILED" != "$n" && "$FAILED" != all ]]; }\n';
    const output=run(mock+wake,start,{START:String(start),FAILED:failed});
    assert.equal(output.status,1);
    assert.match(output.stdout,/attempt 1[\s\S]*attempt 2[\s\S]*attempt 3/);
    assert.ok(output.stdout.includes('Failed dispatches: '+(failed==='all'?3:1)));
  }
});

test('late start skips the overlapping first dispatch',()=>{
  const start=Date.parse('2026-12-21T15:00Z')/1000;
  const mock='sleep(){ :; }\ngh(){ echo "$@"; }\n';
  const out=run(mock+wake,start+13*60,{START:String(start)});
  assert.equal(out.status,0,out.stderr);
  assert.doesNotMatch(out.stdout,/15:05:00/);
  assert.match(out.stdout,/15:12:00/);
  assert.match(out.stdout,/15:37:00/);
});

test('a cron arriving at 20:28 UTC can still protect 15:15 Vancouver',()=>{
 const out=run(plan,Date.parse('2026-12-21T20:28:40Z')/1000,{GITHUB_EVENT_NAME:'schedule',SCHEDULE:'53 11 * * *'});
 assert.ok(out.stdout.includes('start='+Date.parse('2026-12-21T22:15Z')/1000));
});

test('early morning protection tolerates eight hours of queue delay and never collects at wake time',()=>{
 assert.ok(schedules.includes('47 4,6 * * *'));
 for(const hour of [4,6]){
  const early=Date.UTC(2026,11,30,hour,47)/1000;
  const env={GITHUB_EVENT_NAME:'schedule',SCHEDULE:'47 4,6 * * *'};
  assert.doesNotMatch(run(plan,early,env).stdout,/start=/);
  const delayed=run(plan,early+8*3600,env);
  assert.ok(delayed.stdout.includes('start='+Date.UTC(2026,11,30,hour+9)/1000));
 }
});
