-- The morning check-in: each user chooses whether and when to get a summary of
-- their day, and the morning-digest job writes it at that local time. For now
-- messages are only stored (and shown in the app); delivery by text comes later.

create table morning_checkin_settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  enabled boolean not null default false,
  -- Local wall-clock "HH:MM".
  send_time text not null default '08:00' check (send_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  -- IANA name, e.g. "America/New_York", kept current by the app.
  timezone text not null,
  updated_at timestamptz not null default now()
);

alter table morning_checkin_settings enable row level security;

create policy "Users can view their own check-in settings"
  on morning_checkin_settings for select
  using (auth.uid() = user_id);

create policy "Users can insert their own check-in settings"
  on morning_checkin_settings for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own check-in settings"
  on morning_checkin_settings for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table morning_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  -- The user's local date the message is for: at most one per morning.
  local_date date not null,
  body text not null,
  created_at timestamptz not null default now(),
  -- Set once it has actually been delivered (nothing delivers yet).
  delivered_at timestamptz,
  unique (user_id, local_date)
);

alter table morning_messages enable row level security;

-- Written only by the server job; users can read their own.
create policy "Users can view their own morning messages"
  on morning_messages for select
  using (auth.uid() = user_id);
