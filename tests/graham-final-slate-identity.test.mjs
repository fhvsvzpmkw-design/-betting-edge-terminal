import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {verifyFinalSlate} from '../tools/graham-final-slate.mjs';

const read=(week,kind)=>JSON.parse(fs.readFileSync(`data/walters/nfl/2026/week-${week}-${kind}-facts-20261213.json`));
const check=(board,facts,effectiveAt='2026-12-14T00:00:00Z')=>verifyFinalSlate({board,facts,effectiveAt});
test('Week 13 is a completed schedule, while the Thursday final cannot close Week 14',()=>{
  assert.equal(check(read(13,'schedule'),read(13,'final')).gamesVerified,14);
  assert.equal(check(read(14,'schedule'),read(14,'final')).state,'UNVERIFIED');
});
test('Final facts must bind one-to-one at the same kickoff instant',()=>{
  const board=read(13,'schedule'), facts=read(13,'final');
  const row=facts.weeks[0].games[0];
  row.startTimePacific=new Date(row.startTimePacific).toISOString();
  assert.equal(check(board,facts).state,'COMPLETE');
  for (const change of [
    (b,f)=>{f.weeks[0].games[0].startTimePacific='2026-12-03T22:00:00Z';},
    (b,f)=>{delete f.weeks[0].games[0].startTimePacific;},
    (b,f)=>{f.weeks.push(f.weeks[0]);},
    b=>{b.games[1]=b.games[0];}
  ]) {
    const b=structuredClone(board), f=structuredClone(facts);
    change(b,f);
    assert.equal(check(b,f).state,'UNVERIFIED');
  }
  assert.equal(check(board,facts,'invalid').state,'UNVERIFIED');
});

import {buildComparison} from '../tools/build-graham-pinnacle-value.mjs';
test('Missed ledger entries are exclusions, never invented pregame bets or duplicate grades',()=>{
  const fact={path:'final.json',data:read(13,'final')};
  const game=fact.data.weeks[0].games[0];
  const ledger={path:'ledger.json',data:{season:2026,week:13,games:[{...game,dailySnapshots:[]}]}};
  const result=buildComparison([ledger],[fact,structuredClone(fact)]);
  assert.equal(result.coverage.excluded,14);
  assert.equal(result.coverage.settled,0);
  assert.equal(result.coverage.pending,0);
  assert.equal(result.excluded.filter(r=>r.gameKey===game.gameKey).length,1);
  const conflict=structuredClone(fact);
  conflict.data.weeks[0].games[1].homeScore++;
  assert.equal(buildComparison([],[fact,conflict]).coverage.excluded,13);
});
