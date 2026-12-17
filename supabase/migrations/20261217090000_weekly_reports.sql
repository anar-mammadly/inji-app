-- inji: the Sunday report — this week compared with the last one.
-- Additive only. Written by the tick Edge Function (service role); each user
-- reads their own.
create table if not exists public.weekly_reports (
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null, -- the Monday
  stats jsonb not null default '{}'::jsonb, -- { cur, prev } from weekSummary()
  summary text not null default '',
  created_at timestamptz not null default now(),
  primary key (user_id, week_start)
);
alter table public.weekly_reports enable row level security;

drop policy if exists "own weekly reports: read" on public.weekly_reports;
create policy "own weekly reports: read" on public.weekly_reports
  for select using (auth.uid() = user_id);
