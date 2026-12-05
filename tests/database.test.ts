import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';

const db = new PGlite();
const a = '10000000-0000-4000-8000-000000000001';
const b = '10000000-0000-4000-8000-000000000002';
const conversation = '20000000-0000-4000-8000-000000000001';
const userMessage = '30000000-0000-4000-8000-000000000001';
const assistantMessage = '40000000-0000-4000-8000-000000000001';
async function asUser(id: string) {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
  await db.exec('set role authenticated');
}

beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;`);
  await db.exec(
    await readFile(
      new URL('../supabase/migrations/20261206000000_initial.sql', import.meta.url),
      'utf8',
    ),
  );
  await db.query('insert into auth.users(id) values($1), ($2)', [a, b]);
  await asUser(a);
  await db.query('insert into public.conversations(id, user_id, title) values($1, $2, $3)', [
    conversation,
    a,
    'Monday shortlist',
  ]);
});
afterAll(async () => {
  await db.close();
});

describe('actual migration against Postgres (PGlite)', () => {
  it('prevents a second user from seeing or deleting another user’s conversation', async () => {
    await asUser(b);
    expect((await db.query('select * from public.conversations')).rows).toHaveLength(0);
    expect(
      (await db.query('delete from public.conversations where id=$1 returning id', [conversation]))
        .rows,
    ).toHaveLength(0);
    await expect(
      db.query('insert into public.conversations(user_id,title) values($1,$2)', [a, 'forged']),
    ).rejects.toThrow();
    await expect(
      db.query('select public.reserve_turn($1,$2,$3,$4)', [
        conversation,
        userMessage,
        assistantMessage,
        'steal',
      ]),
    ).rejects.toThrow('Conversation not found');
  });
  it('denies unauthenticated reads and prevents direct message forgery', async () => {
    await db.exec('reset role; set role anon');
    await expect(db.query('select * from public.messages')).rejects.toThrow();
    await expect(
      db.query('select public.reserve_turn($1,$2,$3,$4)', [
        conversation,
        userMessage,
        assistantMessage,
        'steal',
      ]),
    ).rejects.toThrow();
    await asUser(a);
    await expect(
      db.query(
        "insert into public.messages(id,conversation_id,user_id,role,text) values(gen_random_uuid(),$1,$2,'assistant','forged')",
        [conversation, a],
      ),
    ).rejects.toThrow();
  });
  it('reserves a pair of messages and rejects duplicates and concurrent turns', async () => {
    await asUser(a);
    await db.query('select public.reserve_turn($1,$2,$3,$4)', [
      conversation,
      userMessage,
      assistantMessage,
      'What did I ask on Monday?',
    ]);
    expect((await db.query('select * from public.messages')).rows).toHaveLength(2);
    await expect(
      db.query('select public.reserve_turn($1,$2,$3,$4)', [
        conversation,
        userMessage,
        assistantMessage,
        'retry',
      ]),
    ).rejects.toThrow('already been submitted');
    await expect(
      db.query('select public.reserve_turn($1,gen_random_uuid(),gen_random_uuid(),$2)', [
        conversation,
        'parallel',
      ]),
    ).rejects.toThrow('already running');
  });
  it('isolates evidence and finalizes only the caller’s pending answer', async () => {
    await asUser(b);
    expect((await db.query('select * from public.messages')).rows).toHaveLength(0);
    await expect(
      db.query("select public.finish_turn($1,'forged','complete','[]','{}')", [assistantMessage]),
    ).rejects.toThrow();
    await asUser(a);
    await db.query(
      "insert into public.evidence(message_id,user_id,citation,url,title,excerpt) values($1,$2,1,'https://vendor.example/pricing','Pricing','Original price')",
      [assistantMessage, a],
    );
    await db.query("select public.finish_turn($1,'Earlier answer [1]','complete','[]','{}')", [
      assistantMessage,
    ]);
    await expect(
      db.query("select public.finish_turn($1,'overwrite history','complete','[]','{}')", [
        assistantMessage,
      ]),
    ).rejects.toThrow();
    await asUser(b);
    expect((await db.query('select * from public.evidence')).rows).toHaveLength(0);
    await expect(
      db.query(
        "insert into public.evidence(message_id,user_id,citation,url,title,excerpt) values($1,$2,2,'https://vendor.example','Forged','Forged')",
        [assistantMessage, b],
      ),
    ).rejects.toThrow();
  });
  it('enforces the database request budget without trusting the caller', async () => {
    await db.exec('reset role');
    await db.query('insert into public.request_log(user_id) select $1 from generate_series(1,30)', [
      a,
    ]);
    await asUser(a);
    await expect(
      db.query('select public.reserve_turn($1,gen_random_uuid(),gen_random_uuid(),$2)', [
        conversation,
        'Another turn',
      ]),
    ).rejects.toThrow('Usage limit');
    await expect(db.query('delete from public.request_log')).rejects.toThrow();
  });
  it('deletes a conversation’s messages and evidence with it', async () => {
    await asUser(a);
    await db.query('delete from public.conversations where id=$1', [conversation]);
    expect((await db.query('select * from public.messages')).rows).toHaveLength(0);
    expect((await db.query('select * from public.evidence')).rows).toHaveLength(0);
  });
});
