-- How often Aidha checks in through the day. The notifications are planned on
-- the phone for now; it's stored here so the same choice can drive texts later.
alter table morning_checkin_settings
  add column check_ins text not null default 'off' check (check_ins in ('off', 'light', 'normal', 'often'));
