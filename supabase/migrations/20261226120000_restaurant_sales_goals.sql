-- ============================================================================
-- Monthly sales goal, set by the owner on Analytics.
--
-- Its own table rather than a column on `restaurants`: that table is publicly
-- readable (the storefront needs it), and a sales goal is private.
-- Owners only. Staff never see sales, as with merchant_wrapped.
-- ============================================================================
CREATE TABLE IF NOT EXISTS restaurant_sales_goals (
  restaurant_id  UUID PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
  monthly_kobo   BIGINT NOT NULL CHECK (monthly_kobo > 0 AND monthly_kobo <= 100000000000),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE restaurant_sales_goals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "restaurant_sales_goals_owner" ON restaurant_sales_goals;
CREATE POLICY "restaurant_sales_goals_owner"
  ON restaurant_sales_goals FOR ALL
  USING (restaurant_id = public.get_my_restaurant_id() AND public.get_my_role() = 'merchant_owner')
  WITH CHECK (restaurant_id = public.get_my_restaurant_id() AND public.get_my_role() = 'merchant_owner');

DROP POLICY IF EXISTS "restaurant_sales_goals_admin" ON restaurant_sales_goals;
CREATE POLICY "restaurant_sales_goals_admin"
  ON restaurant_sales_goals FOR ALL
  USING (public.get_my_role() = 'super_admin')
  WITH CHECK (public.get_my_role() = 'super_admin');
