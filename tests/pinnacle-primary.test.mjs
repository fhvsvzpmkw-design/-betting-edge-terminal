import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {buildPrimary} from '../tools/pinnacle-primary.mjs';
import {primaryTournaments} from '../tools/oddspapi-observer.mjs';
import {annotatePinnacle,AUTHORITY} from '../tools/pinnacle-sharp-benchmark.mjs';
import {derivePrimarySelectionInventory} from '../tools/major-sport-market-coverage-gate.mjs';
import {exactMarketReference} from '../tools/market-price-assessment.mjs';
import {contractTriage} from '../tools/report-intake.mjs';
import {derivePrimaryMarketInstrumentTelemetry} from '../tools/vigscope-meter-telemetry.mjs';
const generatedAt='2026-12-18T16:00:00Z',asOf=new Date(generatedAt),report={ts:generatedAt,feedGeneratedAt:generatedAt,recs:[]};
const policy=JSON.parse(fs.readFileSync('data/major-sport-market-coverage-v1.json'));
function sample({inactive=false,period=0,handles=['-4.5/home','-4.5/away']}={}){
  const primaryMatch={eventId:'id123',eventKey:'oddspapi:id123'};
  const pinnacle={bookmakerIsActive:true,suspended:false,markets:[{marketId:'10',marketActive:!inactive,
    bookmakerMarketId:'line/4/487/11/22/'+period+'/spreads',outcomes:handles.map((bookmakerOutcomeId,i)=>({
      outcomeId:String(i),players:[{playerId:'0',bookmakerOutcomeId,active:true,mainLine:true,price:i?1.95:1.94,
        observedAt:generatedAt,changedAt:'2026-12-18T06:00:00Z'}]}))}]};
  annotatePinnacle(pinnacle,{primaryMatch,generatedAt,quoteObservationVersion:1});
  return {schema:3,source:'OddsPapi v4',primaryBook:'Pinnacle',requestedBookmaker:'pinnacle',status:'ok',
    mode:'official-sharp-benchmark',executionAuthority:false,benchmarkAuthority:AUTHORITY,quoteObservationVersion:1,
    generatedAt,collectionStartedAt:generatedAt,tournaments:primaryTournaments(asOf),diagnostics:{errors:[],billableRequestsThisRun:1},
    fixtures:[{fixtureId:'id123',sportId:11,tournamentId:132,startTime:'2026-12-19T01:00:00Z',statusName:'Upcoming',
      participant1Name:'Home',participant2Name:'Away',primaryMatch,pinnacle}]};
}
test('one winter batch, two exact sides, no comparison against itself',()=>{
  const observer=sample(),feed=buildPrimary(observer,asOf);
  assert.equal(observer.tournaments.length,5);
  assert.deepEqual(feed.bookmakers,['Pinnacle']);
  const {selections}=derivePrimarySelectionInventory(report,feed,policy);
  assert.equal(selections.length,2);
  assert.ok(selections.every(s=>s.quotes.length===1&&s.quotes[0].book==='Pinnacle'&&s.quotes[0].line===-4.5));
  const triage=contractTriage({events:[{eventId:'id123',pending:true,eventDate:selections[0].eventDate,
    selections:selections.map(s=>({...s,quote:s.quotes[0]}))}]},+asOf);
  assert.equal(triage.contracts,2);
  assert.throws(()=>exactMarketReference(report,selections[0].quotes[0],observer),/independent benchmark/);
  const t=derivePrimaryMarketInstrumentTelemetry({report,feed,policy,feedBlobSha:'a'.repeat(40)});
  assert.equal(t.agreement.state,'UNMEASURED');
  assert.equal(t.agreement.pairs,0);
});
test('fail closed on stale, mismatched, suspended, partial-period and failed acquisitions',()=>{
  for(const o of [sample({inactive:true}),sample({period:1}),sample({handles:['-4.5/home','-3.5/away']}),
    {...sample(),status:'odds-error'},{...sample(),primaryBook:null}])assert.throws(()=>buildPrimary(o,asOf));
  assert.throws(()=>buildPrimary(sample(),new Date(+asOf+76*60000)));
});

test('published Forecast Agreement survives dashboard validation and cannot generate market heat',()=>{
  const feed=buildPrimary(sample(),asOf),universe=derivePrimarySelectionInventory(report,feed,policy),s=universe.selections[0];
  const quote=s.quotes[0];
  const records=['one','two'].map((id,i)=>({recordId:id,modelFamily:id,sourceId:id,eligibility:'ELIGIBLE_EXACT',
    probability:.55+i*.01,marketDetail:s.marketDetail,side:s.side,line:-4.5,period:'FULL_GAME',
    comparison:{probabilityBasis:'UNCONDITIONAL',priceDecimal:quote.priceDecimal,edgeProbabilityPoints:100*(.55+i*.01-1/quote.priceDecimal)}}));
  const sidecar={forecastEvidence:{records:records.map(r=>({...r,eventId:s.eventId,startTime:s.eventDate,sport:s.sport}))},
    forecastCoverage:{selections:[{selectionId:s.selectionId,selectionKey:quote.selectionKey,eventId:s.eventId,
      startTime:s.eventDate,side:s.side,marketDetail:s.marketDetail,records}]}};
  const telemetry=derivePrimaryMarketInstrumentTelemetry({report,feed,policy,sidecar,feedBlobSha:'a'.repeat(40),coverageAuthorityBlobSha:'b'.repeat(40)});
  assert.equal(telemetry.agreement.score,100);assert.equal(telemetry.agreement.confidence,50);
  assert.equal(telemetry.heat.state,'UNMEASURED');
  const runtime=fs.readFileSync('assets/runner-core-runtime.js','utf8');
  const check=Function('run',runtime.slice(runtime.indexOf('function hasPrimaryMarketTelemetry('),runtime.indexOf('function coverageSummaryState('))+';return hasPrimaryMarketTelemetry(run)');
  assert.equal(check({...report,instrumentTelemetry:telemetry}),true);
  telemetry.agreement.score=0;
  assert.equal(check({...report,instrumentTelemetry:telemetry}),false);
});
