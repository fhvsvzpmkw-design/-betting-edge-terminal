#!/usr/bin/env bash
# Rebuild derived views from saved inputs only. The publisher owns issued cards.
set -euo pipefail
git config user.name betting-edge-bot
git config user.email actions@users.noreply.github.com
for attempt in 1 2 3 4; do
  git fetch --depth=1 origin main
  git reset --hard FETCH_HEAD
  report=$(node -p 'require("./run-history.json").runs.slice().sort((a,b)=>Date.parse(b.ts)-Date.parse(a.ts))[0].path')
  [[ "$report" =~ ^data/history/runs/[0-9-]+/[a-z_]+-[0-9]{6}\.json$ ]]
  git sparse-checkout add "/$report"
  node tools/build-pizza-plays.mjs
  node tools/build-pizza-plays.mjs --check
  git add -- data/pizza-plays.json data/history/pizza-plays
  # A more recent odds snapshot may still be waiting for research.
  if node -e 'const c=require("./data/game-intelligence/current.json"),f=require("./data/live-odds.json");process.exit(c.snapshotId&&c.feedGeneratedAt&&c.feedGeneratedAt===f.generatedAt?0:1)'; then
    node tools/build-game-board.mjs
    node - <<'JS'
const assert=require("node:assert/strict");
const c=require("./data/game-intelligence/current.json"),b=require("./data/game-intelligence/board.json");
assert.equal(b.snapshotId,c.snapshotId);
assert.equal(b.feedGeneratedAt,c.feedGeneratedAt);
assert.equal(b.decisionAuthority,false);
JS
    git add -- data/game-intelligence/board.json
  else
    echo "No matching capture yet. Preserve the existing research board."
  fi
  if git diff --cached --quiet; then exit 0; fi
  git commit -m "Synchronize current views from $report"
  if git push origin HEAD:main; then
    git fetch --depth=1 origin main
    git diff --exit-code --quiet HEAD FETCH_HEAD -- data/game-intelligence/board.json data/pizza-plays.json data/history/pizza-plays && exit 0
  fi
done
echo "Could not verify remote report views" >&2
exit 1
