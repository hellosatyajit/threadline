# One-minute explanation

Use the live app after verification. If showing the recorded demo, say explicitly that it is recorded. Do not present its prices or history as real research.

**0–10 seconds — the problem**
“I built Threadline, a search agent that can pick up an old conversation and check whether its advice still holds. The hard part is keeping the earlier context separate from what we know today.”

**10–25 seconds — show the experience**
Open a historical follow-up. Expand Earlier context, then a citation.
“This shows the original messages and the actual source passage. I store retrieval time separately from publication time, because checking a page today doesn’t tell us when it changed.”

**25–43 seconds — explain the design**
“The answering model has one tool: Exa web search. Application code retrieves history from Supabase by date or text search. Next.js streams the answer on Vercel. Searches and model steps are bounded, and database policies keep users’ histories separate.”

**43–60 seconds — judgment and evidence**
“I chose original messages over inferred profile memory, and Postgres over a separate vector database. I test date boundaries, interrupted answers, and isolation, with synthetic cases for changed shortlists and missing evidence. My next improvement would follow measured retrieval failures, especially paraphrases and semantic citation support.”

Before recording, replace the last sentence with one actual evaluation finding if available. Explain only decisions you can defend from the code; keep the recording under 60 seconds.
