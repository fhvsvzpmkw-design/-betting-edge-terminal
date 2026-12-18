import test from 'node:test';
import assert from 'node:assert/strict';
import {readiness} from './readiness.mjs';
const full={missing:[],unconfirmed:[],forecasts:2,validatedSides:6,benchmarkSides:6,personnelObserved:true,goalieCoverage:true};
const report={BET:0,LEAN:0,WAIT:0,PASS:6,PENDING_REVIEW:0};
test('complete collection with expected starters does not clear live acceptance',()=>{
 const row={...full,unconfirmed:['personnel'],validatedSides:0};
 const result=readiness([row],[],null);
 assert.equal(result.collectionPassed,true);
 assert.equal(result.accepted,false);
 assert.equal(readiness([row],[],report).accepted,false);
 assert.equal(readiness([full],[],report).accepted,true);
});
test('no missing markets, goalies, prices or errors can disappear behind a pass',()=>{
 for(const patch of [{missing:['awayGoalie']},{goalieCoverage:false},{personnelObserved:false},{forecasts:0},{benchmarkSides:4},{validatedSides:4}])
   assert.equal(readiness([{...full,...patch}],[],report).accepted,false);
 assert.equal(readiness([],[],report).accepted,false);
 assert.equal(readiness([full],['offline'],report).accepted,false);
 assert.equal(readiness([full],[],null).accepted,false);
 assert.equal(readiness([full],[],{...report,PASS:4}).accepted,false);
});
