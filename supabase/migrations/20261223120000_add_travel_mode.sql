-- How the user chose to get to an event or task. Null means the app's own
-- recommendation, which is what everything has until they pick one.
alter table tasks
  add column travel_mode text
  check (travel_mode in ('transit', 'driving', 'walking'));
