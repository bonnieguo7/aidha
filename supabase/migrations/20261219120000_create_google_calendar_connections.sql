-- A user's connection to their Google Calendar. Holds the long-lived refresh
-- token the server uses to read their events (for the app and for the morning
-- summary), so it must never reach a phone.
--
-- Row level security is on with no policies, and the app roles have no table
-- privileges at all: only the edge functions (service role) can read or write
-- it, and they report status to the app without ever returning the token.

create table google_calendar_connections (
  user_id uuid primary key references auth.users on delete cascade,
  google_email text,
  -- The OAuth client the token was issued to: a refresh token only works with
  -- the client that got it (the dev and TestFlight apps use different ones).
  client_id text not null,
  refresh_token text not null,
  -- "needs_reconnect" once Google says the token no longer works (the user
  -- revoked access, or it expired).
  status text not null default 'active' check (status in ('active', 'needs_reconnect')),
  -- Calendars the user switched on or off, by Google calendar id. Anything not
  -- listed follows the default: shown if Google shows it, except holidays.
  calendar_overrides jsonb not null default '{}'::jsonb,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table google_calendar_connections enable row level security;

revoke all on google_calendar_connections from anon, authenticated;
