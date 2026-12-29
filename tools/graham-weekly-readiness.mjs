#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolveGrahamActiveWeek,grahamWeekPaths,weeklyLearningSourceWeek,weeklyReceiptsBySourceWeek,weeklyGameDependencyWeeks} from './graham-active-week.mjs';
import {weeklyCompletion} from './graham-weekly-completion.mjs';
import {loadFinalSlate} from './graham-final-slate.mjs';
import {writeGrahamPublication} from './graham-publication.mjs';

export const READINESS_PATH='data/walters/nfl/weekly-readiness.json';
const list=x=>Array.isArray(x)?x:[];
const blob=bytes=>createHash('sha1').update(Buffer.from(`blob ${bytes.length}\0`)).update(bytes).digest('hex');
const done=value=>/^(COMPLETE|RECONCILED|VERIFIED|READY)(?:_|$)/.test(String(value));
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const targetedCodes=new Set(['REPLACEMENT_OR_VALUE_UNRESOLVED','IDENTITY_CONFLICT','PAIRED_HISTORY_CONFLICT']);
const methodCodes=new Set(['SOURCE_NOT_YET_AVAILABLE','METHOD_DECISION_REQUIRED','IN_GAME_INJURY_BOUNDARY_OR_METHOD_UNRESOLVED']);
const chronologyCodes=new Set(['PAIRED_HISTORY_CONFLICT','PHI_INTERVENING_GRAHAM_ONE_TIME_CURRENT_RATING_REVIEW']);
const assemblyCodes=new Set(['AVAILABLE_EVIDENCE_NOT_RECONCILED','EVALUATOR_ARCHIVED_NON_INJURY_CLOSURE_REQUIRED','ARCHIVED_NON_INJURY_STATUS_RECONCILIATION']);

