# December 13 recovery evidence

The baseline is Git revision 0e59ab8. Times and operating dates use America/Vancouver. The cut-off is the December 13 Morning slot. A task returning successfully does not prove that a report was issued.

## 1. Production inventory

[Exact gaps](recovery-baseline-2026-12-13.json) came from matching scheduled slots, receipts, the odds index, report paths and grading targets. From November 17, 75 of 79 slots had matching snapshots. Every matched feed hash was also checked against the original Git commit tree. The missing pulls were Late on November 30 and December 7, 8 and 9. The November 17 Morning report is the only issuance in the window. The public health endpoint confirmed 261117m083111. There are 78 missing reports, including the four missing feeds. No retrospective picks were created. The Results task also recorded failed runs on November 24 and 28 in the 25-run activity window.

Reproduce on the baseline with full Git history using `node tools/recovery-audit.mjs 2026-11-17 2026-12-13 2 --verify-trees`. The baseline's eight missing direct grading receipts distinguish calendar gaps from unresolved bets. Later cumulative passes include all older unsettled cards.

## 2. Engineering and publication

84e69ce bounded the caches in the results builder and both enrichment tools. 6d6132d added tools/start-slot-report.mjs, its tests and controller instructions. 3381582 added the collection handoff to docs/FIVE_TASK_OPERATIONS.md. Existing automation IDs, schedules and prompts are unchanged. Manual feed acceptance stays with the original controller.

Morning collection 49125461748 succeeded. The exact receipt and feed blob 54768499f8cfafc02b5b39e5433b3351492914d6 were bound at 09:16:17. The saved checkpoint at 936d76b has hash dbba74d85b6016fcc8d257f95533fb1d19691423. Revision 2 adds schedule metadata. Reopening produced the identical 23-game work plan with no warnings, 122 game forecast and 16 forecast capture reviews outstanding. This is an unissued draft. Preserve original clocks, check unstarted games and complete current price and personnel reviews before any decision.

GitHub run 49133026849 passed the full-history September 27 isolated replay through prepare, freeze, staging, publisher and exact report/sidecar readback. The real production archive was unchanged. The suite includes partial publication, identity, observation age, snapshot retention and recovery. No test receipt substitutes for a live report.

## 3. Strategy evaluation

2ad0392 added tools/strategy-holdout.mjs, its tests and [reproducible results](strategy-holdout-2026-12-13.json). All 1,540 frozen trial grades matched. The December 1 UTC split excludes 24 pending and 41 late or boundary cases. Among 191 forecast entries in 123 holdout events, the experimental source and sport correction improved Brier score from 0.243214 to 0.232888. The unfiltered hypothetical flat-risk return was −26.08%. The adjusted half-point filter returned −25.63%. Recent-form following returned +13.50% across 38 games with an approximate event-cluster interval of −17.53% to +44.54%. Only three forecast entries had late paired quotes, with a mean proxy of −2.76%. Actual close data is absent. Pinnacle remains context. Keep the correction offline and retest on a new chronological sample with stronger closing coverage. No production threshold changed.

## 4. Graham production and ATS

15ab78f added Week 13 and 14 schedules, 14 Week 13 finals and one Week 14 final under data/walters/nfl/2026. The two schedule and two final files retain the NFL sources and venue provenance. tools/graham-final-slate.mjs checks kickoff and duplicate identities. The strict Week 12 handoff passed. All 32 carried ratings matched their last source-backed toRating entries and the saved Week 12 copy. Both H4 inputs and the QB contract were operational and market-free. The rating ledger is dated November 5. Historical learning remains at 7 of 14 games for Week 7 into 8. Week 13 facts cover 14/14. Week 14 is deliberately incomplete at 1/15. No betting market data was used to construct schedule or final facts.

