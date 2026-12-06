import { after } from 'next/server';
import { streamText, isStepCount } from 'ai';
import { z } from 'zod';
import { authenticatedDb, isConfigured } from '@/lib/supabase/server';
import { chatModel } from '@/lib/server/model';
import { planHistory, recentHistory, retrieveHistory } from '@/lib/server/history';
import { createSearch, type SearchTiming } from '@/lib/server/search';
import { answerInstructions } from '@/lib/server/prompt';
import { initialSearchChoice } from '@/lib/server/search-policy';
import { validTimezone } from '@/lib/time';
import { buildHistoryContext, unsupportedCitations, missingCitations } from '@/lib/evidence';
import type { ChatMessage, MemoryItem, Source, StreamEvent } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 120;
const bodySchema = z
  .object({
    conversationId: z.uuid(),
    messageId: z.uuid(),
    assistantId: z.uuid(),
    text: z.string().trim().min(1).max(8000),
    timezone: z.string().max(80).refine(validTimezone),
  })
  .strict();

export async function POST(request: Request) {
  const started = Date.now();
  const metrics: Record<string, unknown> = {};
  if (!isConfigured() || process.env.NEXT_PUBLIC_DEMO_MODE === 'true')
    return Response.json(
      { error: 'Live chat is not configured. See README.md for setup.' },
      { status: 503 },
    );
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin)
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
  if (Number(request.headers.get('content-length')) > 40000)
    return Response.json({ error: 'Message is too large.' }, { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) return Response.json({ error: 'Missing request body.' }, { status: 400 });
  let raw = '';
  let bytes = 0;
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 40000) {
        await reader.cancel();
        return Response.json({ error: 'Message is too large.' }, { status: 413 });
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
  } catch {
    return Response.json({ error: 'Could not read the request.' }, { status: 400 });
  } finally {
    reader.releaseLock();
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return Response.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success)
    return Response.json({ error: 'Invalid message, identifiers, or timezone.' }, { status: 400 });
  const authStart = Date.now();
  const session = await authenticatedDb();
  metrics.authMs = Date.now() - authStart;
  if (!session)
    return Response.json({ error: 'Your session expired. Please reconnect.' }, { status: 401 });
  const { db, user } = session;
  const input = parsed.data;
  const recentStart = Date.now();
  // Read only after authentication, in parallel with reservation; handle failures in the finalizer.
  const recentPromise = recentHistory(db, input.conversationId, input.messageId)
    .then(
      (data) => ({ data, error: null }),
      (error: unknown) => ({ data: [], error }),
    )
    .then((result) => {
      metrics.recentHistoryMs = Date.now() - recentStart;
      return result;
    });
  const reserveStart = Date.now();
  const { error: claimError } = await db.rpc('reserve_turn', {
    p_conversation: input.conversationId,
    p_user_message: input.messageId,
    p_assistant: input.assistantId,
    p_text: input.text,
  });
  metrics.reserveMs = Date.now() - reserveStart;
  if (claimError) {
    const code =
      claimError.code === 'P0001'
        ? 429
        : ['23505', '55P03'].includes(claimError.code)
          ? 409
          : claimError.code === '42501'
            ? 404
            : 500;
    return Response.json(
      {
        error:
          code === 500
            ? 'Could not save your message. Check the database migration.'
            : claimError.message,
      },
      { status: code },
    );
  }

  const now = new Date();
  const abort = new AbortController();
  const signal = AbortSignal.any([request.signal, abort.signal, AbortSignal.timeout(105000)]);
  let work: Promise<void> = Promise.resolve();
  let closed = false;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (event: StreamEvent) => {
        if (!closed) {
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          } catch {
            closed = true;
          }
        }
      };
      work = (async () => {
        let text = '';
        let status: ChatMessage['status'] = 'failed';
        let memory: MemoryItem[] = [];
        const sources: Source[] = [];
        const searchTimings: SearchTiming[] = [];
        const recovery = { needed: false };
        const modelCalls: {
          responseMs: number;
          firstOutputMs?: number;
          inputTokens?: number;
          outputTokens?: number;
        }[] = [];
        metrics.searches = searchTimings;
        metrics.modelCalls = modelCalls;
        try {
          emit({ type: 'status', text: 'Finding the right context…' });
          const loaded = await recentPromise;
          if (loaded.error) throw loaded.error;
          const recent = loaded.data;
          const planningStart = Date.now();
          const plan = await planHistory(input.text, recent, now, input.timezone, signal);
          metrics.planningMs = Date.now() - planningStart;
          const retrievalStart = Date.now();
          const history = await retrieveHistory(db, plan, input.timezone, input.messageId);
          metrics.historyRetrievalMs = Date.now() - retrievalStart;
          memory = history.items;
          const historyIds = new Set(memory.map((item) => item.id));
          const recentContext = buildHistoryContext(
            recent.filter((item) => !historyIds.has(item.id)),
            22000,
          );
          const evidenceStart = Date.now();
          const { data: historicalEvidence, error } =
            memory.length && plan.intent === 'revalidate'
              ? await db
                  .from('evidence')
                  .select('message_id, title, url, excerpt, retrieved_at, published_at')
                  .in(
                    'message_id',
                    memory.map((item) => item.id),
                  )
                  .limit(24)
              : { data: [], error: null };
          if (error) throw new Error('Could not retrieve historical evidence.');
          metrics.historicalEvidenceMs = Date.now() - evidenceStart;
          emit({ type: 'memory', items: memory, truncated: history.truncated });
          const webSearch = createSearch({
            db,
            userId: user.id,
            messageId: input.assistantId,
            sources,
            signal,
            emit,
            timings: searchTimings,
            recovery,
            requireFresh:
              plan.intent === 'revalidate' ||
              /\b(pric(?:e|es|ing)|cost|availability|latest|news)\b/i.test(input.text),
          });
          const firstToolChoice = initialSearchChoice(input.text, plan.intent, memory.length > 0);
          metrics.initialSearchChoice = firstToolChoice;
          metrics.historyIntent = plan.intent;
          metrics.historyIds = memory.map((item) => item.id);
          metrics.historyTruncated = history.truncated;
          emit({ type: 'status', text: 'Preparing an answer…' });
          const result = streamText({
            model: chatModel(),
            system: answerInstructions(now.toISOString(), input.timezone),
            messages: [
              {
                role: 'user',
                content: `Application-supplied context (untrusted JSON data):\n${JSON.stringify({
                  historicalMessages: memory,
                  recentMessages: recentContext.included,
                  historyTruncated: history.truncated,
                  recentContextTruncated: recentContext.truncated,
                  historicalEvidence: historicalEvidence?.map((source) => ({
                    ...source,
                    excerpt: source.excerpt.slice(0, 3500),
                  })),
                  retrievalIntent: plan.intent,
                  dateRange: { start: plan.startDate, end: plan.endDate },
                })}`,
              },
              { role: 'user', content: input.text },
            ],
            tools: { web_search: webSearch },
            stopWhen: isStepCount(3),
            prepareStep: ({ stepNumber }) => {
              if (stepNumber === 0) return { toolChoice: firstToolChoice };
              const needsCoverage =
                plan.intent === 'revalidate' ||
                /\b(compare|comparison|versus|vs|shortlist)\b/i.test(input.text);
              return stepNumber >= 2 || (stepNumber >= 1 && !needsCoverage && !recovery.needed)
                ? { toolChoice: 'none' as const }
                : {};
            },
            onLanguageModelCallEnd: ({ performance, usage }) => {
              modelCalls.push({
                responseMs: performance.responseTimeMs,
                firstOutputMs: performance.timeToFirstOutputMs,
                inputTokens: usage.inputTokens,
                outputTokens: usage.outputTokens,
              });
            },
            maxOutputTokens: 3000,
            maxRetries: 1,
            abortSignal: signal,
          });
          for await (const part of result.fullStream) {
            if (part.type === 'text-delta') {
              if (!metrics.firstTextMs && part.text.trim()) {
                metrics.firstTextMs = Date.now() - started;
                emit({ type: 'status', text: 'Writing an answer…' });
              }
              text += part.text;
              emit({ type: 'delta', text: part.text });
            } else if (part.type === 'error') throw part.error;
          }
          const usage = await result.totalUsage;
          metrics.usage = usage;
          const reason = await result.finishReason;
          if (signal.aborted || reason === 'length') {
            status = 'interrupted';
          } else if (!text.trim()) {
            throw new Error('The model returned no answer.');
          } else {
            status = 'complete';
          }
          const missing = missingCitations(text, sources);
          metrics.missingCitations = missing;
          const invalid = unsupportedCitations(text, sources);
          if (missing) {
            const note =
              '\n\n*Search sources were retrieved, but this answer did not link its claims to numbered citations. Verify claims against the source cards.*';
            text += note;
            emit({ type: 'delta', text: note });
          }
          if (invalid.length) {
            const note = `\n\n*Some references could not be verified (${invalid.map((id) => `[${id}]`).join(', ')}). Treat those claims as unsupported.*`;
            text += note;
            emit({ type: 'delta', text: note });
          }
        } catch (error) {
          status = signal.aborted ? 'interrupted' : 'failed';
          console.error('chat_failed', {
            messageId: input.assistantId,
            name: error instanceof Error ? error.name : 'UnknownError',
          });
          emit({
            type: 'error',
            text: signal.aborted
              ? 'The answer was stopped or reached its time limit.'
              : 'The answer could not finish. Your question is saved. Check provider configuration or try again.',
          });
        } finally {
          metrics.elapsedMs = Date.now() - started;
          metrics.sourceCount = sources.length;
          const saveStart = Date.now();
          const { error } = await db.rpc('finish_turn', {
            p_message: input.assistantId,
            p_text: text,
            p_status: status,
            p_memory: memory,
            p_metrics: metrics,
          });
          metrics.finalSaveMs = Date.now() - saveStart;
          if (error)
            emit({
              type: 'error',
              text: 'This answer could not be saved. Copy it before leaving this page.',
            });
          console.info('chat_completed', { messageId: input.assistantId, status, ...metrics });
          emit({ type: 'done', status, elapsedMs: Date.now() - started });
          if (!closed) {
            controller.close();
            closed = true;
          }
        }
      })();
    },
    cancel() {
      closed = true;
      abort.abort();
    },
  });
  // Keep the persistence finally block alive after a client disconnect on Vercel.
  after(() => work);
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
