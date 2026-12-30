#!/usr/bin/env bash
# Publish one local commit. Replay only its exact tree delta, and only over
# unrelated writes. This helper never collects odds or repeats a provider call.
set -euo pipefail
git diff --quiet && git diff --cached --quiet || { echo "Dirty checkout. Refusing to replay." >&2; exit 1; }
base=$(git rev-parse HEAD^)
candidate=$(git rev-parse HEAD)
mapfile -t paths < <(git diff --name-only "$base" "$candidate")
(("${#paths[@]}" > 0))
for path in "${paths[@]}"; do
  case "$path" in
    data/report-production/checkpoints/*.json|data/game-intelligence/current.json|data/game-intelligence/captures/*.json|data/v2/research.json) ;;
    *) echo "Unexpected V2 output $path" >&2; exit 1 ;;
  esac
done
for attempt in 1 2 3 4; do
  if git push origin HEAD:main; then
    git fetch --depth=1 origin main
    git diff --quiet "$candidate" FETCH_HEAD -- "${paths[@]}" || { echo "Remote V2 outputs changed" >&2; exit 1; }
    exit 0
  fi
  git fetch --depth=1 origin main
  head=$(git rev-parse FETCH_HEAD)
  if git diff --quiet "$candidate" "$head" -- "${paths[@]}"; then
    echo "Exact V2 output already present"
    git reset --hard "$head"
    exit 0
  fi
  if ! git diff --quiet "$base" "$head" -- "${paths[@]}" data/live-odds.json data/oddspapi-observer.json \
    data/odds-pull-receipts data/main-schedule.json data/game-intelligence/current.json data/ledger/public-ledger.json \
    data/report-production/checkpoints data/history/staging/report-bundle.json run-history.json v2 tools core research; then
    echo "V2 inputs or report changed. Preserve the newer work." >&2
    exit 1
  fi
  git reset --hard "$head"
  git restore --source="$candidate" --staged --worktree -- "${paths[@]}"
  git diff --cached --quiet "$candidate" -- "${paths[@]}"
  git commit -C "$candidate"
done
echo "Concurrent changes prevented verified V2 publication" >&2
exit 1
