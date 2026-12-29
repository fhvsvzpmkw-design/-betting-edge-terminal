import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {prepareGrahamRollover} from '../tools/prepare-graham-rollover.mjs';
import {synchronizeGrahamFairBoard} from '../tools/graham-fair-decomposition.mjs';
import {loadFinalSlate} from '../tools/graham-final-slate.mjs';
import {verifyGrahamIndependentPreflight} from '../tools/graham-independent-preflight.mjs';

const nfl='data/walters/nfl/',season=nfl+'2026/',power='data/walters/nfl-power-ratings-ledger.json';
const manifest=nfl+'active-week.json';
const read=(root,file)=>JSON.parse(fs.readFileSync(path.join(root,file)));
const write=(root,file,data)=>fs.writeFileSync(path.join(root,file),JSON.stringify(data));
const board=w=>season+'week-'+w+'-current-numbers.json';

function fixture(t,at='2026-12-13T21:12:00Z'){
  t.mock.timers.enable({apis:['Date'],now:Date.parse(at)});
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'graham-recovery-'));
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
  const root=path.join(tmp,'checkout'),out=path.join(tmp,'stage');
  fs.mkdirSync(path.join(root,season),{recursive:true});
  for(const file of [nfl+'home-field/home-field-production-current.json',nfl+'home-field/h4-current.json',
    nfl+'graham-schedule-authority-v1.json',nfl+'graham-fair-decomposition-policy-v1.json',
    nfl+'home-field/h3-shadow-contract-v1.json',nfl+'home-field/source/nflverse-schedules-hfa-snapshot-2026-09-01.csv',
    board(12),season+'week-12-research-ledger.json',season+'week-12-final-facts-20261201.json',
    ...[13,14].flatMap(w=>['final','schedule'].map(k=>season+'week-'+w+'-'+k+'-facts-20261213.json'))]){
    const dest=path.join(root,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(file,dest);
  }
  write(root,manifest,{schema:1,state:'ACTIVE',season:2026,week:12,authority:'GRAHAM_WEEK_ROLLOVER',
    rolloverPolicy:{maxAdvancePerRun:1},history:[{season:2026,week:12}]});
  write(root,season+'week-12-daily-market-ledger.json',{season:2026,week:12,games:[]});
  const receipt={season:2026,sourceWeek:8,targetWeek:9,state:'PARTIAL_BLOCKED',marketViewed:false};
  const {teams,sourceUpdatedAt}=read(root,season+'week-12-research-ledger.json').carriedRatings;
  write(root,power,{schema:1,season:2026,state:'ACTIVE_BASELINE',updatedAt:sourceUpdatedAt,weekly90_10:receipt,
    teams:teams.map(t=>({...t,history:[{auditId:'test',marketViewed:false,effectiveAt:sourceUpdatedAt,toRating:t.currentRating}]}))});
  write(root,nfl+'carried-rating-audit-staging.json',{state:'APPLIED',auditType:'WALTERS_WEEKLY_90_10',result:{receipt}});
  return {root,out};
}

test('Closed reconstruction preserves existing history and separates the next-week preview',t=>{
  const {root,out}=fixture(t),before=fs.readFileSync(path.join(root,manifest));
  const result=prepareGrahamRollover({root,out});
  assert.equal(result.state,'STAGED_ONLY');
  assert.deepEqual(result.weeks.map(w=>[w.week,w.previewOnly,w.missed,w.provisional]),[[13,false,14,0],[14,true,11,4]]);
  assert.equal(result.weeks[1].expiresAt,'2026-12-13T21:25:00.000Z');
  assert.deepEqual(fs.readFileSync(path.join(root,manifest)),before);
  assert.equal(fs.existsSync(path.join(out,manifest)),false);
  assert.equal(fs.existsSync(path.join(root,board(13))),false);
  assert.throws(()=>prepareGrahamRollover({root,out}),/SCRATCH_DIRECTORY/);
  assert.throws(()=>prepareGrahamRollover({root,out:path.join(root,'stage')}),/SCRATCH_DIRECTORY/);
  const closed=read(out,board(13));
  assert.equal(closed.state,'CLOSED');
  assert.equal(closed.baselineStatus,'NEVER_ISSUED');
  assert.equal(loadFinalSlate({root,board:closed}).gamesVerified,14);
  for(const w of [13,14]){
    const b=read(out,board(w));
    synchronizeGrahamFairBoard(b);
    const ledger=read(out,b.marketComparisonLedgerPath),research=read(out,b.researchLedgerPath);
    assert.deepEqual(ledger.games.map(g=>g.gameKey),b.games.map(g=>g.gameKey));
    assert.ok(ledger.games.every(g=>g.dailySnapshots.length===0));
    assert.deepEqual(research.sweeps,[]);
    assert.equal(research.carriedRatings.teams.length,32);
    for(const g of b.games){
      if(Date.parse(g.startTimePacific)<=Date.now()){
        assert.equal(g.numberStatus,'MISSED_PREGAME');
        assert.equal(g.issued,false);
        assert.equal(g.grahamFairHome,null);
        assert.equal(g.grahamExactFairHome,null);
        assert.equal(g.grahamAsOf,null);
        assert.equal(g.fairDecomposition,null);
        assert.equal(g.ratingCarryForward,undefined);
        assert.deepEqual(g.adjustments,[]);
      }else{
        assert.deepEqual(g.adjustments.map(a=>a.type),['HOME_FIELD']);
        assert.equal(g.grahamAsOf,b.createdAt);
        assert.equal(g.qbPerformanceStatus,'PENDING_PRODUCTION');
        assert.equal(g.fairDecomposition.arithmeticVerified,true);
        const ratings=Object.fromEntries(research.carriedRatings.teams.map(t=>[t.abbr,t.currentRating]));
        assert.equal(g.grahamExactFairHome,Number((ratings[g.away]-ratings[g.home]-2.082).toFixed(3)));
      }
    }
  }
});

