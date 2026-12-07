# Verification record

Status on **7 December 2026**. This file distinguishes executed checks from planned checks; a runnable demo is not proof that paid providers or deployment work.

| Check                        | Evidence / status                                                                                                                                                                                                           |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install                      | `npm install` completed; lockfile committed                                                                                                                                                                                 |
| Production build             | `npm run build` passed on Node 26.7.0                                                                                                                                                                                       |
| TypeScript                   | `npm run typecheck` passed                                                                                                                                                                                                  |
| Unit/database tests          | `npm test`: 56 tests passed                                                                                                                                                                                                 |
| Real local Supabase          | `npm run test:integration` passed against Auth + PostgREST + Postgres 17                                                                                                                                                    |
| Synthetic fixtures           | `npm run eval` validated 14 scenarios; this is not an accuracy score                                                                                                                                                        |
| Desktop/mobile browser suite | Browser suite selectors updated; CLI suite not executed. Equivalent focused checks executed through the in-app browser on the isolated demo; see docs/UI.md                                                                 |
| Visual inspection            | Screenshots inspected at desktop, 390×844 and 320×568; source dialog, recall, navigation, send/stop and no horizontal overflow checked. No full screen-reader audit claimed                                                 |
| Actual model + Exa           | Real authenticated hosted chat with Exa + Gateway passed on both baseline and optimized deployments; 16 comparison requests plus one reverse-order control                                                                  |
| Paid model evaluation        | Paced 14-case runs completed: GPT-4.1 mini 12 automatic passes / 2 reviews; Gemini 2.5 Flash Lite 4 passes / 8 reviews / 2 errors. See docs/PERFORMANCE.md for scope and quality limits                                     |
| Hosted Supabase              | Hosted guest Auth, reservation, persistence, cross-thread exact-date recall and cross-user isolation passed; unauthenticated reads rejected on all three chat tables                                                        |
| Vercel deployment            | Production latency release READY in syd1; public production alias https://threadline-two-eta.vercel.app accepts API requests without Vercel sign-in. Immutable deployment URLs require a protection bypass for benchmarking |

The public source repository is [hellosatyajit/threadline](https://github.com/hellosatyajit/threadline). Its [Checks workflow](https://github.com/hellosatyajit/threadline/actions/workflows/checks.yml) installs from the lockfile, checks TypeScript, runs unit tests and fixture validation, and builds on Node 22.

## What the local integration proves

Disposable accounts exercised real Supabase anonymous sign-in, an atomic reservation, evidence insertion, answer finalization, and reading messages with nested sources. A second authenticated account could not see or alter the first account’s data. The production retrieval functions enumerated seven questions for a fixed Indian calendar day and excluded the next-day boundary, then retrieved full-text matches with neighboring context. Fixture accounts were deleted afterward. These checks made no paid API calls.

## Remaining acceptance checks

1. Run the full automated browser suite and a screen-reader audit. Focused desktop/mobile visual and keyboard checks were completed through the in-app browser; see docs/UI.md.
2. Expand semantic review beyond the narrow performance fixtures. Address the remaining GPT-4.1 mini temporal/correction cases; automatic checks do not prove answer correctness. The observed Gateway route quota is five model requests per minute.
3. Verify returning-user email sign-in and guest-to-email linking against the target Supabase configuration. Hosted API user isolation already passed.
4. Verify browser stop/disconnect and reload behavior, and hosted provider failure/rate-limit recovery. Hosted streaming, saved-answer equality, guest sign-in and cross-thread recall already passed at API level.
5. Confirm CI on the final submission commit and record the one-minute explanation video. `DESIGN.md` is present in the public repository.

## Search-routing regression

See [search-routing verification](docs/SEARCH-ROUTING.md). The original movie request reproduced a zero-search clarification on the baseline. The candidate requires a first search, returns evidence, and flags missing numbered citations. These checks do not prove full disambiguation or semantic support.

## Performance evidence

See [the performance report](docs/PERFORMANCE.md) and [individual measurements](docs/performance-results.json). The same-model hosted comparison showed 21–34% lower median first-text time and 23–41% lower completion time. Two samples per question/version do not establish p95 latency or isolate each optimization. Conversations were cleaned up; benchmark guest Auth identities remain. Browser rendering was not measured.

## Practical limits

The finalizer is attached to Next.js `after`, which is best-effort within the function lifetime. A hard process termination can leave a pending answer without its partial text; the user’s question and collected evidence have already been saved. Stale pending answers are shown as interrupted, not complete. Improving that guarantee would require periodic checkpoints or durable execution.

Citation-ID checks detect invented reference numbers, not unsupported reasoning. The optional model evaluation uses fixture-provided history rather than testing the full retrieval pipeline. The English routing heuristic and bounded keyword recall remain known sources of missed history.
