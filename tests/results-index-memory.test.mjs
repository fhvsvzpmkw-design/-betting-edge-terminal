import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const stages = ['build-results-index', 'add-results-player-value', 'add-results-shadow-v2'];
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'results-memory-'));
const write = (file, data) => fs.writeFileSync(path.join(root, file), JSON.stringify(data));
try {
  // Either unbounded cache alone exceeds the child heap. Git compresses the
  // padding, while JSON.parse allocates it separately for each issued run.
  execFileSync('git', ['init', '-q'], {cwd:root});
  fs.mkdirSync(path.join(root, 'data/history/observations'), {recursive:true});
  fs.mkdirSync(path.join(root, 'data/history/runs'));
  const entries = [], runs = [], padding = 'x'.repeat(2 ** 20);
  for (let i=0; i<72; i++) {
    const generatedAt = new Date(Date.UTC(2026, 8, 6, 14, i)).toISOString();
    const id = String(i + 1), selectionKey = id + '|ml|home||';
    const market = {marketKey:'ml', updatedAt:generatedAt, odds:[{home:2.25, selectionKeys:{home:selectionKey}}]};
    const snapshot = {generatedAt, padding, events:[{id, bookmakers:{Bet365:[market]}}]};
    const snapshotBlobSha = execFileSync('git', ['hash-object', '-w', '--stdin'], {
      cwd:root, input:JSON.stringify(snapshot), encoding:'utf8'
    }).trim();
    entries.push({generatedAt, snapshotBlobSha});
    const sourceRun = 'data/history/runs/' + id + '.json';
    runs.push({path:sourceRun});
    const rec = {title:id, status:'PASS', book:'Bet365', feed:{eventId:id, marketKey:'ml', side:'home', selectionKey}};
    write(sourceRun, {padding, bankroll:100, ts:generatedAt, feedGeneratedAt:generatedAt, recs:[rec]});
    if (i % 2 === 0) write(sourceRun.replace('/runs/', '/observations/'), {
      kind:'issued-card-observations', sourceRun, recommendations:[{completion:{state:'complete', grade:'WIN'}}]
    });
  }
  write('data/history/odds-index.json', {entries});
  write('run-history.json', {runs});
  for (const stage of stages) {
    const script = fileURLToPath(new URL(`../tools/${stage}.mjs`, import.meta.url));
    execFileSync(process.execPath, ['--max-old-space-size=64', script], {cwd:root});
  }
  const index = JSON.parse(fs.readFileSync(path.join(root, 'data/history/results-index.json'), 'utf8'));
  assert.equal(index.cards.length, 72);
  assert.equal(index.coverage.pendingObservationCards, 36);
  assert.equal(index.priceAnalytics.netUnits, 45);
  assert.equal(index.decisionValueShadowV2.shadowRiskCad, 108);
  assert.equal(index.decisionValueShadowV2.shadowProfitLossCad, 135);
  index.cards.forEach((card, i) => {
    assert.equal(card.referenceFullUnitCad, 3);
    assert.equal(card.sourceRun, runs[i].path);
    assert.equal(card.analysisPrice.snapshotBlobSha, entries[i].snapshotBlobSha);
    assert.equal(card.analysisPrice.american, 125);
    assert.equal(card.grade, i % 2 ? null : 'WIN');
  });
  console.log('Results index preserved issued prices and settlements within 64 MiB heap.');
} finally {
  fs.rmSync(root, {recursive:true, force:true});
}
