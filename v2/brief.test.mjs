import test from 'node:test';
import assert from 'node:assert/strict';
import {nflSpread} from './forecast.mjs';
import {brief} from './brief.mjs';
import {run} from './run.mjs';
import feed from './fixtures/pinnacle-20261218.json' with {type:'json'};
const now=new Date(feed.generatedAt);
test('nfelo requires an exact matched pair and never supplies independent clearance',()=>{
 const game={id:'game',league:'NFL',home:'A',away:'B',contracts:['home','away'].map((side,i)=>({side,key:side,line:i?3.5:-3.5,market:'spread'}))};
 const rows=game.contracts.map(({side,line},i)=>({side,line,eventId:'game',sourceId:'nfelo',modelFamily:'NFELO',
   url:'https://www.nfeloapp.com/games',evidenceRef:'paired',kind:'OUTCOME_PROBABILITY',marketDetail:'full_game_primary_spread',
   period:'FULL_GAME',sourceField:'nfelo_'+side+'_cover_prob_close',probabilityBasis:'UNCONDITIONAL',
   settlement:{includesOvertime:true,pushRule:'NO_PUSH'},pushProbability:0,probability:i?.4:.6,observedAt:now.toISOString()}));
 const result=nflSpread(game,rows);
 assert.equal(result.length,2);
 assert.ok(result.every(r=>!r.independentForecastConfirmed));
 for(const patch of [{line:-4.5},{settlement:{}},{pushProbability:.1},{probability:.55},{evidenceRef:'other'},{observedAt:null}]){
   assert.deepEqual(nflSpread(game,[{...rows[0],...patch},rows[1]]),[]);
 }
});
test('public research is bound to the snapshot and cannot expose grades or stakes',()=>{
 const report=run({feed,now}),output=brief(report);
 assert.equal(output.feedGeneratedAt,feed.generatedAt);
 assert.equal(output.games.length,report.games.length);
 assert.doesNotMatch(JSON.stringify(output),/PENDING_REVIEW|stakeCents|betEligible/);
 assert.throws(()=>brief({...report,totalRiskCents:100}));
 assert.throws(()=>brief({...report,publicationState:'ISSUED'}));
});
