import assert from 'node:assert/strict';
import fs from 'node:fs';
import {recoveryQueue,buildWeeklyReadiness} from '../tools/graham-weekly-readiness.mjs';
import {verifyFinalSlate} from '../tools/graham-final-slate.mjs';
import {rolloverLearningHandoff} from '../tools/graham-weekly-completion.mjs';
import {refreshRatingBases} from '../tools/graham-refresh-rating-bases.mjs';
import {weeklyCalculation} from '../tools/apply-graham-carried-rating-audit.mjs';
import {synchronizeGrahamFairBoard,roundHalf} from '../tools/graham-fair-decomposition.mjs';
const policy=JSON.parse(fs.readFileSync('data/walters/nfl/graham-fair-decomposition-policy-v1.json'));
let count=0;
const test=(name,fn)=>{fn();count++;console.log('PASS '+name);};
const copy=structuredClone;
const now='2026-10-20T20:00:00Z',future='2026-11-01T20:00:00Z';
const schedule=[{gameKey:'2026-W04-A-B',away:'A',home:'B',startTimePacific:'2026-10-01T20:00:00Z'}];
const evidence=[
 {path:'old.json',blobSha:'a'.repeat(40),recordedAt:'2026-10-02T12:00:00Z',games:[{...schedule[0],state:'BLOCKED',checklist:{final:'COMPLETE',replacement:'BLOCKED'},blockers:[{code:'OLD',finding:'old issue',nextAction:'repeat old work'}]}]},
 {path:'new.json',blobSha:'b'.repeat(40),recordedAt:'2026-10-19T12:00:00Z',games:[{...schedule[0],state:'BLOCKED',checklist:{replacement:'COMPLETE',pair:'BLOCKED'},blockers:[{code:'ASSEMBLY',finding:'pair not assembled',nextAction:'assemble the saved pair'}]}]}
];
const receipt={season:2026,sourceWeek:4,targetWeek:5,state:'PARTIAL_BLOCKED',marketViewed:false,gamesProcessed:1,gamesUpdated:0,teamsUpdated:0,blockedGames:[{...schedule[0],reasons:['stale blocker']}],appliedAt:'2026-10-03T12:00:00Z'};
const power={weekly90_10:receipt,teams:[{abbr:'A',currentRating:2,history:[]},{abbr:'B',currentRating:1,history:[]}]};
const queue=extra=>recoveryQueue({season:2026,sourceWeek:4,schedule,power,evidence,effectiveAt:now,...extra});
test('latest additive evidence replaces stale receipt instructions',()=>{const q=queue()[0];assert.equal(q.blockers[0].code,'ASSEMBLY');assert.equal(q.nextAction,'assemble the saved pair');assert.equal(q.receiptBlockerSuperseded,true);});
test('resolved checklist facts survive later additive records',()=>{const q=queue()[0];assert.equal(q.checklist.final.state,'COMPLETE');assert.equal(q.checklist.replacement.state,'COMPLETE');assert.equal(q.state,'RECONCILE');});
test('a saved READY declaration requires validation and never counts as an applied rating',()=>{const e=copy(evidence);e[1].games[0].state='READY';const q=queue({evidence:e})[0];assert.equal(q.state,'VALIDATE_AND_PUBLISH');assert.match(q.nextAction,/BOUND_EVALUATOR/);});
test('unchanged dependencies escalate after six hours',()=>{const q=queue()[0];assert.equal(q.stalled,true);assert.ok(q.escalation);const later=queue({effectiveAt:'2026-10-21T20:00:00Z',previous:[q]})[0];assert.equal(later.unchangedSince,q.unchangedSince);});
test('an unavailable old source cannot starve another game with available work',()=>{const e=copy(evidence);e[1].games[0].blockers[0].code='SOURCE_NOT_YET_AVAILABLE';const other={gameKey:'2026-W04-C-D',away:'C',home:'D',startTimePacific:schedule[0].startTimePacific};e.push({path:'available.json',blobSha:'c'.repeat(40),recordedAt:now,games:[{...other,state:'BLOCKED',checklist:{final:'COMPLETE'},blockers:[{code:'AVAILABLE_EVIDENCE_NOT_RECONCILED',finding:'available inventory needs assembly',nextAction:'assemble pair'}]}]});const q=queue({schedule:[...schedule,other],evidence:e});assert.equal(q[0].gameKey,other.gameKey);assert.equal(q[1].workClass,'WAITING_SOURCE_OR_METHOD');assert.equal(q[1].stalled,true);});
test('unprinted injury boundaries wait for a source or method while actionable roles proceed',()=>{const e=copy(evidence);e[1].games[0].blockers=[{code:'IN_GAME_INJURY_BOUNDARY_OR_METHOD_UNRESOLVED',finding:'exit play not printed',nextAction:'resolve approved method'}];assert.equal(queue({evidence:e})[0].workClass,'WAITING_SOURCE_OR_METHOD');e[1].games[0].blockers.push({code:'REPLACEMENT_OR_VALUE_UNRESOLVED',finding:'available role inventory',nextAction:'assemble distinct role'});assert.equal(queue({evidence:e})[0].workClass,'TARGETED_RECONCILIATION');assert.equal(queue({evidence:e})[0].nextAction,'assemble distinct role');});
test('applied paired history supersedes an older blocked injury checklist with provenance',()=>{const p=copy(power);p.weekly90_10.blockedGames=[];for(const [i,opponent]of [[0,'B'],[1,'A']])p.teams[i].history=[{type:'WALTERS_WEEKLY_90_10',season:2026,sourceWeek:4,targetWeek:5,gameKey:schedule[0].gameKey,opponent,auditId:'published',effectiveAt:now,marketViewed:false,gameDayEvidenceBinding:{path:'ready-pair.json',blobSha:'d'.repeat(40)}}];const e=copy(evidence);e[0].games[0].checklist.pairedGameDayInjuryLoss='BLOCKED';const q=queue({power:p,evidence:e})[0];assert.equal(q.state,'APPLIED');assert.equal(q.checklist.pairedGameDayInjuryLoss.state,'COMPLETE_APPLIED_PAIRED_HISTORY');assert.equal(q.checklist.pairedGameDayInjuryLoss.path,'ready-pair.json');assert.equal(q.checklist.pairedGameDayInjuryLoss.supersededEvidence.state,'BLOCKED');});
test('one-sided history is blocked and cannot mark the opponent updated',()=>{const p=copy(power);p.teams[0].history.push({type:'WALTERS_WEEKLY_90_10',season:2026,sourceWeek:4,targetWeek:5,gameKey:schedule[0].gameKey,opponent:'B'});assert.equal(queue({power:p})[0].state,'BLOCKED_HISTORY');});
test('final completion requires the full exact source-bound slate',()=>{const board={season:2026,week:4,games:schedule},facts={schema:1,season:2026,marketViewed:false,verifiedAt:'2026-10-02T12:00:00Z',weeks:[{week:4,games:[{...schedule[0],state:'FINAL',awayScore:20,homeScore:17,sourceUrl:'https://www.nfl.com/game/final'}]}]};assert.equal(verifyFinalSlate({board,facts,effectiveAt:now}).state,'COMPLETE');for(const mutate of [f=>f.weeks[0].games[0].home='C',f=>f.weeks[0].games[0].awayScore=null,f=>f.verifiedAt=future,f=>f.weeks[0].games.push(copy(f.weeks[0].games[0]))]){const f=copy(facts);mutate(f);assert.equal(verifyFinalSlate({board,facts:f,effectiveAt:now}).state,'UNVERIFIED');}});

