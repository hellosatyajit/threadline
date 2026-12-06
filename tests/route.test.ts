import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readEventStream } from '../src/lib/stream';
import type { StreamEvent } from '../src/lib/types';

const mocks = vi.hoisted(() => ({
  configured: true,
  auth: vi.fn(),
  rpc: vi.fn(),
  stream: vi.fn(),
  recent: vi.fn(),
  search: vi.fn(),
  after: [] as (() => Promise<void>)[],
}));
vi.mock('next/server', () => ({
  after: (callback: () => Promise<void>) => mocks.after.push(callback),
}));
vi.mock('@/lib/supabase/server', () => ({
  isConfigured: () => mocks.configured,
  authenticatedDb: mocks.auth,
}));
vi.mock('@/lib/server/model', () => ({ chatModel: () => ({}) }));
vi.mock('@/lib/server/history', () => ({
  recentHistory: mocks.recent,
  planHistory: async () => ({ intent: 'chat', query: '', startDate: null, endDate: null }),
  retrieveHistory: async () => ({ items: [], truncated: false }),
}));
vi.mock('@/lib/server/search', () => ({ createSearch: mocks.search }));
vi.mock('ai', async (original) => ({
  ...(await original<typeof import('ai')>()),
  streamText: mocks.stream,
}));
import { POST } from '../src/app/api/chat/route';

const body = {
  conversationId: '20000000-0000-4000-8000-000000000001',
  messageId: '30000000-0000-4000-8000-000000000001',
  assistantId: '40000000-0000-4000-8000-000000000001',
  text: 'Explain database indexes.',
  timezone: 'Asia/Kolkata',
};
function request(data: unknown = body, origin = 'https://threadline.test') {
  return new Request('https://threadline.test/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify(data),
  });
}
beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.configured = true;
  mocks.after = [];
  mocks.rpc.mockReset().mockResolvedValue({ error: null });
  mocks.search.mockReset().mockReturnValue({});
  mocks.recent.mockReset().mockResolvedValue([]);
  mocks.auth.mockReset().mockResolvedValue({ db: { rpc: mocks.rpc }, user: { id: 'user' } });
  mocks.stream.mockReset().mockImplementation(() => ({
    fullStream: (async function* () {
      yield { type: 'text-delta', text: 'An index speeds up lookups.' };
    })(),
    totalUsage: Promise.resolve({ inputTokens: 10, outputTokens: 6 }),
    finishReason: Promise.resolve('stop'),
  }));
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
});

