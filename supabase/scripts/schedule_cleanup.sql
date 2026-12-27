-- CouponLoop daily cleanup scheduling setup.
-- Run manually in Supabase SQL Editor after the Edge Function is deployed.
-- Review before running.
-- Requires pg_cron and pg_net to be enabled in Supabase.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'couponloop-daily-cleanup',
  '0 3 * * *',
  $cron$
  select net.http_post(
    url := 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/cleanup-screenshots',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer YOUR_SUPABASE_ANON_OR_SERVICE_ROLE_SECRET'
    ),
    body := '{}'::jsonb
  );
  $cron$
);