// Read-only projection. It cannot approve an estimate, set a rating or activate a week.
export function recoveryQueue({season,sourceWeek,schedule,power,evidence,effectiveAt,previous=[],receipts=weeklyReceiptsBySourceWeek(power,season)}){
  const receipt=receipts.get(sourceWeek);
  const matches=receipt?.season===season&&receipt.sourceWeek===sourceWeek&&receipt.targetWeek===sourceWeek+1;
  const rows=[];
  for(const game of schedule){
    const records=evidence.flatMap(b=>list(b.games).filter(g=>g.gameKey===game.gameKey).map(g=>({bundle:b,game:g})))
      .sort((a,b)=>Date.parse(b.bundle.recordedAt)-Date.parse(a.bundle.recordedAt)||a.bundle.path.localeCompare(b.bundle.path));
    const latest=records[0],checklist={};
    // New additive evidence can supersede a field; absent fields retain their provenance.
    for(const record of [...records].reverse())for(const [key,state]of Object.entries(record.game.checklist||{}))checklist[key]={state,path:record.bundle.path};
    const pair=[game.away,game.home].map((team,i)=>list(power.teams.find(t=>t.abbr===team)?.history).filter(e=>
      e.type==='WALTERS_WEEKLY_90_10'&&e.season===season&&e.sourceWeek===sourceWeek&&e.targetWeek===sourceWeek+1&&
      e.gameKey===game.gameKey&&e.opponent===(i?game.away:game.home)));
    const events=pair.map(p=>p[0]);
    const paired=pair.every(p=>p.length===1)&&events[0].auditId===events[1].auditId&&
      events[0].effectiveAt===events[1].effectiveAt&&events.every(e=>e.marketViewed===false&&e.gameDayEvidenceBinding);
    const receiptBlocked=matches?list(receipt.blockedGames).find(g=>g.gameKey===game.gameKey):null;
    const applied=matches&&paired&&!receiptBlocked;
    if(applied&&checklist.pairedGameDayInjuryLoss&&!done(checklist.pairedGameDayInjuryLoss.state)){
      checklist.pairedGameDayInjuryLoss={state:'COMPLETE_APPLIED_PAIRED_HISTORY',path:events[0].gameDayEvidenceBinding.path,
        blobSha:events[0].gameDayEvidenceBinding.blobSha,supersededEvidence:checklist.pairedGameDayInjuryLoss};
    }
    const conflict=pair.some(p=>p.length)&&!paired;
    const oldReasons=list(receiptBlocked?.reasons);
    const blockers=applied?[]:conflict?[{code:'PAIRED_HISTORY_CONFLICT',finding:'Missing, duplicate or mismatched paired weekly history.',nextAction:'Reconcile the original paired transaction; do not replay either side.',owner:'GRAHAM_WALTERS_90_10'}]:
      latest?.game.state==='READY'?[]:latest?list(latest.game.blockers):oldReasons.map(finding=>({code:'RECEIPT_ONLY_BLOCKER',finding,nextAction:'Bind the current missing input in a source-week evidence bundle.',owner:'GRAHAM_WALTERS_90_10'}));
    const state=applied?'APPLIED':conflict?'BLOCKED_HISTORY':latest?.game.state==='READY'?'VALIDATE_AND_PUBLISH':latest?'RECONCILE':'PREPARE';
    const targetedBlocker=blockers.find(b=>targetedCodes.has(b.code));
    const methodBlocker=blockers.find(b=>methodCodes.has(b.code));
    const assemblyBlocker=blockers.find(b=>assemblyCodes.has(b.code));
    const chronologyBlocker=blockers.find(b=>chronologyCodes.has(b.code));
    const evidenceSourceIds=new Set(blockers.flatMap(b=>list(b.sourceIds)));
    const sourceFindings=list(latest?.bundle.sources).filter(s=>evidenceSourceIds.has(s.id))
      .map(({id,kind,url,finding})=>({id,kind,url,finding}));
    const fingerprint=digest({state,checklist:Object.fromEntries(Object.entries(checklist).map(([k,v])=>[k,v.state])),
      blockers,teams:latest?.game.teams,sourceFindings});
    const old=previous.find(p=>p.gameKey===game.gameKey);
    const firstSeenAt=old?.firstSeenAt||records.at(-1)?.bundle.recordedAt||effectiveAt;
    const lastEvidenceAt=latest?.bundle.recordedAt||null;
    const unchangedSince=old?.fingerprint===fingerprint?old.unchangedSince:(lastEvidenceAt||firstSeenAt);
    const stalled=state!=='APPLIED'&&Date.parse(effectiveAt)-Date.parse(unchangedSince)>=6*3600000;
    const priorReconciliation=records.slice(1).some(r=>r.game.state==='BLOCKED');
    const waitingReason=chronologyBlocker?'CHRONOLOGY_REQUIRES_GOVERNED_RESOLUTION':
      latest?.game.followUpDisposition==='WAITING_SOURCE_OR_METHOD'?'TARGETED_PASS_EXHAUSTED':
      blockers.length>0&&blockers.every(b=>methodCodes.has(b.code))?'MISSING_SOURCE_OR_METHOD':
      stalled&&old?.fingerprint===fingerprint&&priorReconciliation&&!assemblyBlocker?'UNCHANGED_AFTER_RECONCILIATION':null;
    const deferred=state!=='APPLIED'&&state!=='VALIDATE_AND_PUBLISH'&&Boolean(waitingReason);
    const workClass=state==='APPLIED'?'DONE':state==='VALIDATE_AND_PUBLISH'?'READY_FOR_VALIDATION':
      deferred?'WAITING_SOURCE_OR_METHOD':assemblyBlocker?'AVAILABLE_WORK':
      targetedBlocker?'TARGETED_RECONCILIATION':methodBlocker?'WAITING_SOURCE_OR_METHOD':'AVAILABLE_WORK';
    rows.push({gameKey:game.gameKey,away:game.away,home:game.home,state,workClass,
      latestEvidence:latest?{path:latest.bundle.path,blobSha:latest.bundle.blobSha,recordedAt:lastEvidenceAt}:null,
      checklist,blockers,firstSeenAt,lastEvidenceAt,unchangedSince,stalled,fingerprint,
      followUp:deferred?{state:'WAITING_SOURCE_OR_METHOD',reason:waitingReason,
        resumeWhen:'New source facts or an approved method changes the recorded blocker.'}:null,
      receiptBlockerSuperseded:!applied&&!!receiptBlocked&&!!latest&&Date.parse(lastEvidenceAt)>Date.parse(receipt.appliedAt),
      owner:'GRAHAM_WALTERS_90_10',nextAction:state==='APPLIED'?'PRESERVE_PAIRED_HISTORY':state==='VALIDATE_AND_PUBLISH'?'RUN_BOUND_EVALUATOR_THEN_STAGE_WITH_EXISTING_UPDATER':
        deferred?'WAIT_FOR_CHANGED_EVIDENCE_OR_APPROVED_METHOD':
        (assemblyBlocker||targetedBlocker||methodBlocker||blockers[0])?.nextAction||'Complete the paired final-game inventory from the official gamebook, then validate supported estimates.',
      escalation:stalled?'UNRESOLVED_ACROSS_RUNS: report the exact missing fact or method decision; another generic pending note is insufficient.':null});
  }
  // Work that can actually close a pair comes before a repeatedly unavailable
  // source. The latter stays visible as an escalation, without starving the slate.
  const rank={READY_FOR_VALIDATION:0,AVAILABLE_WORK:1,TARGETED_RECONCILIATION:2,WAITING_SOURCE_OR_METHOD:3,DONE:4};
  return rows.sort((a,b)=>rank[a.workClass]-rank[b.workClass]||Number(b.stalled)-Number(a.stalled)||Date.parse(a.firstSeenAt)-Date.parse(b.firstSeenAt)||a.gameKey.localeCompare(b.gameKey));
}

