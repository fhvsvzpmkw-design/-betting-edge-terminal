#!/usr/bin/env node
// Read-only projection. The canonical validators still own issuance eligibility.
import fs from 'node:fs';
import {projectV2} from '../v2/production.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {loadMainSchedule, scheduleMetadataForReport} from './main-schedule.mjs';
import {resolveCoreRelease} from './core-release.mjs';
import {derivePrimarySelectionInventory, mergedFeedEvents} from './major-sport-market-coverage-gate.mjs';
import {bindIntelligence,buildGameIntelligence,projectGameIntelligence} from './game-intelligence.mjs';
import {exactMarketReference} from './market-price-assessment.mjs';
import {inspectPrimaryFeedHealth} from './primary-feed-health.mjs';
import {buildSlateWorkload,loadGameAssessments,SLATE_FOCUSED_FROM} from './report-workload.mjs';

// Price acquisition is checked before research, independently of decision gates.
export function buildPinnacleInputCoverage(report, inventory, observer, {eventId = null} = {}) {
  observer ||= {};
  const sports = {}, selections = [];
  for (const selection of inventory.selections) {
    const attempts = (selection.quotes || []).map(quote => {
      try {
        exactMarketReference(report, {...quote,eventDate:selection.eventDate}, observer);
        return {selectionKey:quote.selectionKey,available:true};
      } catch (error) { return {selectionKey:quote.selectionKey,available:false,reason:error.message}; }
    });
    const available = attempts.some(attempt => attempt.available);
    const sport = sports[selection.sport] ||= {availableSelections:0,withExactReference:0,withoutExactReference:0};
    sport.availableSelections++;
    sport[available ? 'withExactReference' : 'withoutExactReference']++;
    if (eventId !== null && String(selection.eventId) === String(eventId)) selections.push({selectionId:selection.selectionId,available,attempts});
  }
  const withExactReference = Object.values(sports).reduce((count,sport) => count + sport.withExactReference,0);
  return {mode:'ACQUISITION_DIAGNOSTIC',decisionAuthority:false,observerStatus:observer.status || 'UNAVAILABLE',generatedAt:observer.generatedAt || null,
    availableSelections:inventory.selections.length,withExactReference,withoutExactReference:inventory.selections.length-withExactReference,
    sports,activePrimaryCategories:observer.diagnostics?.activePrimaryCategories || [],skippedCategories:observer.diagnostics?.skippedCategories || [],
    collectionErrors:observer.diagnostics?.errors || [],
    acquisitionComplete:observer.acquisitionComplete ?? null,coverageStatus:observer.coverageStatus || null,
    deferredTournaments:observer.diagnostics?.deferredTournaments || [],budget:observer.budget || null,
    ...(eventId !== null ? {selections} : {}),
    instruction:observer.primaryBook==='Pinnacle'?'Pinnacle is the sole quote. No independent benchmark is available. Use independent forecasts or supported fair evidence.':'Inspect missing/stale exact references and collection errors before research. Recheck the scheduled snapshot binding; use the existing forecast alternative where needed. This diagnostic creates no PASS, LEAN, BET or publication clearance.'};
}

function readBound(root, relative, parse = true) {
  const bytes = fs.readFileSync(path.join(root, relative));
  const blobSha = crypto.createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  return {binding: {path: relative, blobSha, bytes: bytes.length}, value: parse ? JSON.parse(bytes) : null};
}

