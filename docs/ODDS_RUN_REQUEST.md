# Default report-start odds workflow

**December 17, 2026 pricing amendment for all lanes.** This overrides earlier collection, fallback and line-shopping instructions. Use only Pinnacle via OddsPapi v4. No Odds-API.io calls, prior-provider feed reuse, external odds fallback or alternate books. Independent sports research continues. Require a matching single-book feed and observer for new intake. Respect the task-owned request, existing receipt, freshness, duplicate and budget guards. Report missing sports or markets as unavailable. Never use a second copy of Pinnacle as corroboration. Existing historical reports and grading retain their original prices.


Each active ChatGPT report task initiates its own odds collection through `data/odds-run-request.json` on `main`. This is the default entry point to the existing `Refresh Betting Edge odds` collector. Do not wait for a separate odds timer or a user to press Run workflow. Legacy Cloudflare scheduled dispatches are rejected before collection.

Active reports are 06:00, 08:00, 09:30, 15:15 and 18:15 America/Vancouver. The canonical pulse identifies the slot only. No scheduled collection runs at the pulse. The report task requests the pull on startup. GitHub scheduled checks run at +7 and +32 minutes. When a dedicated Actions credential is configured, Cloudflare independently requests a missing_slot_check at +12 and +37 minutes through the existing collector workflow. Only the guarded slot reservation can initiate backup spending. The legacy cloudflare_scheduled mode stays rejected. Reject delayed checks outside their original slot. Both paths use the same concurrency group and receipt-bound draft intake. The Worker needs its existing GITHUB_ACTIONS_TOKEN with Actions dispatch access. Verify actual dispatch and matching receipt before claiming recovery. No backup can perform human judgment or independently issue recommendations. Check main for an existing reservation, manual feed, receipt and active job first. Follow an existing reservation through collection and intake. Keep actual request, start, save and issue timestamps. All five slots are active starting December 18, 2026.

## Default first step for each report

After resolving the Main lane and before binding inputs or broad research, inspect `data/live-odds.json`, `data/odds-pull-receipts/<Vancouver-date>.json`, and the latest request and exact-slot Actions run. Reuse a normally usable feed for an already fulfilled slot, or an eligible fresh manual feed under the shared authority. Otherwise request this slot's primary pull once when it is unfulfilled and no matching request/run already exists. Do not wait to declare a missed pull first.

Use a fresh `requestedAt` and a unique `requestId`. Resolve `scheduledAt` as that date's exact canonical pulse with the actual America/Vancouver UTC offset. The existing `scheduled_recovery` enum and `report-task-recovery` provenance remain compatibility names for this default method. Replace every example value with the actual lane/date/clock:

**November 1 timezone repair:** B.C. remains on UTC-7 after March 2026. The odds workflow now installs current Node 24 rather than relying on Ubuntu's preinstalled Node/timezone data, and the shared schedule loader verifies both the new winter clock and historical PST before provider access. Generate the exact request with `node tools/odds-run-request.mjs create --report-time <HH:MM>` using the expected Main report time, then commit its complete JSON bytes. The command uses the actual current clock and canonical pulse, validates the unchanged 10-minute/75-minute windows, and avoids manually guessing `-07:00` or `-08:00`. A stale host fails with `VANCOUVER_TIMEZONE_DATA_OUTDATED`; use the configured runtime before constructing or resolving the request. Task schedules, provider budgets, deduplication and report freshness remain unchanged.

```json
{
  "schema": 1,
  "requestId": "2026-10-19-open-primary-unique-id",
  "mode": "scheduled_recovery",
  "requestedAt": "2026-10-19T06:00:00-07:00",
  "scheduledAt": "2026-10-19T05:50:00-07:00",
  "operatingDate": "2026-10-19",
  "canonicalSlot": 1
}
```

Create the file if absent; otherwise fetch its current blob SHA and replace it with the connected GitHub file tool. The workflow validates exact request bytes from the triggering commit. Requests must be at most 10 minutes old when resolved; scheduled requests must match a current-day canonical pulse within 75 minutes. Concurrency and durable slot receipts suppress duplicate collection. Preserve the three active slots and two historical identities, quote freshness, exact identity, provider budgets, research and publication gates.

Inspect the Actions run for the exact request commit and wait in bounded checks. Never submit another request while that run is queued or running. Independently verify saved feed bytes/blob SHA, actual `generatedAt`, date, canonical slot, provider errors/coverage, and matching slot receipt/workflow run ID before rebuilding report inputs. If deduplication skips collection, verify the fulfilled feed is usable. An accepted request, green skipped job or saved partial snapshot alone is not a complete pull.

If collection or publication fails, preserve the request and checkpoint and inspect the actual failed step. A partial/HTTP429 snapshot or a failed run after API spending does not authorize automatic repeat collection; inspect provider diagnostics and its returned reset. Durable receipt absence after a failed job does not prove that no API requests were spent. Do not loop requests, manufacture freshness, change lanes or ask for a routine manual pull. Report the concrete limitation and keep the report task enabled.

## An explicitly requested manual pull

An intentional on-demand pull uses `mode: "manual"`, a fresh `requestedAt` and a unique `requestId`, or the existing manual Run workflow button. It retains normal manual provenance and existing quota constraints. Report tasks use the slot-bound scheduled mode above.

## Verification status

The November 1 clock repair passed all eight relevant GitHub checks and live Main request [e307e31](https://github.com/fhvsvzpmkw-design/-betting-edge-terminal/commit/e307e31ffbdec13257a7c55020e5b5a91263ce30). [Workflow 41321966179](https://github.com/fhvsvzpmkw-design/-betting-edge-terminal/actions/runs/41321966179) installed the current runtime, passed the clock/request/duplicate gates, collected both books and Pinnacle with zero errors, and saved the matching slot-2 feed/receipt. The independently verified feed was generated at 08:36:51 Vancouver; 245 qualified benchmark markets and 3/250 estimated monthly OddsPapi usage were saved. This verifies acquisition recovery, not exact-time scheduling, completed analysis or report publication. The earlier October 18 HTTP429 test and November 1 Open failure remain historical failures; they are not rewritten as successful pulls.

At 18:58 Vancouver the early standby dispatches vigscope-closeout.yml. It reads dated receipts and issued history only. A missing receipt and issue together fail that check. An unissued receipt needs verification for empty slate or unfinished review. This never authorizes a pull or publication.

The early standby includes two extra dawn checks at 04:47 and 06:47 UTC for multi-hour scheduler delays and normally starts 277 minutes before each report to absorb delayed starts. Late starts waiting on the previous UTC date. A maintenance push to the standby workflow can explicitly arm an exact dated report within 310 minutes using the commit title Arm standby YYYY-MM-DDTHH:MMZ. Ordinary edits do not arm it. This changes no eligibility or collection time. It waits until +5, +12 and +37 minutes and uses the GitHub workflow token to start only the same missing-slot check. The first task always owns initial collection. Standby never runs a manual pull. A late start skips expired checks. It still depends on GitHub scheduling and Actions availability. Cloudflare remains dormant without the dedicated binding. Do not use the private ledger token for dispatch. Live verification of 49452115800 and 49452125564 on Dec 14 confirmed the standby dispatch and correct detection of two missing collections. On December 29 the 09:30 backup issued a partial report under collection 52565825142.