The separate comparison builder now records verified games missing pregame ledger entries as exclusions. Run 49132943610 published 3bb0eee. All 178 existing rows and strategy totals matched the earlier artifact exactly. Graham was 86–87–5 with no pending games. Exclusions increased from 1 to 16. GitHub Pages deployment 49133760546 succeeded. The live VigWire Labs JSON independently returned all 16 exclusions, 178 settled, zero pending and the same grades. No authentic archived line was found for those additional 15 games.

The active board remains Week 12. The live terminal confirmed the stale week. Run 49132943607 correctly failed the publication deadline. The manifest requires one-week steps and a verified QB and terminal publication before further advancement. A finished Week 13 has no timely board or pregame ledger. Current numerical production cannot treat every missed game as unpriced. A missed-week transition must preserve the empty ledger and unpriced games, then pass QB, decomposition and live readback before activating Week 14. No fabricated numbers, retrospective market pairing or pointer skip was used.

## 5. Grading and specialty desks

Run 49132757338 rebuilt the full results index. The only change at 67210b8 was generatedAt. All 381 reports, 16,291 cards, 7,202 selections and 1,456 events reconcile with zero unresolved items. The separate attribution job 49132757308 timed out after competing branch updates. Its verification passed twice. A separate local check of the published full-history index verified 7,184 linked cards, two adopted cards and unchanged decisions and performance. Pizza writer 49132757291 verified its archive and binding to the latest real report. The December 11 and 12 isolated scans each found zero new cards, no older pending events and no provider requests.

The December 11 recovery (49132801642, commit 0e3f0e5) and December 12 recovery (49134437668, commit 04460e8) succeeded in order. Both receipts under data/history/grading/receipts/ match index blob 9436f691f4fe880dd19ef5ab0e640e501cbe0d59. The backlog is clear through December 12. Six dates lack their own historical target receipt (November 18, 25, 29 and December 3, 6, 10). They have no issued reports and are covered by later cumulative scans. No synthetic daily receipts were added.

Live checks confirmed the December 13 Guy edition, December 13 published Meat Desk and watchlist. Pizza Plays remains tied to the November 17 report. Bill's pointer is still Week 7. Neither desk received an invented replacement. The live Guy edition is a status update. The December 13 value entry was WATCHING. Its separate calls ledger had three settled calls, most recently November 6. At 09:32 the 75-minute limit left no fresh shortlist. A future fresh run must review the shortlist before a new call. Jesse's pinned October 6 edition passed the archive test. The manual Crypto library and all independent writers were preserved. Resume Pizza only from a real issued report and Bill from his own supported inputs.

## 6. Work and usage

The 75 matched snapshots recorded 5,807 requestsUsed in total. No new odds pull was made in recovery. No account token or credit telemetry was available. The December 13 projection groups 138 contracts into 23 game reviews, with separate contract validation. In a replay of November 16 Late, the previous workload loader found zero prior records using the UTC timestamp and 11 using local time. The fixed tools/report-workload.mjs found the same 11 with either representation. Changed prices still trigger repricing. New days do not inherit assessments.

10d7523 added tools/lib/unchanged-results.mjs and tests/unchanged-results.test.mjs. The final writer preserves the previous file only when all bytes except the generation timestamp match. A 94,696,845-byte real index comparison passed, as did changed-price, grade and source-clock controls. Run 49133762368 confirmed that no results-index change needed publication. Successful grading receipts retain independent completion times.

## 7. Independent release review

The coordinator assigned separate Graham, grading, strategy and report-intake investigations, then an independent read-only reviewer. Engineers staged separate paths. Only the coordinator submitted changes. No recursive agents or additional schedules were created. For future recovery work, begin with one named question, add disjoint investigations only where consequential, stop expansion on capacity errors and keep publication with the existing writer. The limit is six workers.

The reviewer and coordinator independently passed 96 checks across intake (8), strategy (13), Graham (17), grading (7), desks (23) and reuse (28). Run `node tools/verify-recovery.mjs 0e59ab8` at clean revision 10d7523 with the baseline in Git history. Five further meter and runner checks passed. The release check guards issued history, observations, ledger data, schedule, live feed and customer assets. Verify the workflow receipts and public endpoints separately.
