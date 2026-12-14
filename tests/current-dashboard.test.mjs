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
const feed={generatedAt:'2026-12-14T16:02:31Z',events:[{status:'pending',date:'2026-12-14T19:00:00Z',league:{slug:'usa-nhl'},sport:{slug:'ice-hockey'},away:'Buffalo',home:'Ottawa'}]};
let tick;
vm.runInNewContext(source.slice(source.indexOf('// Current schedule and observed prices')),{
  document,Date:class extends Date{static now(){return now}},Intl,AbortSignal,MutationObserver:class{observe(){}},
  setInterval(fn,ms){if(ms===30000)tick=fn},
  fetch:async url=>({ok:true,json:async()=>url.includes('history')?{runs:[{ts:issued}]}:feed})
});
await new Promise(resolve=>setImmediate(resolve));
for(const root of Object.values(roots)){
  const [panel,button]=root.firstElementChild.children;
  assert.equal(panel.open,true);
  assert.match(panel.children[0].textContent,/1 upcoming/);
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
