-- inji discipline system: push subscriptions, the coach's messages and
-- reminder bookkeeping, evening reports, AI chat history and the personal
-- token the iPhone Shortcuts use for the lock status.
--
-- Additive only: user_data (the synced app blob) is not changed. Everything
-- the server writes on its own lives in these tables, so it can never collide
-- with a device saving the blob.
-- Safe to run more than once.

-- ── Web Push subscriptions (one row per device) ─────────────────────────────
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failures int not null default 0
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;

drop policy if exists "own push subscriptions: read" on public.push_subscriptions;
create policy "own push subscriptions: read" on public.push_subscriptions
  for select using (auth.uid() = user_id);
drop policy if exists "own push subscriptions: add" on public.push_subscriptions;
create policy "own push subscriptions: add" on public.push_subscriptions
  for insert with check (auth.uid() = user_id);
drop policy if exists "own push subscriptions: update" on public.push_subscriptions;
create policy "own push subscriptions: update" on public.push_subscriptions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own push subscriptions: remove" on public.push_subscriptions;
create policy "own push subscriptions: remove" on public.push_subscriptions
  for delete using (auth.uid() = user_id);

-- ── Everything the coach has said (pushes, morning plan, evening report) ────
create table if not exists public.coach_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,            -- morning | due | nudge | evening | test | chat
  item_keys text[] not null default '{}',
  level int not null default 0,  -- how far a reminder has escalated
  title text not null,
  body text not null,
  pushed boolean not null default false,
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index if not exists coach_messages_user_idx on public.coach_messages (user_id, created_at desc);
alter table public.coach_messages enable row level security;

drop policy if exists "own coach messages: read" on public.coach_messages;
create policy "own coach messages: read" on public.coach_messages
  for select using (auth.uid() = user_id);
drop policy if exists "own coach messages: mark seen" on public.coach_messages;
create policy "own coach messages: mark seen" on public.coach_messages
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ── Reminder bookkeeping per item per day (server only) ─────────────────────
create table if not exists public.nudge_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  item_key text not null,        -- 'task:<id>', 'habit:<id>', … or 'morning' / 'evening'
  sent_count int not null default 0,
  last_sent_at timestamptz,
  primary key (user_id, day, item_key)
);
alter table public.nudge_log enable row level security; -- no policies: service role only

-- ── Evening reports ─────────────────────────────────────────────────────────
create table if not exists public.daily_reports (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  done jsonb not null default '[]'::jsonb,
  missed jsonb not null default '[]'::jsonb,
  stats jsonb not null default '{}'::jsonb,
  summary text not null default '',
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.daily_reports enable row level security;

drop policy if exists "own reports: read" on public.daily_reports;
create policy "own reports: read" on public.daily_reports
  for select using (auth.uid() = user_id);

-- ── AI chat history (habit / learning / coach threads) ──────────────────────
create table if not exists public.ai_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  thread text not null,          -- 'habit:<id>', 'learning:<id>', 'coach'
  role text not null check (role in ('user', 'model')),
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_messages_thread_idx on public.ai_messages (user_id, thread, created_at);
alter table public.ai_messages enable row level security;

drop policy if exists "own ai messages: read" on public.ai_messages;
create policy "own ai messages: read" on public.ai_messages
  for select using (auth.uid() = user_id);
drop policy if exists "own ai messages: delete" on public.ai_messages;
create policy "own ai messages: delete" on public.ai_messages
  for delete using (auth.uid() = user_id);

-- ── Personal status token for iPhone Shortcuts ──────────────────────────────
-- Only a SHA-256 hash is stored. The token itself is shown once, when made.
create table if not exists public.status_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.status_tokens enable row level security;

drop policy if exists "own status token: read" on public.status_tokens;
create policy "own status token: read" on public.status_tokens
  for select using (auth.uid() = user_id);
drop policy if exists "own status token: revoke" on public.status_tokens;
create policy "own status token: revoke" on public.status_tokens
  for delete using (auth.uid() = user_id);

create or replace function public.rotate_status_token()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.status_tokens (user_id, token_hash, created_at)
  values (auth.uid(), encode(extensions.digest(token, 'sha256'), 'hex'), now())
  on conflict (user_id) do update
    set token_hash = excluded.token_hash, created_at = now(), last_used_at = null;
  return token;
end;
$$;

revoke all on function public.rotate_status_token() from public, anon;
grant execute on function public.rotate_status_token() to authenticated;

-- ── What the coach learned in the intake interview, per habit / learning path ──
create table if not exists public.coach_profiles (
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,         -- 'habit:<id>' | 'learning:<id>'
  summary text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, subject)
);
alter table public.coach_profiles enable row level security;

drop policy if exists "own coach profiles: read" on public.coach_profiles;
create policy "own coach profiles: read" on public.coach_profiles
  for select using (auth.uid() = user_id);
drop policy if exists "own coach profiles: reset" on public.coach_profiles;
create policy "own coach profiles: reset" on public.coach_profiles
  for delete using (auth.uid() = user_id);
