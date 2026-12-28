-- A super admin signed in with only a password gets nothing from the database.
--
-- The admin website already refuses them (apps/web/lib/admin-access.ts), but the
-- browser's own database connection doesn't go through the website: with a stolen
-- password, the super_admin policies would answer directly. Here the same rule
-- applies at the source: super admin powers need an "aal2" session, meaning an
-- authenticator code was entered.
--
-- Apply AFTER the website release that has the authenticator set-up screen.
-- Restaurants, staff, riders, customers and signed-out visitors are unaffected.
-- Safe to run more than once.

-- 1. Is this session allowed to act as who it is? Only ever false for a super
--    admin without a code.
create or replace function public.session_is_proven()
  returns boolean
  language sql stable security definer
  set search_path = public
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (
        select 1 from public.user_profiles
        where id = auth.uid() and role::text = 'super_admin'
      )
$$;

revoke all on function public.session_is_proven() from public;
grant execute on function public.session_is_proven() to anon, authenticated, service_role;

-- 2. Policies and functions that ask "are you super_admin?" through here get
--    NULL (no role) until the code is entered.
create or replace function public.get_my_role()
  returns text
  language sql stable security definer
  set search_path = public
as $$
  select role::text from public.user_profiles
  where id = auth.uid() and public.session_is_proven()
$$;

-- 3. Older policies look the role up themselves. RESTRICTIVE policies are ANDed
--    with whatever is already there, so this only ever removes access. The
--    sub-select makes Postgres evaluate it once per query, not once per row.
do $$
declare
  t record;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relrowsecurity
  loop
    execute format('drop policy if exists admin_needs_authenticator on public.%I', t.relname);
    execute format(
      'create policy admin_needs_authenticator on public.%I as restrictive for all to authenticated using (%s) with check (%s)',
      t.relname,
      -- Sign-in reads your own role before asking for the code.
      case when t.relname = 'user_profiles'
        then '(select public.session_is_proven()) or id = (select auth.uid())'
        else '(select public.session_is_proven())' end,
      '(select public.session_is_proven())'
    );
  end loop;
end $$;

notify pgrst, 'reload schema';
