-- Becoming Her: private per-user sync storage
-- Run this once in Supabase Dashboard > SQL Editor > New query.

create table if not exists public.becoming_her_sync (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.becoming_her_sync enable row level security;

revoke all on table public.becoming_her_sync from anon;
grant select, insert, update, delete on table public.becoming_her_sync to authenticated;

drop policy if exists "Users can read their own Becoming Her data" on public.becoming_her_sync;
create policy "Users can read their own Becoming Her data"
  on public.becoming_her_sync
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own Becoming Her data" on public.becoming_her_sync;
create policy "Users can insert their own Becoming Her data"
  on public.becoming_her_sync
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own Becoming Her data" on public.becoming_her_sync;
create policy "Users can update their own Becoming Her data"
  on public.becoming_her_sync
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own Becoming Her data" on public.becoming_her_sync;
create policy "Users can delete their own Becoming Her data"
  on public.becoming_her_sync
  for delete
  to authenticated
  using (auth.uid() = user_id);
