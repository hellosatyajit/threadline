# Threadline

[![Checks](https://github.com/hellosatyajit/threadline/actions/workflows/checks.yml/badge.svg)](https://github.com/hellosatyajit/threadline/actions/workflows/checks.yml)

**Search the web. Keep the thread.**

[Deployment](https://threadline-two-eta.vercel.app) — live chat is configured; see `VERIFICATION.md` for executed checks and remaining gaps.

A TypeScript chat agent that uses Exa search, remembers original conversations in Supabase, and shows which earlier messages and source passages support an answer. Built for questions like “What did I ask on 3 November?” and “Has pricing changed since our last discussion?”

The interface follows [LLM UI Smells & How to Avoid Them](https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb): a focused composer, readable answers, compact source rows and plain labels. Decorative slogans, permanent status badges and card grids are omitted. See [UI verification](docs/UI.md) for the design choices and executed browser checks.

## Run it

Node **22.13+** and npm are required.

```sh
npm install
npm run dev
```

Open **http://127.0.0.1:3000**. Without API configuration, you get a **recorded demo** with three synthetic scenarios. It makes no model or search calls and does not pretend its examples are live research. Demo chats reset on reload. Live chats persist in Supabase.

## Enable live chat

1. Copy `.env.example` to `.env.local`.
2. Add these settings:

| Variable                               | Purpose                                                                 |
| -------------------------------------- | ----------------------------------------------------------------------- |
| `AI_GATEWAY_MODEL`                     | Gateway model ID; defaults to `openai/gpt-4.1-mini`                     |
| `AI_GATEWAY_API_KEY`                   | Optional local/server gateway key; unnecessary on Vercel with OIDC      |
| `VERCEL_OIDC_TOKEN`                    | CLI-managed local token; never commit it or set a static copy on Vercel |
| `EXA_API_KEY`                          | Server-only Exa search credential                                       |
| `NEXT_PUBLIC_SUPABASE_URL`             | Supabase project URL                                                    |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key; a legacy anon key also works                  |
| `NEXT_PUBLIC_DEMO_MODE`                | Set `true` to force the recorded demo; leave `false` for live mode      |

3. Create a Supabase project. Apply `supabase/migrations/20261206000000_initial.sql` once in the SQL editor, or link your project and run the Supabase CLI migrations. Enable **Authentication → Anonymous Sign-Ins**. Email sign-in is optional; configure its redirect allowlist with your app’s `/auth/callback` URL.
4. Set `AI_GATEWAY_API_KEY` for server-side Gateway authentication, or let Vercel use the project’s managed OIDC when no API key is set. Locally, `npx vercel link` can obtain an OIDC token instead. Local OIDC tokens expire after 12 hours; refresh with `vercel env pull` into a separate ignored file and merge the token so local-only values are preserved. `vercel dev` can refresh tokens automatically.
5. Restart `npm run dev`. A guest session is created automatically. Each user can see only their own conversations, messages, and evidence.

If Gateway returns a 403 asking for a credit card to use free credits, complete workspace activation in the Vercel dashboard. The app does not add payment methods or purchase credits.

Never use the Supabase service-role/secret key in the browser. The application does not require one. Never commit `.env.local` or put model/Exa credentials into `NEXT_PUBLIC_*` variables.

**Guest memory:** it survives refreshes while the same authentication session remains. Clearing browser data or switching devices loses guest access. Link an email address through Account to retain access across devices. Deleting a thread deletes its messages and evidence; account deletion is not implemented.

### Optional local Supabase

With Docker running:

```sh
npx supabase@3.5.0 start
```

The included config uses API port **54341**, database port **54342**, and local email inbox port **54344**. The CLI applies migrations on first start and reports local credentials. Use its local URL and publishable/anon key in `.env.local`. AI Gateway authentication and Exa credentials are still required for live answers. `npx supabase@3.5.0 stop` stops this project’s containers without deleting its database.

## How to try the challenge

1. Ask for a shortlist and include constraints such as team size, currency, or monthly billing. The answer should search when it needs current facts and expose its sources.
2. Start another thread and refer to your previous question. Inspect **Earlier context** to check the recovered messages.
3. Revisit the question on a later day and ask what changed. The agent should distinguish a verified change from a correction or missing baseline.
4. Open a citation. Check the saved passage and separate retrieval, publication, and crawl dates.

For historical scenarios before your account existed, use the recorded demo or the synthetic evaluation fixtures. The app does not quietly backdate real conversations.

## Verification

```sh
npm run typecheck
npm test
npm run eval
npm run build
```

With the local Supabase stack running, `npm run test:integration` exercises real Auth, PostgREST, persistence, date/keyword retrieval, and user isolation. It creates and removes only disposable local fixture accounts and makes no paid API calls.

- `npm test`: deterministic tests, including the **actual SQL migration in PGlite/Postgres**, ownership boundaries, atomic reservations, search behavior, timezones, and split UTF-8 streams. PGlite tests do not validate hosted Supabase configuration.
- `npm run eval`: validates fourteen fixed-clock synthetic fixtures. **This is not a model-quality score.**
- `npm run eval:live`: uses your configured model (paid calls) with recorded synthetic search evidence. Saves answers, routing, checks, latency, and usage to ignored `eval/results/latest.json`. History is supplied by the fixture, so this isolates routing/generation and does not measure end-to-end retrieval. Read every manual rubric: keyword matches and valid citation IDs do not prove semantic support.
- On a low-quota Gateway route, use `EVAL_CASE_DELAY_MS=60000 npm run eval:live` to space cases by a minute. This delay is excluded from answer latency. Missing citations after a successful search are flagged for review; an abstention may legitimately need none.
- `npx playwright install chromium && npm run test:e2e`: desktop/mobile browser checks for the recorded demo, source dialogs, history inspection, stop, deletion, and layout. Run against demo mode. Browser test files being present does not mean they have been executed.

See `VERIFICATION.md` for the checks actually run during development and remaining gaps.

## Deploy to Vercel

1. Import the repository as a Next.js project. Use Node 22+ and the project root containing `package.json`.
2. Add the Exa and Supabase environment values above in Vercel. Use a sensitive `AI_GATEWAY_API_KEY` or the deployment’s managed OIDC token; do not upload a local `VERCEL_OIDC_TOKEN`. Keep preview and production databases separate when testing destructive actions.
3. Apply the migration to the target Supabase database and enable anonymous sign-ins. Set the Auth Site URL and exact `/auth/callback` redirect URL to the deployed origin.
4. Deploy. The `/api/chat` Node function streams and declares `maxDuration = 120`; the agent deadline is 105 seconds. Check that your Vercel plan supports this duration. No persistent filesystem, Redis, or worker service is required.
5. Verify a real search, citations, a reload, a second thread recalling the first, stop/disconnect, and isolation in a second browser session. Run paid evals and review their rubrics before submission.

The database enforces **6 requests/minute and 30/day per user, plus 300/day across the app**. These are rolling windows, enforced before paid model calls. Each answer has up to six Exa queries, three answering steps, and 3,000 output tokens per step; historical routing adds one small model call. Public guest sign-up still needs appropriate Supabase abuse controls and provider spending limits. Anonymous sign-up creates new identities; the app-wide limit caps that exposure.

### Latency and reproducible comparison

[Measured before/after results](docs/PERFORMANCE.md): 21–34% less time to first text in a small same-model hosted comparison.

`vercel.json` places functions in Sydney, alongside this project's Supabase database. Change this region if your database is elsewhere. The Node route records authentication, reservation, history planning/retrieval, individual search and evidence-write timings, model-call timings, and first answer text. Final-save duration is logged after persistence. Client Performance entries `threadline.first-text` and `threadline.complete` include conversation creation and network time.

[Search-routing verification](docs/SEARCH-ROUTING.md) covers the unfamiliar-movie failure and related limits.

Recognized public lookups (including movie titles), explicit searches and revalidation with a recovered baseline require the first `web_search` call in code. Pure recall, supplied-text writing and explicit no-search requests skip it. Other inputs remain model-routed; instructions require looking up unfamiliar public names before clarification. These English rules are deliberately bounded and can miss paraphrases or misclassify requests. Answers that retrieve sources but omit numbered citations now carry a visible warning rather than silently appearing supported.

The single `web_search` tool uses cached Exa Lite highlights for ordinary research, and fresh Auto retrieval for current prices, availability, news and revalidation. Fresh crawling has a five-second budget; cached fallback is explicitly disclosed to the model. Saved evidence contains the exact excerpt passed to the model plus bounded additional context. Sources appear after each query's evidence is saved. Simple questions normally get one tool round; comparisons, revalidation and search recovery can use a second, with the six-query cap unchanged.

To compare two immutable deployments with real model/search calls:

```sh
npm run benchmark:live -- https://baseline-deployment.vercel.app baseline 2
npm run benchmark:live -- https://candidate-deployment.vercel.app candidate 2
# Optional lookup regressions (one fixture at a time):
npm run benchmark:live -- https://candidate-deployment.vercel.app movie-check 1 movie-lookup
```

The benchmark creates a guest identity and disposable conversations in the configured Supabase project. It checks persisted answers, citations and dated recall, removes its conversations, and leaves the guest Auth identity. Reports go to ignored `eval/results/performance-<label>.json`. Cases are spaced by a minute for low provider quotas. Optional fixture IDs `movie-lookup`, `ambiguous-movie`, `unverified-movie`, and `movie-writing` exercise search routing; they are excluded from the default four-case latency suite. Inspect ambiguous/unverified answers manually: a successful search does not prove a correct match. Use a protected deployment's `VERCEL_AUTOMATION_BYPASS_SECRET` only in your ignored environment when needed. Reports contain synthetic test answers and public source passages; never substitute private prompts when publishing results. Compare client timings between versions: earlier versions started their internal timer after reservation. Small samples do not establish p95 latency or causality for each individual optimization.

## Project map

```text
src/app/api/chat/route.ts      authenticated, bounded streaming lifecycle
src/lib/server/history.ts     historical intent and Postgres retrieval
src/lib/server/search.ts      the single web_search tool
src/lib/server/prompt.ts      evidence, uncertainty, and temporal rules
src/lib/time.ts                timezone-safe calendar boundaries
src/components/               responsive chat, source and memory presentation
supabase/migrations/          schema, RLS, and atomic turn reservations
tests/                        deterministic and browser checks
eval/                         fixed-clock scenarios and optional model runs
DESIGN.md                     one-page architectural rationale
docs/VIDEO.md                 60-second explanation outline
```

## Known limits

History routing uses an English lexical trigger and a structured model pass. Postgres keyword retrieval can miss paraphrases; ambiguous dates may need clarification. Date recall is capped at 300 messages/60,000 characters and reports truncation. Keyword recall considers twelve matches and nearby context. The sidebar shows the latest 100 threads. Very long histories, non-English temporal requests, and semantic citation correctness need broader evaluation.

Fresh search content is not guaranteed fresh just because it was retrieved now. Saved evidence is a baseline, not a complete web archive. Prompt-injection resistance uses bounded tools and explicit trust separation; the model can still make mistakes. Existing-account sign-in and email linking depend on Supabase SMTP/redirect configuration.

The interface offers copy, stop, inspect, and delete. It intentionally omits attachments, scheduled monitoring, native Mac integration, multi-agent orchestration, and model-picker UI.
