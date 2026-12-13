import {test} from 'node:test';
import assert from 'node:assert/strict';
import {missedPregame,synchronizeGrahamFairBoard} from '../tools/graham-fair-decomposition.mjs';
const row={gameKey:'2026-W13-KC-LAR',away:'KC',home:'LAR',numberStatus:'MISSED_PREGAME',status:'FINAL',
  issued:false,informationStatus:'MISSED_PREGAME_WINDOW',startTimePacific:'2026-12-03T17:15:00-08:00',
  grahamAsOf:null,grahamExactFairHome:null,grahamFairHome:null,neutralBaseHome:null,adjustments:[]};
const board={season:2026,week:13,createdAt:'2026-12-13T15:00:00Z',games:[row]};
test('never derive a zero, market comparison or rating on a missed slate',()=>{
  synchronizeGrahamFairBoard(board,{write:true});
  assert.equal(row.fairDecomposition,null);
  assert.equal(row.grahamFairHome,null);
  assert.equal(synchronizeGrahamFairBoard(board).changed,0);
  assert.equal(synchronizeGrahamFairBoard(board,{write:true}).changed,0);
});
test('a missed status cannot mask earlier publication, pending kickoff or new overlay',()=>{
  for(const patch of [{issued:true},{grahamFairHome:0},{grahamExactFairHome:2},{startTimePacific:'2026-12-14T01:00:00Z'},
    {gameKey:'2026-W12-KC-LAR'},{adjustments:[{}]},{proposedWager:{}},{qbPerformancePointsToHomeSpread:0},
    {priorGrahamFairHome:-3},{grahamAsOf:'2026-12-03T15:00:00Z'},{numberStatus:'PENDING'}])
    assert.throws(()=>missedPregame(board,{...row,...patch}),/MISSED_PREGAME/);
});
