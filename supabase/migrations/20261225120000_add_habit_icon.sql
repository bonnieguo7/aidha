-- The icon picked for a habit, by its name in the app's icon set. Empty means
-- the app picks one from the habit's title.
alter table habits
  add column icon text check (length(icon) between 1 and 60);
