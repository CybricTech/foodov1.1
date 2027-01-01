-- ============================================================================
-- Merchants withdraw from their wallet, any time, through FossaPay.
--
--   owed       = net of every paid order not settled by hand (foodo_order_net_kobo)
--                - every withdrawal that hasn't failed (amount + fee)
--   available  = the same, counting only orders marked delivered at least 24 hours
--                ago. A pickup order is marked delivered when it's collected.
--                The time comes from orders.marked_delivered_at, which only the
--                database sets: pickups never had a delivered_at, and a merchant
--                could write their own.
--
-- Nothing can be withdrawn for 24 hours after the bank account changes, so someone
-- who gets into a merchant's account can't empty the wallet before it's noticed.
--
-- Balances are worked out from orders and withdrawals every time, never adjusted,
-- so they can't drift. A failed withdrawal stops counting, which is what puts the
-- money back. Available can go below zero (an order refunded after its money was
-- withdrawn): the next sales cover it.
--
-- Off by default, twice: platform_settings.withdrawals_enabled for everyone and
-- restaurant_wallets.withdrawals_enabled for each restaurant. Both must be on.
-- Safe to run more than once.
-- ============================================================================

-- ── 1. Settings ─────────────────────────────────────────────────────────────
alter table public.platform_settings
  add column if not exists withdrawal_fee_kobo bigint not null default 35000 check (withdrawal_fee_kobo >= 0),
  add column if not exists withdrawal_min_kobo bigint not null default 500000 check (withdrawal_min_kobo >= 100),
  add column if not exists withdrawals_enabled boolean not null default false;

-- On the wallet, not on restaurants: merchants can edit their restaurant row.
alter table public.restaurant_wallets
  add column if not exists withdrawals_enabled boolean not null default false,
  add column if not exists bank_changed_at timestamptz;

-- When each order was marked delivered. Whatever a request sends is ignored.
alter table public.orders add column if not exists marked_delivered_at timestamptz;

create or replace function public.trg_stamp_marked_delivered()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status::text <> 'delivered' then
    new.marked_delivered_at := null;
  elsif tg_op = 'UPDATE' and old.status::text = 'delivered' then
    new.marked_delivered_at := old.marked_delivered_at;
  else
    new.marked_delivered_at := now();
  end if;
  return new;
end $$;
drop trigger if exists stamp_marked_delivered on public.orders;
create trigger stamp_marked_delivered
  before insert or update on public.orders
  for each row execute function public.trg_stamp_marked_delivered();

-- When the bank account last changed. Adding the first one doesn't count.
create or replace function public.trg_note_bank_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.bank_account_number is not null
     and (old.bank_account_number, old.bank_code) is distinct from (new.bank_account_number, new.bank_code) then
    insert into restaurant_wallets (restaurant_id, bank_changed_at) values (new.id, now())
      on conflict (restaurant_id) do update set bank_changed_at = excluded.bank_changed_at;
  end if;
  return new;
end $$;
drop trigger if exists note_bank_change on public.restaurants;
create trigger note_bank_change
  after update on public.restaurants
  for each row execute function public.trg_note_bank_change();

-- ── 2. Withdrawals ──────────────────────────────────────────────────────────
create table if not exists public.merchant_withdrawals (
  id                 uuid primary key default gen_random_uuid(),
  restaurant_id      uuid not null references public.restaurants(id) on delete restrict,
  requested_by       uuid references auth.users(id) on delete set null,
  amount_kobo        bigint not null check (amount_kobo > 0),   -- reaches the bank
  fee_kobo           bigint not null check (fee_kobo >= 0),     -- taken from the wallet on top
  status             text not null default 'processing' check (status in ('processing', 'paid', 'failed')),
  reference          text not null unique,                      -- ours: how FossaPay is asked about it, and why a retry can't pay twice
  idempotency_key    text not null,                             -- from the screen: a double tap is the same withdrawal
  bank_code          text not null,                             -- FossaPay's code, and the account as it was that day
  bank_name          text not null,
  account_number     text not null,
  account_name       text not null,
  provider_payout_id text,
  provider_fee_kobo  bigint,
  failure_reason     text,
  created_at         timestamptz not null default now(),
  paid_at            timestamptz,
  failed_at          timestamptz,
  unique (restaurant_id, idempotency_key)
);
create index if not exists merchant_withdrawals_restaurant on public.merchant_withdrawals (restaurant_id, created_at desc);
create index if not exists merchant_withdrawals_open on public.merchant_withdrawals (created_at) where status = 'processing';

