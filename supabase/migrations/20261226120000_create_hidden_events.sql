-- Calendar events the user removed from Aidha. Aidha only reads calendars, so
-- the event stays where it is and is simply left out here.
create table hidden_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  -- The event's key as the app names it. With whole_series, the key of the
  -- repeating event, covering every occurrence.
  event_key text not null,
  whole_series boolean not null default false,
  -- To list it for restoring, and to recognise the same event read from another
  -- calendar (one that's in both Google and on the phone).
  title text not null,
  starts_at timestamptz not null,
  hidden_at timestamptz not null default now(),
  unique (user_id, event_key)
);

alter table hidden_events enable row level security;

create policy "Users can view their own hidden events"
  on hidden_events for select
  using (auth.uid() = user_id);

create policy "Users can insert their own hidden events"
  on hidden_events for insert
  with check (auth.uid() = user_id);

create policy "Users can delete their own hidden events"
  on hidden_events for delete
  using (auth.uid() = user_id);
