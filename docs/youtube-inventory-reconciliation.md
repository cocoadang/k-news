# YouTube upload reconciliation and historical candidate inventory

This change reuses the existing official uploads API reconciliation, not a new
scheduler, paid caption service, or public-facing admin feature.

- In the unified caption pipeline, the already-scheduled regular six-hour slot
  now attempts the official 7-day upload reconciliation once per slot instead
  of once per Seoul calendar day. Retry-only and pilot jobs do not enumerate
  uploads. Failed channels are prioritized by their last successful check;
  concurrent metadata requests are limited to three channels, 3 pages and 7
  requests per channel per slot; a 45-second reconciliation deadline preserves
  time for captions, and a 429 stops new channel requests in that slot. Legacy
  non-unified callers retain once-daily reconciliation. The theoretical worst
  case is 77 metadata requests per slot (308 per four regular slots), not an
  estimate of current usage or a request to raise quota. No caption, speech,
  summary-budget, delivery, or Cloud Scheduler setting is changed.
- The manifest retains exact IDs even when metadata fails or duration/title
  filters block normal intake. API-confirmed live/scheduled or nonpublic rows
  are distinct from ambiguous duration/title and programme membership. The API
  alone does not classify Shorts reliably. Ambiguous IDs are not automatically
  given a transcript or published; verify official format before admitting a
  reviewed summary. No guessing from title-only content.
- The original programme activation/date rules remain in place for the live
  pipeline. Historical inventory starts **2020-01-01 KST**, independently of
  the production activation date and recent discovery window. It does not use
  the Crypto PLUS recent episode gate to define its historical denominator.
- Admin-only `/api/admin/wallstreet/library` returns the compact ID manifest,
  fresh publication status (actual public library, not a worker's 'sent' flag)
  and distinct pagination / manifest / publication completion status. The
  per-ID ledger preserves unresolved IDs across rolling windows and migration
  from the previous accepted-ID list. It fails closed at 12,000 IDs rather
  than silently evicting old unresolved candidates. The latest channel manifests retain their bounded ID lists even at capacity. Programme-title nonmatches are recorded separately from eligible misses. Changed groups are checkpointed before moving to the next group. Review capacity before
  extending; neither transcript bodies nor credentials are added to the ledger.
  Public `/api/youtube/summaries` remains unchanged.
- No newly found retrospective video is sent to Telegram by reconciliation.
  Automatic processing still requires verified source and existing budget.
  Existing public IDs are deduplicated.

## Historical manifest (read-only operator tool)

Only use an already authorized YouTube metadata credential, supplied by the
environment as `YOUTUBE_API_KEY`. This script never reads another credential,
calls a caption/AI/send endpoint, or writes a production database or schedule.
Inputs: one of the 11 configured channel IDs (shared programme channel is
enumerated once), a private local state file, and a captured response from the
public summaries API (`{"videos":[...]}`). Caller controls source and scope.

```sh
node ops/youtube-uploads-inventory.mjs UCiAM9aJjVTmhtYgj0cyTPzA wisdomtooth-state.json summaries.json 10 > wisdomtooth-report.json
node ops/youtube-uploads-inventory.mjs UCiAM9aJjVTmhtYgj0cyTPzA wisdomtooth-state.json summaries.json 1 --retry-metadata > wisdomtooth-report.json
```

The first command advances at most 10 pages with a durable checkpoint per page
(1 channel request plus at most 2 per page). Run again with the same state to
continue. Cursor errors are explicitly incomplete; a metadata failure preserves
all IDs from that page. Retry mode checks at most 50 previously unresolved IDs
per invocation. The report compares exact ready IDs, not titles; a complete
pagination is not a complete or eligible inventory. The denominator is always
null until separate official Videos/Shorts/Live/visibility/date evidence has
resolved format and programme membership. Exclusion for live historical
archives is not an assertion about otherwise ambiguous short/title cases.
The offline `outlook-inventory-ledger.mjs` verifies public UI witness evidence.
No source-less summaries are generated.

## Verification
`node --test server/wallstreet/uploadsDiscovery.test.mjs server/wallstreet/reconciliationLedger.test.mjs server/wallstreet/youtubeHistoricalInventory.test.mjs server/wallstreet/captionFlow.test.mjs`
includes real module imports with synthetic API responses, incomplete
pagination, metadata HTTP failure, duration/keyword ambiguity, activation
boundary, retained unresolved IDs, true publication vs worker state, and
deduplicated later regular-slot discovery. The tests do not assert live
end-to-end metadata access or actual source/summary completeness.

Gemini design review against the previous source snapshot (not the new private diff) called out channel fairness, ambiguous shared-programme filters, state compression and static-public-ID joins. The updated code prioritizes stale/never-attempted channels, distinguishes programme unmatched, stops after rate limits, and compares both static and dynamic public summaries. A 12,000-row synthetic compression test bounds incremental ledger size; this is not a live Firestore performance test. Long-term separate archive storage may be needed if state approaches capacity.
