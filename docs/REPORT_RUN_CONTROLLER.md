# Main report controller

Operational entry point: `tools/report-run.mjs`. Analytical rules live in the shared scheduled authority and domain validators; this page documents commands only. All paths below are examples. Run from a current checkout of authoritative main with full history for pinned source blobs.

## Start or resume

Once the scheduled recovery collection has landed on authoritative main and its workflow succeeds, use the lane's actual scheduled time in a current Node 24 checkout. For example, for Morning run

```
node tools/start-slot-report.mjs --report-time 08:00
```

Use 15:15 for Main and 18:15 for Late. The helper reads committed inputs, checks the exact same-day receipt and actual snapshot age, runs the workload projection, and starts a local controller draft. Each available contract starts unfinished. This command spends no odds quota and makes no remote write. Immediately persist and remotely verify the returned checkpoint, then run the printed `next` command and complete the event reviews below. Repeating intake with the same bound feed reopens the saved checkpoint without refreshing it. After a feed change, use `status` and `next` directly for a previously accepted checkpoint. Keep the original snapshot clock and retime to actual issuance before validation. A mismatch requires checking the existing request and workflow before any further collection.

For an eligible manual feed or a custom draft, retain the following standard controller path. Use the actual report timestamp and expected Main lane with `report-inputs.mjs`. Construct the initial report/schema-3 sidecar from exact authority, source and ledger bindings. This is still a research producer task; the controller does not invent draft evidence.

```
node tools/report-inputs.mjs --at <actual-ISO-timestamp> --report-time <HH:MM>
node tools/report-run.mjs start --checkpoint data/report-production/checkpoints/<run-id>.json --report /tmp/report.json --sidecar /tmp/sidecar.json
node tools/report-run.mjs status --checkpoint data/report-production/checkpoints/<run-id>.json
node tools/report-run.mjs next --checkpoint data/report-production/checkpoints/<run-id>.json
node tools/report-run.mjs next --checkpoint data/report-production/checkpoints/<run-id>.json --event-id <event-id>
```

Persist the exact initial checkpoint to its connected repository path immediately after `start` and verify the remote blob before broad event research. This initial save and the existing per-event saves are routine writes already authorized by the user. Use the current scheduled authority's execution-authorization and failure-recovery rules; a connection/approval error does not authorize disabling the recurring task.

Choose a unique run ID using the operating date, slot and actual issue clock. `start` refuses to overwrite an existing run. The status response gives the current revision. Mutations require `--expected-revision <current-revision>`; stale updates fail without replacing the checkpoint. The entire draft is saved atomically under one checkpoint. There is no model API call in these commands.

The initial `report-inputs` view includes `pinnacleCoverage`: exact-reference counts by sport, skipped categories and collection errors. Event detail supplies failed match reasons at each executable quote. It uses the same exact-market matcher as assessment, including NHL settlement definitions and freshness. Inspect gaps before research; acquisition coverage is not completed analysis or issuance clearance.

The `completion` object in every controller response separates analysis, final validation and durable publication. EVALUATED counts are draft assessments until the exact frozen candidate passes its gates; saved event reviews never turn unfinished selections into completed analysis. The event detail preserves exact `missingResearch` codes. Same-day source observations from earlier committed, unpublished checkpoints appear as explicitly unissued leads with their original checkpoint path/blob; recheck applicability before use. No old grade, fair, stake or clearance is inherited, and this route never supplies published-decision lineage.

`next` also exposes captured forecasts awaiting actual applicability review on events with completed market cards. `next --event-id` includes the latest immutable record IDs, probabilities, native units, original observation times and exact selection questions. Review the actual exported capture and append genuine revalidations or explicit shortfalls; the queue never creates eligibility. Decision completion and outstanding forecast review counts remain separate, and completed qualified cards may still publish.

## Slate-focused workload and staffing

From November 12, 2026, read the workload in report-inputs and the normal next/prepare work plan. The same checkpoint stores a compact gameAssessments reference when an event is saved. It compares current contract/price/fact/forecast/benchmark content with the prior saved game review; refreshed timestamps alone do not restart broad research.

