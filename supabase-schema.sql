-- TaskFlow Cloud: tabela de armazenamento por usuário
-- Execute este script no SQL Editor do seu projeto Supabase.

create table if not exists public.taskflow_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tasks jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.taskflow_data enable row level security;

revoke all on table public.taskflow_data from anon;
grant select, insert, update on table public.taskflow_data to authenticated;

drop policy if exists "Users can read own TaskFlow data" on public.taskflow_data;
create policy "Users can read own TaskFlow data"
on public.taskflow_data
for select
to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own TaskFlow data" on public.taskflow_data;
create policy "Users can insert own TaskFlow data"
on public.taskflow_data
for insert
to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own TaskFlow data" on public.taskflow_data;
create policy "Users can update own TaskFlow data"
on public.taskflow_data
for update
to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
