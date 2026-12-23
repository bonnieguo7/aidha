-- One row each time the user taps "I left!" on something with a leave-by time.
-- Kept apart from tasks so the stamp survives the task being edited or deleted:
-- it holds its own copy of the title and of the leave-by time as it stood then.
create table departures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  task_id uuid references tasks (id) on delete set null,
  title text not null,
  -- The task's start time. With task_id, says which outing this was, so one that
  -- is moved to another day can be left for again.
  event_at timestamptz not null,
  leaving_by timestamptz not null,
  left_at timestamptz not null default now(),
  -- A double tap can't count twice.
  unique (task_id, event_at)
);

create index departures_user_id_left_at_idx on departures (user_id, left_at);

alter table departures enable row level security;

create policy "Users can view their own departures"
  on departures for select
  using (auth.uid() = user_id);

-- Only for one of the user's own tasks.
create policy "Users can insert their own departures"
  on departures for insert
  with check (
    auth.uid() = user_id
    and exists (select 1 from tasks t where t.id = task_id and t.user_id = auth.uid())
  );

create policy "Users can delete their own departures"
  on departures for delete
  using (auth.uid() = user_id);
