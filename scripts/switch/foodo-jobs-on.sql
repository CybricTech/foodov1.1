-- Run in FOODO's SQL editor, last: after the functions and their keys are set
-- up, and after Kitchyn's jobs are off. Points the jobs at Foodo and turns them
-- on. settle-payouts stays off: payouts are made by hand.
do $$ begin
  if not exists (select 1 from vault.decrypted_secrets where name = 'cron_bearer_key') then
    raise exception 'vault.cron_bearer_key is missing';
  end if;
end $$;
select cron.alter_job(
  job_id := jobid,
  command := replace(command, 'hcyxbmfbyvgybriloffo', 'uhaefuadwklrtxndgjsv'),
  active := jobname <> 'settle-payouts'
) from cron.job;
-- New on Foodo: ask FossaPay about withdrawals still on their way.
select cron.schedule('sync-withdrawals', '*/5 * * * *', $c$
  select net.http_post(
    url := 'https://www.foodo.ng/api/cron/sync-withdrawals',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_bearer_key')),
    body := '{}'::jsonb);
$c$);
select jobname, active, command like '%uhaefuadwklrtxndgjsv%' as calls_foodo, command like '%hcyxbmfbyvgybriloffo%' as calls_kitchyn from cron.job order by jobname;
