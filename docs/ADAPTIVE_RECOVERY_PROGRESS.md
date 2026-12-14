# Adaptive recovery progress

Updated 2026-12-14 UTC. Partial. See [baseline evidence](ADAPTIVE_RECOVERY_2026-12-13.md) and [acceptance criteria](ADAPTIVE_RECOVERY_PLAN.md). Preserve every issued record and all five schedules. Production takes priority. Check current main and existing job results before restarting anything.

1. Inventory through Dec 13 Morning found 75 exact feed receipts across 79 slots and one issued report. Reconcile subsequent slots separately. Never reconstruct unissued decisions as history.
2. Report production remains open. 5148736 added read-only triage and restricted retiming. Eight tests passed. Isolated Morning replay removed 78 obsolete selections and freeze refused the 60 unreviewed selections. Resume only a matching fresh checkpoint. Verify an actual issued report and live readback before closing.
3. Strategy experiments remain offline. 1dadb0e passed 16 checks. Walk-forward Brier improved from 0.229467 to 0.225200 across 472 games, but the 129-game return interval crossed zero. Keep current thresholds and collect later holdouts and closing lines.
4. Graham Week 13 was activated in 55b1d20 after 9b299f4. QB run 49164930985, report replay 49165029886 and reliability 49165030073 succeeded. Repository terminal CLOSED / NEVER_ISSUED. No retroactive numbers. Prior ATS audit found 178 comparisons and 16 exclusions. Week 14 activation still requires independent deployed readback and strict handoff.
5. Historical grading jobs 49132801642 and 49134437668 reproduced results blob 9436f691f4fe880dd19ef5ab0e640e501cbe0d59. Baseline 381 runs, 16,291 graded cards, zero unresolved. Guy and Meat Desk were checked. Pizza still depends on a new issued report. Reconcile later finals with the existing writer.
6. 84e69ce reduced historical rebuild memory, 10d7523 suppressed unchanged writes and 6d6132d restored 11/11 cross-midnight assessments. Measure reuse on the next issued run.
7. Use a single writer and targeted independent verification. Previous release checks passed 96 tests against the original baseline. Recheck changed paths on current main. Keep scheduled production separate from engineering.

## Next action

Check current active week first. If still Week 13, run node tools/graham-independent-readback.mjs --deployed-url https://vigwirelabs.com/data/walters/nfl/current-week-terminal.json and node tools/graham-weekly-completion.mjs --rollover-handoff --strict. If both pass, generate a fresh Week 14 packet with tools/prepare-graham-rollover.mjs (1e026d9), verify sources, expiry and every staged blob before activating the pointer last. Confirm QB workflow and deployed terminal separately. If blocked, continue independent report intake or grading work. Never retry a paid pull to fill history.
