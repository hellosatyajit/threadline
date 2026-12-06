# Search before dismissing unfamiliar names

The production agent answered “share about you can see everything movie” with an unsupported claim that the title was not well known and asked for clarification. An explicit follow-up to search returned evidence. A fresh hosted reproduction against commit `09d00ce` confirmed **zero searches**, so the initial failure was tool selection, not a lack of available results.

## Change

A small, deterministic English routing policy sets the first answering step's tool choice. Recognized movie/person/company/product lookups, explicit search requests and revalidation with recovered history require `web_search`. Pure recall, writing/translation of supplied text, greetings and explicit no-search requests disable it. Other inputs retain automatic selection. The sole model tool, query budget, search freshness policy, evidence persistence and later-step limits are unchanged. No classifier call or new API is added.

Instructions also tell the model to search unfamiliar public names before asking for clarification, avoid treating unfamiliarity as evidence of nonexistence, and report unresolved or ambiguous matches. Only the necessary public entity/topic should enter a search query. Missing history is not permission to invent a historical baseline.

A searched answer that has no numbered citations now receives a visible, persisted warning. This is detection, not automatic citation repair or proof of semantic support. Existing unknown-citation checks remain.

The Scira source inspected at commit `e1692f5` uses strong “tool first”/“clarify after search” instructions but retains automatic initial tool choice. Its TMDB movie tool is not adopted: Threadline's assignment permits only web search. We also avoid its broad search-for-every-non-greeting rule because pure memory recall and writing do not need public queries.

## Verification

56 deterministic tests pass, including first-step enforcement through the actual route, explicit search opt-outs, writing, pure recall, missing-history revalidation, stable explanations containing the word “search,” and warning persistence. TypeScript, fixture validation and the production build pass.

The exact original movie prompt failed on the baseline (no search, clarification) and searched successfully on the candidate, returning four saved sources and numbered citations. First text took 3,055 ms before and 4,666 ms after; completion took 3,938 ms before and 7,748 ms after. This is a correctness improvement over a fast non-answer, not a speed improvement. Exa itself took 328 ms on the candidate.

The ambiguous title “Crash” was searched and the response explicitly described the 2004 film, but did not list the 1996 alternative. This verifies a lookup attempt, not comprehensive disambiguation. In both real-film answers, citations were grouped rather than consistently attached to each claim; the missing-citation detector does not catch that. The invented title “Zorblax Teapot 849271” triggered a search and the answer reported no match, suggesting a differently named film rather than inventing the requested film. It omitted numeric citations, and the new visible warning was present in both streamed and persisted text. Its “no publicly available record” phrasing is still broader than a single search can establish; this remains a semantic quality limitation.

Each test uses an isolated disposable conversation and the existing GPT-4.1 mini/Exa setup. Conversations are removed afterward; guest Auth identities remain. The timing sample is one request per case/version, not a latency distribution.

The fictional writing request made **zero searches** and returned the requested two-sentence synopsis. First text took 9,251 ms in this single run, so the test does not demonstrate a speed improvement for writing; it verifies the no-search path. The policy adds no separate classifier model call.

[Individual answers, timings, search counts and checks](search-routing-results.json) are included. All four candidate requests passed the narrow automatic checks; manual limitations above still apply.

| Candidate fixture      | Search queries | First text | Completion |
| ---------------------- | -------------: | ---------: | ---------: |
| Original movie request |              1 |      4.67s |      7.75s |
| Ambiguous title        |              1 |      3.99s |      7.16s |
| Invented title         |              1 |      3.93s |      7.67s |
| Fictional writing      |              0 |      9.25s |      9.29s |

## Limits

Lexical routing is intentionally bounded. English phrases outside the patterns still rely on model tool selection; some generic uses of words such as “product” or “current” can cause unnecessary searches. Quoted instructions and mixed writing/research requests may be misclassified. Pure recall also depends on the existing history planner. Expand rules from measured failures rather than adding a classifier model call to every message.

Required tool choice guarantees a search attempt for classified lookups, not successful retrieval, correct entity resolution, fresh cached content, or a factually correct answer. A numeric citation can be valid while its claim is unsupported. Missing-citation warnings do not check every sentence or repair grouped references. Full semantic citation evaluation remains outstanding.
