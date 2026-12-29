#!/usr/bin/env node
// Isolated reconstruction of verified December 2026 slates. No clock override,
// no activation, no QB assumptions and no read of market snapshots by this writer.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {verifyGrahamIndependentPreflight} from './graham-independent-preflight.mjs';
import {grahamWeekPaths} from './graham-active-week.mjs';
import {verifyFinalSlate,loadFinalSlate} from './graham-final-slate.mjs';
import {rolloverLearningHandoff} from './graham-weekly-completion.mjs';
import {roundHalf,synchronizeGrahamFairBoard,POLICY_ID,POLICY_PATH} from './graham-fair-decomposition.mjs';
import {GRAHAM_SCHEDULE_MANIFEST,loadGrahamScheduleAuthority,synchronizeGrahamScheduleMetadata,
  synchronizeGrahamResearchLedgerScheduleMetadata} from './graham-schedule-authority.mjs';

const NFL='data/walters/nfl', POWER='data/walters/nfl-power-ratings-ledger.json';
const H4=NFL+'/home-field/home-field-production-current.json', STATUS=NFL+'/home-field/h4-current.json';
const season=2026;
// These exact market-free schedules were reconciled to the NFL, including
// venue and kickoff. A new schedule needs fresh verification before use.
const schedules={13:'a66aa6323beda054a0156aa8bdbb146aa76638cc',14:'463b1b49bde0dca215ca389bf0406ad58431d80a',15:'0e206804a3e82b7c4042044ae859542ea4bef5cb'};
const blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const check=(ok,code)=>{if(!ok)throw Error('GRAHAM_PREPARE:'+code);};
const identity=({gameKey,away,home,startTimePacific})=>({gameKey,away,home,startTimePacific});

function loadInputs(root,now){
  const sources={};
  function bind(file){
    const bytes=fs.readFileSync(path.join(root,file));
    sources[file]=blob(bytes);
    return bytes;
  }
  const read=file=>JSON.parse(bind(file));
  bind(GRAHAM_SCHEDULE_MANIFEST);
  const active=verifyGrahamIndependentPreflight({root});
  const manifest=read(active.manifestPath);
  check(active.season===season&&Number.isInteger(active.week)&&active.week>=12&&active.week<18&&manifest.week===active.week&&
    manifest.rolloverPolicy?.maxAdvancePerRun===1&&manifest.history.at(-1).week===active.week,'ACTIVE_WEEK');
  const power=read(POWER), teams=new Map(power.teams.map(t=>[t.abbr,t]));
  check(power.season===season&&power.state==='ACTIVE_BASELINE'&&power.teams.length===32&&teams.size===32&&
    Date.parse(power.updatedAt)<=Date.parse(now)&&power.weekly90_10.marketViewed===false,'POWER_LEDGER');
  for(const t of teams.values()){
    const event=t.history.at(-1);
    check(event?.auditId&&event.marketViewed===false&&event.toRating===t.currentRating&&
      Number.isFinite(t.currentRating)&&Date.parse(event.effectiveAt)<=Date.parse(now),'TEAM_BINDING:'+t.abbr);
  }
  const h4=read(H4),current=read(STATUS),scope=h4.productionScope,domestic=scope.domesticLeagueBaseline;
  check([h4,current].every(x=>x.stage==='H4'&&x.season===season&&x.state==='OPERATIONAL_SCOPED'&&
    x.productionAuthority===true&&x.marketViewed===false&&x.liveBoardMutationAllowed===true)&&
    current.productionManifest===H4&&current.productionId===h4.productionId&&domestic.enabled===true&&
    Number.isFinite(domestic.homeLocationAdvantagePoints)&&domestic.homeLocationAdvantagePoints===current.leagueBaselineHomeAdvantagePoints&&
    domestic.pointsToHomeSpread===-domestic.homeLocationAdvantagePoints&&scope.neutralZeroBase.enabled===true&&
    scope.neutralZeroBase.homeLocationAdvantagePoints===0&&scope.teamVenueBlanket.enabled===false&&
    scope.selectiveVenueAdjustments.enabled===false&&current.selectiveVenueAdjustments===false&&current.teamVenueBlanket===false,'H4_AUTHORITY');
  const policy=read(POLICY_PATH);
  check(policy.schema===1&&policy.policyId===POLICY_ID&&policy.state==='OPERATIONAL'&&policy.marketViewed===false,'FAIR_POLICY');
  const homeFieldProduction={state:h4.state,productionId:h4.productionId,calibrationId:h4.calibrationId,
    productionAuthority:true,marketViewed:false,domesticHomeAdvantagePoints:domestic.homeLocationAdvantagePoints,
    domesticPointsToHomeSpread:domestic.pointsToHomeSpread,neutralPointsToHomeSpread:0,selectiveVenueAdjustmentsEnabled:false,
    teamVenueBlanketEnabled:false,unresolvedVenueAction:'FAIL_CLOSED_EXPLICIT_REVIEW'};
  const staging=read(NFL+'/carried-rating-audit-staging.json');
  const board=read(active.paths.currentNumbers),research=read(active.paths.researchLedger);
  return {root,read,bind,sources,active,board,research,power,teams,homeFieldProduction,staging,policy,now,
    cadence:loadGrahamScheduleAuthority({root})};
}