Use INITIAL_REVIEW for a new game, RESUME_REVIEW for saved unfinished work, REPRICE for changed prices, TARGETED_RESEARCH for changed facts/contracts/forecasts, and REVALIDATE for unchanged reasoning. Every route still checks original clocks, current applicability, exact quotes and named rechecks. Nothing in the workload copies a grade, fair, stake, personnel clearance or publication approval.

Main starts with the coordinator and zero workers at every slot. Up to six priced games use one analyst. Larger slates may use at most one targeted read-only worker for a consequential named question. No routine zero-worker activity receipt is required. The current scheduled authority and data/research-agents/policy.json supersede the old slot-based staffing and exhaustive source-catalogue instructions.

Use the existing event facts across moneyline/spread/total and Guy's relevant shortlist. Open another source for a specific consequential gap or conflict. Keep the full current inventory and source-bound exact decisions; a source catalogue is not a compulsory research queue.

## Delayed intake and contract triage

For an untouched draft delayed before its first event review, reconcile already-started games once before reviewing the remaining slate. Use actual Vancouver time with the same ISO offset representation as the initial timestamp.

```
node tools/report-run.mjs retime-intake --checkpoint <checkpoint> --expected-revision <revision> --at <actual-local-ISO-timestamp>
node tools/report-run.mjs triage --checkpoint <checkpoint>
```

The optional first command validates the old and retained inventories against the exact saved feed. It records excluded event IDs and the number of removed selections, preserves source clocks and snapshot acceptance, and refuses reviewed or decided work. Persist and verify the updated checkpoint. After any event review use ordinary `retime` with manual reconciliation as described below.

Read-only `triage` groups pending source checks by event and lists the bound American prices, exact contract identifiers and pending source matches. Spread lines are home-oriented. Its started list uses the actual clock. No source match grants current applicability, settlement compatibility, personnel clearance, or price confirmation. Use `next --event-id` and record genuine reviews before preparing.

## Work one event and save

`completion.continuationRequired` distinguishes unfinished producer reviews and undocumented blockers from recorded source shortfalls. Publication does not clear it. Read `remainingWork` by sport and the exact next event plan before stopping. `prepare` returns `preparation.workPlan`, including the next event, so fixing the first event's schema does not hide the unreviewed slate. These are diagnostics and routing instructions; all existing evidence and publication gates still apply.

From November 7 at 13:10 Pacific (`2026-11-07T20:10:00Z`), publication completion includes the exact-current candidate review, even when its receipt uses a source/personnel-gap label. Controller health can also disclose these gaps in older saved runs without changing their issued metadata or bytes. A current candidate matches the report/feed, selection, receipt state and exact assessed quote; standalone aggregate counts or stale diagnostics do not supply completion work. `research.unfinished` uses the same controller classification. The existing work queue advances current required candidate reviews before repeatedly revisiting recorded shortfalls, preserving Sunday early-NFL priority and start-time order within each group. A genuine completed source shortfall does not force an unchanged-source retry. Partial publication remains permitted; these corrections add no report-wide gate, new task or odds pull.

On Sunday before 10:00 PT, `nextEventId` prioritizes the unstarted early NFL group, then returns to the full queue. Within that group, initial current-candidate reviews precede residual dependencies in already reviewed games. Save each supported event, advance past its named remaining dependencies, and revisit those after the initial sweep. Do not treat a partial publication as a completed task; preserve the frozen candidate and use a new actual-time continuation when additional eligible work remains.

In the work plan, `completionState` describes completed decisions only. Read `reviewCompletionState` and `capturedForecastReviewsPending` separately; completed market decisions can coexist with unperformed forecast reviews. Resolve or disclose that remaining review work before describing the event as fully reviewed. `SOURCE_ORIGIN_ATTRIBUTION` in the card review flags known ESPN reporting facts attached to another publisher or labelled official; correct the source in the current draft using the actually checked reporting URL and original time.

```
node tools/report-run.mjs export --checkpoint <checkpoint> --output-dir /tmp/betting-edge-draft
# Perform real research and edit the exported draft report and sidecar.
node tools/report-run.mjs checkpoint --checkpoint <checkpoint> --expected-revision <revision> --event-id <event-id> --report /tmp/betting-edge-draft/report.json --sidecar /tmp/betting-edge-draft/sidecar.json
```

