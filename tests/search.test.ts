import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Source } from '../src/lib/types';

const search = vi.hoisted(() => vi.fn());
vi.mock('exa-js', () => ({
  default: class {
    search = search;
  },
}));
import { createSearch } from '../src/lib/server/search';

beforeEach(() => search.mockReset());
function fixture() {
  const sources: Source[] = [];
  const insert = vi.fn().mockResolvedValue({ error: null });
  const db = { from: () => ({ insert }) } as unknown as SupabaseClient;
  const tool = createSearch({
    db,
    sources,
    userId: 'u',
    messageId: 'm',
    signal: new AbortController().signal,
    emit: () => {},
  });
  const execute = (queries: string[], fresh = true) =>
    tool.execute!({ queries, fresh }, { toolCallId: 'test', messages: [], context: {} });
  return { sources, execute, insert };
}
describe('Exa evidence collection', () => {
  it('retains distinct pricing and changelog pages from the same domain', async () => {
    search.mockResolvedValue({
      results: [
        {
          title: 'Prices',
          url: 'https://vendor.example/pricing',
          text: 'Price is $29',
          publishedDate: 'bad-date',
        },
        {
          title: 'Changes',
          url: 'https://vendor.example/changelog',
          text: 'New plan on November 4.',
        },
        { title: 'Duplicate', url: 'https://vendor.example/pricing#plans', text: 'Same page.' },
      ],
    });
    const f = fixture();
    await f.execute(['vendor pricing']);
    expect(f.sources.map((s) => s.citation)).toEqual([1, 2]);
    expect(f.sources[0].publishedAt).toBeNull();
    expect(f.sources[0].crawledAt).toBeNull();
    expect(f.insert).toHaveBeenCalledOnce();
    expect(search.mock.calls[0][1].contents.maxAgeHours).toBe(0);
  });
  it('bounds searches across multiple model tool calls', async () => {
    search.mockResolvedValue({ results: [] });
    const f = fixture();
    await f.execute(['a pricing', 'b pricing', 'c pricing']);
    await f.execute(['d pricing', 'e pricing', 'f pricing']);
    const exhausted = await f.execute(['g pricing']);
    expect(search).toHaveBeenCalledTimes(6);
    expect(exhausted).toHaveProperty('warning', expect.stringContaining('budget exhausted'));
  });
  it('reports partial failure and discards pages with no usable content', async () => {
    search.mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce({
      results: [{ title: 'Empty', url: 'https://vendor.example', text: '' }],
    });
    const f = fixture();
    const result = await f.execute(['failed vendor', 'empty vendor']);
    expect(result).toHaveProperty('failedQueries', ['failed vendor']);
    expect(f.sources).toEqual([]);
    expect(f.insert).not.toHaveBeenCalled();
  });
  it('never registers sources whose persistence failed', async () => {
    search.mockResolvedValue({
      results: [
        { title: 'Price', url: 'https://vendor.example/pricing', text: 'USD 25 annually.' },
      ],
    });
    const f = fixture();
    f.insert.mockResolvedValueOnce({ error: { message: 'Database unavailable' } });
    await expect(f.execute(['vendor price'])).rejects.toThrow('Could not save search evidence');
    expect(f.sources).toEqual([]);
    await f.execute(['vendor price retry']);
    expect(f.sources).toHaveLength(1);
    expect(f.sources[0].citation).toBe(2);
  });
});