function makeGame(g,ctx,schedulePath,finalKeys,week){
  const {now,teams,homeFieldProduction:h,power,sources}=ctx;
  check(teams.has(g.away)&&teams.has(g.home)&&g.venueClass==='DOMESTIC_HOME'&&
    g.locationState==='RESOLVED'&&g.venueEvidence.marketViewed===false&&
    Number.isFinite(Date.parse(g.startTimePacific)),'SCHEDULE:'+g.gameKey);
  if(Date.parse(g.startTimePacific)<=Date.parse(now)){
    return {...g,status:finalKeys.has(g.gameKey)?'FINAL':'STARTED',numberStatus:'MISSED_PREGAME',
      informationStatus:'MISSED_PREGAME_WINDOW',issued:false,grahamAsOf:null,grahamExactFairHome:null,
      grahamFairHome:null,priorGrahamFairHome:null,neutralBaseHome:null,adjustments:[],
      qbPerformanceBaseExactFairHome:null,proposedWager:null};
  }
  const awayRating=teams.get(g.away).currentRating,homeRating=teams.get(g.home).currentRating;
  const neutralBaseHome=awayRating-homeRating,pointsToHomeSpread=h.domesticPointsToHomeSpread;
  const exact=Number((neutralBaseHome+pointsToHomeSpread).toFixed(3));
  const authority={source:POWER,sourceBlobSha:sources[POWER],sourceUpdatedAt:power.updatedAt,marketViewed:false};
  // This is only the rollover base. The separate QB writer owns every QB adjustment.
  return {...g,status:'SCHEDULED',numberStatus:'PROVISIONAL_BASELINE_PENDING',informationStatus:'ROLLOVER_BASELINE_PENDING',
    grahamFairHome:roundHalf(exact),grahamExactFairHome:exact,grahamAsOf:now,priorGrahamFairHome:null,neutralBaseHome,
    ratingCarryForward:{awayRating,homeRating,...authority},
    weeklyRatingInput:{state:'PENDING_SOURCE_WEEK_'+(week-1)+'_LEARNING',sourceWeek:week-1,targetWeek:week,
      awayCurrentRating:awayRating,homeCurrentRating:homeRating,awayUpdateState:'CARRIED_CURRENT_LEDGER',
      homeUpdateState:'CARRIED_CURRENT_LEDGER',blockedTeams:[],appliedToFair:true,
      applicationStatus:'CARRIED_BASE_VERIFIED_PENDING_SOURCE_WEEK_'+(week-1)+'_LEARNING',sourceBlobSha:sources[POWER],marketViewed:false},
    adjustments:[{type:'HOME_FIELD',pointsToHomeSpread,homeLocationAdvantagePoints:h.domesticHomeAdvantagePoints,
      homeFieldProductionId:h.productionId,calibrationId:h.calibrationId,venueClass:g.venueClass,effectiveAt:now,
      reason:'Governed H4 domestic home-location baseline.',sourceRefs:[H4,STATUS],marketViewed:false}],
    sourceRefs:[POWER,H4,STATUS,schedulePath,'GRAHAM_WEEK_ROLLOVER_AUTHORITY.md'],
    personnelBaselineExactFairHome:exact,personnelOverlayPointsToHomeSpread:0,personnelUnresolvedCases:[],
    personnelBlockedGroups:[],matchupOverlayPointsToHomeSpread:0,homeFieldNonLocationExactFairHome:neutralBaseHome,
    homeFieldProductionId:h.productionId,homeFieldCalibrationId:h.calibrationId,homeFieldVenueClass:g.venueClass,
    homeFieldAdvantagePoints:h.domesticHomeAdvantagePoints,homeFieldPointsToHomeSpread:pointsToHomeSpread,
    homeFieldLastAppliedAt:now,qbPerformanceStatus:'PENDING_PRODUCTION'};
}

