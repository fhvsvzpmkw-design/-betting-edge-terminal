#!/usr/bin/env bash
# Called after a successful scheduled pull, with no provider key. Do not touch History.
set -euo pipefail
: "${GITHUB_RUN_ID:?}" "${RUNNER_TEMP:?}"
git sparse-checkout add '/v2/' '/assets/*.js' '/assets/*.mjs' '/assets/*.json' '/research/' '/core/' '/*.md' '/docs/*.md' '/data/*.json' '/data/ledger/public-ledger.json' '/data/walters/nfl/' '/data/v2/' '/data/game-intelligence/current.json' '/tests/start-slot-report.test.mjs' '/tests/review-slate.test.mjs'
state=$(node tools/receipt-intake.mjs "$GITHUB_RUN_ID" --state)
if [[ "$state" == skip ]]; then echo "No matching new receipt"; exit 0; fi
prefix=$(node -e 'const m=require("./data/live-odds.json").scheduleMeta; console.log(m.operatingDate.replaceAll("-","")+"-"+m.slot+"-"+m.plannedReportTime.replace(":","")+"-")')
git sparse-checkout add "/data/report-production/checkpoints/$prefix*" "/data/game-intelligence/captures/$(date -u +%F)/"
node --test v2/*.test.mjs tests/start-slot-report.test.mjs tests/review-slate.test.mjs
git config user.name betting-edge-bot
git config user.email actions@users.noreply.github.com
mkdir -p data/v2
review=$(mktemp -d "$RUNNER_TEMP/v2.XXXXXX")
if [[ "$state" == wait ]]; then
  if timeout 100 node tools/collect-game-intelligence.mjs; then
    file=$(node -e 'const c=require("./data/game-intelligence/current.json");console.log("data/game-intelligence/captures/"+c.collectedAt.slice(0,10)+"/"+c.snapshotId+".json")')
    git add --sparse -- "$file" data/game-intelligence/current.json
  else
    echo "::warning::Shared research incomplete. Preserve receipt intake."
    git restore --worktree -- data/game-intelligence/current.json
  fi
fi
draft=$(node tools/receipt-intake.mjs "$GITHUB_RUN_ID")
if [[ -n "$draft" ]]; then
  git add -- "$draft"
  test "$(git diff --cached --name-status -- "$draft")" = "$(printf 'A\t%s' "$draft")"
fi
if ! git diff --cached --quiet; then
  git commit -m "Save receipt-bound draft and pregame inputs for $GITHUB_RUN_ID"
  bash tools/push-v2-slot.sh
  git fetch --depth=1 origin main
  if [[ -n "$draft" ]]; then
    test "$(git rev-parse HEAD:"$draft")" = "$(git rev-parse FETCH_HEAD:"$draft")"
    echo "Verified unissued draft $draft"
  fi
fi
timeout 165 node v2/production.mjs "$review"
if [[ -s "$review/summary.json" ]]; then
  git add -- data/v2/research.json
  if ! git diff --cached --quiet; then
    git commit -m "Save Pinnacle V2 pregame brief for $GITHUB_RUN_ID"
    bash tools/push-v2-slot.sh
  fi
fi
