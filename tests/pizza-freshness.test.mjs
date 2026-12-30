import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../assets/special-desks-ui.js',import.meta.url),'utf8');
const freshness=vm.runInNewContext(source.slice(source.indexOf('function pizzaFreshness('),source.indexOf('function pizzaButtonMessage('))+';pizzaFreshness');
test('Pizza never presents a prior-day or started play as current',()=>{
 const now=Date.parse('2026-12-28T03:50:00Z'); // Dec 27, 8:50 PM Vancouver
 const data={status:'PLAY',source:{reportTs:'2026-12-27T15:19:39-07:00'},play:{feed:{eventDate:'2026-12-28T04:00:00Z'}}};
 assert.equal(freshness(data,now),'CURRENT');
 assert.equal(freshness({...data,source:{reportTs:'2026-12-20T15:19:39-07:00'}},now),'STALE');
 assert.equal(freshness({...data,play:{feed:{eventDate:'2026-12-28T03:00:00Z'}}},now),'CLOSED');
 assert.equal(freshness({...data,play:{feed:{}}},now),'UNVERIFIED');
 assert.equal(freshness({...data,source:{reportTs:'2026-12-28T05:00:00Z'}},now),'UNVERIFIED');
 assert.equal(freshness(null,now),'UNVERIFIED');
 assert.equal(freshness({...data,status:'NO_PLAY',play:null},now),'CURRENT');
 assert.equal(freshness({...data,status:'NO_PLAY',source:{reportTs:'2026-12-20T15:19:39-07:00'},play:null},now),'STALE');
 const render=vm.runInNewContext(source.slice(source.indexOf('function pizzaPanelHtml('),source.indexOf('function fallbackEvent('))+';pizzaPanelHtml',
  {pizzaFreshness:datum=>freshness(datum,now),ptDateTime:()=> 'DEC 20 3:19 P.M.',esc:String});
 const html=render({...data,source:{reportTs:'2026-12-20T15:19:39-07:00'},play:{...data.play,title:'OLD PLAY'}});
 assert.match(html,/NO CURRENT PIZZA PLAY/);
 assert.match(html,/DEC 20/);
 assert.doesNotMatch(html,/OLD PLAY/);
});
const meat=vm.runInNewContext(source.slice(source.indexOf('function meatCurrent('),source.indexOf('function cryptoButtonMessage('))+';meatCurrent');
test('Meat Desk expires at Vancouver midnight and never promotes an unpublished or invalid edition',()=>{
 const board={cards:[],analysisDate:'2026-12-30',publishedAt:'2026-12-30T18:00:00Z',status:'PUBLISHED'};
 const before=Date.parse('2026-12-31T06:59:59Z');
 assert.equal(meat({board},before),true);
 assert.equal(meat({board},before+1000),false);
 assert.equal(meat({board},Date.parse(board.publishedAt)-1),false);
 for(const fields of [{status:'DRAFT'},{analysisDate:'2026-12-29'},{cards:null},{publishedAt:'invalid'}])
   assert.equal(meat({board:{...board,...fields}},before),false);
});
