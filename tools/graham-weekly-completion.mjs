#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {resolveGrahamActiveWeek,weeklyReceiptsBySourceWeek} from './graham-active-week.mjs';
import {baselineComplete} from './graham-baseline-recovery.mjs';
import {loadFinalSlate} from './graham-final-slate.mjs';
import {HISTORICAL_CORRECTION,verifiedCorrectionPublication} from './graham-historical-input-correction.mjs';
export function weeklyCompletion({active,board,power,staging,effectiveAt=new Date().toISOString()}){
 if(!Number.isFinite(Date.parse(effectiveAt)))throw Error('WEEKLY_COMPLETION_TIME_INVALID');
 const problems=[],latestReceipt=power.weekly90_10;
 const receipt=weeklyReceiptsBySourceWeek(power,active.season).get(active.week-1);
 const currentReceipt=receipt?.season===active.season&&receipt.sourceWeek===active.week-1&&receipt.targetWeek===active.week;
 const identityMatches=board.season===active.season&&board.week===active.week;
 if(!identityMatches)problems.push({code:'ACTIVE_BOARD_IDENTITY'});
 if(!baselineComplete(board.baselineStatus))problems.push({code:'INITIAL_BASELINE_INCOMPLETE'});
 if(!currentReceipt||receipt.state!=='COMPLETE'||receipt.marketViewed!==false||receipt.blockedGames?.length||receipt.gamesUpdated!==receipt.gamesProcessed||receipt.teamsUpdated!==receipt.gamesProcessed*2)problems.push({code:'WEEKLY_RATINGS_INCOMPLETE',gamesUpdated:receipt?.gamesUpdated??0,gamesExpected:receipt?.gamesProcessed??null});
 if(staging.state!=='APPLIED'||(!['WALTERS_WEEKLY_90_10',HISTORICAL_CORRECTION].includes(staging.auditType))||(staging.auditType===HISTORICAL_CORRECTION&&!verifiedCorrectionPublication(power,staging))||JSON.stringify(staging.result?.receipt)!==JSON.stringify(latestReceipt))problems.push({code:'WEEKLY_PUBLICATION_UNVERIFIED'});
 const teams=new Map(power.teams.map(t=>[t.abbr,t])),unpropagatedGames=[],currentUnresolvedGames=[],frozenStartedGames=[],frozenIssuedGameLimitations=[];
 for(const g of board.games){
  const a=teams.get(g.away),h=teams.get(g.home);
  const ratingStale=!a||!h||g.ratingCarryForward?.awayRating!==a.currentRating||g.ratingCarryForward?.homeRating!==h.currentRating||!Number.isFinite(g.neutralBaseHome)||Math.abs(g.neutralBaseHome-(a.currentRating-h.currentRating))>1e-8||g.weeklyRatingInput?.appliedToFair!==true||(currentReceipt&&receipt.state==='COMPLETE'&&g.weeklyRatingInput?.state!=='COMPLETE');
  const numericUnresolved=Boolean(g.personnelUnresolvedCases?.length||g.personnelBlockedGroups?.length||String(g.qbPerformanceStatus).startsWith('FAIL_CLOSED')||!Number.isFinite(g.grahamExactFairHome));
  const limitation={gameKey:g.gameKey,personnelCases:g.personnelUnresolvedCases?.map(c=>c.caseKey)||[],blockedGroups:g.personnelBlockedGroups||[],qbStatus:g.qbPerformanceStatus};
  if(Number.isFinite(Date.parse(g.startTimePacific))&&Date.parse(g.startTimePacific)<=Date.parse(effectiveAt)){
   frozenStartedGames.push(g.gameKey);
   if(ratingStale||numericUnresolved)frozenIssuedGameLimitations.push({...limitation,state:g.numberStatus==='MISSED_PREGAME'?'MISSED_PREGAME':'PRESERVED_AS_ISSUED',ratingInputsMatchCurrentLedger:!ratingStale,numericInputsUnresolved:numericUnresolved});
   continue;
  }
  if(ratingStale){
   unpropagatedGames.push(g.gameKey);problems.push({code:'FAIR_RATING_INPUT_STALE',gameKey:g.gameKey});
  }
  if(numericUnresolved){
   const item={code:'CURRENT_NUMERIC_INPUTS_UNRESOLVED',...limitation};
   currentUnresolvedGames.push(item);problems.push(item);
  }
 }
 const componentState=codes=>identityMatches&&!problems.some(p=>codes.includes(p.code))?'COMPLETE':'INCOMPLETE';
 const components={
  initialBaseline:{state:componentState(['INITIAL_BASELINE_INCOMPLETE']),owner:'TUESDAY_BASELINE'},
  historicalLearning:{state:componentState(['WEEKLY_RATINGS_INCOMPLETE','WEEKLY_PUBLICATION_UNVERIFIED']),owner:'GRAHAM_WALTERS_90_10',sourceWeek:active.week-1,targetWeek:active.week,gamesApplied:currentReceipt?receipt.gamesUpdated??0:0,gamesExpected:currentReceipt?receipt.gamesProcessed??null:null,blockedGames:currentReceipt?receipt.blockedGames||[]:[],publicationVerified:!problems.some(p=>p.code==='WEEKLY_PUBLICATION_UNVERIFIED')},
  ratingPropagation:{state:componentState(['FAIR_RATING_INPUT_STALE']),owner:'GRAHAM_RATING_BASE_REFRESH',gamesVerified:board.games.length-frozenStartedGames.length-unpropagatedGames.length,gamesExpected:board.games.length-frozenStartedGames.length,unpropagatedGames},
  currentAvailability:{state:componentState(['CURRENT_NUMERIC_INPUTS_UNRESOLVED']),owner:'CURRENT_WEEK_RESEARCH_AND_PRODUCTION',gamesExpected:board.games.length-frozenStartedGames.length,unresolvedGames:currentUnresolvedGames}
 };
 return {schema:1,season:active.season,week:active.week,state:problems.length?'INCOMPLETE':'COMPLETE',games:board.games.length,currentGameScope:'UNSTARTED_GAMES_ONLY',frozenStartedGames,frozenIssuedGameLimitations,components,problems,marketViewed:false};
}
export function rolloverLearningHandoff(inputs){
 const {active}=inputs;
 const status=weeklyCompletion(inputs),{historicalLearning,ratingPropagation}=status.components;
 const final=inputs.activeFinals;
 const closedSlate=inputs.board.season===active.season&&inputs.board.week===active.week&&inputs.board.games.length>0&&final?.state==='COMPLETE'&&final.gamesVerified===inputs.board.games.length&&final.gamesExpected===inputs.board.games.length;
 // A completed week's published game predictions stay frozen. New-week bases
 // consume the verified rating ledger directly; recalculating last week's
 // display after kickoff is neither required nor evidence of a timely fair.
 return {schema:1,season:active.season,week:active.week,sourceWeek:active.week-1||null,
  state:closedSlate?'COMPLETE':'BLOCKED',
  historicalLearning,ratingPropagation,closedSlate,priorDisplayRefreshRequired:!closedSlate,marketViewed:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.slice(2).some(a=>!['--strict','--rollover-handoff'].includes(a)))throw Error('Usage: graham-weekly-completion.mjs [--strict] [--rollover-handoff]');
 const active=resolveGrahamActiveWeek(),read=p=>JSON.parse(fs.readFileSync(p));
 const check=process.argv.includes('--rollover-handoff')?rolloverLearningHandoff:weeklyCompletion;
 const board=read(active.paths.currentNumbers);
 const result=check({active,board,power:read('data/walters/nfl-power-ratings-ledger.json'),staging:read('data/walters/nfl/carried-rating-audit-staging.json'),activeFinals:loadFinalSlate({board})});
 console.log(JSON.stringify(result,null,2));if(process.argv.includes('--strict')&&!['COMPLETE','NOT_APPLICABLE'].includes(result.state))process.exitCode=1;
}
