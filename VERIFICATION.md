# Verification record

Status on **6 December 2026**. This file distinguishes executed checks from planned checks; a runnable demo is not proof that paid providers or deployment work.

| Check                        | Evidence / status                                                              |
| ---------------------------- | ------------------------------------------------------------------------------ |
| Install                      | `npm install` completed; lockfile committed                                    |
| Production build             | `npm run build` passed on Node 26.7.0                                          |
| TypeScript                   | `npm run typecheck` passed                                                     |
| Unit/database tests          | `npm test`: 26 tests passed                                                    |
| Real local Supabase          | `npm run test:integration` passed against Auth + PostgREST + Postgres 17       |
| Synthetic fixtures           | `npm run eval` validated 14 scenarios; this is not an accuracy score           |
| Desktop/mobile browser suite | Written but not run: browser access to the local preview was denied            |
| Visual inspection            | Pending browser access; no screenshot or accessibility pass claimed            |
| Actual model + Exa           | Pending API credentials; mocked-provider tests are not a live integration test |
| Paid model evaluation        | Not run; no measured quality, cost, or p50/p95 latency claimed                 |
| Hosted Supabase              | Pending target project and configuration                                       |
| Vercel deployment            | CLI authenticated; awaiting Vercel workspace choice and live configuration     |

The public source repository is [hellosatyajit/threadline](https://github.com/hellosatyajit/threadline). Its [Checks workflow](https://github.com/hellosatyajit/threadline/actions/workflows/checks.yml) installs from the lockfile, checks TypeScript, runs unit tests and fixture validation, and builds on Node 22.

## What the local integration proves

Disposable accounts exercised real Supabase anonymous sign-in, an atomic reservation, evidence insertion, answer finalization, and reading messages with nested sources. A second authenticated account could not see or alter the first account’s data. The production retrieval functions enumerated seven questions for a fixed Indian calendar day and excluded the next-day boundary, then retrieved full-text matches with neighboring context. Fixture accounts were deleted afterward. These checks made no paid API calls.

## Remaining acceptance checks

1. Review desktop and narrow-screen layouts; run the browser suite and inspect its screenshots. Check keyboard and screen-reader behavior, not just CSS bounds.
2. Configure the intended model and Exa. Run a real current-facts question and inspect every cited passage. Run the paid synthetic evaluation and review its semantic rubrics.
3. Verify returning-user email sign-in and guest-to-email linking against the target Supabase configuration. Check user isolation again on the hosted project.
4. Deploy to Vercel and verify streaming, stop/disconnect, reload persistence, cross-thread recall, provider failure, and rate-limit behavior.
5. Confirm the public repository is accessible, CI passes, and `DESIGN.md` is present before submitting.

## Practical limits

The finalizer is attached to Next.js `after`, which is best-effort within the function lifetime. A hard process termination can leave a pending answer without its partial text; the user’s question and collected evidence have already been saved. Stale pending answers are shown as interrupted, not complete. Improving that guarantee would require periodic checkpoints or durable execution.

Citation-ID checks detect invented reference numbers, not unsupported reasoning. The optional model evaluation uses fixture-provided history rather than testing the full retrieval pipeline. The English routing heuristic and bounded keyword recall remain known sources of missed history.