Keep event facts and their original sources together; all exact selection decisions still require their own binding. The existing evidence assembler synchronizes derived copies. Commit the checkpoint's complete serialized bytes after each event using the connected repository; verify the returned blob SHA. Read current remote checkpoint before resuming. A checkpoint commit is not a publication trigger. For new reports from the noon September 27 cutover, stored advisory audits contain counts and diagnostics rather than duplicated full research queues. Original source evidence, exact decisions and candidate assessments remain available; regenerate detailed advisory views in code. Never print the full checkpoint into conversation; commands emit compact status and event work plans.

Feed and lane are immutable within a run. Before final preparation, advance the unfrozen draft to actual issuance time with:

From the October 20 correction, `oddsSnapshot` records the feed accepted at the actual saved run start, with exact SHA, generated time and lane. The 75-minute input test is made against that acceptance, so a valid scheduled run can finish after 75 minutes without a second pull. Event eligibility and actual issuance remain current. Retiming never resets snapshot acceptance. A resumed unfrozen older checkpoint uses its preserved original start, not the recovery clock. The publisher checks the binding against the producer start and sidecar provenance; source clocks, quote-age limits and every analytical gate remain intact.

```
node tools/report-run.mjs retime --checkpoint <checkpoint> --expected-revision <revision> --at <actual-ISO-timestamp>
```

This advances only the report clock and derived paths; it never changes source/quote observation times. It resets preparation and validation. Reconcile the full inventory at the new time, remove newly started/ineligible events, and revalidate evidence before preparing/freezing. Backdating or moving to another operating day is rejected. A new feed binding or a frozen candidate requires a new run, with prior evidence explicitly revalidated as leads. Retain older checkpoints for audit; they do not become issued History.

Controller `completion.forecastReviewHandoff` now shows retained-event captures whose applicability reviews do not bind to the current report time, including immediately after `retime`. Its `BINDINGS_PRESENT` state checks that binding only, not source eligibility. Read `forecastReviewNotice` and the existing event work plan, export the retimed draft, perform the actual current applicability review, then save the event before final preparation. Do not automatically change `forReportAt`, original observations or prior approvals. A recorded source shortfall and zero receipt-level `RESEARCH_INCOMPLETE` counts do not certify that captured forecasts were reviewed. Preserve frozen/issued bytes and disclose any archived review gap; this feedback creates no publication gate or unchanged-source retry loop.

## Prepare, freeze and stage

For reports from October 8, 2026 at 14:30:43 Pacific, the freeze and triggering-commit extractor require saved `checkpoint --event-id` reviews for every issued-decision event. An available board needs at least one actual saved event review. This verifies execution of the existing review loop; it does not require every selection to finish, force a decision, or prevent an empty slate. The controller supplies the trace automatically. If it identifies missing reviews, export and complete those reviews while the draft is unfrozen, checkpoint each event, retime to actual issuance, then prepare/freeze normally. Never fabricate trace entries.

Saved event-review timestamps must not be later than the candidate's issuance timestamp. Finish event-specific checkpoints before the final actual-time retime. After retiming, genuinely review current applicability and reconcile eligibility, then save final assembly with `checkpoint` without `--event-id` when no new event research was performed. Existing event traces remain intact. If a new event review is required, save its real trace and advance actual issuance afterward; never edit trace times or backdate research to satisfy this ordering.

From October 1, 2026 at 18:47:44 Pacific, `start` and `checkpoint` route standard typed `forecastCapture` inputs from MODEL findings/attempts or `forecastEvidence.pendingCaptures` into the immutable forecast record set. They attach current `forecastReview` metadata without changing decisions, fair or stake. See `docs/FORECAST_LEAD_ROUTING.md`. Checkpoint a newly found field, export the updated draft, then use that exact reviewed record for the producer's BET/LEAN assessment. `next --event-id` includes unresolved `forecastCaptureReviews`; known positive model points cannot disappear behind an unfavorable market screen. `prepare` repeats intake safely and checks final completion. An existing capture is idempotent; a changed immutable ID or future/wrong-event observation fails rather than being repaired silently.

`node tools/report-run.mjs diagnose --checkpoint <checkpoint>` runs all fourteen candidate gates on temporary copies and returns every failure without changing the checkpoint. `prepare` records the same diagnostics after evidence assembly and normalization. Inspect all actual failures in one pass before freezing. These diagnostics grant no publication clearance; the normal freeze, staged publisher and readback checks remain mandatory.

