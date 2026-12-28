-- UNDO. Run in KITCHYN's SQL editor if we go back, then point kitchyn.app at
-- Kitchyn again. Only before Foodo has taken a real order. All 11 jobs were on
-- when this was written (28 Dec 2026).
select cron.alter_job(job_id := jobid, active := true) from cron.job;
select jobname, active from cron.job order by jobname;
