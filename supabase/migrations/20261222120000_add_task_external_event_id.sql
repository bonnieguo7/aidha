-- Set on an item that's Aidha's own copy of a calendar event (made the first
-- time the user edits one). The key of the calendar event it came from, so the
-- original isn't listed again beside the copy - even after it's renamed, moved
-- or completed.
alter table tasks add column external_event_id text;

-- One copy per calendar event.
create unique index tasks_external_event_id on tasks (user_id, external_event_id) where external_event_id is not null;