// Existing historical pins stay immutable. Later weeks require a reviewed
// binding in the checkout, never an automatically selected latest file.
function scheduleFor(ctx,week){
  const prefix=NFL+'/'+season+'/week-'+week;
  let stamp=week===15?'20261215':'20261213',sha=schedules[week];
  if(week>15){
    const binding=prefix+'-schedule-binding.json';
    check(fs.existsSync(path.join(ctx.root,binding)),'SCHEDULE_BINDING_REQUIRED:'+week);
    const pin=ctx.read(binding);
    check(pin.schema===1&&pin.marketViewed===false&&pin.season===season&&pin.week===week&&
      /^\d{8}(?:T\d{4}Z)?$/.test(pin.stamp)&&/^[a-f0-9]{40}$/.test(pin.blobSha),'SCHEDULE_BINDING');
    stamp=pin.stamp;sha=pin.blobSha;
  }
  const file=prefix+'-schedule-facts-'+stamp+'.json',schedule=ctx.read(file);
  check(ctx.sources[file]===sha&&Date.parse(schedule.verifiedAt)<=Date.parse(ctx.now),'SCHEDULE_BINDING');
  if(week>15){
    const games=schedule.games;
    check(schedule.season===season&&schedule.week===week&&schedule.marketViewed===false&&
      schedule.sourceUrl==='https://www.nfl.com/schedules/'+season+'/by-week/week-'+week&&
      Array.isArray(games)&&games.length===16&&new Set(games.flatMap(g=>[g.home,g.away])).size===32&&
      games.every(g=>g.gameKey===season+'-W'+week+'-'+g.away+'-'+g.home&&ctx.teams.has(g.home)&&ctx.teams.has(g.away))&&
      schedule.venueClassification?.marketViewed===false,'SCHEDULE_IDENTITY');
  }
  return {schedule,file};
}

