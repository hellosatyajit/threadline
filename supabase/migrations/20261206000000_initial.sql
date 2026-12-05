create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 120),
  created_at timestamptz not null default now(),
  unique(id, user_id)
);

create table public.messages (
  id uuid primary key,
  conversation_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check(role in ('user', 'assistant')),
  text text not null default '' check(length(text) <= 100000),
  status text not null default 'pending' check(status in ('pending', 'complete', 'interrupted', 'failed')),
  memory jsonb not null default '[]',
  metrics jsonb not null default '{}',
  created_at timestamptz not null default clock_timestamp(),
  search tsvector generated always as (to_tsvector('english', text)) stored,
  foreign key(conversation_id, user_id) references public.conversations(id, user_id) on delete cascade,
  unique(id, user_id)
);
create index messages_user_time on public.messages(user_id, created_at);
create index messages_conversation_time on public.messages(conversation_id, created_at);
create index messages_search on public.messages using gin(search);

create table public.evidence (
  message_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  citation integer not null check(citation between 1 and 48),
  url text not null check(length(url) <= 4096 and url ~ '^https?://'),
  title text not null check(length(title) <= 1000),
  excerpt text not null check(length(excerpt) <= 12000),
  retrieved_at timestamptz not null default now(),
  published_at timestamptz,
  crawled_at timestamptz,
  primary key(message_id, citation),
  foreign key(message_id, user_id) references public.messages(id, user_id) on delete cascade
);

create table public.request_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index request_log_time on public.request_log(created_at);
create index request_log_user_time on public.request_log(user_id, created_at);

alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.evidence enable row level security;
alter table public.request_log enable row level security;
revoke all on public.conversations, public.messages, public.evidence, public.request_log from anon, authenticated;
grant select, insert, delete on public.conversations to authenticated;
grant select on public.messages to authenticated;
grant select, insert on public.evidence to authenticated;

create policy own_conversations_select on public.conversations for select to authenticated using ((select auth.uid()) = user_id);
create policy own_conversations_insert on public.conversations for insert to authenticated with check ((select auth.uid()) = user_id);
create policy own_conversations_delete on public.conversations for delete to authenticated using ((select auth.uid()) = user_id);
create policy own_messages on public.messages for select to authenticated using ((select auth.uid()) = user_id);
create policy own_evidence_select on public.evidence for select to authenticated using ((select auth.uid()) = user_id);
create policy own_evidence_insert on public.evidence for insert to authenticated with check (
  (select auth.uid()) = user_id and exists (
    select 1 from public.messages m where m.id = message_id and m.user_id = (select auth.uid()) and m.role = 'assistant' and m.status = 'pending'
  )
);

-- Claim the turn and enforce shared limits atomically across serverless instances.
create function public.reserve_turn(p_conversation uuid, p_user_message uuid, p_assistant uuid, p_text text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not exists(select 1 from public.conversations where id = p_conversation and user_id = uid) then
    raise exception 'Conversation not found' using errcode = '42501';
  end if;
  if length(trim(p_text)) not between 1 and 8000 then raise exception 'Invalid message' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(823473);
  if exists(select 1 from public.messages where id in (p_user_message, p_assistant)) then
    raise exception 'This message has already been submitted' using errcode = '23505';
  end if;
  if exists(select 1 from public.messages where conversation_id = p_conversation and status = 'pending' and created_at > now() - interval '3 minutes') then
    raise exception 'An answer is already running in this conversation' using errcode = '55P03';
  end if;
  if (select count(*) from public.request_log where created_at > now() - interval '1 day') >= 300
    or (select count(*) from public.request_log where user_id = uid and created_at > now() - interval '1 day') >= 30
    or (select count(*) from public.request_log where user_id = uid and created_at > now() - interval '1 minute') >= 6 then
    raise exception 'Usage limit reached. Please try again later.' using errcode = 'P0001';
  end if;
  update public.messages set status = 'interrupted' where conversation_id = p_conversation and status = 'pending';
  insert into public.request_log(user_id) values(uid);
  insert into public.messages(id, conversation_id, user_id, role, text, status) values(p_user_message, p_conversation, uid, 'user', p_text, 'complete');
  insert into public.messages(id, conversation_id, user_id, role) values(p_assistant, p_conversation, uid, 'assistant');
end;
$$;

create function public.finish_turn(p_message uuid, p_text text, p_status text, p_memory jsonb, p_metrics jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_status not in ('complete', 'interrupted', 'failed') or jsonb_typeof(p_memory) <> 'array' or octet_length(p_memory::text) > 150000 then
    raise exception 'Invalid completion' using errcode = '22023';
  end if;
  update public.messages set text = p_text, status = p_status, memory = p_memory, metrics = p_metrics
    where id = p_message and user_id = auth.uid() and role = 'assistant' and status = 'pending';
  if not found then raise exception 'Pending answer not found' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.reserve_turn(uuid, uuid, uuid, text), public.finish_turn(uuid, text, text, jsonb, jsonb) from public, anon;
grant execute on function public.reserve_turn(uuid, uuid, uuid, text), public.finish_turn(uuid, text, text, jsonb, jsonb) to authenticated;