test('After a separate W13 activation the fresh prepare withholds games at kickoff',t=>{
  const {root,out}=fixture(t);
  const staged=prepareGrahamRollover({root,out});
  for(const file of Object.keys(staged.files).filter(f=>f.includes('week-13-'))){
    fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});
    fs.copyFileSync(path.join(out,file),path.join(root,file));
  }
  const m=read(root,manifest);
  m.week=13;m.history.push({season:2026,week:13});write(root,manifest,m);
  assert.equal(verifyGrahamIndependentPreflight({root}).week,13);
  t.mock.timers.setTime(Date.parse('2026-12-13T21:25:00Z'));
  const next=prepareGrahamRollover({root,out:out+'-next'});
  assert.deepEqual(next.weeks.map(w=>[w.week,w.previewOnly,w.missed,w.provisional]),[[14,false,13,2]]);
  assert.equal(read(root,manifest).week,13);
});

for(const [name,file,change,reason] of [
  ['wrong kickoff',season+'week-12-final-facts-20261201.json',x=>{x.weeks[0].games[0].startTimePacific='2026-10-10T00:00:00Z';},/HANDOFF/],
  ['unverified next schedule',season+'week-14-schedule-facts-20261213.json',x=>{x.games.pop();},/SCHEDULE_BINDING/],
  ['changed venue proof',nfl+'home-field/h3-shadow-contract-v1.json',x=>{x.marketViewed=true;},/VENUE_SOURCE_CHANGED/],
  ['market exposure',nfl+'home-field/h4-current.json',x=>{x.marketViewed=true;},/H4_AUTHORITY/],
  ['unsupported team rating',power,x=>{x.teams[0].currentRating++;},/TEAM_BINDING/],
  ['unverified final',season+'week-13-final-facts-20261213.json',x=>{x.weeks[0].games.pop();},/INCOMPLETE_MISSED_WEEK/],
  ['existing board',board(13),()=>{},/EXISTING_TARGET/]
]){
  test('Refuses '+name+' without writing artifacts',t=>{
    const {root,out}=fixture(t);
    const data=file===board(13)?{}:read(root,file);
    change(data);write(root,file,data);
    assert.throws(()=>prepareGrahamRollover({root,out}),reason);
    assert.equal(fs.existsSync(out),false);
  });
}

test('final coverage selects one validated snapshot and never combines partial slates',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'partial-finals-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,season),{recursive:true});
  const games=['A','B','C'].map(away=>({away,home:'D',gameKey:away+'-D',startTimePacific:'2026-12-10T17:00:00-08:00'}));
  const board={week:14,season:2026,games};
  const readback=()=>loadFinalSlate({root,board,effectiveAt:'2026-12-14T01:00:00Z'});
  const rows=games.map(game=>({...game,state:'FINAL',homeScore:3,awayScore:7,sourceUrl:'https://example.org'}));
  const put=(id,subset,verifiedAt='2026-12-12T12:00:00Z')=>write(root,season+'week-14-final-facts-'+id+'.json',
    {schema:1,season:2026,marketViewed:false,verifiedAt,weeks:[{week:14,games:subset}]});
  put('one',rows.slice(2));
  put('two',rows.slice(0,2));
  put('future',rows,'2026-12-15T01:00:00Z');
  put('duplicate',[rows[0],rows[0],rows[1]]);
  put('wrong',[rows[0],{...rows[1],home:'X'},rows[2]]);
  const partial=readback();
  assert.equal(partial.state,'UNVERIFIED');
  assert.equal(partial.gamesVerified,2);
  assert.match(partial.path,/two.json$/);
  put('complete',rows);
  assert.equal(readback().state,'COMPLETE');
});

