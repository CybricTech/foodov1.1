-- Run in KITCHYN's SQL editor on the night, before the final copy.
select cron.alter_job(job_id := jobid, active := false) from cron.job;
select jobname, active from cron.job order by jobname;
