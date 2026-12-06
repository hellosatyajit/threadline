import { describe, expect, it } from 'vitest';
import { initialSearchChoice } from '../src/lib/server/search-policy';

describe('first-step search policy', () => {
  it.each([
    'share about you can see everything movie',
    'Tell me about the movie Crash.',
    'Tell me about the movie Zorblax Teapot 849271.',
    'Who is Ada Lovelace?',
    'Tell me about the company Linear.',
    'Look up Bambu Lab A1.',
    'Search the official Node.js documentation.',
    'What is recent news on Nvidia CEO?',
    'Compare Neon versus Supabase pricing.',
  ])('requires a lookup before answering: %s', (text) => {
    expect(initialSearchChoice(text, 'chat', false)).toBe('required');
  });
  it.each([
    'Hello!',
    'Write a fictional movie synopsis.',
    'Please translate this movie review into Hindi.',
    'Summarize this company description: We build search software.',
    'Tell me about this movie without searching the web.',
    'Do not search. Who is the CEO of Nvidia?',
    'Explain database indexes. No web search.',
  ])('does not search: %s', (text) => {
    expect(initialSearchChoice(text, 'chat', false)).toBe('none');
  });
  it('leaves stable knowledge optional and distinguishes recall from revalidation', () => {
    expect(initialSearchChoice('Explain database indexes.', 'chat', false)).toBe('auto');
    expect(initialSearchChoice('Explain binary search.', 'chat', false)).toBe('auto');
    expect(initialSearchChoice('How do search engines work?', 'chat', false)).toBe('auto');
    expect(initialSearchChoice('Which movie did I ask about?', 'recall', true)).toBe('none');
    expect(initialSearchChoice('What did I search for yesterday?', 'recall', true)).toBe('none');
    expect(initialSearchChoice('Has its pricing changed?', 'revalidate', true)).toBe('required');
    expect(initialSearchChoice('Has its pricing changed?', 'revalidate', false)).toBe('auto');
    expect(initialSearchChoice('Search the web for the movie we discussed.', 'recall', true)).toBe(
      'required',
    );
    expect(
      initialSearchChoice(
        'Write a summary after you search the web for the latest movie news.',
        'chat',
        false,
      ),
    ).toBe('required');
  });
});