export function buildWeeklyReadiness({active,board,power,staging,prior,evidence,activeEvidence=[],activeFinals,effectiveAt,previous=null,laterSources=[]}){
  if(board.season!==active.season||board.week!==active.week||!Number.isFinite(Date.parse(effectiveAt)))throw Error('READINESS_ACTIVE_IDENTITY_OR_TIME');
  const completion=weeklyCompletion({active,board,power,staging,effectiveAt});
  const receipts=weeklyReceiptsBySourceWeek(power,active.season);
  const historicalSourceWeek=weeklyLearningSourceWeek(active,power,receipts);
  const previousSourceWeek=previous?.historicalSourceWeek??(previous?.activeWeek-1);
  const previousHistorical=previousSourceWeek===historicalSourceWeek?previous?.historicalGames:
    previous?.activeWeek===historicalSourceWeek?previous.activeWeekPreparation:[];
  const historical=historicalSourceWeek===null?[]:recoveryQueue({season:active.season,sourceWeek:historicalSourceWeek,schedule:prior.games,power,evidence,effectiveAt,previous:previousHistorical,receipts});
  const independentLearning=laterSources.map(({sourceWeek,board,evidence:weekEvidence})=>{
    const previousWeek=previous?.independentLearning?.find(w=>w.sourceWeek===sourceWeek);
    const games=recoveryQueue({season:active.season,sourceWeek,schedule:board.games,power,evidence:weekEvidence,effectiveAt,previous:previousWeek?.games,receipts}).map(game=>{
      const blockingSourceWeeks=weeklyGameDependencyWeeks(receipts,historicalSourceWeek,sourceWeek,game);
      return {...game,blockingSourceWeeks};
    });
    return {sourceWeek,targetWeek:sourceWeek+1,games,independentGames:games.filter(g=>!g.blockingSourceWeeks.length).length,
      readyIndependentGames:games.filter(g=>!g.blockingSourceWeeks.length&&g.state==='VALIDATE_AND_PUBLISH').length};
  });
  const preparation=recoveryQueue({season:active.season,sourceWeek:active.week,schedule:board.games.filter(g=>Date.parse(g.startTimePacific)<Date.parse(effectiveAt)),power,evidence:activeEvidence,effectiveAt,previous:previous?.activeWeek===active.week?previous.activeWeekPreparation:[]});
  const pendingRatings=board.games.filter(g=>{
    const t=new Map(power.teams.map(t=>[t.abbr,t.currentRating]));
    return g.ratingCarryForward?.awayRating!==t.get(g.away)||g.ratingCarryForward?.homeRating!==t.get(g.home);
  });
  const latestBatch=new Set(list(staging.result?.ratingChanges).map(c=>c.team));
  const missedEarlierBatches=pendingRatings.filter(g=>[g.away,g.home].some((team,i)=>{
    const stored=g.ratingCarryForward?.[i?'homeRating':'awayRating'];return stored!==power.teams.find(t=>t.abbr===team)?.currentRating&&!latestBatch.has(team);
  }));
  const cycle=completion.components.initialBaseline.state!=='COMPLETE'&&pendingRatings.length>0;
  const nextWeekRequired=activeFinals.state==='COMPLETE';
  // Once every kickoff has passed, no remaining game can receive a new
  // pregame baseline. Kickoff alone never authorizes a week rollover.
  const awaitingFinals=!nextWeekRequired&&board.games.length>0&&board.games.every(g=>Date.parse(g.startTimePacific)<=Date.parse(effectiveAt));
  const baselineRequired=!awaitingFinals&&!nextWeekRequired&&completion.components.initialBaseline.state!=='COMPLETE';
  const currentBaseline={state:completion.components.initialBaseline.state,owner:'TUESDAY_BASELINE',required:baselineRequired,
    nextAction:awaitingFinals||nextWeekRequired?'PRESERVE_STARTED_GAMES':baselineRequired?'RUN_ACTIVE_BASELINE_RECOVERY':'PRESERVE_VERIFIED_CURRENT_BASELINE',
    historicalLearningBlocksReview:false,requiresSeparateResearchRuntime:true,
    instruction:awaitingFinals||nextWeekRequired?'Preserve all started game numbers. Verify the final slate before rollover.':baselineRequired?'Check for a live competing baseline runtime, then execute the full current-information baseline under the existing partial-weekly-input policy. Do not wait for historical learning or next-week rollover; preserve unresolved weekly and numerical inputs.':'Retain the verified baseline and its original limitations.'};
  const problems=[...(awaitingFinals?[{code:'ACTIVE_FINALS_UNVERIFIED',nextAction:'VERIFY_FINAL_SLATE'}]:[]),...(cycle&&!awaitingFinals?[{code:'BASELINE_PROPAGATION_CYCLE',finding:'A pending initial baseline and unpublished carried bases coexist; mechanical propagation must not wait for research completion.'}]:[]),
    ...(!nextWeekRequired&&missedEarlierBatches.length?[{code:'EARLIER_PUBLISHED_BATCHES_NOT_PROPAGATED',games:missedEarlierBatches.map(g=>g.gameKey)}]:[]),
    ...(historical.some(g=>g.stalled)?[{code:'STALLED_HISTORICAL_RECOVERY',games:historical.filter(g=>g.stalled).map(g=>g.gameKey)}]:[]),
    ...(baselineRequired?[{code:'INITIAL_BASELINE_RECOVERY_REQUIRED',owner:'TUESDAY_BASELINE',nextAction:currentBaseline.nextAction}]:[]),
    ...(nextWeekRequired?[{code:'NEXT_WEEK_NOT_ACTIVATED',expectedWeek:active.week+1,reason:'Run the mechanical rollover owner with verified carried ratings.'}]:[])];
  const counts={historicalApplied:historical.filter(g=>g.state==='APPLIED').length,historicalExpected:historical.length,
    historicalReadyToValidate:historical.filter(g=>g.state==='VALIDATE_AND_PUBLISH').length,stalledHistoricalGames:historical.filter(g=>g.stalled).length,
    activeWeekEvidenceReady:preparation.filter(g=>g.state==='VALIDATE_AND_PUBLISH').length,activeWeekEvidenceExpected:preparation.length,
    ratingBasesBehind:pendingRatings.length,initialBaseline:completion.components.initialBaseline.state};
  return {schema:1,policyId:'graham-weekly-production-v2',season:active.season,activeWeek:active.week,generatedAt:effectiveAt,
    state:nextWeekRequired||awaitingFinals?'BLOCKED':completion.state==='COMPLETE'?'VERIFIED_CURRENT':board.games.some(g=>Number.isFinite(g.grahamFairHome))?'CURRENT_WITH_LIMITATIONS':'BLOCKED',counts,historicalSourceWeek,
    rollover:{required:nextWeekRequired,nextWeek:nextWeekRequired?active.week+1:null,activeFinals,blockers:awaitingFinals?['ACTIVE_FINALS_UNVERIFIED']:[],
      nextAction:awaitingFinals?'VERIFY_FINAL_SLATE':nextWeekRequired?'RUN_WEEK_ROLLOVER':'PREPARE_EVIDENCE_AS_GAMES_FINISH'},
    completion,currentBaseline,historicalGames:historical,independentLearning,activeWeekPreparation:preparation,processProblems:problems,
    customerMessage:awaitingFinals?`Week ${active.week} has no upcoming games. Finals verified for ${activeFinals.gamesVerified??0} of ${board.games.length}. No current pregame numbers.`:nextWeekRequired?`Week ${active.week+1} has not been published. Historical rating updates: ${counts.historicalApplied}/${counts.historicalExpected}; completed Week ${active.week} evidence ready: ${counts.activeWeekEvidenceReady}/${counts.activeWeekEvidenceExpected}.`:
      `Week ${active.week}: ${counts.initialBaseline==='COMPLETE'?'baseline verified':'initial baseline pending'}. ${historicalSourceWeek===null?'':`Week ${historicalSourceWeek} historical rating updates ${counts.historicalApplied}/${counts.historicalExpected}.`}`,
    marketViewed:false,numericAuthority:false,completionRule:'A finished worker is not published completion. Publication requires the correct week, supported ratings and baseline, production readback and deployed-feed verification.'};
}

