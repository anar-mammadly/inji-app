-- inji: run the coach every 5 minutes.
-- Run in Supabase > SQL Editor AFTER the Edge Functions are deployed.
-- Replace the two placeholders first (see SETUP.md). The values go into
-- Supabase Vault, so they are never stored in this repository.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- 1) secrets (run once; to change one, use vault.update_secret)
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1', 'inji_functions_url')
where not exists (select 1 from vault.secrets where name = 'inji_functions_url');
select vault.create_secret('<the same value as the CRON_SECRET function secret>', 'inji_cron_secret')
where not exists (select 1 from vault.secrets where name = 'inji_cron_secret');

-- 2) the schedule
select cron.unschedule(jobid) from cron.job where jobname = 'inji-tick';
select cron.schedule(
  'inji-tick',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'inji_functions_url') || '/tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'inji_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
