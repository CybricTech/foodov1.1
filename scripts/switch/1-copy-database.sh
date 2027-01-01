#!/usr/bin/env bash
# Replaces the data in Foodo's database with a fresh copy of Kitchyn's:
# every table, plus sign-in accounts and passwords. Kitchyn is only read.
# All or nothing: if any step fails, Foodo keeps the data it had.
set -euo pipefail
source "$(dirname "$0")/lib.sh"
ask_addresses
if [ -z "${SWITCH_TEST:-}" ]; then
  echo "This REPLACES all data in Foodo's database with Kitchyn's."
  read -rp 'Type "replace foodo" to continue: ' answer
  [ "$answer" = "replace foodo" ] || { echo "Stopped. Nothing changed."; exit 1; }
fi

in_postgres <<'INNER'
set -eu
cd /work
echo "Reading Kitchyn..."
export PGOPTIONS="-c default_transaction_read_only=on"
# One dump, so every table is from the same instant. Cached payment and rider
# logins belong to Kitchyn's keys, so they are left behind.
pg_dump "$KITCHYN_DB_URL" --data-only --no-owner --no-privileges \
  -t 'public.*' -t auth.users -t auth.identities \
  --exclude-table-data=public.monnify_auth_tokens \
  --exclude-table-data=public.bolt_auth_tokens \
  -f data.sql 2> dump.log || { cat dump.log; exit 1; }
unset PGOPTIONS

cat > before.sql <<'SQL'
\set ON_ERROR_STOP on
set session_replication_role = replica; -- no triggers: a copy must not send messages or move wallets
-- Once a merchant has withdrawn on Foodo, a copy would forget it and pay twice.
do $$ declare n bigint := 0; begin
  if to_regclass('public.merchant_withdrawals') is not null then
    execute 'select count(*) from public.merchant_withdrawals' into n;
  end if;
  if n > 0 then raise exception 'Foodo already has % withdrawals. It is live: do not copy over it.', n; end if;
end $$;
create temp table keep_authenticators as select * from auth.mfa_factors;
do $$ declare t text; begin
  select string_agg(format('public.%I', tablename), ', ') into t from pg_tables where schemaname = 'public';
  execute 'truncate ' || t || ', auth.users cascade';
end $$;
SQL

cat > after.sql <<'SQL'
\set ON_ERROR_STOP on
-- Point photos at Foodo's own storage.
do $$ declare c record; begin
  for c in
    select table_name, column_name, data_type from information_schema.columns
    join information_schema.tables using (table_schema, table_name)
    where table_schema = 'public' and table_type = 'BASE TABLE'
      and data_type in ('text', 'character varying', 'jsonb')
      and table_name not in ('activity_log', 'audit_logs', 'auth_events', 'sms_logs', 'whatsapp_outbox')
  loop
    execute format(
      'update public.%1$I set %2$I = replace(%2$I::text, %4$L, %5$L)::%3$s where %2$I::text like %6$L',
      c.table_name, c.column_name, c.data_type,
      :'kitchyn' || '.supabase.co', :'foodo' || '.supabase.co', '%' || :'kitchyn' || '.supabase.co%');
  end loop;
end $$;
-- Foodo's authenticators survive, for accounts that still exist.
insert into auth.mfa_factors select k.* from keep_authenticators k where exists (select 1 from auth.users u where u.id = k.user_id);
SQL
# psql doesn't fill variables inside $$ blocks, so write the project ids in.
sed -i "s/:'kitchyn'/'$KITCHYN_REF'/g; s/:'foodo'/'$FOODO_REF'/g" after.sql

echo "Loading into Foodo..."
psql "$FOODO_DB_URL" -q -X -v ON_ERROR_STOP=1 --single-transaction -f before.sql -f data.sql -f after.sql > load.log 2>&1 \
  || { tail -20 load.log; echo "FAILED. Foodo still has the data it had before."; exit 1; }
echo "Done. Next: 2-check.sh"
INNER