test('Week 15 requires all Week 14 finals and carries ratings without claiming baseline or QB review',t=>{
  const {root,out}=fixture(t,'2026-12-15T23:29:00Z');
  const m=read(root,manifest);
  m.week=14;
  m.history.push({season:2026,week:13},{season:2026,week:14});
  write(root,manifest,m);
  for(const f of [board(14),season+'week-14-research-ledger.json',season+'week-15-schedule-facts-20261215.json'])
    fs.copyFileSync(f,path.join(root,f));
  write(root,season+'week-14-daily-market-ledger.json',{season:2026,week:14,games:[]});
  assert.throws(()=>prepareGrahamRollover({root,out}),/HANDOFF/);
  const finals=season+'week-14-final-facts-20261215T2326Z.json';
  fs.copyFileSync(finals,path.join(root,finals));
  const r=prepareGrahamRollover({root,out});
  assert.deepEqual(r.weeks.map(w=>[w.week,w.missed,w.provisional]),[[15,0,16]]);
  const b=read(out,board(15));
  assert.equal(b.baselineStatus,'PENDING_TUESDAY_GRAHAM_BASELINE');
  assert.equal(b.rolloverProvenance.completionFactsPath,finals);
  for(const g of b.games){
    assert.equal(g.weeklyRatingInput.sourceWeek,14);
    assert.equal(g.weeklyRatingInput.targetWeek,15);
    assert.equal(g.qbPerformanceStatus,'PENDING_PRODUCTION');
    assert.equal(g.fairDecomposition.arithmeticVerified,true);
  }
  t.mock.timers.setTime(Date.parse('2026-12-18T01:15:00Z'));
  assert.throws(()=>prepareGrahamRollover({root,out:out+'-late'}),/REQUIRE_CURRENT_FINAL_FACTS/);
});

test('Week 15 can stage a verified Week 16 without activating it or inventing missed lines',async t=>{
 const {createHash}=await import('node:crypto');
 const {root,out}=fixture(t,'2026-12-22T22:00:00Z');
 const m=read(root,manifest);
 m.week=15;m.history.push({season:2026,week:15});write(root,manifest,m);
 const prev=season+'week-15-schedule-facts-20261215.json';
 for(const f of [board(15),season+'week-15-research-ledger.json',prev])fs.copyFileSync(f,path.join(root,f));
 write(root,season+'week-15-daily-market-ledger.json',{season:2026,week:15,games:[]});
 const stage=()=>prepareGrahamRollover({root,out});
 assert.throws(stage,/HANDOFF:15/);
 const finals=week=>write(root,season+'week-'+week+'-final-facts-test.json',{
   schema:1,season:2026,verifiedAt:new Date().toISOString(),marketViewed:false,
   weeks:[{week,games:read(root,week===15?prev:next).games.map(g=>({...g,state:'FINAL',homeScore:20,awayScore:7,sourceUrl:'https://example.org/test'}))}]});
 finals(15);
 assert.throws(stage,/SCHEDULE_BINDING_REQUIRED:16/);
 const next=season+'week-16-schedule-facts-20261222.json',s=read(root,prev);
 s.week=16;s.sourceUrl='https://www.nfl.com/schedules/2026/by-week/week-16';
 s.verifiedAt=new Date().toISOString();
 for(const g of s.games){
   g.gameKey=g.gameKey.replace('W15','W16');
   g.startTimePacific=new Date(Date.parse(g.startTimePacific)+7*86400000).toISOString();
 }
 write(root,next,s);
 const bytes=fs.readFileSync(path.join(root,next));
 const pin={season:2026,week:16,schema:1,marketViewed:false,stamp:'20261222',
   blobSha:createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')};
 write(root,season+'week-16-schedule-binding.json',pin);
 fs.appendFileSync(path.join(root,next),' ');
 assert.throws(stage,/SCHEDULE_BINDING/);
 write(root,next,s);
 assert.deepEqual(stage().weeks.map(w=>[w.week,w.provisional]),[[16,16]]);
 t.mock.timers.setTime(Date.parse('2026-12-29T16:00:00Z'));
 const late=()=>prepareGrahamRollover({root,out:out+'-late'});
 assert.throws(late,/REQUIRE_CURRENT_FINAL_FACTS/);
 finals(16);
 assert.equal(late().weeks[0].missed,16);
 assert.equal(read(root,manifest).week,15);
});