alter table public.merchant_withdrawals enable row level security;
drop policy if exists merchant_withdrawals_read on public.merchant_withdrawals;
create policy merchant_withdrawals_read on public.merchant_withdrawals for select using (
  (restaurant_id = public.get_my_restaurant_id() and public.get_my_role() = 'merchant_owner')
  or public.get_my_role() = 'super_admin'
);
revoke all on public.merchant_withdrawals from public, anon, authenticated;
grant select on public.merchant_withdrawals to authenticated;
grant select, insert, update on public.merchant_withdrawals to service_role;

-- ── 3. The balance ──────────────────────────────────────────────────────────
create or replace function public.foodo_wallet_balances(p_restaurant uuid)
returns table (available_kobo bigint, holding_kobo bigint, waiting_kobo bigint, on_the_way_kobo bigint, spent_kobo bigint, owed_kobo bigint)
language sql stable security definer set search_path = public as $$
  with rates as (
    select coalesce((select merchant_charge_pct from platform_settings limit 1), 0.01) as mc,
           coalesce(r.delivery_commission_pct, (select delivery_commission_pct from platform_settings limit 1), 0.10) as dc,
           r.logistics_default
      from restaurants r where r.id = p_restaurant
  ),
  nets as (
    select (o.status::text = 'delivered' and o.payment_status = 'paid') as delivered,
           -- Orders copied from Kitchyn have no marked time: use the best one they have.
           coalesce(o.marked_delivered_at, o.delivered_at, o.created_at) <= now() - interval '24 hours' as rested,
           foodo_order_net_kobo(
             o.subtotal_kobo, o.vat_kobo, o.delivery_fee_kobo, o.service_fee_kobo, o.total_kobo,
             coalesce(o.dispatch_type,
                      (select da.dispatch_type from delivery_assignments da
                        where da.order_id = o.id order by da.assigned_at desc limit 1),
                      rates.logistics_default),
             rates.mc, rates.dc) as net
      from orders o cross join rates
     where o.restaurant_id = p_restaurant
       and o.settlement_id is null
       and o.status::text not in ('cancelled', 'pending')
  ),
  e as (
    select coalesce(sum(net) filter (where delivered and rested), 0)::bigint as released,
           coalesce(sum(net) filter (where delivered and not rested), 0)::bigint as holding,
           coalesce(sum(net) filter (where not delivered), 0)::bigint as waiting
      from nets
  ),
  w as (
    select coalesce(sum(amount_kobo + fee_kobo) filter (where status in ('processing', 'paid')), 0)::bigint as spent,
           coalesce(sum(amount_kobo) filter (where status = 'processing'), 0)::bigint as on_way
      from merchant_withdrawals where restaurant_id = p_restaurant
  )
  select e.released - w.spent, e.holding, e.waiting, w.on_way, w.spent, e.released + e.holding + e.waiting - w.spent from e, w;
$$;

-- ── 4. The counters every other screen reads ────────────────────────────────
-- pending = all Foodo still owes, as before, now less withdrawals. available
-- stays 0: admin screens add the two together.
create or replace function public.recompute_restaurant_wallet(p_restaurant_id uuid)
returns void language plpgsql set search_path = public as $$
declare
  b record;
  v_settled bigint;
  v_withdrawn bigint;
begin
  select * into b from foodo_wallet_balances(p_restaurant_id);
  select coalesce(sum(amount_kobo), 0) into v_settled
    from settlements where restaurant_id = p_restaurant_id and status = 'paid';
  select coalesce(sum(amount_kobo), 0) into v_withdrawn
    from merchant_withdrawals where restaurant_id = p_restaurant_id and status = 'paid';

  insert into restaurant_wallets (restaurant_id) values (p_restaurant_id) on conflict (restaurant_id) do nothing;
  update restaurant_wallets
     set pending_balance_kobo   = b.owed_kobo,
         available_balance_kobo = 0,
         total_withdrawn_kobo   = v_settled + v_withdrawn,
         total_earned_kobo      = b.owed_kobo + b.spent_kobo + v_settled,
         updated_at             = now()
   where restaurant_id = p_restaurant_id;