function fixture(){
 const teams=[['A',1],['B',3],['C',4],['D',2]].map(([abbr,currentRating])=>({abbr,currentRating,history:[]}));
 const eventFor=(team,opponent,score,audit)=>{const input={oldRating:team.currentRating,opponentOldRating:opponent.currentRating,scoreMargin:score,teamInjuryLoss:0,opponentInjuryLoss:0,teamLocationAdvantage:0},calculation=weeklyCalculation(input);return {sequence:1,type:'WALTERS_WEEKLY_90_10',season:2026,sourceWeek:4,targetWeek:5,gameKey:`2026-W04-${audit==='older'?'A-B':'C-D'}`,opponent:opponent.abbr,auditId:audit,effectiveAt:'2026-10-19T12:00:00Z',fromRating:team.currentRating,toRating:calculation.newRating,delta:calculation.delta,tgpl:calculation.tgpl,tgplInputs:Object.fromEntries(Object.entries(input).filter(([k])=>k!=='oldRating')),marketViewed:false,formulaIds:['BW-R016','BW-R017','BW-R018'],gameDayEvidenceBinding:{path:'source.json',blobSha:'a'.repeat(40)}};};
 for(const [ai,bi,score,audit]of [[0,1,10,'older'],[2,3,-7,'latest']]){const a=teams[ai],b=teams[bi],ea=eventFor(a,b,score,audit),eb=eventFor(b,a,-score,audit);a.history=[ea];b.history=[eb];a.currentRating=ea.toRating;b.currentRating=eb.toRating;}
 const receipt={season:2026,sourceWeek:4,targetWeek:5,state:'COMPLETE',marketViewed:false,gamesProcessed:2,gamesUpdated:2,teamsUpdated:4,blockedGames:[],attempts:[{auditId:'older'},{auditId:'latest'}]};
 const games=[['A','C',1,4],['B','D',3,2]].map(([away,home,a,h])=>{const neutral=a-h,exact=Number((neutral-2.082+.2+1).toFixed(3));return {gameKey:`2026-W05-${away}-${home}`,away,home,startTimePacific:future,neutralBaseHome:neutral,grahamExactFairHome:exact,grahamFairHome:roundHalf(exact),grahamAsOf:'2026-10-18T12:00:00Z',personnelBaselineExactFairHome:neutral-2.082+.2,homeFieldNonLocationExactFairHome:neutral+.2+1,homeFieldPointsToHomeSpread:-2.082,personnelOverlayPointsToHomeSpread:1,adjustments:[{type:'HOME_FIELD',pointsToHomeSpread:-2.082},{type:'QB_PERFORMANCE_PRODUCTION',pointsToHomeSpread:.2},{type:'PERSONNEL_CALIBRATED_PRODUCTION',pointsToHomeSpread:1}],ratingCarryForward:{awayRating:a,homeRating:h},numberStatus:'PROVISIONAL_BASELINE_PENDING',sourceRefs:['fixture-source'],personnelUnresolvedCases:[{caseKey:'preserve'}],personnelBlockedGroups:[],qbPerformanceStatus:'FAIL_CLOSED_GAME_PRESERVED'};});
 const board={season:2026,week:5,baselineStatus:'PENDING_TUESDAY_GRAHAM_BASELINE',state:'PROVISIONAL_BASELINE_PENDING',lastResearchAt:'2026-10-18T12:00:00Z',games};synchronizeGrahamFairBoard(board,{write:true,policy});
 return {active:{season:2026,week:5},board,power:{teams,weekly90_10:receipt},staging:{state:'APPLIED',auditType:'WALTERS_WEEKLY_90_10',season:2026,targetWeek:5,auditId:'latest',marketViewed:false,appliedAt:'2026-10-19T12:00:00Z',result:{receipt:copy(receipt),ratingChanges:teams.slice(2).map(t=>({team:t.abbr,priorRating:t.history[0].fromRating,currentRating:t.currentRating}))},priorWeekCompletion:{finals:[{gameKey:'A-B'},{gameKey:'C-D'}]}},effectiveAt:now,powerBlobSha:'b'.repeat(40),policy};
}
test('initial pending baseline no longer prevents exact mechanical propagation',()=>{const f=fixture(),r=refreshRatingBases(f);assert.equal(r.games.length,2);assert.equal(r.board.baselineStatus,'PENDING_TUESDAY_GRAHAM_BASELINE');assert.equal(r.board.lastResearchAt,f.board.lastResearchAt);assert.ok(r.board.games.every(g=>g.numberStatus==='PROVISIONAL_BASELINE_PENDING'));});
test('missed older batches catch up through their original exact paired histories',()=>{const f=fixture(),r=refreshRatingBases(f);for(const g of r.board.games){assert.equal(g.ratingCarryForward.awayRating,f.power.teams.find(t=>t.abbr===g.away).currentRating);assert.equal(g.ratingCarryForward.homeRating,f.power.teams.find(t=>t.abbr===g.home).currentRating);assert.deepEqual(g.adjustments,f.board.games.find(x=>x.gameKey===g.gameKey).adjustments);}assert.equal(refreshRatingBases({...f,board:r.board}).changed,false);});
test('a mismatched older counterparty cannot be silently recovered',()=>{const f=fixture();f.power.teams[1].history[0].auditId='wrong';assert.throws(()=>refreshRatingBases(f),/UNRELATED_STALE/);});
test('older history arithmetic is checked with the existing Walters calculator',()=>{const f=fixture();f.power.teams[0].history[0].tgpl+=1;assert.throws(()=>refreshRatingBases(f),/PRIOR_BATCH_ARITHMETIC/);});
test('started game predictions and their timestamps remain byte-for-byte frozen',()=>{const f=fixture();f.board.games.forEach(g=>g.startTimePacific='2026-10-18T20:00:00Z');const r=refreshRatingBases(f);assert.deepEqual(r.board,f.board);assert.equal(r.frozenStartedGames.length,2);assert.equal(r.changed,false);});
test('late learning cannot retroactively certify an issued partial baseline',()=>{const f=fixture();f.board.games.forEach(g=>g.startTimePacific='2026-10-18T20:00:00Z');f.board.baselineStatus='CURRENT_BASELINE_COMPLETE_WITH_PARTIAL_BLOCKED_WEEKLY_90_10';f.board.state='INFORMATION_REVIEW_CURRENT_FAIR_PARTIAL_BLOCKED';assert.deepEqual(refreshRatingBases(f).board,f.board);});
test('a closed slate consumes the verified ledger without rewriting the old display',()=>{const f=fixture(),before=copy(f.board),h=rolloverLearningHandoff({...f,activeFinals:{state:'COMPLETE',gamesVerified:2,gamesExpected:2}});assert.equal(h.state,'COMPLETE');assert.equal(h.priorDisplayRefreshRequired,false);assert.deepEqual(f.board,before);});
test('a final Week 8 opens Week 9 with 6 of 14 Week 7 pairs applied',()=>{
 const f=fixture();
 f.active.week=f.board.week=8;
 f.board.games=Array.from({length:14},()=>copy(f.board.games[0]));
 Object.assign(f.power.weekly90_10,{sourceWeek:7,targetWeek:8,state:'PARTIAL_BLOCKED',gamesProcessed:14,gamesUpdated:6,teamsUpdated:12});
 f.staging.result.receipt=copy(f.power.weekly90_10);
 const activeFinals={state:'COMPLETE',gamesVerified:14,gamesExpected:14};
 const handoff=rolloverLearningHandoff({...f,activeFinals});
 assert.equal(handoff.state,'COMPLETE');
 assert.equal(handoff.historicalLearning.gamesApplied,6);
 assert.equal(handoff.historicalLearning.state,'INCOMPLETE');
 const queue=buildWeeklyReadiness({...f,prior:{games:schedule},evidence,activeFinals});
 assert.equal(queue.rollover.nextAction,'RUN_WEEK_ROLLOVER');
 f.active.week=f.board.week=9;
 const next=buildWeeklyReadiness({...f,prior:{games:schedule},evidence,activeFinals:{state:'UNVERIFIED'}});
 assert.equal(next.historicalSourceWeek,7);
 assert.equal(next.completion.components.historicalLearning.gamesApplied,0);
});
test('readiness explicitly reports the missing next week and cannot issue numbers',()=>{const f=fixture();const q=buildWeeklyReadiness({...f,prior:{games:schedule},evidence,activeFinals:{state:'COMPLETE',gamesVerified:2,gamesExpected:2}});assert.equal(q.rollover.required,true);assert.equal(q.rollover.nextWeek,6);assert.equal(q.state,'BLOCKED');assert.equal(q.numericAuthority,false);assert.match(q.customerMessage,/has not been published/);assert.equal(q.processProblems.some(p=>p.code==='EARLIER_PUBLISHED_BATCHES_NOT_PROPAGATED'),false);});
test('pending current baseline recovery is independent of unfinished learning and rollover',()=>{const f=fixture();f.power.weekly90_10.state='PARTIAL_BLOCKED';const q=buildWeeklyReadiness({...f,prior:{games:schedule},evidence,activeFinals:{state:'UNVERIFIED',gamesVerified:0,gamesExpected:2}});assert.equal(q.currentBaseline.required,true);assert.equal(q.currentBaseline.nextAction,'RUN_ACTIVE_BASELINE_RECOVERY');assert.equal(q.currentBaseline.historicalLearningBlocksReview,false);assert.equal(q.currentBaseline.requiresSeparateResearchRuntime,true);assert.equal(q.rollover.required,false);assert.equal(q.state,'CURRENT_WITH_LIMITATIONS');assert.equal(q.completion.components.historicalLearning.state,'INCOMPLETE');assert.ok(q.processProblems.some(p=>p.code==='INITIAL_BASELINE_RECOVERY_REQUIRED'));});
test('one exhausted targeted pass waits, a copied timestamp cannot restart it, and new findings can',()=>{
 const game=schedule[0],blockers=[{code:'MISSING_ROLE',finding:'No dated source confirms the added role.'}];
 const oldEvidence={path:'earlier.json',recordedAt:'2026-10-03T04:00:00Z',games:[{gameKey:game.gameKey,state:'BLOCKED',blockers}]};
 const reviewed={path:'review.json',recordedAt:'2026-10-03T05:00:00Z',games:[{gameKey:game.gameKey,state:'BLOCKED',blockers,
  followUpDisposition:'WAITING_SOURCE_OR_METHOD'}]};
 const input={season:2026,sourceWeek:4,schedule:[game],power,effectiveAt:'2026-10-03T13:00:00Z'};
 const first=recoveryQueue({...input,evidence:[oldEvidence,reviewed]})[0];
 assert.equal(first.nextAction,'WAIT_FOR_CHANGED_EVIDENCE_OR_APPROVED_METHOD');
 const copy={...reviewed,path:'new-timestamp.json',recordedAt:'2026-10-03T06:00:00Z'};
 const repeated=recoveryQueue({...input,evidence:[reviewed,copy],previous:[first]})[0];
 assert.equal(repeated.fingerprint,first.fingerprint);
 assert.equal(repeated.unchangedSince,first.unchangedSince);
 const changed={...copy,games:[{gameKey:game.gameKey,state:'BLOCKED',blockers:[{code:'AVAILABLE_EVIDENCE_NOT_RECONCILED',finding:'Official gamebook now binds the replacement.'}]}]};
 const reopened=recoveryQueue({...input,evidence:[reviewed,changed],previous:[repeated]})[0];
 assert.equal(reopened.workClass,'AVAILABLE_WORK');
 assert.equal(reopened.followUp,null);
});
test('readiness surfaces a saved later pair while keeping the earlier queue open',()=>{
 const f=fixture();
 f.active.week=f.board.week=6;
 const receipt=f.power.weekly90_10;
 Object.assign(receipt,{state:'PARTIAL_BLOCKED',gamesUpdated:1,teamsUpdated:2,blockedGames:[{away:'A',home:'B',gameKey:'2026-W04-A-B'}]});
 const laterGames=[{gameKey:'2026-W05-A-B',away:'A',home:'B'},{gameKey:'2026-W05-C-D',away:'C',home:'D'}];
 const q=buildWeeklyReadiness({...f,prior:{games:schedule},evidence,activeFinals:{state:'UNVERIFIED'},laterSources:[{sourceWeek:5,board:{games:laterGames},
  evidence:[{path:'later.json',recordedAt:now,games:laterGames.map(g=>({...g,state:'READY'}))}]}]});
 assert.equal(q.historicalSourceWeek,4);
 assert.equal(q.independentLearning[0].readyIndependentGames,1);
 assert.deepEqual(q.independentLearning[0].games.find(g=>g.away==='A').blockingSourceWeeks,[4]);
 assert.deepEqual(q.independentLearning[0].games.find(g=>g.away==='C').blockingSourceWeeks,[]);
});
console.log(`GRAHAM WEEKLY PRODUCTION: ${count} PASS`);
test('a fully started slate with missing finals cannot be described as current or backfilled',()=>{
 const f=fixture();
 for(const g of f.board.games)g.startTimePacific='2026-10-18T20:00:00Z';
 const before=copy(f.board);
 const q=buildWeeklyReadiness({...f,prior:{games:schedule},evidence,activeFinals:{state:'UNVERIFIED',gamesVerified:1,gamesExpected:2}});
 assert.equal(q.rollover.required,false);
 assert.equal(q.rollover.nextAction,'VERIFY_FINAL_SLATE');
 assert.equal(q.currentBaseline.required,false);
 assert.equal(q.state,'BLOCKED');
 assert.match(q.customerMessage,/1 of 2/);
 assert.deepEqual(f.board,before);
});
