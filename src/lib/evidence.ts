import type { Source } from './types';

export function safeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

export function unsupportedCitations(text: string, sources: Source[]): number[] {
  const known = new Set(sources.map((source) => source.citation));
  const used = [...text.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\](?!\()/g)].flatMap((match) =>
    match[1].split(',').map(Number),
  );
  return [...new Set(used.filter((id) => !known.has(id)))];
}

export function missingCitations(text: string, sources: Source[]): boolean {
  return sources.length > 0 && !/\[\d+(?:\s*,\s*\d+)*\](?!\()/.test(text);
}

export function citationMarkdown(text: string, sources: Source[]): string {
  const known = new Set(sources.map((source) => source.citation));
  // Only map references backed by this answer's stored evidence.
  return text.replace(/\[(\d+(?:\s*,\s*\d+)*)\](?!\()/g, (_match, group: string) =>
    group
      .split(',')
      .map(Number)
      .map((id) => (known.has(id) ? `[${id}](#source-${id})` : `[${id}]`))
      .join(''),
  );
}

export function buildHistoryContext(
  items: { role: string; text: string; createdAt: string; id: string }[],
  maxCharacters = 60000,
) {
  let used = 0;
  const included = [];
  for (const item of items) {
    const size = item.text.length + 160;
    if (used + size > maxCharacters) break;
    included.push(item);
    used += size;
  }
  return { text: JSON.stringify(included), truncated: included.length < items.length, included };
}
