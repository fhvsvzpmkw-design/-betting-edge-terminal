// Offline, inclusive Vancouver operating dates. Never infer a report from a feed.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const [from,to,last,trees]=process.argv.slice(2);
const lanes={2:'main',4:'evening',5:'late'};
const date=d=>new Date(d).toISOString().slice(0,10);
assert(date(from)===from && date(to)===to && from<=to && Object.hasOwn(lanes,last),
  'Usage: node tools/recovery-audit.mjs YYYY-MM-DD YYYY-MM-DD 2|4|5 [--verify-trees]');
const read=p=>JSON.parse(fs.readFileSync(p));
const idx=read('data/history/odds-index.json').entries;
const runs=read('run-history.json').runs;
const grading='data/history/grading/receipts/';
const covered=new Set(fs.readdirSync(grading).filter(p=>p.endsWith('.json')).map(p=>read(grading+p)).filter(r=>r.state==='COMPLETE').map(r=>r.targetDate));
const audit={from,to,lastSlot:Number(last),slots:0,matched:0,requestsUsed:0,missingFeed:[],missingReport:[],missingGradingTarget:[],issued:[],treeChecks:0};
for(let t=Date.parse(from);t<=Date.parse(to);t+=86400000){
  const day=date(t),p='data/odds-pull-receipts/'+day+'.json';
  const r=fs.existsSync(p)?read(p):null;
  if(r)assert.equal(r.operatingDate,day);
  if(day<to&&!covered.has(day))audit.missingGradingTarget.push(day);
  for(const [slot,name] of Object.entries(lanes)){
    if(day===to&&Number(slot)>Number(last))continue;
    const key=day+'/'+name,row=r?.slots?.[slot];
    audit.slots++;
    const issued=runs.filter(x=>x.path?.startsWith('data/history/runs/'+day+'/'+name+'-'));
    if(!issued.length)audit.missingReport.push(key);
    for(const x of issued){
      const report=read(x.path);
      assert.equal(report.ts,x.ts);assert.equal(report.slot,name);
      audit.issued.push(x.path);
    }
    if(!row){audit.missingFeed.push(key);continue;}
    const hits=idx.filter(e=>e.snapshotBlobSha===row.feedBlobSha&&e.generatedAt===row.generatedAt&&
      e.scheduleMeta?.operatingDate===day&&e.scheduleMeta.canonicalSlot===Number(slot)&&row.slot===name);
    assert.equal(hits.length,1,key);
    const [entry]=hits;
    if(trees==='--verify-trees'){
      assert.match(entry.snapshotCommitSha,/^[a-f0-9]{40}$/);
      const sha=execFileSync('git',['rev-parse',entry.snapshotCommitSha+':data/live-odds.json'],{encoding:'utf8'}).trim();
      assert.equal(sha,row.feedBlobSha);audit.treeChecks++;
    }
    audit.matched++;audit.requestsUsed+=entry.requestsUsed;
  }
}
console.log(JSON.stringify(audit,null,2));
