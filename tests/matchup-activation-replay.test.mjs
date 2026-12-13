import {test} from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {resolveGrahamActiveWeek} from '../tools/graham-active-week.mjs';

test('existing M4 scope survives a new week before the first personnel batch, but rejects drift',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'m4-repeat-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const active=resolveGrahamActiveWeek();
  fs.cpSync('data/walters',path.join(root,'data/walters'),{recursive:true});
  for(const file of ['tools/apply-graham-matchup-production.mjs','.github/workflows/graham-matchup-production.yml']){
    fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});
    fs.copyFileSync(file,path.join(root,file));
  }
  const ledger=path.join(root,active.paths.personnelLedger);
  fs.rmSync(ledger,{force:true});
  const run=()=>spawnSync(process.execPath,[path.resolve('tools/run-walters-matchup-m4-activation.mjs')],{cwd:root,encoding:'utf8'});
  const file=path.join(root,'data/walters/nfl/matchup-production-current.json');
  const before=fs.readFileSync(file);
  const result=run();
  assert.equal(result.status,0,result.stderr);
  assert(fs.readFileSync(file).equals(before));
  assert(!fs.existsSync(ledger));
  const m=JSON.parse(before);
  m.productionScope.rangeOnlyCommittee.enabled=true;
  fs.writeFileSync(file,JSON.stringify(m));
  assert.match(run().stderr,/EXISTING_ACTIVATION_DRIFT/);
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),m);
});
