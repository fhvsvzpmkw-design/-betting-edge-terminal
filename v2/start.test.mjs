import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import {start} from './start.mjs';
test('all five slots preserve ownership across retries and delayed starts',t=>{
 const root=fs.mkdtempSync(os.tmpdir()+'/launch-');
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const save=(file,v)=>fs.writeFileSync(root+'/'+file,JSON.stringify(v));
 fs.mkdirSync(root+'/data/report-production/checkpoints',{recursive:true});
 fs.mkdirSync(root+'/data/odds-pull-receipts');
 fs.copyFileSync('data/main-schedule.json',root+'/data/main-schedule.json');
 save('run-history.json',{runs:[]});
 save('data/live-odds.json',{generatedAt:'2026-12-19T00:00Z'});
 save('data/odds-run-request.json',{mode:'manual',requestedAt:'2026-12-19T00:00Z'});
 for(const [i,time] of ['06:00','08:00','09:30','15:15','18:15'].entries()){
  const at=Date.parse('2026-12-20T'+time+':00-07:00');
  const plan=mins=>start('2026-12-20',time,{root,now:new Date(at+mins*60000)});
  assert.equal(plan(-1).action,'OUTSIDE_WINDOW');
  assert.equal(plan(66).action,'OUTSIDE_WINDOW');
  const {request}=plan(0);
  assert.equal(request.canonicalSlot,i+1);
  save('data/odds-run-request.json',request);
  assert.equal(plan(59).action,'TRACE_ATTEMPT');
 }
 save('data/odds-pull-receipts/2026-12-20.json',{schema:1,operatingDate:'2026-12-20',slots:{4:{slot:'evening'}}});
 const late=()=>start('2026-12-20','15:15',{root,now:new Date('2026-12-21T00:30Z')}).action;
 assert.equal(late(),'RECOVER_RECEIPT');
 save('data/report-production/checkpoints/20261220-evening-1515-example.json',{});
 assert.equal(late(),'RESUME');
 save('run-history.json',{runs:[{date:'2026-12-20',slot:'evening'}]});
 assert.equal(late(),'VERIFY_ISSUED');
});