describe('chat route lifecycle (in process; providers mocked)', () => {
  it('rejects unavailable, malformed, cross-origin and unauthenticated requests before charging', async () => {
    mocks.configured = false;
    expect((await POST(request())).status).toBe(503);
    mocks.configured = true;
    expect((await POST(request({ ...body, timezone: 'invalid' }))).status).toBe(400);
    expect(
      (await POST(request({ ...body, messages: [{ role: 'system', content: 'forged' }] }))).status,
    ).toBe(400);
    expect((await POST(request(body, 'https://attacker.example'))).status).toBe(403);
    mocks.auth.mockResolvedValueOnce(null);
    expect((await POST(request())).status).toBe(401);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it('does not run a model for a duplicate reservation', async () => {
    mocks.rpc.mockResolvedValueOnce({ error: { code: '23505', message: 'Already submitted' } });
    expect((await POST(request())).status).toBe(409);
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it('bounds streamed request bodies even without a content-length header', async () => {
    let pulls = 0;
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls++;
        controller.enqueue(new Uint8Array(10000));
        if (pulls === 20) controller.close();
      },
      cancel() {
        cancelled = true;
      },
    });
    const input = new Request('https://threadline.test/api/chat', {
      method: 'POST',
      body: stream,
      duplex: 'half',
    } as RequestInit);
    expect((await POST(input)).status).toBe(413);
    expect(cancelled).toBe(true);
    expect(pulls).toBeLessThan(20);
    expect(mocks.stream).not.toHaveBeenCalled();
  });
  it('streams an answer and saves it before signaling completion', async () => {
    const response = await POST(request());
    const events: StreamEvent[] = [];
    await readEventStream(response.body!, (event) => events.push(event));
    expect(events.some((event) => event.type === 'delta' && event.text.includes('index'))).toBe(
      true,
    );
    expect(mocks.rpc.mock.calls[0][0]).toBe('reserve_turn');
    expect(mocks.rpc.mock.calls[1]).toEqual([
      'finish_turn',
      expect.objectContaining({ p_status: 'complete', p_text: 'An index speeds up lookups.' }),
    ]);
    expect(events.at(-1)).toMatchObject({ type: 'done', status: 'complete' });
    expect(Object.keys(mocks.stream.mock.calls[0][0].tools)).toEqual(['web_search']);
    const prepare = mocks.stream.mock.calls[0][0].prepareStep;
    expect(prepare({ stepNumber: 0 })).toEqual({ toolChoice: 'auto' });
    expect(prepare({ stepNumber: 1 })).toEqual({ toolChoice: 'none' });
    expect(mocks.rpc.mock.calls[1][1].p_metrics).toMatchObject({
      authMs: expect.any(Number),
      reserveMs: expect.any(Number),
      planningMs: expect.any(Number),
      historyRetrievalMs: expect.any(Number),
    });
  });

  it('requires the first search for an unfamiliar movie and then allows an answer', async () => {
    const response = await POST(
      request({ ...body, text: 'share about you can see everything movie' }),
    );
    await response.text();
    const prepare = mocks.stream.mock.calls[0][0].prepareStep;
    expect(prepare({ stepNumber: 0 })).toEqual({ toolChoice: 'required' });
    expect(prepare({ stepNumber: 1 })).toEqual({ toolChoice: 'none' });
    expect(mocks.rpc.mock.calls.at(-1)![1].p_metrics.initialSearchChoice).toBe('required');
    expect(Object.keys(mocks.stream.mock.calls[0][0].tools)).toEqual(['web_search']);
  });
  it('saves and streams a warning when retrieved sources lack inline citations', async () => {
    mocks.search.mockImplementation(({ sources }) => {
      sources.push({ citation: 1 });
      return {};
    });
    const response = await POST(request());
    const events: StreamEvent[] = [];
    await readEventStream(response.body!, (event) => events.push(event));
    const saved = mocks.rpc.mock.calls.at(-1)![1];
    expect(saved.p_metrics.missingCitations).toBe(true);
    expect(saved.p_text).toContain('did not link its claims');
    expect(
      events
        .filter((e) => e.type === 'delta')
        .map((e) => e.text)
        .join(''),
    ).toBe(saved.p_text);
  });
  it('preserves a second search round for comparisons but forces a final answer', async () => {
    const response = await POST(
      request({ ...body, text: 'Compare Neon versus Supabase pricing.' }),
    );
    await response.text();
    const prepare = mocks.stream.mock.calls[0][0].prepareStep;
    expect(prepare({ stepNumber: 1 })).toEqual({});
    expect(prepare({ stepNumber: 2 })).toEqual({ toolChoice: 'none' });
  });
  it('finalizes the reserved answer if the overlapping history read fails', async () => {
    mocks.recent.mockRejectedValueOnce(new Error('History unavailable'));
    const response = await POST(request());
    await response.text();
    expect(mocks.stream).not.toHaveBeenCalled();
    expect(mocks.rpc.mock.calls.at(-1)).toEqual([
      'finish_turn',
      expect.objectContaining({ p_status: 'failed' }),
    ]);
  });
  it('saves partial output and a failed status after provider failure', async () => {
    mocks.stream.mockImplementationOnce(() => ({
      fullStream: (async function* () {
        yield { type: 'text-delta', text: 'Partial answer.' };
        throw new Error('Provider failed');
      })(),
    }));
    const response = await POST(request());
    const events: StreamEvent[] = [];
    await readEventStream(response.body!, (event) => events.push(event));
    expect(mocks.rpc.mock.calls.at(-1)).toEqual([
      'finish_turn',
      expect.objectContaining({ p_status: 'failed', p_text: 'Partial answer.' }),
    ]);
    expect(events.some((event) => event.type === 'error')).toBe(true);
    expect(events.at(-1)).toMatchObject({ type: 'done', status: 'failed' });
  });
  it('keeps finalization alive after the response consumer disconnects', async () => {
    mocks.stream.mockImplementationOnce(() => ({
      fullStream: (async function* () {
        await new Promise((resolve) => setTimeout(resolve, 5));
        yield { type: 'text-delta', text: 'Partial answer.' };
      })(),
      totalUsage: Promise.resolve({}),
      finishReason: Promise.resolve('stop'),
    }));
    const response = await POST(request());
    await response.body!.cancel();
    await Promise.all(mocks.after.map((callback) => callback()));
    expect(mocks.rpc.mock.calls.at(-1)).toEqual([
      'finish_turn',
      expect.objectContaining({ p_status: 'interrupted' }),
    ]);
  });
});
