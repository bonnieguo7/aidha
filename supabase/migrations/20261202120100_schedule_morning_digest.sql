-- Runs the morning-digest function every minute so each user's message is
-- written at their chosen local time. Uses the same Vault secret as the
-- start-live-activities job (see 20260827130200).
select cron.schedule(
  'morning-digest',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://ckcpppbkfyrbwabkkpli.functions.supabase.co/morning-digest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        select decrypted_secret from vault.decrypted_secrets
        where name = 'start_live_activities_service_key'
      )
    ),
    body := '{}'::jsonb
  );
  $$
);
