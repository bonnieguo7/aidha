-- Notes on a calendar event that Aidha has no copy of (one that runs over
-- several days). Kept here only: nothing is written to the calendar.
create table event_notes (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  -- The event's key as the app names it.
  event_key text not null,
  notes text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, event_key)
);

alter table event_notes enable row level security;

create policy "Users can view their own event notes"
  on event_notes for select
  using (auth.uid() = user_id);

create policy "Users can insert their own event notes"
  on event_notes for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own event notes"
  on event_notes for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own event notes"
  on event_notes for delete
  using (auth.uid() = user_id);
