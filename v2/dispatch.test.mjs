import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatch} from './dispatch.mjs';
import {projectV2} from './production.mjs';
import feed from './fixtures/pinnacle-20261218.json' with {type:'json'};
const date='2026-12-18';
test('five V2 report identities without a duplicate recovery slot',()=>{
 for(const [i,time] of ['06:00','08:00','09:30','15:15','18:15'].entries())
   assert.equal(dispatch('vigscope',date,time).slot,i+1);
 assert.throws(()=>dispatch('vigscope',date,'19:15'));
});
test('Graham and desks preserve independent scheduled responsibilities',()=>{
 assert.deepEqual(dispatch('graham','2026-12-22','07:00').sections,['WEEK_ROLLOVER']);
 assert.equal(dispatch('graham','2026-12-20','07:00').sections[0],'SUNDAY_PREGAME');
 assert.equal(dispatch('graham',date,'16:00').sections[0],'DELTA_1645');
 assert.equal(dispatch('graham',date,'11:00').isolated,true);
 assert.equal(dispatch('results',date,'07:15').sections.includes('GRAHAM_ATS'),false);
 assert.equal(dispatch('results','2026-12-22','07:15').sections[1],'GRAHAM_ATS');
 assert.equal(dispatch('results',date,'07:15',{pendingATS:true}).sections[1],'GRAHAM_ATS');
});
test('every eligible contract is tracked and expired inputs cannot clear',()=>{
 const options={root:'v2/fixtures',at:feed.generatedAt,reportTime:'09:30',feed};
 const report=projectV2(options);
 assert.equal(report.counts.PENDING_REVIEW,120);
 const event=projectV2({...options,eventId:report.games[0].eventId});
 assert.equal(event.games[0].contracts.length,6);
 assert.equal(report.decisionAuthority,false);
 assert.equal(projectV2({...options,at:new Date(Date.parse(feed.generatedAt)+76*60000)}).state,'INPUT_ERROR');
});
