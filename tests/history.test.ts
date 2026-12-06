import { describe, expect, it } from 'vitest';
import { exactDateRecall } from '../src/lib/server/history';

describe('unambiguous date recall without a model', () => {
  const now = new Date('2026-11-03T20:00:00Z');
  it('resolves the user calendar day, including yesterday across month boundaries', () => {
    expect(exactDateRecall('What did I ask you today?', now, 'Asia/Kolkata')).toEqual({
      intent: 'recall',
      query: '',
      startDate: '2026-11-04',
      endDate: '2026-11-05',
    });
    expect(
      exactDateRecall('What did I ask yesterday?', new Date('2026-11-01T00:00:00Z'), 'UTC'),
    ).toMatchObject({ startDate: '2026-10-31', endDate: '2026-11-01' });
    expect(exactDateRecall('What did I ask on 2026-11-03?', now, 'America/New_York')).toMatchObject(
      { startDate: '2026-11-03', endDate: '2026-11-04' },
    );
  });
  it('defers ambiguous, invalid, compound and world-event dates to the planner', () => {
    for (const text of [
      'What did I ask you last Tuesday?',
      'What did I ask on 2026-02-30?',
      'What did I ask today and is it still correct?',
      'What happened today?',
      'What did I ask on 3 November?',
    ]) {
      expect(exactDateRecall(text, now, 'UTC')).toBeNull();
    }
  });
});
