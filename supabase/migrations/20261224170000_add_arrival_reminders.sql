-- "Print receipt when I get to work": reminds the user once, the next time they
-- arrive at the task's location.
alter table tasks
  add column remind_on_arrival boolean not null default false,
  -- When that reminder was shown. Null = still waiting.
  add column arrival_reminded_at timestamptz;

-- Where the user's own "home" and "work" are, which no map search can know.
create table saved_places (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (name in ('home', 'work')),
  address text not null,
  latitude double precision not null,
  longitude double precision not null,
  primary key (user_id, name)
);

alter table saved_places enable row level security;

create policy "Users can manage their own saved places"
  on saved_places for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
