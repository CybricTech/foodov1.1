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
select jobname, active, command like '%uhaefuadwklrtxndgjsv%' as calls_foodo, command like '%hcyxbmfbyvgybriloffo%' as calls_kitchyn from cron.job order by jobname;