end $$;

create or replace function public.trg_withdrawal_recompute_wallet()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform recompute_restaurant_wallet(new.restaurant_id);
  return new;
end $$;
drop trigger if exists withdrawal_recompute_wallet on public.merchant_withdrawals;
create trigger withdrawal_recompute_wallet
  after insert or update of status on public.merchant_withdrawals
  for each row execute function public.trg_withdrawal_recompute_wallet();

-- ── 5. Asking for a withdrawal ──────────────────────────────────────────────
-- Sets the money aside. The server only sends it after this returns ok.
create or replace function public.foodo_withdrawal_request(
  p_restaurant uuid, p_user uuid, p_amount bigint, p_key text,
  p_bank_code text, p_bank_name text, p_account_number text, p_account_name text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_fee bigint; v_min bigint; v_all boolean; v_here boolean; v_bank_changed timestamptz; v_available bigint;
  v_row merchant_withdrawals;
begin
  insert into restaurant_wallets (restaurant_id) values (p_restaurant) on conflict (restaurant_id) do nothing;
  -- One at a time per restaurant: everything below sees every earlier withdrawal.
  select withdrawals_enabled, bank_changed_at into v_here, v_bank_changed from restaurant_wallets where restaurant_id = p_restaurant for update;

  select * into v_row from merchant_withdrawals where restaurant_id = p_restaurant and idempotency_key = p_key;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'withdrawal', to_jsonb(v_row));
  end if;

  select withdrawal_fee_kobo, withdrawal_min_kobo, withdrawals_enabled into v_fee, v_min, v_all from platform_settings limit 1;
  if not coalesce(v_all, false) or not coalesce(v_here, false) then
    return jsonb_build_object('ok', false, 'error', 'disabled');
  end if;
  if p_amount is null or p_amount <= 0 or p_amount % 100 <> 0 then
    return jsonb_build_object('ok', false, 'error', 'not_whole_naira');
  end if;
  if p_amount < v_min then
    return jsonb_build_object('ok', false, 'error', 'below_minimum');
  end if;
  -- Test orders hold no real money.
  if exists (select 1 from restaurants where id = p_restaurant and is_test) then
    return jsonb_build_object('ok', false, 'error', 'disabled');
  end if;

  if v_bank_changed > now() - interval '24 hours' then
    return jsonb_build_object('ok', false, 'error', 'bank_changed');
  end if;
  -- The account was read a moment ago: make sure it's still the saved one.
  if not exists (select 1 from restaurants where id = p_restaurant and bank_account_number = p_account_number) then
    return jsonb_build_object('ok', false, 'error', 'bank_changed');
  end if;

  select available_kobo into v_available from foodo_wallet_balances(p_restaurant);
  if p_amount + v_fee > coalesce(v_available, 0) then
    return jsonb_build_object('ok', false, 'error', 'insufficient');
  end if;

  insert into merchant_withdrawals (
    restaurant_id, requested_by, amount_kobo, fee_kobo, reference, idempotency_key,
    bank_code, bank_name, account_number, account_name
  ) values (
    p_restaurant, p_user, p_amount, v_fee, 'FDO-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 20)), p_key,
    p_bank_code, p_bank_name, p_account_number, p_account_name
  ) returning * into v_row;
  return jsonb_build_object('ok', true, 'duplicate', false, 'withdrawal', to_jsonb(v_row));
end $$;

-- Server only: a signed-in merchant could otherwise ask about any restaurant.
revoke all on function public.foodo_wallet_balances(uuid) from public, anon, authenticated;
revoke all on function public.foodo_withdrawal_request(uuid, uuid, bigint, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.trg_withdrawal_recompute_wallet() from public, anon, authenticated;
revoke all on function public.trg_note_bank_change() from public, anon, authenticated;
grant execute on function public.foodo_wallet_balances(uuid) to service_role;
grant execute on function public.foodo_withdrawal_request(uuid, uuid, bigint, text, text, text, text, text) to service_role;

notify pgrst, 'reload schema';
