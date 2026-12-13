import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {preserveUnchangedIndex} from '../tools/lib/unchanged-results.mjs';
test('preserve timestamp-only builds without hiding changed grades, prices or source clocks',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'results-repeat-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',args,{cwd:root});
  git('init','-q');
  fs.mkdirSync(path.join(root,'data/history'),{recursive:true});
  const file=path.join(root,'data/history/results-index.json');
  const row={name:'Montréal',generatedAt:'2026-11-17T15:00:00.000Z',grade:'WIN',price:-115,source:{generatedAt:'2026-11-16T15:00:00.000Z'}};
  const save=x=>fs.writeFileSync(file,JSON.stringify(x)+'\n');
  save(row);assert(!preserveUnchangedIndex(file,row.generatedAt,root));
  git('add','.');git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','initial');
  const next={...row,generatedAt:'2026-12-13T15:00:00.000Z'};
  save(next);assert(preserveUnchangedIndex(file,next.generatedAt,root));
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),row);
  for(const change of [{grade:'LOS'},{price:-110},{source:{generatedAt:row.generatedAt}},{source:{generatedAt:next.generatedAt}}]){
    const data={...next,...change};save(data);
    assert(!preserveUnchangedIndex(file,next.generatedAt,root));
    assert.deepEqual(JSON.parse(fs.readFileSync(file)),data);
  }
});
