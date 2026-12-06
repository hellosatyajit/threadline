# Threadline — search the web, keep the thread

**Problem.** “Has Monday’s shortlist changed?” requires an accurate historical baseline as well as fresh evidence. Threadline keeps original conversations and source passages, retrieves them with dates, and distinguishes a real change from an earlier mistake or insufficient evidence. The interface makes both sources and recalled messages inspectable.

**Request path.** A Next.js Node route verifies the Supabase session, validates the request, and atomically reserves the user message and pending answer. It loads the recent conversation. For likely historical references, a small structured model pass identifies intent, search terms, and local calendar dates. Postgres retrieves the original messages by date or full-text search; keyword matches include nearby turns. Vercel AI Gateway supplies the model using a server-side key or managed project OIDC. The answering model receives bounded context and exactly one tool, `web_search`. Exa searches up to three queries concurrently per call, with six queries and three model steps at most. The final step cannot search. Answers stream over SSE; evidence is stored before exposure, and a finalizer saves complete or interrupted answers.

```mermaid
flowchart LR
  U[Question + timezone] --> A[Authenticate & reserve turn]
  A --> H[Recent context + dated history]
  H --> M[Answering model]
  M <--> S[web_search: Exa]
  S --> E[Saved source passages]
  M --> R[Stream cited answer]
  R --> P[Persist answer & retrieval trace]
```

**Memory and time.** Messages are the record; assistant statements are not automatically facts. Original timestamps and earlier versions remain intact. The server supplies “now”; Temporal converts local date ranges to UTC, including daylight-saving transitions. Date enumeration uses chronological retrieval without keyword filtering. Context limits are explicit: at most 300 dated messages/60,000 characters, with a truncation warning. Recent context is separately bounded. Sources retain retrieval, publication, and available crawl timestamps; missing crawl times stay unknown. A fresh Exa request can fall back to cached content. The answer must not infer a change date from a current pricing page alone.

**Correctness, isolation, and failure.** Supabase row policies isolate each user, and composite foreign keys bind evidence to its owner. No service-role key enters the application. SQL reservations prevent duplicate/concurrent turns and enforce shared usage limits across Vercel instances. Search has timeouts, partial-failure reporting, URL-based deduplication, and stable citation numbers within each answer. Citation validation detects unknown IDs, not semantic truth. Retrieved text remains untrusted even after storage. Model instructions forbid following source instructions and sending private conversation text to Exa. Abort/error states are visible; a stale pending answer is never labeled complete.

**Tradeoffs.** I chose application-managed retrieval to respect the one-tool rule; memory lookup is infrastructure, not another model tool. Postgres replaces a vector database: dates and exact vendor names cover the challenge’s core questions with less infrastructure. Exact today/yesterday/ISO-date recall skips model planning; other historical references retain it. The lexical trigger may miss paraphrases. Functions run near Postgres, independent reads overlap reservation, and ordinary searches use compact cached excerpts; prices and change checks retain bounded fresh fetching. Simple questions get one search round, while comparisons and recovery can use another. Stage timings and a hosted benchmark make these choices measurable. I rejected multi-agent research, inferred profiles and background monitoring before their benefit was demonstrated.

**Verification and another week.** Tests cover SQL isolation, turn reservations, time boundaries, search budgets, and stream interruptions. Fourteen synthetic evaluation cases cover recall, changed decisions, incorrect past answers, missing evidence, conflicts, and prompt injection. The optional paid evaluation measures routing and generation with oracle history; it does not benchmark the complete retrieval pipeline. Browser tests and live provider verification must be run before claiming deployment readiness. Another week would target measured recall failures with hybrid retrieval, benchmark complete multi-session tasks and semantic citation support, and improve historical snapshot coverage. The recorded demo is explicitly synthetic and does not substitute for live evaluation.
