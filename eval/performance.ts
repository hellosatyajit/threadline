import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout } from 'node:timers/promises';
import { createServerClient } from '@supabase/ssr';
import { readEventStream } from '../src/lib/stream';
import type { StreamEvent } from '../src/lib/types';

// Explicit opt-in: real model/search calls and disposable chats in the configured database.
const [origin, label, repetitions = '2', fixtureId] = process.argv.slice(2);
assert(origin && label && /^[a-z0-9-]+$/.test(label), 'Supply deployment origin and report label');
assert(new URL(origin).protocol === 'https:' || new URL(origin).hostname === '127.0.0.1');
assert(['1', '2', '3'].includes(repetitions));
const jar = new Map<string, string>();
const db = createServerClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (values) => values.forEach(({ name, value }) => jar.set(name, value)),
    },
  },
);
const signed = await db.auth.signInAnonymously();
assert.ifError(signed.error);
assert(signed.data.user);
const fixtures = [
  {
    id: 'stable',
    question: 'In two sentences, what is a database index? Do not search.',
    seeded: false,
  },
  {
    id: 'documentation',
    question:
      'Search the official Node.js documentation and explain how the event loop works in under 100 words. Cite sources.',
    seeded: false,
  },
  {
    id: 'fresh-pricing',
    question:
      'Check the current starting monthly price of Supabase Pro on its official pricing page. Include currency and billing unit, cite a source, and stay under 100 words.',
    seeded: false,
  },
  { id: 'movie-lookup', question: 'share about you can see everything movie', seeded: false },
  { id: 'ambiguous-movie', question: 'Tell me about the movie Crash.', seeded: false },
  {
    id: 'unverified-movie',
    question: 'Tell me about the movie Zorblax Teapot 849271.',
    seeded: false,
  },
  {
    id: 'movie-writing',
    question: 'Write a two-sentence fictional movie synopsis about a teapot. Do not search.',
    seeded: false,
  },
  {
    id: 'dated-recall',
    question: 'What did I ask you today? List my questions, without searching the web.',
    seeded: true,
  },
];
assert(!fixtureId || fixtures.some((fixture) => fixture.id === fixtureId), 'Unknown fixture');
const rows: Record<string, unknown>[] = [];
await mkdir('eval/results', { recursive: true });
for (let repetition = 0; repetition < Number(repetitions); repetition++) {
  for (const fixture of fixtures) {
    if (
      fixtureId
        ? fixture.id !== fixtureId
        : ['movie-lookup', 'ambiguous-movie', 'unverified-movie', 'movie-writing'].includes(
            fixture.id,
          )
    )
      continue;
    if (rows.length) await setTimeout(60000);
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    try {
      assert.ifError(
        (
          await db.from('conversations').insert(
            ids.map((id) => ({
              id,
              user_id: signed.data.user!.id,
              title: `Disposable performance fixture ${fixture.id}`,
            })),
          )
        ).error,
      );
      if (fixture.seeded) {
        const answer = crypto.randomUUID();
        assert.ifError(
          (
            await db.rpc('reserve_turn', {
              p_conversation: ids[0],
              p_user_message: crypto.randomUUID(),
              p_assistant: answer,
              p_text:
                'For this synthetic fixture, compare Neon and Supabase for my Node app with a USD 50 monthly budget.',
            })
          ).error,
        );
        assert.ifError(
          (
            await db.rpc('finish_turn', {
              p_message: answer,
              p_text: 'Synthetic baseline: Neon and Supabase, USD 50 monthly budget.',
              p_status: 'complete',
              p_memory: [],
              p_metrics: { synthetic: true },
            })
          ).error,
        );
      }
      const assistantId = crypto.randomUUID();
      const started = performance.now();
      let firstEventMs: number | null = null;
      let firstTextMs: number | null = null;
      let firstSourceMs: number | null = null;
      const events: StreamEvent[] = [];
      const response = await fetch(new URL('/api/chat', origin), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: [...jar].map(([n, v]) => `${n}=${v}`).join('; '),
          ...(process.env.VERCEL_AUTOMATION_BYPASS_SECRET
            ? { 'x-vercel-protection-bypass': process.env.VERCEL_AUTOMATION_BYPASS_SECRET }
            : {}),
        },
        body: JSON.stringify({
          conversationId: ids[1],
          messageId: crypto.randomUUID(),
          assistantId,
          text: fixture.question,
          timezone: 'Asia/Kolkata',
        }),
        signal: AbortSignal.timeout(125000),
      });
      if (!response.ok || !response.body)
        throw new Error(`HTTP ${response.status}: ${await response.text()}`);
      await readEventStream(response.body!, (event) => {
        const ms = Math.round(performance.now() - started);
        firstEventMs ??= ms;
        if (event.type === 'delta' && event.text.trim()) firstTextMs ??= ms;
        if (event.type === 'sources' && event.sources.length) firstSourceMs ??= ms;
        events.push(event);
      });
      const completeMs = Math.round(performance.now() - started);
      const saved = await db
        .from('messages')
        .select('text,status,metrics,evidence(*)')
        .eq('id', assistantId)
        .single();
      assert.ifError(saved.error);
      const answer = events
        .filter((e) => e.type === 'delta')
        .map((e) => e.text)
        .join('');
      assert.equal(saved.data.text, answer, 'Streamed answer must match persisted text');
      const citations = [...answer.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\](?!\()/g)].flatMap((m) =>
        m[1].split(',').map(Number),
      );
      const checks = {
        complete: saved.data.status === 'complete',
        nonempty: Boolean(answer.trim()),
        validCitations: citations.every((id) =>
          saved.data.evidence.some((e: { citation: number }) => e.citation === id),
        ),
        sourcesWhenRequested:
          !['documentation', 'fresh-pricing', 'movie-lookup'].includes(fixture.id) ||
          (citations.length > 0 && saved.data.evidence.length > 0),
        lookupAttempted:
          !['movie-lookup', 'ambiguous-movie', 'unverified-movie'].includes(fixture.id) ||
          (Array.isArray(saved.data.metrics.searches) && saved.data.metrics.searches.length > 0) ||
          saved.data.evidence.length > 0,
        recall:
          !fixture.seeded ||
          (/Neon/i.test(answer) && /Supabase/i.test(answer) && /50/.test(answer)),
        noUnnecessarySearch:
          !['stable', 'dated-recall', 'movie-writing'].includes(fixture.id) ||
          saved.data.evidence.length === 0,
      };
      const row = {
        fixture: fixture.id,
        repetition,
        firstEventMs,
        firstTextMs,
        firstSourceMs,
        completeMs,
        checks,
        answer,
        metrics: saved.data.metrics,
        sources: saved.data.evidence.map(
          (e: { url: string; excerpt: string; citation: number }) => ({
            url: e.url,
            excerpt: e.excerpt,
            citation: e.citation,
          }),
        ),
      };
      rows.push(row);
      console.log(
        JSON.stringify({ fixture: fixture.id, repetition, firstTextMs, completeMs, checks }),
      );
    } catch (error) {
      rows.push({
        fixture: fixture.id,
        repetition,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      console.log(JSON.stringify(rows.at(-1)));
    } finally {
      assert.ifError((await db.from('conversations').delete().in('id', ids)).error);
      await writeFile(
        `eval/results/performance-${label}.json`,
        JSON.stringify(
          {
            origin,
            label,
            generatedAt: new Date().toISOString(),
            scope:
              'Hosted API SSE timings from a developer machine. Conversation setup excluded; identical disposable fixtures; provider caches and load uncontrolled. Guest Auth identity remains after test-chat cleanup.',
            rows,
          },
          null,
          2,
        ),
      );
    }
  }
}
await db.auth.signOut();
if (
  rows.some(
    (row) => row.error || !Object.values(row.checks as Record<string, boolean>).every(Boolean),
  )
)
  process.exitCode = 1;