export function buildReportInputs({root = process.cwd(), at, reportTime, eventId = null}) {
  if (!at || !Number.isFinite(Date.parse(at)) || !/(Z|[+-]\d{2}:\d{2})$/.test(at))
    throw new Error('--at requires the actual report timestamp with timezone');
  const schedule = loadMainSchedule(root);
  const lane = schedule.slots.find(slot => slot.reportTime === reportTime);
  if (!lane) throw new Error('--report-time must identify a current Main report lane');
  const feed = readBound(root, 'data/live-odds.json');
  const observer = readBound(root, 'data/oddspapi-observer.json');
  if(Date.parse(at)>=Date.parse('2026-12-18T02:07:02Z') && (feed.value.source!=='OddsPapi v4'||
      feed.value.bookmakers?.length!==1||feed.value.bookmakers[0]!=='Pinnacle'||observer.value.primaryBook!=='Pinnacle'||
      observer.value.status!=='ok'||observer.value.generatedAt!==feed.value.generatedAt||
      feed.value.events.some(e=>Object.keys(e.bookmakers||{}).join()!=='Pinnacle'))){
    throw Error('Current intake requires a fresh Pinnacle-only OddsPapi snapshot and matching observation. Check the existing slot request and receipt.');
  }
  const policy = readBound(root, 'data/major-sport-market-coverage-v1.json');
  if (policy.value.schema !== 1 || policy.value.state !== 'OPERATIONAL' || policy.value.authorityId !== 'major-sport-market-coverage-v1')
    throw new Error('Primary coverage authority conflict');
  const report = {ts: at, slot: lane.slot, feedGeneratedAt: feed.value.generatedAt};
  const inventory = derivePrimarySelectionInventory(report, feed.value, policy.value);
  const sourceEvents = mergedFeedEvents(feed.value);
  const events = Object.entries(inventory.sports).flatMap(([sport, summary]) => summary.eventIds.map(id => {
    const event = sourceEvents.get(id);
    const selections = inventory.selections.filter(row => row.eventId === id && row.sport === sport);
    return {eventId: id, sport, home: event.home, away: event.away,
      startTime: event.date || event.identity?.startTime, available: selections.length,
      unavailable: [...inventory.limitations.keys()].filter(key => key.startsWith(`${sport}|${id}|`)).length};
  })).sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime) || a.eventId.localeCompare(b.eventId));
  const selected = eventId === null ? null : events.find(event => event.eventId === String(eventId));
  if (eventId !== null && !selected) throw new Error(`Event ${eventId} is not in this report inventory`);
  const sidecar={};
  bindIntelligence({root,report,sidecar,feed:feed.value,universe:inventory});
  const intelligence=buildGameIntelligence({report,sidecar,feed:feed.value,universe:inventory,observer:observer.value});
  const diagnostics=inspectPrimaryFeedHealth(report,feed.value,inventory.selections.length);
  // This projection is for new intake only. Saved runs retain their original acceptance clock.
  const ageMinutesAtReport=(Date.parse(at)-Date.parse(report.feedGeneratedAt))/60000;
  const clockError=!Number.isFinite(ageMinutesAtReport)?'INVALID_FEED_TIME':
    ageMinutesAtReport<0?'FUTURE_FEED':ageMinutesAtReport>75?'STALE_FEED':null;
  const acquisition=clockError?{...diagnostics,state:clockError,availableSelections:0,
    snapshotSelections:diagnostics.availableSelections,
    instruction:'Snapshot counts are diagnostic only. Check existing receipts and accepted drafts before requesting eligible fresh odds. Never use these prices for new intake.'}:diagnostics;
  const prior=Date.parse(at)>=Date.parse(SLATE_FOCUSED_FROM)?loadGameAssessments(root,report):null;
  const workload=clockError&&prior?{schema:1,mode:'SLATE_FOCUSED_WORKLOAD',decisionAuthority:false,
    state:'SLATE_UNVERIFIED',games:events.length,pricedGames:0,counts:{},assessments:[],
    staffing:{initialWorkers:0,routineWorkers:0,maxTargetedWorkers:0},instruction:acquisition.instruction}:prior?buildSlateWorkload({report,events,inventory,inputs:sidecar.gameIntelligenceInputs,observer:observer.value,previous:prior.assessments,acquisition}):null;
  return {
    schema: 1, kind: 'REPORT_INPUT_PROJECTION', decisionAuthority: false,
    validationState: 'NOT_RUN',
    ...(feed.value.source==='OddsPapi v4'?{v2:projectV2({root,feed:feed.value,at,reportTime,eventId})}:{}),
    limitation: 'Inventory availability is not completed research or issuance clearance. Run existing feed, evidence, Core and publication gates on the exact source bytes. Rebuild if bindings change. Spread line is home-oriented for both sides.',
    report: {...report, ...scheduleMetadataForReport(report, root), ...resolveCoreRelease(root, at)},
    bindings: {feed: feed.binding, coverage: policy.binding,
      observer: observer.binding},
    pinnacleCoverage:buildPinnacleInputCoverage(report,inventory,observer.value,{eventId}),
    acquisition,
    feed: {generatedAt: feed.value.generatedAt,
      ageMinutesAtReport,
      scheduleMeta: feed.value.scheduleMeta ?? null},
    counts: {events: events.length, available: inventory.selections.length,
      unavailable: inventory.limitations.size,
      required: Object.values(inventory.sports).reduce((sum, sport) => sum + sport.primary.required, 0)},
    ...(workload?{workload,workloadWarnings:prior.warnings}:{}),
    gameIntelligence:intelligence?(selected?projectGameIntelligence(intelligence,selected.eventId):
      {collectedAt:intelligence.collectedAt,counts:intelligence.counts,sources:intelligence.sources,
        instruction:'Use --event-id for the complete dossier; report-run start binds these observations to the draft.'}):null,
    ...(selected ? {event: selected,
      selections: inventory.selections.filter(row => row.eventId === selected.eventId),
      limitations: Object.fromEntries([...inventory.limitations].filter(([key]) => key.split('|')[1] === selected.eventId))}
      : {events, limitations: Object.fromEntries(inventory.limitations)})
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2), options = {};
    const names = {'--root': 'root', '--at': 'at', '--report-time': 'reportTime', '--event-id': 'eventId'};
    for (let i = 0; i < args.length; i += 2) {
      if (!names[args[i]] || !args[i + 1] || args[i + 1].startsWith('--') || names[args[i]] in options)
        throw new Error('Usage: report-inputs.mjs --at <actual-ISO-timestamp> --report-time <HH:MM> [--event-id <id>] [--root <repo>]');
      options[names[args[i]]] = args[i + 1];
    }
    console.log(JSON.stringify(buildReportInputs(options), null, 2));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
