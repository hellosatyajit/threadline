import { describe, expect, it } from 'vitest';
import {
  safeUrl,
  unsupportedCitations,
  missingCitations,
  citationMarkdown,
  buildHistoryContext,
} from '../src/lib/evidence';
import type { Source } from '../src/lib/types';

const source: Source = {
  citation: 1,
  title: 'Pricing',
  url: 'https://vendor.example/pricing',
  excerpt: 'Price is $29 per seat, billed annually.',
  retrievedAt: '2026-11-06T10:00:00Z',
  publishedAt: null,
  crawledAt: null,
};
describe('evidence handling', () => {
  it('blocks executable and credential-bearing URLs', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('https://user:secret@example.com')).toBeNull();
    expect(safeUrl('data:text/html,hello')).toBeNull();
    expect(safeUrl('https://example.com/pricing#enterprise')).toBe('https://example.com/pricing');
  });
  it('flags invented references and links only registered sources', () => {
    expect(unsupportedCitations('A [1]. B [9]. C [9].', [source])).toEqual([9]);
    expect(unsupportedCitations('A [1, 9].', [source])).toEqual([9]);
    expect(citationMarkdown('A [1], B [9]. [1](https://existing.example)', [source])).toBe(
      'A [1](#source-1), B [9]. [1](https://existing.example)',
    );
  });
  it('detects omitted inline citations without treating source links as numbered evidence', () => {
    expect(missingCitations('The plan costs $29.', [source])).toBe(true);
    expect(missingCitations('Details [Pricing](https://vendor.example/pricing)', [source])).toBe(
      true,
    );
    expect(missingCitations('The plan costs $29 [1].', [source])).toBe(false);
    expect(missingCitations('The plan costs $29 [1, 2].', [source])).toBe(false);
    expect(missingCitations('An index speeds up lookups.', [])).toBe(false);
  });
  it('reports truncated context rather than pretending recall was exhaustive', () => {
    const rows = [1, 2, 3].map((i) => ({
      id: `${i}`,
      role: 'user',
      text: 'x'.repeat(100),
      createdAt: '2026-11-03T10:00:00Z',
    }));
    const result = buildHistoryContext(rows, 550);
    expect(result.included).toHaveLength(2);
    expect(result.truncated).toBe(true);
    expect(buildHistoryContext(rows).truncated).toBe(false);
  });
});