export function loadWeeklyReadiness({root=process.cwd(),effectiveAt=new Date().toISOString()}={}){
  const active=resolveGrahamActiveWeek({root}),bindings={};
  const read=relative=>{const bytes=fs.readFileSync(path.join(root,relative));bindings[relative]=blob(bytes);return JSON.parse(bytes);};
  const board=read(active.paths.currentNumbers),power=read('data/walters/nfl-power-ratings-ledger.json'),staging=read('data/walters/nfl/carried-rating-audit-staging.json');
  const sourceWeek=weeklyLearningSourceWeek(active,power);
  const prior=sourceWeek===null?{games:[]}:read(grahamWeekPaths(active.season,sourceWeek,{root}).relative.currentNumbers);
  const evidenceFor=week=>{
    const directory=`data/walters/nfl/${active.season}/week-${String(week).padStart(2,'0')}-weekly-evidence`,result=[];
    if(fs.existsSync(path.join(root,directory)))for(const name of fs.readdirSync(path.join(root,directory)).sort())if(name.endsWith('.json')){
      const relative=directory+'/'+name,bundle=read(relative);
      if(!Array.isArray(bundle.games))continue;
      if(bundle.schema!==1||bundle.season!==active.season||bundle.sourceWeek!==week||bundle.marketViewed!==false||
          !Number.isFinite(Date.parse(bundle.recordedAt))||Date.parse(bundle.recordedAt)>Date.parse(effectiveAt))throw Error('READINESS_EVIDENCE_IDENTITY_OR_TIME:'+relative);
      result.push({...bundle,path:relative,blobSha:bindings[relative]});
    }
    return result;
  };
  const oldPath=path.join(root,READINESS_PATH),previous=fs.existsSync(oldPath)?JSON.parse(fs.readFileSync(oldPath)):null;
  const laterSources=[];
  if(sourceWeek!==null)for(let week=sourceWeek+1;week<active.week;week++){
    laterSources.push({sourceWeek:week,board:read(grahamWeekPaths(active.season,week,{root}).relative.currentNumbers),evidence:evidenceFor(week)});
  }
  const result=buildWeeklyReadiness({active,board,power,staging,prior,laterSources,evidence:sourceWeek===null?[]:evidenceFor(sourceWeek),activeEvidence:evidenceFor(active.week),
    activeFinals:loadFinalSlate({root,board,effectiveAt}),effectiveAt,previous});
  result.inputBlobs=bindings;
  return result;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv.slice(2).some(a=>a!=='--write'))throw Error('Usage: graham-weekly-readiness.mjs [--write]');
  const result=loadWeeklyReadiness();
  if(process.argv.includes('--write'))writeGrahamPublication(READINESS_PATH,result);
  console.log(JSON.stringify(result,null,2));
}
