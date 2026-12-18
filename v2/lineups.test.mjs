import test from 'node:test';
import assert from 'node:assert/strict';
import {parseLineups} from './lineups.mjs';
const p={home:'Washington Wizards',away:'New York Knicks',start:'2026-12-19T00:00:00Z'};
const at='2026-12-18T20:00:00Z';
const block='Confirmed Lineup PG John A SG Mark B SF Jim D PF Bob F C Frank E Projected Minutes';
const html='Starting lineups for December 18, 2026 7:00 PM ET NYK WAS '+block+' '+block.replaceAll('John','Dave');
test('both teams must explicitly confirm their five starters',()=>{
 assert.equal(parseLineups(html,p,at)[0].confirmed,true);
 assert.equal(parseLineups(html.replace('Confirmed','Expected'),p,at)[0].confirmed,false);
 for(const bad of ['NYK WAS','7:00 PM','December 18','SG Mark B'])assert.deepEqual(parseLineups(html.replace(bad,''),p,at),[]);
 assert.deepEqual(parseLineups(html,p,p.start),[]);
});
