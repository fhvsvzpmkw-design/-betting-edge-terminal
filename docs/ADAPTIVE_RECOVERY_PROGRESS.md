# Adaptive recovery progress

Updated 2026-12-14 UTC. Partial. See [baseline evidence](ADAPTIVE_RECOVERY_2026-12-13.md) and [acceptance criteria](ADAPTIVE_RECOVERY_PLAN.md). Preserve every issued record and all five schedules. Production takes priority. Check current main and existing job results before restarting anything.

1. Inventory through Dec 13 Morning found 75 exact feed receipts across 79 slots and one issued report. Reconcile subsequent slots separately. Never reconstruct unissued decisions as history.
2. Report production remains open. 5148736 added read-only triage and restricted retiming. Eight tests passed. Isolated Morning replay removed 78 obsolete selections and freeze refused the 60 unreviewed selections. Resume only a matching fresh checkpoint. Verify an actual issued report and live readback before closing.
3. Strategy experiments remain offline. 1dadb0e passed 16 checks. Walk-forward Brier improved from 0.229467 to 0.225200 across 472 games, but the 129-game return interval crossed zero. Keep current thresholds and collect later holdouts and closing lines.
4. Graham Week 13 was activated in 55b1d20 after 9b299f4. QB run 49164930985, report replay 49165029886 and reliability 49165030073 succeeded. Repository terminal CLOSED / NEVER_ISSUED. No retroactive numbers. Prior ATS audit found 178 comparisons and 16 exclusions. Week 14 activation still requires independent deployed readback and strict handoff.
5. Historical grading jobs 49132801642 and 49134437668 reproduced results blob 9436f691f4fe880dd19ef5ab0e640e501cbe0d59. Baseline 381 runs, 16,291 graded cards, zero unresolved. Guy and Meat Desk were checked. Pizza still depends on a new issued report. Reconcile later finals with the existing writer.
6. 84e69ce reduced historical rebuild memory, 10d7523 suppressed unchanged writes and 6d6132d restored 11/11 cross-midnight assessments. Measure reuse on the next issued run.
7. Use a single writer and targeted independent verification. Previous release checks passed 96 tests against the original baseline. Recheck changed paths on current main. Keep scheduled production separate from engineering.

## December 14 UTC continuation

- Extended tools/recovery-audit.mjs through December 13 Late. 75/81 matching feeds, one issued report, 80 missing reports. December 13 Evening and Late lack receipts on main. Six missing direct grading receipts are covered by later cumulative scans. Do not backdate decisions or replay paid pulls.
- Intake 41a0eab adds tools/receipt-intake.mjs, an event-driven draft workflow, tests and operating instructions. Only a matching scheduled receipt can create a new unissued draft. GitHub 49208568166 passed its push tests. No live write verified until a future eligible collection. Check that the producer resumes it, reviews open contracts and verifies an issued report. Local replay required unavailable earlier Git objects, so 81a920e extended the full-history GitHub replay to these paths. Check 49208838355.
- Graham Week 13 deployed workflow 49208111482 and strict rollover passed. 33c2d14 staged Week 14, 14 source and four staged blobs verified. 9cb0b3f activated the pointer last. 2691a93 reconciled QB, ad4037f refreshed the terminal. Schedule and fair validation passed, 21 isolated QB tests and 22 controller, rollover and readback tests passed. Validated committed QB state and compared every independent field for all 15 games with isolated output. Only PIT-JAX had a number. Fourteen missed kickoffs have none. No historical decision was altered.
- Initial deadline run 49208483399 failed at customer verification. Check 49208483371 and 49208483372 and the Graham deployed terminal readback on this checkpoint commit. Repository readback alone cannot close deployment.

## Next action

Do not reactivate Week 14. Check the above runs and latest main. If deployed readback fails, compare the latest terminal against the live football fields via tools/graham-independent-readback.mjs --deployed-url https://vigwirelabs.com/data/walters/nfl/current-week-terminal.json before changing producers. Recover the remaining verified finals and investigate INITIAL_BASELINE_INCOMPLETE and WEEKLY_RATINGS_INCOMPLETE via data/walters/nfl/weekly-readiness.json. Week 7 learning is still 7/14. Never turn missed starts into issued numbers. Continue intake verification from the next eligible receipt.
