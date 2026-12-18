import test from 'node:test';
import assert from 'node:assert/strict';
import {intake,american} from './intake.mjs';
const now=new Date('2026-12-18T19:00:00Z');
const feed={source:'OddsPapi v4',bookmakers:['Pinnacle'],generatedAt:'2026-12-18T18:55:00Z',events:[{id:'e',home:'Home',away:'Away',date:'2026-12-19T02:00:00Z',league:{name:'NHL'},bookmakers:{Pinnacle:[{marketKey:'ml',observedAt:'2026-12-18T18:54:59Z',odds:[{mainLine:true,home:'1.8',away:'2.1',selectionKeys:{home:'e|ml|home||',away:'e|ml|away||'}}]}]}}]};
test('American prices',()=>{assert.equal(american(2.1),'+110');assert.equal(american(1.8),'-125');assert.throws(()=>american(1));});
test('fresh primary inventory, no fabricated reviews',()=>{const {games}=intake(feed,{now});assert.equal(games.length,1);assert.equal(games[0].contracts.length,2);assert.equal(games[0].unavailable.length,2);assert.ok(games[0].contracts.every(c=>c.status==='PENDING_REVIEW'));assert.ok(Math.abs(games[0].contracts.reduce((s,c)=>s+c.marketProbability,0)-1)<1e-10);});
test('reject stale and mixed-provider snapshots',()=>{assert.throws(()=>intake(feed,{now:new Date('2026-12-18T21:00:00Z')}));assert.throws(()=>intake({...feed,bookmakers:['Pinnacle','DraftKings']},{now}));});
test('exclude started games',()=>{assert.equal(intake({...feed,events:[{...feed.events[0],date:'2026-12-18T18:59:00Z'}]},{now}).games.length,0);});
