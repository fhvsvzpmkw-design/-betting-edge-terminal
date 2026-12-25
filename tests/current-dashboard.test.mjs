import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync('assets/report-dashboard-vigscope.js','utf8');
const now=Date.parse('2026-12-14T17:55:00Z');
let issued='2026-11-17T08:31:11-07:00';
class Element {
  children=[];dataset={};style={};classes=new Set();
  classList={contains:k=>this.classes.has(k),toggle:(k,on=!this.classes.has(k))=>on?this.classes.add(k):this.classes.delete(k)};
  append(x){this.children.push(x)}
  prepend(x){this.children.unshift(x);this.firstElementChild=x}
  replaceChildren(){this.children=[]}
  querySelector(q){return q==='.runnerIssuedTime'?{dateTime:issued}:null}
  setAttribute(k,v){this[k]=v}
}
const roots={board:new Element(),market:new Element()};
const document={head:new Element(),getElementById:id=>roots[id],createElement:()=>new Element(),addEventListener(){}};
const feed={source:'OddsPapi v4',bookmakers:['Pinnacle'],generatedAt:'2026-12-14T16:02:31Z',events:[{id:'fixture',status:'pending',date:'2026-12-14T19:00:00Z',league:{slug:'usa-nhl'},sport:{slug:'ice-hockey'},away:'Buffalo',home:'Ottawa'}]};
let tick,refresh,intel;
const game=feed.events[0];
const brief={schema:1,games:[{eventId:game.id,home:game.home,away:game.away,start:game.date,
  notes:[{text:'Current goalie evidence',sources:[{checkedAt:new Date(now).toISOString(),url:'https://example.org'}]}]}]};

vm.runInNewContext(source.slice(source.indexOf('// Current schedule and observed prices')),{
  document,Date:class extends Date{static now(){return now}},Intl,URL,AbortSignal,MutationObserver:class{observe(){}},
  setInterval(fn,ms){if(ms===30000)tick=fn;if(ms===300000)refresh=fn},
  fetch:async url=>({ok:true,json:async()=>url.includes('game-intelligence')?intel:url.includes('research')?{brief}:url.includes('history')?{runs:[{ts:issued}]}:feed})
});
await new Promise(resolve=>setImmediate(resolve));
for(const root of Object.values(roots)){
  const [panel,button]=root.firstElementChild.children;
  assert.equal(panel.open,true);
  assert.match(panel.children[0].textContent,/UPCOMING GAMES · 1 game/);
  assert.match(panel.children[2].textContent,/expired/);
  assert.match(button.textContent,/2026-11-17/);
  assert(root.classes.has('vigArchiveClosed'));
  button.onclick();
  assert(!root.classes.has('vigArchiveClosed'));
  button.onclick();
}
issued='2026-12-14T10:00:00-07:00';
tick();
for(const root of Object.values(roots)){
  assert(!root.classes.has('vigArchiveClosed'));
  assert(root.firstElementChild.children[1].hidden);
}

const contents=node=>[node.textContent,...node.children.map(contents)].join(' ');
feed.generatedAt=brief.feedGeneratedAt=new Date(now-60000).toISOString();
await refresh();
for(const root of Object.values(roots))assert.match(contents(root),/PREGAME RESEARCH · UNISSUED.*Current goalie evidence/);
brief.feedGeneratedAt=new Date(now-120000).toISOString();
await refresh();
assert.doesNotMatch(contents(roots.board),/Current goalie evidence/);
brief.feedGeneratedAt=feed.generatedAt;
brief.games[0].notes[0].sources[0].checkedAt=new Date(now-76*60000).toISOString();
await refresh();
assert.doesNotMatch(contents(roots.board),/Current goalie evidence/);
feed.bookmakers=['Other'];
await refresh();
assert.match(contents(roots.board),/Awaiting schedule update/);

feed.bookmakers=['Pinnacle'];
game.bookmakers={Pinnacle:[{marketKey:'ml',observedAt:feed.generatedAt,odds:[{
  mainLine:true,home:'2.50',away:'1.60',selectionKeys:{home:'fixture|ml|home||',away:'fixture|ml|away||'}
}]}]};
intel={schema:1,feedGeneratedAt:feed.generatedAt,records:['home','away'].map(side=>({
  eventId:game.id,home:game.home,away:game.away,startTime:game.date,side,sport:'NHL',sourceId:'moneypuck',
  state:'PRE_GAME',period:'FULL_GAME',marketDetail:'full_game_moneyline',kind:'OUTCOME_PROBABILITY',
  settlement:{includesOvertime:true,pushRule:'NO_PUSH'},probabilityBasis:'UNCONDITIONAL',
  observedAt:feed.generatedAt,probability:side==='home'?0.45:0.55
}))};
await refresh();
assert.match(contents(roots.board),/Ottawa · 45.0% model vs 40.0% break-even/);
intel.records[0].observedAt=new Date(now-120000).toISOString();
await refresh();
assert.doesNotMatch(contents(roots.board),/model vs/);
intel.records[0].observedAt=feed.generatedAt;
intel.feedGeneratedAt=new Date(now-120000).toISOString();
await refresh();
assert.doesNotMatch(contents(roots.board),/model vs/);
