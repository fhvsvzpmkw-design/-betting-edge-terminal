import {test} from 'node:test';
import assert from 'node:assert/strict';
import {awaitingCapture} from '../tools/receipt-intake.mjs';
import {worksheet,template,checkGame,compile} from '../tools/review-slate.mjs';
import {validateSourcedPass} from '../tools/major-sport-market-coverage-gate.mjs';
import {validateMarketAssessment} from '../tools/market-price-assessment.mjs';

const generatedAt='2026-12-18T15:21:00Z',checkedAt='2026-12-18T16:02:00Z';
const report={ts:'2026-12-18T16:04:00Z',feedGeneratedAt:generatedAt};
const event={id:'game',away:'Visitors',home:'Hosts',date:'2026-12-18T18:00:00Z'};
const feed={source:'OddsPapi v4',bookmakers:['Pinnacle'],generatedAt,events:[event]};
const quote={eventId:'game',marketKey:'totals',side:'under',line:6.5,priceDecimal:1.9,selectionKey:'game|totals|under|6.5'};
const state={phase:'DRAFT',report,sidecar:{provenance:{feedBlobSha:'abc'},primaryAnalysis:{receipts:[{quote,state:'BLOCKED'}]},
  gameIntelligenceInputs:{records:[],facts:[{eventId:'game',kind:'STARTING_GOALIE',details:{side:'away',name:'New starter',status:'CONFIRMED'}}]}}};
test('intake waits for matching capture without holding empty slates',()=>{
  const current={feedGeneratedAt:generatedAt,collectedAt:checkedAt};
  assert.equal(awaitingCapture(feed,current),false);
  assert.equal(awaitingCapture(feed,{...current,feedGeneratedAt:checkedAt}),true);
  assert.equal(awaitingCapture(feed,null),true);
  assert.equal(awaitingCapture({...feed,events:[]},null),false);
});
test('no default judgment and no revisions to an issued run',()=>{
  const notes=template(worksheet(state,feed));
  assert.equal(notes.games.game.decisions[quote.selectionKey].status,null);
  assert.throws(()=>compile({...state,phase:'PUBLISHED'},feed,notes),/unfrozen/);
  assert.throws(()=>compile(state,feed,{feedSha:'old'}),/snapshot/);
});
test('a projected starter cannot override confirmation or survive a price change',()=>{
  const g=worksheet(state,feed).games[0];
  const n={binding:g.binding,checkedAt,asOf:checkedAt,origin:'team',url:'https://example.org/game',
    officialFact:'Lineup',fact:'New starter vs Home goalie',risk:'Late scratch',recheck:'Warmup',goalies:{away:'New starter',home:'Home goalie'}};
  checkGame(g,n,report);
  assert.throws(()=>checkGame(g,{...n,goalies:{...n.goalies,away:'Old starter'}},report),/Conflicting/);
  const changed=structuredClone(state);
  changed.sidecar.primaryAnalysis.receipts[0].quote.priceDecimal=2;
  assert.throws(()=>checkGame(worksheet(changed,feed).games[0],n,report),/inputs changed/);
  assert.throws(()=>checkGame(g,{...n,checkedAt:'2026-12-18T15:00:00Z'},report),/intake/);
});
test('a rejection replays native point context against the pinned capture',()=>{
  const selection={selectionId:'NHL|game|full_game_primary_total|under',sport:'NHL',eventId:'game',marketDetail:'full_game_primary_total',marketClass:'total'};
  const url='https://example.org/model',observedAt='2026-12-18T15:26:00Z';
  const row={recordId:'one',sport:'NHL',eventId:'game',period:'FULL_GAME',state:'PRE_GAME',startTime:event.date,away:event.away,home:event.home,
    marketDetail:selection.marketDetail,kind:'SCORE_CONTEXT',projection:{total:6},url,observedAt,capture:{sourceUrl:url,observedAt}};
  const sidecar={forecastEvidence:{records:[row]},gameIntelligenceInputs:{records:[structuredClone(row)]}};
  const rejection={...quote,recordId:'one',modelSourceId:'model',rationale:'Matchup',projection:6};
  const decision={status:'PASS',sourceEvidence:[{id:'model',kind:'MODEL',url,checkedAt}],
    marketAssessment:{basis:'SOURCE_LED_OPINION',rejection,informationReview:{sourceIds:['team']}}};
  const receipt={decision,checkedAt,quote,candidateAssessment:{selectionId:selection.selectionId,decision:{status:'PASS',
    directionalReview:{state:'REJECTED',rationale:'Matchup',checkedAt,sourceIds:['model','team']}}}};
  const validate=()=>validateSourcedPass({report,sidecar,selection,receipt,feed});
  validate();
  for(const [k,v] of Object.entries({projection:7,priceDecimal:2,recordId:'other',line:5.5,side:'over'})){
    const old=rejection[k];rejection[k]=v;assert.throws(validate);rejection[k]=old;
  }
  row.observedAt=generatedAt;assert.throws(validate);
  assert.throws(()=>validateMarketAssessment({...report,ts:'2026-12-17T16:00:00Z'},
    {...decision,feed:quote,marketAssessment:{...decision.marketAssessment,schema:1,selectionKey:quote.selectionKey}},null,new Map()),/zero-risk PASS/);
});

test('the controller only accepts explicit batch review in checkpoint mode',async()=>{
  const {runCommand}=await import('../tools/report-run.mjs');
  for(const args of [{command:'freeze'},{command:'checkpoint',eventId:'game'},{command:'checkpoint',reviewBatch:'all'}]){
    assert.throws(()=>runCommand({reviewBatch:'changed',...args}),/review-batch changed/);
  }
});
