import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';
import { recentHistory, retrieveHistory } from '../../src/lib/server/history';

// Only the disposable LOCAL Supabase stack is eligible for this destructive fixture test.
const config = JSON.parse(
  execFileSync('npx', ['--yes', 'supabase@3.5.0', 'status', '--output', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }),
);
assert.equal(new URL(config.API_URL).hostname, '127.0.0.1');
assert.equal(new URL(config.API_URL).port, '54341');
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(config.API_URL, config.SERVICE_ROLE_KEY, options);
const first = createClient(config.API_URL, config.ANON_KEY, options);
const second = createClient(config.API_URL, config.ANON_KEY, options);
const accounts: string[] = [];
try {
  for (const db of [first, second]) {
    const { data, error } = await db.auth.signInAnonymously();
    assert.ifError(error);
    assert(data.user);
    accounts.push(data.user.id);
  }
  const conversationId = crypto.randomUUID();
  const { error: conversationError } = await first
    .from('conversations')
    .insert({ id: conversationId, user_id: accounts[0], title: 'Disposable integration fixture' });
  assert.ifError(conversationError);
  const userId = crypto.randomUUID();
  const assistantId = crypto.randomUUID();
  assert.ifError(
    (
      await first.rpc('reserve_turn', {
        p_conversation: conversationId,
        p_user_message: userId,
        p_assistant: assistantId,
        p_text: 'Shortlist Amber and Birch CRM.',
      })
    ).error,
  );
  assert.ifError(
    (
      await first
        .from('evidence')
        .insert({
          message_id: assistantId,
          user_id: accounts[0],
          citation: 1,
          url: 'https://vendor.example/pricing',
          title: 'Synthetic price',
          excerpt: 'USD 25 annually.',
        })
    ).error,
  );
  assert.ifError(
    (
      await first.rpc('finish_turn', {
        p_message: assistantId,
        p_text: 'Amber and Birch are shortlisted. [1]',
        p_status: 'complete',
        p_memory: [],
        p_metrics: {},
      })
    ).error,
  );
  console.log('PASS authenticated reserve, evidence insert, and finalize through real PostgREST');

  const recent = await recentHistory(first, conversationId, crypto.randomUUID());
  assert.equal(recent.length, 2);
  assert.equal(recent[0].role, 'user');
  const { data: nested, error: nestedError } = await first
    .from('messages')
    .select('id, evidence(*)')
    .eq('id', assistantId)
    .single();
  assert.ifError(nestedError);
  assert.equal(nested!.evidence.length, 1);
  console.log('PASS persisted history and nested evidence loading');

  for (const table of ['conversations', 'messages', 'evidence']) {
    const result = await second.from(table).select('*');
    assert.ifError(result.error);
    assert.equal(result.data!.length, 0);
  }
  assert.equal(
    (
      await second.rpc('reserve_turn', {
        p_conversation: conversationId,
        p_user_message: crypto.randomUUID(),
        p_assistant: crypto.randomUUID(),
        p_text: 'Forbidden',
      })
    ).error?.code,
    '42501',
  );
  console.log('PASS real Supabase Auth identities remain isolated');

  const datedRows = Array.from({ length: 7 }, (_, index) => ({
    id: crypto.randomUUID(),
    user_id: accounts[0],
    conversation_id: conversationId,
    role: 'user',
    text: `Synthetic November question ${index + 1}`,
    status: 'complete',
    created_at: `2026-11-03T0${index}:00:00Z`,
  }));
  datedRows.push({
    id: crypto.randomUUID(),
    user_id: accounts[0],
    conversation_id: conversationId,
    role: 'user',
    text: 'Outside the requested local date',
    status: 'complete',
    created_at: '2026-11-03T18:30:00Z',
  });
  assert.ifError((await admin.from('messages').insert(datedRows)).error);
  const dated = await retrieveHistory(
    first,
    {
      intent: 'recall',
      query: 'deliberately irrelevant',
      startDate: '2026-11-03',
      endDate: '2026-11-04',
    },
    'Asia/Kolkata',
    crypto.randomUUID(),
  );
  assert.equal(dated.items.length, 7);
  assert.equal(dated.truncated, false);
  assert(dated.items.every((row) => row.text.startsWith('Synthetic November')));
  console.log(
    'PASS date enumeration includes all seven questions, ignores keyword ranking, and excludes next-day boundary',
  );

  const matched = await retrieveHistory(
    first,
    { intent: 'recall', query: 'Amber OR Birch', startDate: null, endDate: null },
    'Asia/Kolkata',
    crypto.randomUUID(),
  );
  assert(matched.items.some((row) => row.id === userId));
  assert(matched.items.some((row) => row.id === assistantId));
  console.log('PASS full-text retrieval includes the original question and answer');

  const isolated = await retrieveHistory(
    second,
    { intent: 'recall', query: 'Amber OR Birch', startDate: null, endDate: null },
    'Asia/Kolkata',
    crypto.randomUUID(),
  );
  assert.deepEqual(isolated.items, []);
  console.log('PASS production history retrieval cannot cross user boundaries');
} finally {
  for (const id of accounts) {
    const { error } = await admin.auth.admin.deleteUser(id);
    assert.ifError(error);
  }
}
console.log(
  'All integration checks passed. Disposable fixture accounts were removed. No model or Exa calls made.',
);
