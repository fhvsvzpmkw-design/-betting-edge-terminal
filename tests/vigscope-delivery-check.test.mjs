import test from 'node:test';
import assert from 'node:assert/strict';
import {verifySelectedReport,needsBuild,deliveryCheckOccurrence,verifyScheduledReport} from '../tools/vigscope-delivery-check.mjs';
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

test('bind all five checks to the intended lane, even after a later report',()=>{
  for(const [cron,utc,lane] of [
    ['51 13 * * *','13:51','06:00'], ['51 15 * * *','15:51','08:00'],
    ['21 17 * * *','17:21','09:30'], ['6 23 * * *','23:06','15:15'],
    ['6 2 * * *','02:06','18:15']
  ]){
    const at=new Date('2026-12-18T'+utc+':00Z');
    const later=new Date(at.getTime()+3*3600000);
    assert.deepEqual(deliveryCheckOccurrence(cron,later),{reportTime:lane,scheduledCheckAt:at});
  }
  assert.throws(()=>deliveryCheckOccurrence('37 16 * * *',new Date('2026-12-18T18:00:00Z')),/Unknown/);
  assert.throws(()=>deliveryCheckOccurrence('51 13 * * *',new Date('2026-12-19T03:00:00Z')),/12 hours/);
});
test('verify the exact scheduled report even if a later issue is selected',()=>{
  assert.equal(verifyScheduledReport({runs:[old,current]},old),old);
  assert.throws(()=>verifyScheduledReport({runs:[current]},old),/differs/);
  assert.throws(()=>verifyScheduledReport({runs:[{...old,path:'wrong'},current]},old),/differs/);
});

test('Late check after UTC midnight still addresses the prior Vancouver day',async()=>{
  const {plannedMainPulse}=await import('../tools/main-schedule.mjs');
  const {reportTime,scheduledCheckAt}=deliveryCheckOccurrence('6 2 * * *',new Date('2026-12-19T04:00:00Z'));
  const lane=plannedMainPulse({reportTime,now:scheduledCheckAt});
  assert.equal(lane.operatingDate,'2026-12-18');
  assert.equal(lane.canonicalSlot,5);
});

import {verifyRunnerEnvelope} from '../tools/vigscope-delivery-check.mjs';
test('public runner must preserve all application bytes around the Cloudflare bootstrap',()=>{
 const html='<body><script src="runner.js"></script></body>\n</html>';
 const script="<script>(function(){function c(){var b=a.contentDocument;window.__CF$cv$params={};b.src='/cdn-cgi/challenge-platform/scripts/jsd/main.js'}})()</script>";
 const publicHtml=html.replace('</body>',script+'</body>');
 verifyRunnerEnvelope(html,html,publicHtml);
 verifyRunnerEnvelope(html,html,html);
 assert.throws(()=>verifyRunnerEnvelope(html,html+' ',publicHtml));
 for(const changed of [publicHtml.replace('runner.js','old.js'),publicHtml.replace(script,script+script),
   publicHtml.replace('main.js','other.js'),publicHtml.replace('</body>','<p>extra</p></body>'),publicHtml+' '])
   assert.throws(()=>verifyRunnerEnvelope(html,html,changed));
});