function proposal(ctx,prior){
  const {root,read,sources,power,staging,now,homeFieldProduction,cadence,policy}=ctx;
  const week=prior.week+1,paths=grahamWeekPaths(season,week,{root});
  for(const file of Object.values(paths.absolute))check(!fs.existsSync(file),'EXISTING_TARGET:'+file);
  if(prior.week>=13){
    const {schedule:previous}=scheduleFor(ctx,prior.week);
    check(JSON.stringify(previous.games.map(identity))===JSON.stringify(prior.games.map(identity)),'PRIOR_SCHEDULE');
  }
  const activeFinals=loadFinalSlate({root,board:prior,effectiveAt:now});
  const handoff=rolloverLearningHandoff({active:{season,week:prior.week},board:prior,power,staging,activeFinals,effectiveAt:now});
  check(handoff.state==='COMPLETE'&&handoff.historicalLearning.publicationVerified,'HANDOFF:'+prior.week);
  read(activeFinals.path);
  const {schedule,file:schedulePath}=scheduleFor(ctx,week);
  let facts=week<15?read(NFL+'/'+season+'/week-'+week+'-final-facts-20261213.json'):null;
  if(week>15&&schedule.games.some(g=>Date.parse(g.startTimePacific)<=Date.parse(now))){
    const targetFinals=loadFinalSlate({root,board:schedule,effectiveAt:now});
    check(targetFinals.state==='COMPLETE','REQUIRE_CURRENT_FINAL_FACTS');
    facts=read(targetFinals.path);
  }
  const venue=schedule.venueClassification;
  ctx.bind(venue.snapshotPath);
  ctx.bind(venue.policyPath);
  check(sources[venue.snapshotPath]===venue.snapshotBlobSha&&sources[venue.policyPath]===venue.policyBlobSha,'VENUE_SOURCE_CHANGED');
  const finalKeys=new Set(facts?.weeks.find(w=>w.week===week).games.map(g=>g.gameKey));
  const finalGames=schedule.games.filter(g=>finalKeys.has(g.gameKey));
  if(!facts)check(schedule.games.every(g=>Date.parse(g.startTimePacific)>Date.parse(now)),'REQUIRE_CURRENT_FINAL_FACTS');
  else check(verifyFinalSlate({board:{season,week,games:finalGames},facts,effectiveAt:now}).state==='COMPLETE','FINAL_IDENTITY');
  const games=schedule.games.map(g=>makeGame(g,ctx,schedulePath,finalKeys,week));
  const closed=finalGames.length===games.length;
  check(week!==13||closed,'INCOMPLETE_MISSED_WEEK');
  const common={schema:1,publication:'THE PRIVATE LINE',timezone:'America/Vancouver',season,week,
    createdAt:now,updatedAt:now,marketViewed:false,baselineStatus:closed?'NEVER_ISSUED':'PENDING_TUESDAY_GRAHAM_BASELINE',
    rolloverProvenance:{authority:'GRAHAM_WEEK_ROLLOVER',fromSeason:season,fromWeek:prior.week,preparedAt:now,
      completionGate:'PASS_'+prior.games.length+'_OF_'+prior.games.length+'_FINAL',completionFactsPath:activeFinals.path,
      completionFactsBlobSha:sources[activeFinals.path],carriedRatingSource:POWER,carriedRatingSourceBlobSha:sources[POWER],
      carriedRatingSourceUpdatedAt:power.updatedAt,carriedTeamCount:32,fullResearchBaselinePerformed:false,marketViewed:false}};
  const id='graham-mercer-nfl-'+season+'-week-'+week,title='GRAHAM MERCER // WEEK '+week;
  const board={...common,boardId:id+'-current-numbers-v1',title:title+' CURRENT NUMBERS',rules:prior.rules,
    state:closed?'CLOSED':'ROLLOVER_PROVISIONAL_BASELINE_PENDING',lastResearchAt:null,
    bettingBoundary:{betIssued:false,marketMaySetGrahamNumber:false,rolloverMayIssueBet:false},
    researchLedgerPath:paths.relative.researchLedger,powerRatingLedgerPath:POWER,
    marketComparisonLedgerPath:paths.relative.dailyMarketLedger,researchEventsDir:paths.relative.researchEventsDir,
    scheduleSource:{url:schedule.sourceUrl,factsPath:schedulePath,verifiedAt:schedule.verifiedAt,marketViewed:false,
      venueClassification:schedule.venueClassification},homeFieldProduction,games};
  synchronizeGrahamScheduleMetadata(board,cadence);
  synchronizeGrahamFairBoard(board,{write:true,policy});
  synchronizeGrahamFairBoard(board,{policy});
  const research={...common,ledgerId:id+'-research-ledger-v1',title:title+' RESEARCH LEDGER',
    state:closed?'CLOSED':'ACTIVE',policy:ctx.research.policy,requiredSweepFields:ctx.research.requiredSweepFields,
    researchEventsDir:paths.relative.researchEventsDir,sweeps:[],carriedRatings:{source:POWER,sourceBlobSha:sources[POWER],
      sourceUpdatedAt:power.updatedAt,teamCount:32,teams:power.teams.map(({team,abbr,currentRating})=>
        ({team,abbr,currentRating,sourceUpdatedAt:power.updatedAt,sourceRefs:[POWER],marketViewed:false}))}};
  synchronizeGrahamResearchLedgerScheduleMetadata(research,cadence);
  const market={...common,ledgerId:id+'-daily-market-v1',title:title+' DAILY MARKET COMPARISON',
    state:closed?'CLOSED':'DAILY_CAPTURE_ACTIVE',ratingLedgerPath:POWER,waltersInterfacePath:'core/walters-intelligence-interface-v1.4.json',
    marketBenchmark:{bookmaker:'Pinnacle',role:'SHARP_MARKET_BENCHMARK_ONLY',executionAuthority:false},
    capturePolicy:{marketIsolationRule:'Finish the independent Graham fair before comparison.',
      immutabilityRule:'Append only. Never create a pregame snapshot for a missed fair.'},
    requiredSnapshotFields:['sequence','type','reviewDate','capturedAt','grahamFairHome','grahamAsOf','pinnacleSpreadHome',
      'pinnacleObservedAt','pinnacleStatus','sourceRefs','grahamHomeStrengthGap'],
    games:games.map(g=>({...identity(g),status:g.status,dailySnapshots:[]}))};
  return {board,files:{[paths.relative.currentNumbers]:board,[paths.relative.researchLedger]:research,
    [paths.relative.dailyMarketLedger]:market,[paths.relative.researchEventsDir+'/.gitkeep']:null}};
}

