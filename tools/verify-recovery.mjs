// Read-only release check. The reviewer runs this separately from patch authors.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
const [base,head='HEAD']=process.argv.slice(2);
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
assert.match(base||'',/^[0-9a-f]{7,40}$/);
assert.equal(git('rev-parse',head),git('rev-parse','HEAD'),'Review a checkout of the deployed candidate');
git('merge-base','--is-ancestor',base,head);
git('diff','--quiet',head,'--','tools','tests','docs');
assert.equal(git('ls-files','--others','--exclude-standard','--','tools','tests','docs'),'','Untracked review inputs');
const protectedPaths=['run-history.json','data/history/runs','data/history/research-fit','data/history/observations',
  'data/ledger','data/bet-history-public.json','data/main-schedule.json','data/history/pizza-plays',
  'data/odds-run-request.json','data/live-odds.json','assets','runner.html','index.html'];
const changes=git('diff','--name-only',base,head,'--',...protectedPaths);
assert.equal(changes,'','Unexpected production changes. Inspect before release: '+changes);
const groups={
  intake:['start-slot-report','report-inputs','report-snapshot','report-history-verification','partial-research-publication','card-evidence-identity','pinnacle-observation-freshness'],
  strategy:['strategy-holdout','strategy-research'],
  graham:['graham-final-slate-identity','graham-weekly-production','graham-current-readiness-scope','graham-value-publish','vigscope-value-v2'],
  grading:['unchanged-results','results-index-memory','card-grading-recovery','card-grading-publish','card-grading-identity-corrections','results-index-storage','results-index-quote-observation'],
  desks:['guy-daily-selection','guy-daily-publication','pizza-publication','bill-weston-weekly','lou-vega-counter','syndicate-hotline-completeness'],
  reuse:['slate-workload','game-selection-policy','main-schedule','scheduled-report-authority']
};
for(const [scope,names] of Object.entries(groups)){
  const files=names.map(name=>'tests/'+name+'.test.mjs');
  assert(files.every(p=>existsSync(p)),scope);
  console.log('Checking',scope);
  execFileSync(process.execPath,['--test','--test-concurrency=2',...files],{stdio:'inherit'});
}
console.log('Protected paths unchanged and scoped regressions passed. Verify remote receipts and live output separately.');