```
node tools/report-run.mjs prepare --checkpoint <checkpoint> --expected-revision <revision>
# Inspect reported deferrals; complete recoverable work or retain honest blockers.
node tools/report-run.mjs freeze --checkpoint <checkpoint> --expected-revision <revision>
node tools/report-run.mjs stage --checkpoint <checkpoint> --expected-revision <revision>
```

Use the new revision returned by each mutation. Preparation changes only unfrozen drafts using existing evidence assembly and normalization. Freeze runs every candidate gate in the shared pipeline and seals the exact staging bytes with a Git blob hash. Stage revalidates current history/policy and writes `data/history/staging/report-bundle.json`. Commit only those exact bytes for publication; verify the remote blob matches the seal. Persist the updated checkpoint separately or in the same commit. Frozen retries use identical bytes. Never change a frozen candidate to suppress a failed gate.

The staged publisher reads the bundle from the commit that triggered that workflow. Only it writes report History. The old `report-history.yml` publisher is retired and now verifies History only.

### Large-document transfer

The controller serializes every field as compact JSON, then automatically compresses checkpoints and staging documents over 256 KiB when compression reduces their size. Removing formatting whitespace does not remove or deduplicate any selection, receipt, source or evidence field. Existing plain and pretty-JSON gzip documents remain readable, and an existing frozen serialized bundle retains its exact original bytes and seal. `BETTING_EDGE_GZIP_JSON_V1` carries gzip/base64 bytes, their original length and SHA-256. Reading a checkpoint or extracting the exact triggering staging commit verifies integrity before restoring the full ordinary document. Legacy plain JSON remains readable. Issued reports and sidecars retain their ordinary schemas.

Commit the complete file written by the controller without decoding it. Verify its Git blob SHA; `status` reports transferred `checkpointBytes` separately from `checkpointDecodedBytes`, and the frozen receipt reports the exact staging blob and byte size. Use controller `export` to inspect the full draft locally. Do not print or reconstruct large documents through the conversation. A frozen checkpoint keeps one sealed candidate copy and restores its full report/sidecar on read; retries reuse the original serialized bytes across runtimes.

A connector size/transfer failure does not authorize removing selections, decisions or evidence, or replacing the candidate with a smaller market subset. Preserve the saved checkpoint and sealed candidate; retry the exact files with authenticated Git or the Git-data API. If transfer remains unavailable, report the publication failure and retained work truthfully. Research gaps remain selection-specific and separate from transport failures.

## Confirm publication

After the staging workflow succeeds, fetch authoritative main, preserve/reload the checkpoint, then:

```
node tools/report-run.mjs readback --checkpoint <checkpoint> --expected-revision <revision>
```

Read-back requires the exact indexed report and sidecar, compares frozen decisions and research evidence, and runs the shared checks plus meter validation. Persist its receipt. Only then report successful publication and the report link. Local staging, a GitHub dispatch response or a checkpoint phase alone does not prove remote publication.

## Failures and measurement

A failed command leaves the last checkpoint intact. Its JSON error identifies the failed gate and completed gate receipts. Mutating commands acquire an exclusive process mutex at `os.tmpdir()/betting-edge-report-locks/<SHA-256-of-canonical-absolute-checkpoint-path>.lock`; `checkpointLockPath()` returns its exact path. The mutex records PID, start time and checkpoint, and the acquiring process closes/unlinks it in `finally`, including on action failures. A killed process may leave this temporary lock: inspect its metadata and confirm no producer is running before removing it. Never auto-delete a live or merely old lock. Historical adjacent `<checkpoint>.lock` artifacts are not used or removed by the controller. The local mutex and existing saved revision checks protect the local producer; remote commits still require current checkpoint/revision inspection, expected-head branch updates and exact blob readback. A stale revision or changed frozen hash requires investigation, not an overwrite.

Status distinguishes phase, decision counts, evaluated/blocked receipt counts, checkpoint byte size, per-command duration and gate timings. These are operational measurements, not model credit accounting. The tool has no access to account usage telemetry. Durable publication and settled predictive performance remain separate measures.

Roll back orchestration by reverting this release's controller/task entry-point changes and restoring the preceding task template. Do not roll back issued reports or grading. Keep the single-publisher boundary and exact candidate binding when rolling back.
