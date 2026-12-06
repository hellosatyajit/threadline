# Measured latency improvement

The optimized implementation reduced median time to first answer text by **21–34%** and completion time by **23–41%** in this small hosted comparison. Both versions used **GPT-4.1 mini**, the same Vercel AI Gateway, Exa, and Supabase project. These results compare Threadline against its previous implementation, not against Scira's live service.

## Results

Two requests per question type per version; medians in seconds (with two samples, median equals mean). Completion includes the SSE stream closing after answer persistence. Setup of the disposable conversations is excluded.

| Question type                 | Old first text | New first text | Reduction | Old completion | New completion | Reduction |
| ----------------------------- | -------------: | -------------: | --------: | -------------: | -------------: | --------: |
| Stable knowledge, no search   |           3.44 |           2.72 |       21% |           4.70 |           3.63 |       23% |
| Official documentation search |           7.12 |           5.45 |       24% |           9.45 |           6.79 |       28% |
| Fresh pricing search          |           8.72 |           5.79 |       34% |          10.83 |           6.51 |       40% |
| Dated cross-thread recall     |           5.26 |           3.45 |       34% |           6.46 |           3.82 |       41% |

[Individual timings, answers, checks, token counts, and public source URLs](performance-results.json) are included for inspection. Full provider excerpts remain in ignored local benchmark reports. Baseline commit: `ee97893ea80dfa8a83aa6d537307abe1cf000c92`.

All 16 requests passed narrow automatic checks: stream/persisted-answer equality, completion, nonempty answers, valid citation IDs, sources for search questions, expected recalled entities and budget, and no search for stable knowledge or pure recall. Manual inspection of the pricing answers against saved official passages supported the starting **USD 25/month** Pro price and relevant compute qualification. These checks do not establish full semantic accuracy.

## What changed

- **Database locality:** Vercel functions moved from `iad1` to `syd1`, near the existing Sydney Supabase database. Authentication and multiple database round trips sit on the critical path. Recent-history reads now overlap the authenticated turn reservation.
- **Search retrieval:** ordinary research uses Exa Lite cached highlights. Current prices, availability, news and revalidation use Auto with a fresh fetch request and a bounded five-second crawl wait. Pricing/revalidation cannot be downgraded by the model's tool arguments. Cached fallback remains possible and is disclosed.
- **Smaller model context:** send query-relevant excerpts while saving those exact excerpts plus bounded extra context for inspection. Average input tokens fell from **8,952 to 3,552 (60%)** for documentation and **7,821 to 3,679 (53%)** for pricing.
- **Less unnecessary work:** skip old source retrieval for pure recall; bypass model planning for narrowly recognized exact-date questions; normally allow one search round for simple questions, with a second available for comparisons, revalidation, or recovery. The sole tool remains `web_search`, with the existing six-query cap.
- **Visible progress:** display the submitted question immediately, emit saved sources as each query completes, and distinguish searching from writing. Browser Performance entries now measure first text and completion from submit. The UI effect was not browser-measured.
- **Instrumentation:** record authentication, reservation, history planning/retrieval, search, evidence writes, model latency and usage; log final-save time after persistence.

Candidate cached documentation searches took **343/369 ms**, with evidence saves of **34/77 ms**. Fresh pricing searches took **2,868/2,021 ms**, both using fresh mode. Database reservations were roughly **50–110 ms**. Model variability remains material: one documentation answering call took **3,750 ms** to first model output versus **617 ms** on the other run.

The dated-recall benchmark includes an extra instruction and therefore still uses model planning. A separate exact “What did I ask you today?” hosted smoke test exercised the deterministic route: **4 ms planning**, one answering model call, and **1,399 ms server completion**, with persistence and cross-user isolation checked. That is not a paired latency comparison.

## Controls and limits

The baseline batch ran before the candidate batch. Afterward, one more documentation request to the original immutable deployment took **8,414 ms** to first text and **10,159 ms** to completion, passing its checks. This weakens a simple cache-warming explanation; it does not isolate individual changes or eliminate time-varying provider load.

There are only two samples per cell. Cold starts, provider caches, search results, output length, and model load were uncontrolled. One candidate documentation request took 6,809 ms to first text, close to the faster baseline sample of 6,803 ms; not every request improved. There is **no p95, load-test, or statistical-significance claim**. API SSE timings were measured from the same developer machine. Conversation creation, browser rendering, and optimistic UI improvements are outside these measurements. Compare client timings: the old server timer excluded authentication/reservation while the new timer includes them.

No claim is made that Threadline matches Scira's speed; that would require matched live prompts, models and measurement conditions.

## Model choice

We retained GPT-4.1 mini to isolate the architecture comparison. In a separate 14-case synthetic evaluation with oracle history and recorded sources, it passed 12 automatic check sets, with two requiring review (missing citations/overconfidence on a historical pricing case and unnecessary clarification when correcting an earlier answer).

Gemini 2.5 Flash Lite was also tried with the current prompts/harness: **4 passes, 8 requiring review, 2 errors**. Failures included missed searches, dates/entities and citations. One error was schema generation; the other was a Gateway error on the injection fixture, which is not evidence of an injection vulnerability. We did not switch the default. These are limited harness results, not a general model ranking or an end-to-end accuracy score.

## Reproduce

Configure `.env.local` as in the README. These commands make paid calls, create guest Auth identities, and clean up their disposable conversations:

```sh
npm run benchmark:live -- https://baseline-deployment.vercel.app baseline 2
npm run benchmark:live -- https://candidate-deployment.vercel.app candidate 2
# Optional reverse-order single-fixture control:
npm run benchmark:live -- https://baseline-deployment.vercel.app baseline-control 1 documentation
```

For protected immutable deployments, supply `VERCEL_AUTOMATION_BYPASS_SECRET` through an ignored environment file. Cases are spaced by 60 seconds for the observed provider quota. Reports are written to `eval/results/performance-<label>.json`. Keep prompts synthetic when publishing evidence.

Next useful measurement: interleave more runs of both immutable deployments and review answer quality across the broader temporal challenge fixtures. Do not trade fresh evidence or correct memory for a faster-looking answer.
