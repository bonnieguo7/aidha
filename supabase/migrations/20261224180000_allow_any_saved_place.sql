-- Saved places can be anywhere the user names ("Gym", "Mom's"), not just home
-- and work.
alter table saved_places
  drop constraint saved_places_name_check,
  add constraint saved_places_name_check check (name = btrim(name) and char_length(name) between 1 and 40);

-- "Gym" and "gym" are one place.
create unique index saved_places_user_id_lower_name on saved_places (user_id, lower(name));
