#!/usr/bin/env bash
set -euo pipefail
helper=$PWD/tools/push-v2-slot.sh
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export GIT_AUTHOR_NAME=Test GIT_COMMITTER_NAME=Test GIT_AUTHOR_EMAIL=test@example.org GIT_COMMITTER_EMAIL=test@example.org
cd "$tmp"
git init --bare -q -b main upstream
git clone -q upstream other
cd other
mkdir -p data/v2
echo first >data/live-odds.json
echo old >data/v2/research.json
git add .
git commit -qm base
git push -q origin main
cd ..
for kind in unrelated same changed conflict; do
  git clone -q --depth=1 "file://$tmp/upstream" "$kind"
  echo "$kind" >"$kind/data/v2/research.json"
  git -C "$kind" commit -qam candidate
  case "$kind" in
    unrelated) echo parallel >other/other-file ;;
    same) echo same >other/data/v2/research.json ;;
    changed) echo changed >other/data/live-odds.json ;;
    conflict) echo newer >other/data/v2/research.json ;;
  esac
  git -C other add .
  git -C other commit -qm parallel
  git -C other push -q origin main
  if (cd "$kind"; bash "$helper"); then
    [[ "$kind" == unrelated || "$kind" == same ]]
    test "$(git --git-dir=upstream show main:data/v2/research.json)" = "$kind"
  else
    [[ "$kind" == changed || "$kind" == conflict ]]
    test "$(git --git-dir=upstream rev-parse main)" = "$(git -C other rev-parse HEAD)"
  fi
  git -C other pull -q --ff-only
  echo "PASS $kind"
done