// The second proposal is a preview only. Re-run after the first activation
// with the new manifest; never publish a preview from a previous active week.
export function prepareGrahamRollover({root=process.cwd(),out}){
  root=fs.realpathSync(root);
  const target=path.resolve(out),parent=fs.realpathSync(path.dirname(target));
  check(parent!==root&&!parent.startsWith(root+path.sep)&&!fs.existsSync(target),'SCRATCH_DIRECTORY_REQUIRED');
  const ctx=loadInputs(root,new Date().toISOString());
  const proposals=[proposal(ctx,ctx.board)];
  if(ctx.active.week===12)proposals.push(proposal(ctx,proposals[0].board));
  const receipt={schema:1,state:'STAGED_ONLY',activeWeek:ctx.active.week,preparedAt:ctx.now,
    marketViewed:false,sources:ctx.sources,files:{},weeks:[]};
  fs.mkdirSync(target);
  for(const {board,files} of proposals){
    const unstarted=board.games.filter(g=>g.numberStatus!=='MISSED_PREGAME');
    receipt.weeks.push({week:board.week,previewOnly:board.week!==ctx.active.week+1,
      missed:board.games.length-unstarted.length,provisional:unstarted.length,
      expiresAt:unstarted.length?new Date(Math.min(...unstarted.map(g=>Date.parse(g.startTimePacific)))).toISOString():null});
    for(const [file,document] of Object.entries(files)){
      const bytes=Buffer.from(document===null?'':JSON.stringify(document,null,2)+'\n');
      const dest=path.join(target,file);
      fs.mkdirSync(path.dirname(dest),{recursive:true});
      fs.writeFileSync(dest,bytes,{flag:'wx'});
      check(fs.readFileSync(dest).equals(bytes),'READBACK:'+file);
      receipt.files[file]=blob(bytes);
    }
  }
  for(const file of Object.keys(receipt.files))check(!fs.existsSync(path.join(root,file)),'TARGET_CHANGED:'+file);
  for(const [file,sha] of Object.entries(receipt.sources))check(blob(fs.readFileSync(path.join(root,file)))===sha,'STALE:'+file);
  check(receipt.weeks.every(w=>!w.expiresAt||Date.parse(w.expiresAt)>Date.now()),'KICKOFF_DURING_STAGING');
  fs.writeFileSync(path.join(target,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
  return receipt;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  check(process.argv.length===4&&process.argv[2]==='--out','USAGE: node tools/prepare-graham-rollover.mjs --out <new external directory>');
  console.log(JSON.stringify(prepareGrahamRollover({out:process.argv[3]}),null,2));
}
