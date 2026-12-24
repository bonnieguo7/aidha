-- Habits that Apple Health checks off. Only the link and the days already
-- settled are stored; the health readings themselves stay on the phone.
alter table habits
  add column health_metric text
    check (health_metric in ('steps', 'exercise_minutes', 'strength_workout', 'sleep_hours')),
  add column health_goal numeric check (health_goal > 0),
  -- The earliest day checked against Health; empty until its history has been.
  add column health_since date,
  -- Days ("YYYY-MM-DD") whose goal has been counted, so unchecking one sticks.
  add column health_checked_days text[] not null default '{}';
