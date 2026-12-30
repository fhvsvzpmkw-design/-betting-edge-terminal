#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolveGrahamActiveWeek} from './graham-active-week.mjs';
import {selectCompletedResearchReview} from './graham-research-review.mjs';
import {synchronizeGrahamFairBoard} from './graham-fair-decomposition.mjs';
import {verifyBaselineProductionChain} from './graham-baseline-production-chain.mjs';

export const baselineComplete = status => /^(TUESDAY|CURRENT)_BASELINE_COMPLETE(?:_|$)/.test(String(status));
const fail = code => { throw Error('GRAHAM_BASELINE_RECOVERY:' + code); };
const blob = bytes => createHash('sha1').update(Buffer.from(`blob ${bytes.length}\0`)).update(bytes).digest('hex');
const list = value => Array.isArray(value) ? value : [];

// A verified full catch-up can establish the initial current baseline without
// pretending the missed Tuesday run completed or supplying missing weekly inputs.
export function recoverBaseline({active, board, ledger, events, power, policy, effectiveAt, ledgerBlobSha, powerBlobSha,
  sourceLedgerBytes=null,personnelLedger=null,productionStaging={},personnelLedgerBlobSha=null}) {
  if (baselineComplete(board.baselineStatus)) return {board:structuredClone(board), changed:false};
  if (board.baselineStatus !== 'PENDING_TUESDAY_GRAHAM_BASELINE' || board.season !== active.season || board.week !== active.week) fail('PENDING_ACTIVE_BASELINE_REQUIRED');
  if (![ledgerBlobSha,powerBlobSha].every(sha => /^[0-9a-f]{40}$/.test(sha || ''))) fail('SOURCE_BINDING_REQUIRED');
  const review = selectCompletedResearchReview({active, ledger, events});
  if (!review) fail('VERIFIED_RESEARCH_REVIEW_REQUIRED');
  const reviewLedgerBlobSha=events.find(event=>event.runEventId===review.runEventId)?.completionReceipt?.ledgerBlobSha;
  let sourceLedger=ledger,followups=[];
  if(reviewLedgerBlobSha!==ledgerBlobSha){
    if(!sourceLedgerBytes||blob(Buffer.from(sourceLedgerBytes))!==reviewLedgerBlobSha)fail('VERIFIED_LEDGER_BYTES_REQUIRED');
    sourceLedger=JSON.parse(Buffer.from(sourceLedgerBytes).toString('utf8'));
    if(['schema','ledgerId','season','week','state'].some(key=>sourceLedger[key]!==ledger[key])
      ||!Array.isArray(sourceLedger.sweeps)||sourceLedger.sweeps.length>ledger.sweeps.length
      ||JSON.stringify(sourceLedger.sweeps)!==JSON.stringify(ledger.sweeps.slice(0,sourceLedger.sweeps.length)))fail('VERIFIED_LEDGER_PREFIX_CHANGED');
    followups=ledger.sweeps.slice(sourceLedger.sweeps.length);
  }
  const sweep = sourceLedger.sweeps.find(item => item.runEventId === review.runEventId);
  if(!sweep)fail('VERIFIED_SOURCE_SWEEP_REQUIRED');
  const summary = sweep.summary;
  const gameKeys = list(board.games).map(game => game.gameKey);
  const teamKeys = list(board.games).flatMap(game => [game.away,game.home]);
  const findingKeys = list(sweep.teamFindings).map(team => team.team);
  const byeFindings=list(sweep.byeTeamFindings),byeKeys=byeFindings.map(team=>team.team);
  const leagueTeamKeys = list(power.teams).map(team => team.abbr);
  const sameSet = (left,right) => left.length === right.length && new Set(left).size === left.length && left.every(key => right.includes(key));
  // Tuesday's mandate includes bye teams. Exact active-team coverage remains
  // the requirement for other full catch-ups; extra/unknown findings cannot
  // substitute for a missing active team in either form of review.
  const splitLeagueCoverage=byeKeys.length>0&&sameSet(findingKeys,teamKeys)&&sameSet(byeKeys,leagueTeamKeys.filter(team=>!teamKeys.includes(team)))
    &&summary.activeTeamsReviewed===teamKeys.length&&summary.byeTeamsReviewed===byeKeys.length&&summary.allTeamsReviewed===32&&summary.leagueTeamsReviewed===32;
  const teamCoverage = review.taskKey === 'TUESDAY_BASELINE'
    ? leagueTeamKeys.length === 32 && (byeKeys.length?splitLeagueCoverage:sameSet(findingKeys,leagueTeamKeys)) && teamKeys.every(team => findingKeys.includes(team))
    : sameSet(findingKeys,teamKeys);
  if (!gameKeys.length || !sameSet(list(sweep.matchupChanges).map(game => game.gameKey),gameKeys)
    || !teamCoverage || summary.teamsReviewed !== findingKeys.length || summary.gamesReviewed !== gameKeys.length
    || summary.marketViewed !== false || !Array.isArray(summary.unresolvedCoverageGaps) || summary.unresolvedCoverageGaps.length
    || list(sweep.teamFindings).some(team => team.marketViewed !== false || !list(team.sourceRefs).length)
    || byeFindings.some(team=>team.marketViewed!==false||!list(team.sourceRefs).length)
    || list(sweep.matchupChanges).some(game => game.marketViewed !== false)) fail('FULL_EXACT_REVIEW_COVERAGE_REQUIRED');
  if (review.taskKey !== 'TUESDAY_BASELINE' && (summary.missedDayCatchUp !== true
    || Date.parse(summary.coverageStart) !== Date.parse(active.manifest.weekActivatedAt)
    || Date.parse(summary.coverageEnd) !== Date.parse(review.completedAt))) fail('ACTIVATION_TO_CURRENT_CATCH_UP_REQUIRED');
  if (!Number.isFinite(Date.parse(effectiveAt)) || Date.parse(effectiveAt) < Math.max(Date.parse(review.completedAt),Date.parse(board.updatedAt))) fail('APPLICATION_TIME_INVALID');
  const receipt = power.weekly90_10;
  // An older receipt cannot certify this week. Only an exact, unchanged
  // rollover carry can support a separate full current-information review.
  const roll = board.rolloverProvenance;
  const carried = review.taskKey === 'TUESDAY_BASELINE' && reviewLedgerBlobSha === ledgerBlobSha
    && Number.isInteger(receipt?.sourceWeek) && receipt.sourceWeek > 0
    && receipt.targetWeek === receipt.sourceWeek + 1 && receipt.targetWeek < active.week
    && ['BW-R016','BW-R017','BW-R018'].every(id => list(receipt.formulaIds).includes(id))
    && roll?.authority === 'GRAHAM_WEEK_ROLLOVER' && roll.fromSeason === active.season
    && roll.fromWeek === active.week - 1 && roll.carriedTeamCount === 32 && roll.marketViewed === false
    && board.marketViewed === false && sweep.summary.missedDayCatchUp === true
    && Date.parse(sweep.summary.coverageStart) === Date.parse(active.manifest.weekActivatedAt)
    && Date.parse(sweep.summary.coverageEnd) <= Date.parse(review.completedAt)
    && Date.parse(sweep.summary.coverageEnd) >= Date.parse(active.manifest.weekActivatedAt)
    && roll.carriedRatingSourceBlobSha === powerBlobSha && new Set(leagueTeamKeys).size === 32;
  if (power.season !== active.season || !receipt || receipt.marketViewed !== false
    || !['COMPLETE','PARTIAL_BLOCKED'].includes(receipt.state)
    || (!carried && (receipt.sourceWeek !== active.week - 1 || receipt.targetWeek !== active.week))) fail('CURRENT_WEEKLY_RECEIPT_REQUIRED');
  const partial = carried || receipt.state === 'PARTIAL_BLOCKED';
  const ratings = new Map(power.teams.map(team => [team.abbr,team.currentRating]));
  const blocked = new Set(list(receipt.blockedGames).flatMap(game => [game.away,game.home]));
  const productionChain=verifyBaselineProductionChain({active,board,reviewSweep:sweep,followups,personnelLedger,productionStaging});
  const result = structuredClone(board);
  const frozenStartedGames = [];
  for (const game of result.games) {
    const expected=productionChain.fairs.get(game.gameKey);
    if (expected.exact !== game.grahamExactFairHome || expected.display !== game.grahamFairHome) fail('REVIEWED_FAIR_CHANGED:' + game.gameKey);
    const kickoff = Date.parse(game.startTimePacific);
    if (!Number.isFinite(kickoff)) fail('KICKOFF_TIME_REQUIRED:' + game.gameKey);
    // Recovery describes the current research baseline. It cannot retrospectively
    // certify a started game's inputs or move its original publication clock.
    if (kickoff <= Date.parse(effectiveAt)) {
      frozenStartedGames.push(game.gameKey);
      continue;
    }
    const away = ratings.get(game.away), home = ratings.get(game.home);
    if (![away,home].every(Number.isFinite) || game.ratingCarryForward?.awayRating !== away
      || game.ratingCarryForward?.homeRating !== home || Math.abs(Number(Number(game.neutralBaseHome).toFixed(3)) - Number((away-home).toFixed(3))) > 1e-9) fail('CURRENT_CARRIED_RATING_MISMATCH:' + game.gameKey);
    if (carried) {
      const input = game.weeklyRatingInput;
      const state = `PENDING_SOURCE_WEEK_${active.week - 1}_LEARNING`;
      if (input?.state !== state || input.sourceWeek !== active.week - 1 || input.targetWeek !== active.week
        || input.sourceBlobSha !== powerBlobSha || game.ratingCarryForward.sourceBlobSha !== powerBlobSha
        || input.applicationStatus !== 'CARRIED_BASE_VERIFIED_' + state || input.appliedToFair !== true
        || input.awayUpdateState !== 'CARRIED_CURRENT_LEDGER' || input.homeUpdateState !== 'CARRIED_CURRENT_LEDGER'
        || input.marketViewed !== false || game.ratingCarryForward.marketViewed !== false
        || input.awayCurrentRating !== away || input.homeCurrentRating !== home
        || !Number.isFinite(game.neutralBaseHome) || Math.abs(game.neutralBaseHome - (away - home)) > 1e-8) fail('CARRIED_INPUT_NOT_VERIFIED:' + game.gameKey);
    } else game.weeklyRatingInput = {state:receipt.state,sourceWeek:receipt.sourceWeek,targetWeek:receipt.targetWeek,
      awayCurrentRating:away,homeCurrentRating:home,awayUpdateState:blocked.has(game.away)?'PRESERVED_BLOCKED':'UPDATED',
      homeUpdateState:blocked.has(game.home)?'PRESERVED_BLOCKED':'UPDATED',blockedTeams:[game.away,game.home].filter(team=>blocked.has(team)),
      sourceBlobSha:powerBlobSha,appliedToFair:true,applicationStatus:'CARRIED_BASE_VERIFIED',marketViewed:false};
    // A reviewed but unresolved venue/QB gate remains an unresolved numerical
    // input. In particular, H4's explicit null fair must retain its guard.
    if (String(game.numberStatus).startsWith('FAIL_CLOSED')) continue;
    const unresolved = list(game.personnelUnresolvedCases).length || list(game.personnelBlockedGroups).length || String(game.qbPerformanceStatus).startsWith('FAIL_CLOSED');
    game.numberStatus = partial ? 'READY_PARTIAL_BLOCKED_WEEKLY_RATING_INPUT'
      : unresolved ? 'READY_WITH_UNRESOLVED_PERSONNEL_OR_QB_INPUTS' : list(game.personnelEstimateCases).length ? 'READY_WITH_PERSONNEL_MODEL_ESTIMATES' : 'READY';
    game.informationStatus = 'VERIFIED_CURRENT_BASELINE_RECOVERED';
    if(!carried && !productionChain.changedGameKeys.has(game.gameKey))game.grahamAsOf = review.completedAt;
    game.sourceRefs = [...new Set([...list(game.sourceRefs),active.paths.researchLedger])];
  }
  // This verifies existing arithmetic; the recovery itself changes no fair.
  synchronizeGrahamFairBoard(result,{write:false,policy});
  result.baselineStatus = 'CURRENT_BASELINE_COMPLETE' + (partial ? '_WITH_PARTIAL_BLOCKED_WEEKLY_90_10' : '');
  result.state = partial ? 'INFORMATION_REVIEW_CURRENT_FAIR_PARTIAL_BLOCKED'
    : result.games.some(game => String(game.numberStatus).startsWith('FAIL_CLOSED') || game.numberStatus === 'READY_WITH_UNRESOLVED_PERSONNEL_OR_QB_INPUTS') ? 'INFORMATION_REVIEW_CURRENT_FAIR_WITH_UNRESOLVED_OVERLAYS' : 'INFORMATION_REVIEW_CURRENT_FAIR';
  result.updatedAt = effectiveAt;
  result.lastResearchAt = review.completedAt;
  result.baselineRecovery = {schema:1,state:'APPLIED',effectiveAt,runEventId:review.runEventId,sourceTaskKey:review.taskKey,
    researchCompletedAt:review.completedAt,ledgerBlobSha,reviewLedgerBlobSha,powerBlobSha,personnelLedgerBlobSha,
    teamsReviewed:findingKeys.length+byeKeys.length,activeTeamsReviewed:teamKeys.length,byeTeamsReviewed:byeKeys.length,gamesReviewed:gameKeys.length,
    originalReviewedFairs:sweep.matchupChanges.map(change=>({gameKey:change.gameKey,exactFairHome:change.currentExactFairHome,displayedFairHome:change.currentDisplayedFairHome})),
    verifiedProductionFollowups:productionChain.proofs,
    ...(carried ? {weeklyLearningPending:true,lastPublishedSourceWeek:receipt.sourceWeek} : {}),
    originalBaselineStatus:board.baselineStatus,originalTuesdayRunPreserved:true,numericMoves:0,frozenStartedGames,marketViewed:false,
    limitation:'Current baseline recovered from a verified full review. Missing historical weekly inputs and unresolved overlays retain their separate limitations.'};
  return {board:result,changed:true};
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.slice(2).some(arg => arg !== '--write')) fail('USAGE: node tools/graham-baseline-recovery.mjs [--write]');
  const active = resolveGrahamActiveWeek();
  const read = relative => JSON.parse(fs.readFileSync(relative,'utf8'));
  const boardBytes = fs.readFileSync(active.paths.currentNumbers), ledgerBytes = fs.readFileSync(active.paths.researchLedger);
  const powerPath = 'data/walters/nfl-power-ratings-ledger.json', powerBytes = fs.readFileSync(powerPath);
  const directory = active.paths.researchLedger.replace(/-research-ledger\.json$/,'-research-runtime');
  // A newly activated week has no runtime directory until the baseline owner
  // acquires its first RUN_STARTED event. Let the adapter report its governed
  // no-review gate instead of failing on the filesystem layout.
  const events = fs.existsSync(directory)
    ? fs.readdirSync(directory).filter(name => name.endsWith('.json')).map(name => read(path.join(directory,name)))
    : [];
  const ledger=JSON.parse(ledgerBytes),review=selectCompletedResearchReview({active,ledger,events});
  const reviewSha=events.find(event=>event.runEventId===review?.runEventId)?.completionReceipt?.ledgerBlobSha;
  const sourceLedgerBytes=reviewSha&&reviewSha!==blob(ledgerBytes)?execFileSync('git',['cat-file','blob',reviewSha],{maxBuffer:32*1024*1024}):null;
  const personnelBytes=fs.existsSync(active.paths.personnelLedger)?fs.readFileSync(active.paths.personnelLedger):null;
  const stagingPaths={PERSONNEL_PRODUCTION_BATCH:'data/walters/nfl/personnel-staging.json',MATCHUP_EXPANSION_PRODUCTION_BATCH:'data/walters/nfl/matchup-production-staging.json'};
  const stagingBytes=Object.fromEntries(Object.entries(stagingPaths).filter(([,relative])=>fs.existsSync(relative)).map(([key,relative])=>[key,fs.readFileSync(relative)]));
  const result = recoverBaseline({active,board:JSON.parse(boardBytes),ledger:JSON.parse(ledgerBytes),events,power:JSON.parse(powerBytes),
    policy:read('data/walters/nfl/graham-fair-decomposition-policy-v1.json'),effectiveAt:new Date().toISOString(),ledgerBlobSha:blob(ledgerBytes),powerBlobSha:blob(powerBytes),
    sourceLedgerBytes,personnelLedger:personnelBytes?JSON.parse(personnelBytes):null,personnelLedgerBlobSha:personnelBytes?blob(personnelBytes):null,
    productionStaging:Object.fromEntries(Object.entries(stagingBytes).map(([key,bytes])=>[key,JSON.parse(bytes)]))});
  if (result.changed && process.argv.includes('--write')) {
    if (!boardBytes.equals(fs.readFileSync(active.paths.currentNumbers)) || !ledgerBytes.equals(fs.readFileSync(active.paths.researchLedger))
      || !powerBytes.equals(fs.readFileSync(powerPath)) || JSON.stringify(resolveGrahamActiveWeek().manifest) !== JSON.stringify(active.manifest)) fail('INPUT_CHANGED_DURING_RECOVERY');
    if(personnelBytes&&!personnelBytes.equals(fs.readFileSync(active.paths.personnelLedger))
      ||Object.entries(stagingBytes).some(([key,bytes])=>!bytes.equals(fs.readFileSync(stagingPaths[key]))))fail('PRODUCTION_INPUT_CHANGED_DURING_RECOVERY');
    fs.writeFileSync(active.paths.currentNumbers,JSON.stringify(result.board,null,2)+'\n');
  }
  console.log(JSON.stringify({state:result.changed?(process.argv.includes('--write')?'APPLIED':'PREVIEW'):'UNCHANGED',baselineStatus:result.board.baselineStatus,recovery:result.board.baselineRecovery || null}));
}
