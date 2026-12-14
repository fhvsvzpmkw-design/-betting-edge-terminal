import test from 'node:test';
import assert from 'node:assert/strict';
import {verifySelectedReport,needsBuild} from '../tools/vigscope-delivery-check.mjs';
const current={id:'today',path:'report',researchFitPath:'sidecar'};
const old={...current,id:'old'};
test('the public selection must be the exact newest issued entry',()=>{
  assert.equal(verifySelectedReport({runs:[old,current]},current),current);
  for(const runs of [[current,old],[old],[{...current,path:'wrong'}],[]])
    assert.throws(()=>verifySelectedReport({runs},current),/differs/);
});
test('only request a build for current main after a previous rollout finishes',()=>{
  const check=(status,commit='old',head='new')=>needsBuild({main:'new',head,last:{commit,status}});
  assert(!check('building'));
  assert(!check('queued'));
  assert(!check('built','old','superseded'));
  assert(!check('built','new'));
  assert(check('built'));
  assert(check('errored'));
});
