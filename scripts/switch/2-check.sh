#!/usr/bin/env bash
# Compares Kitchyn and Foodo: rows in every table, the total of every money
# column, and sign-in accounts. Reads only. Exits 1 if anything differs.
set -euo pipefail
source "$(dirname "$0")/lib.sh"
ask_addresses

in_postgres <<'INNER'
set -eu
cd /work
export PGOPTIONS="-c default_transaction_read_only=on"
cat > questions.sql <<'SQL'
select format('select %L, count(*)::text%s from public.%I;', t.tablename,
  coalesce((select string_agg(format(' || '' %s='' || coalesce(sum(%I),0)::text', column_name, column_name), '' order by column_name)
    from information_schema.columns where table_schema='public' and table_name=t.tablename
      and column_name like '%\_kobo' and data_type in ('integer','bigint','numeric')), ''), t.tablename)
from pg_tables t where schemaname='public' and tablename not in ('monnify_auth_tokens','bolt_auth_tokens') order by tablename;
SQL
# Write the questions once, from Kitchyn's tables and columns: Foodo has some of
# its own (withdrawals, sales goals) that Kitchyn never had.
psql "$KITCHYN_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -f questions.sql > facts.sql
cat >> facts.sql <<'SQL'
select 'sign-in accounts', count(*)::text || ' passwords=' || md5(coalesce(string_agg(id::text || coalesce(encrypted_password,''), ',' order by id), '')) from auth.users;
select 'order numbers', last_value::text from public.order_number_seq;
SQL
psql "$KITCHYN_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -f facts.sql > kitchyn.txt
psql "$FOODO_DB_URL" -X -A -t -v ON_ERROR_STOP=1 -f facts.sql > foodo.txt
if diff kitchyn.txt foodo.txt > diff.txt; then
  echo "MATCH. $(wc -l < kitchyn.txt) checks, all the same."
else
  echo "NOT THE SAME.  - is Kitchyn, + is Foodo"; cat diff.txt
  echo "During practice, small differences are normal while Kitchyn is open. On the night, there must be none."
  exit 1
fi
INNER
