/**
 * Owner Wallet: what you're owed, what has been paid, and every order behind
 * it. Read-only. The balance is the stored one the payout engine keeps up to
 * date; all fee sums come from @foodo/utils, never worked out here.
 *
 * No payout date: the settings that decide it are private to Foodo's servers,
 * and a date the app can't check is a promise it can't make.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";

import {
  Banknote,
  ArrowDownToLine,
  Hourglass,
  ChevronRight,
  X,
} from "lucide-react-native";

import {
  formatKobo,
  DAY_MS,
  computeOrderNet,
  fetchAllRows,
  lagosDayStart,
  computePendingPayoutBreakdown,
  resolveDeliveryCommissionPct,
} from "@foodo/utils";
import type { PendingPayoutBreakdown } from "@foodo/utils";

import { LoadError } from "../../components/load-error";
import { Sheet } from "../../components/sheet";
import { useConnection } from "../../lib/connection";
import { getSupabase } from "../../lib/supabase";
import { useTheme, type AppTheme } from "../../theme";

/* ---- Types (mirror web) ---- */
type TxnRow = {
  id: string;
  type: string;
  direction: string;
  amount_kobo: number;
  status: string;
  description: string | null;
  available_at: string | null;
  created_at: string;
  order_id: string | null;
};

type SettlementRow = {
  id: string;
  amount_kobo: number;
  status: string;
  settlement_type: string;
  bank_reference: string | null;
  period_date: string | null;
  order_count: number;
  paystack_transfer_ref: string | null;
  monnify_disbursement_reference: string | null;
  failure_reason: string | null;
  initiated_at: string;
  paid_at: string | null;
  created_at: string;
};

type OrderRow = {
  id: string;
  order_number: string;
  subtotal_kobo: number;
  discount_kobo: number;
  delivery_fee_kobo: number;
  service_fee_kobo: number;
  vat_kobo: number;
  total_kobo: number;
  settlement_id: string | null;
  dispatch_type: string | null;
  fulfillment_type: string;
  status: string;
  created_at: string;
};

type Assignment = { dispatch_type: string | null };
type RawOrder = OrderRow & { delivery_assignments: Assignment[] | Assignment | null };

type ActiveTab = "activity" | "payouts";

/* ---- Helpers (ported from web) ---- */
const LAGOS = "Africa/Lagos";
const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric", timeZone: LAGOS });
const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit", timeZone: LAGOS });

function formatDateGroup(iso: string): string {
  const today = lagosDayStart(Date.now());
  const day = lagosDayStart(Date.parse(iso));
  if (day === today) return "Today";
  if (day === today - DAY_MS) return "Yesterday";
  return dayLabel(iso);
}

function groupByDate<T extends { created_at: string }>(
  items: T[]
): Array<{ label: string; items: T[] }> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const label = formatDateGroup(item.created_at);
    const existing = groups.get(label);
    if (existing) existing.push(item);
    else groups.set(label, [item]);
  }
  return Array.from(groups.entries()).map(([label, items]) => ({ label, items }));
}

function extractOrderNumber(description: string | null): string {
  const match = description?.match(/#([A-Z0-9-]+)/);
  return match ? `Order #${match[1]}` : "Order";
}

function extractBankRef(bankRef: string | null, altRef: string | null): string | null {
  return bankRef ?? altRef ?? null;
}

const SETTLEMENT_BADGEFor = (theme: AppTheme): Record<string, { label: string; bg: string; fg: string }> => ({
  pending: { label: "Waiting", bg: theme.colors.saffron[100], fg: theme.colors.saffron[700] },
  processing: { label: "On its way", bg: theme.colors.leaf[50], fg: theme.colors.leaf[700] },
  paid: { label: "Paid", bg: theme.colors.success[100], fg: theme.colors.success[700] },
  failed: { label: "Didn’t go through", bg: theme.colors.pepper[100], fg: theme.colors.pepper[700] },
});
const TXN_BADGEFor = (theme: AppTheme): Record<string, { label: string; bg: string; fg: string }> => ({
  pending: { label: "Waiting", bg: theme.colors.saffron[100], fg: theme.colors.saffron[700] },
  available: { label: "In next payout", bg: theme.colors.success[100], fg: theme.colors.success[700] },
  settled: { label: "Paid", bg: theme.colors.ink[100], fg: theme.colors.ink[500] },
});

function Badge({ map, status }: { map: ReturnType<typeof TXN_BADGEFor>; status: string }) {
  const theme = useTheme();
  const c = map[status] ?? {
    label: status,
    bg: theme.colors.ink[100],
    fg: theme.colors.ink[400],
  };
  return (
    <View
      style={{ backgroundColor: c.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}
    >
      <Text style={{ fontSize: 11, fontWeight: "600", color: c.fg }}>{c.label}</Text>
    </View>
  );
}

interface WalletScreenProps {
  restaurantId: string;
}

export function WalletScreen({ restaurantId }: WalletScreenProps) {
  const theme = useTheme();
  const SETTLEMENT_BADGE = SETTLEMENT_BADGEFor(theme);
  const TXN_BADGE = TXN_BADGEFor(theme);
  const supabase = getSupabase();
  const { onReconnect } = useConnection();

  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const loadedOnce = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("activity");
  const [selected, setSelected] = useState<SettlementRow | null>(null);
  const [showPending, setShowPending] = useState(false);

  const [transactions, setTransactions] = useState<TxnRow[]>([]);
  const [settlements, setSettlements] = useState<SettlementRow[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [pendingBalanceKobo, setPendingBalanceKobo] = useState(0);
  const [processedOrderCount, setProcessedOrderCount] = useState(0);
  const [fees, setFees] = useState({ merchantChargePct: 0.01, deliveryCommissionPct: 0.1 });

  const fetchData = useCallback(async () => {
    if (!supabase) return;
    const ORDER_SELECT =
      "id, order_number, subtotal_kobo, discount_kobo, delivery_fee_kobo, service_fee_kobo, vat_kobo, total_kobo, settlement_id, dispatch_type, fulfillment_type, status, created_at, delivery_assignments (dispatch_type)";
    const orderRows = () =>
      supabase
        .from("orders")
        .select(ORDER_SELECT, { count: "exact" })
        .eq("restaurant_id", restaurantId)
        .neq("status", "cancelled")
        .neq("status", "pending");

    let loaded;
    try {
      loaded = await Promise.all([
        supabase
          .from("wallet_transactions")
          .select(
            "id, type, direction, amount_kobo, status, description, available_at, created_at, order_id"
          )
          .eq("restaurant_id", restaurantId)
          .order("created_at", { ascending: false })
          .limit(50),
        fetchAllRows<SettlementRow>((from, to) =>
          supabase
            .from("settlements")
            .select(
              "id, amount_kobo, status, settlement_type, bank_reference, period_date, order_count, paystack_transfer_ref, monnify_disbursement_reference, failure_reason, initiated_at, paid_at, created_at",
              { count: "exact" }
            )
            .eq("restaurant_id", restaurantId)
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to)
        ),
        orderRows().order("created_at", { ascending: false }).limit(200),
        // Everything not paid out yet, however far back it goes.
        fetchAllRows<RawOrder>((from, to) => orderRows().is("settlement_id", null).order("id").range(from, to)),
        supabase
          .from("restaurant_wallets")
          .select("pending_balance_kobo")
          .eq("restaurant_id", restaurantId)
          .maybeSingle(),
        supabase
          .from("restaurants")
          .select("delivery_commission_pct, logistics_default")
          .eq("id", restaurantId)
          .single(),
        // Not readable by every role; the standard rates stand in when it isn't.
        supabase
          .from("platform_settings")
          .select("merchant_charge_pct, delivery_commission_pct")
          .maybeSingle(),
      ]);
      const [t, , o, , w, rest] = loaded;
      const problem = t.error ?? o.error ?? w.error ?? rest.error;
      if (problem) throw new Error(problem.message);
    } catch (e) {
      // Never let a failed read look like a ₦0 balance.
      console.warn("[wallet] load failed:", e);
      setFailed(true);
      return;
    }
    setFailed(false);
    loadedOnce.current = true;
    const [txns, setts, recent, unpaid, wallet, rates, settings] = loaded;
    const fallbackRider = (rates.data as { logistics_default?: string | null } | null)?.logistics_default ?? null;
    // Who delivered decides the fee, resolved the same way as the web wallet.
    const byId = new Map<string, OrderRow>();
    for (const raw of [...((recent.data ?? []) as unknown as RawOrder[]), ...unpaid]) {
      const { delivery_assignments, ...order } = raw;
      const assigned = Array.isArray(delivery_assignments) ? delivery_assignments[0] : delivery_assignments;
      byId.set(order.id, {
        ...order,
        dispatch_type: order.dispatch_type ?? assigned?.dispatch_type ?? fallbackRider,
      });
    }

    setTransactions((txns.data as unknown as TxnRow[]) ?? []);
    setSettlements(setts);
    setOrders([...byId.values()].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)));
    setPendingBalanceKobo(
      (wallet.data as { pending_balance_kobo?: number } | null)?.pending_balance_kobo ?? 0
    );
    setProcessedOrderCount(recent.count ?? byId.size);
    const platformSettings = settings.data;
    const restaurantRates = rates.data;
    if (platformSettings) {
      const ps = platformSettings as {
        merchant_charge_pct: number | null;
        delivery_commission_pct: number | null;
      };
      setFees({
        merchantChargePct: ps.merchant_charge_pct ?? 0.01,
        // Merchant-effective rate: this restaurant's negotiated override when
        // set, else the platform default — mirrors the web wallet exactly.
        deliveryCommissionPct: resolveDeliveryCommissionPct(
          (restaurantRates as { delivery_commission_pct: number | null } | null)
            ?.delivery_commission_pct,
          ps.delivery_commission_pct
        ),
      });
    }
  }, [restaurantId, supabase]);

  useEffect(() => {
    (async () => {
      await fetchData();
      setLoading(false);
    })();
  }, [fetchData]);

  useEffect(() => onReconnect(fetchData), [onReconnect, fetchData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  /* ---- Derived (ported from web) ---- */
  const { totalWithdrawn, avgOrderNet } = useMemo(() => {
    let totalEarned = 0;
    for (const o of orders) totalEarned += computeOrderNet(o, fees).net;
    const totalWithdrawn = settlements
      .filter((s) => s.status === "paid")
      .reduce((sum, s) => sum + s.amount_kobo, 0);
    const avgOrderNet = orders.length > 0 ? Math.round(totalEarned / orders.length) : 0;
    return { totalWithdrawn, avgOrderNet };
  }, [orders, settlements, fees]);

  // Outstanding payout — billable orders not yet attached to a settlement. Headline
  // uses the authoritative pending balance; breakdown itemises loaded orders.
  const pendingOrders = useMemo(() => orders.filter((o) => !o.settlement_id), [orders]);
  const pendingBreakdown = useMemo(
    () => computePendingPayoutBreakdown(pendingOrders, fees),
    [pendingOrders, fees]
  );

  const ordersBySettlement = useMemo(() => {
    const map: Record<string, OrderRow[]> = {};
    for (const o of orders) {
      if (!o.settlement_id) continue;
      (map[o.settlement_id] ??= []).push(o);
    }
    return map;
  }, [orders]);

  const activityItems = useMemo(
    () => transactions.filter((t) => t.type === "order_credit"),
    [transactions]
  );
  const activityGroups = useMemo(() => groupByDate(activityItems), [activityItems]);
  const payoutGroups = useMemo(() => groupByDate(settlements), [settlements]);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={theme.colors.leaf[700]} size="large" />
      </View>
    );
  }

  if (failed && !loadedOnce.current) {
    return (
      <LoadError
        what="your wallet"
        onRetry={async () => {
          setLoading(true);
          await fetchData();
          setLoading(false);
        }}
      />
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.canvas }}
      contentContainerStyle={{ paddingBottom: 32 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[theme.colors.brand]}
          tintColor={theme.colors.leaf[700]}
        />
      }
    >
      <Text
        accessibilityRole="header"
        style={{
          paddingHorizontal: 16,
          paddingTop: 16,
          fontSize: 28,
          fontWeight: "800",
          letterSpacing: -0.6,
          color: theme.colors.ink[900],
        }}
      >
        Wallet
      </Text>
      {failed && (
        <Text accessibilityRole="alert" style={{ paddingHorizontal: 16, paddingTop: 6, fontSize: 13, color: theme.colors.saffron[700] }}>
          We couldn’t update this just now. Pull down to try again.
        </Text>
      )}

      {/* What you're owed */}
      <Pressable
        onPress={() => setShowPending(true)}
        disabled={pendingOrders.length === 0}
        accessibilityRole="button"
        accessibilityHint="Shows how this is worked out"
        style={{
          marginHorizontal: 16,
          marginTop: 14,
          borderRadius: 24,
          backgroundColor: theme.colors.brand,
          padding: 22,
        }}
      >
        <Text style={{ fontSize: 14, fontWeight: "500", color: theme.colors.onBrand, opacity: 0.8 }}>
          Outstanding payout
        </Text>
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
          style={{ fontSize: 40, lineHeight: 50, fontWeight: "800", color: theme.colors.onBrand, letterSpacing: -1 }}
        >
          {formatKobo(pendingBalanceKobo)}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
          <Text style={{ fontSize: 14, color: theme.colors.onBrand, opacity: 0.8 }}>
            {pendingOrders.length === 0
              ? "You’re all paid up"
              : `From ${pendingOrders.length.toLocaleString("en-NG")} ${pendingOrders.length === 1 ? "order" : "orders"}`}
          </Text>
          {pendingOrders.length > 0 && <ChevronRight size={18} color={theme.colors.onBrand} />}
        </View>
      </Pressable>

      {/* Secondary stats */}
      <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16, marginTop: 16 }}>
        {[
          { label: "Paid to you", value: formatKobo(totalWithdrawn), sub: "All time" },
          { label: "Orders", value: processedOrderCount.toLocaleString("en-NG"), sub: "All time" },
          { label: "You keep", value: formatKobo(avgOrderNet), sub: "Per order" },
        ].map((s) => (
          <View
            key={s.label}
            style={{
              flex: 1,
              backgroundColor: theme.colors.surface,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: theme.colors.ink[100],
              paddingVertical: 12,
              paddingHorizontal: 8,
              alignItems: "center",
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: "500",
                color: theme.colors.ink[500],
              }}
              numberOfLines={1}
            >
              {s.label}
            </Text>
            <Text
              style={{
                fontSize: 13,
                fontWeight: "800",
                color: theme.colors.ink[900],
                marginTop: 6,
              }}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {s.value}
            </Text>
            <Text style={{ fontSize: 10, color: theme.colors.ink[400], marginTop: 4 }}>
              {s.sub}
            </Text>
          </View>
        ))}
      </View>

      {/* Tabs */}
      <View
        style={{
          flexDirection: "row",
          alignSelf: "flex-start",
          marginHorizontal: 16,
          marginTop: 20,
          backgroundColor: theme.colors.ink[100],
          borderRadius: 12,
          padding: 4,
        }}
      >
        {(["activity", "payouts"] as const).map((tab) => (
          <Pressable
            key={tab}
            onPress={() => setActiveTab(tab)}
            style={{
              paddingHorizontal: 16,
              paddingVertical: 6,
              borderRadius: 8,
              backgroundColor: activeTab === tab ? theme.colors.surface : "transparent",
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: "600",
                color: activeTab === tab ? theme.colors.ink[900] : theme.colors.ink[500],
              }}
            >
              {tab === "activity" ? "Activity" : "Payouts"}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Content */}
      <View style={{ paddingHorizontal: 16, marginTop: 16 }}>
        {activeTab === "activity" ? (
          <View
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: theme.colors.ink[100],
              overflow: "hidden",
            }}
          >
            {activityItems.length === 0 ? (
              <View style={{ paddingVertical: 40, alignItems: "center", gap: 8 }}>
                <Banknote size={26} color={theme.colors.ink[200]} strokeWidth={1.5} />
                <Text style={{ fontSize: 14, color: theme.colors.ink[400] }}>
                  Nothing here yet
                </Text>
              </View>
            ) : (
              activityGroups.map(({ label, items }) => (
                <View key={label}>
                  <View
                    style={{
                      paddingHorizontal: 16,
                      paddingVertical: 8,
                      backgroundColor: theme.colors.ink[50],
                      borderBottomWidth: 1,
                      borderBottomColor: theme.colors.ink[100],
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "600",
                        color: theme.colors.ink[400],
                        textTransform: "uppercase",
                      }}
                    >
                      {label}
                    </Text>
                  </View>
                  {items.map((t) => (
                    <View
                      key={t.id}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 12,
                        paddingHorizontal: 16,
                        paddingVertical: 12,
                        borderBottomWidth: 1,
                        borderBottomColor: theme.colors.ink[100],
                      }}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text
                          style={{
                            fontSize: 14,
                            fontWeight: "600",
                            color: theme.colors.ink[900],
                          }}
                        >
                          {extractOrderNumber(t.description)}
                        </Text>
                        <Text
                          style={{ fontSize: 12, color: theme.colors.ink[400], marginTop: 2 }}
                        >
                          {timeLabel(t.created_at)}
                        </Text>
                      </View>
                      <View style={{ alignItems: "flex-end", gap: 4 }}>
                        <Text
                          style={{
                            fontSize: 14,
                            fontWeight: "700",
                            color: theme.colors.success[600],
                          }}
                        >
                          +{formatKobo(t.amount_kobo)}
                        </Text>
                        <Badge map={TXN_BADGE} status={t.status} />
                      </View>
                    </View>
                  ))}
                </View>
              ))
            )}
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            {pendingOrders.length > 0 ? (
              <Pressable
                onPress={() => setShowPending(true)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  backgroundColor: theme.colors.surface,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: theme.colors.ink[200],
                  paddingHorizontal: 16,
                  paddingVertical: 14,
                }}
              >
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    backgroundColor: theme.colors.saffron[100],
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Hourglass size={18} color={theme.colors.saffron[700]} strokeWidth={2.5} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 14, fontWeight: "600", color: theme.colors.ink[900] }}>
                    Outstanding payout
                  </Text>
                  <Text style={{ fontSize: 12, color: theme.colors.ink[400], marginTop: 2 }}>
                    {pendingBreakdown.orderCount} order
                    {pendingBreakdown.orderCount === 1 ? "" : "s"} waiting to be paid
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 4 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: theme.colors.ink[900] }}>
                    {formatKobo(pendingBalanceKobo)}
                  </Text>
                  <Badge map={SETTLEMENT_BADGE} status="pending" />
                </View>
                <ChevronRight size={16} color={theme.colors.ink[400]} />
              </Pressable>
            ) : null}

            <View
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: theme.colors.ink[100],
              overflow: "hidden",
            }}
          >
            {settlements.length === 0 ? (
              <View style={{ paddingVertical: 40, alignItems: "center", gap: 8 }}>
                <ArrowDownToLine size={26} color={theme.colors.ink[200]} strokeWidth={1.5} />
                <Text style={{ fontSize: 14, color: theme.colors.ink[400] }}>
                  No payouts yet
                </Text>
              </View>
            ) : (
              payoutGroups.map(({ label, items }) => (
                <View key={label}>
                  <View
                    style={{
                      paddingHorizontal: 16,
                      paddingVertical: 8,
                      backgroundColor: theme.colors.ink[50],
                      borderBottomWidth: 1,
                      borderBottomColor: theme.colors.ink[100],
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "600",
                        color: theme.colors.ink[400],
                        textTransform: "uppercase",
                      }}
                    >
                      {label}
                    </Text>
                  </View>
                  {items.map((s) => {
                    const ref = extractBankRef(
                      s.bank_reference,
                      s.monnify_disbursement_reference ?? s.paystack_transfer_ref
                    );
                    const date = dayLabel(s.initiated_at || s.created_at);
                    return (
                      <Pressable
                        key={s.id}
                        onPress={() => setSelected(s)}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 12,
                          paddingHorizontal: 16,
                          paddingVertical: 12,
                          borderBottomWidth: 1,
                          borderBottomColor: theme.colors.ink[100],
                        }}
                      >
                        <View
                          style={{
                            width: 36,
                            height: 36,
                            borderRadius: 10,
                            backgroundColor: theme.colors.leaf[50],
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <ArrowDownToLine size={18} color={theme.colors.leaf[700]} strokeWidth={2.5} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: "600",
                              color: theme.colors.ink[900],
                            }}
                          >
                            Payout
                          </Text>
                          <Text
                            style={{ fontSize: 12, color: theme.colors.ink[400], marginTop: 2 }}
                            numberOfLines={1}
                          >
                            {date}
                            {s.order_count ? ` · ${s.order_count} orders` : ""}
                            {ref ? ` · ${ref}` : ""}
                          </Text>
                          {s.failure_reason ? (
                            <Text
                              style={{
                                fontSize: 12,
                                color: theme.colors.pepper[700],
                                marginTop: 2,
                              }}
                            >
                              {s.failure_reason}
                            </Text>
                          ) : null}
                        </View>
                        <View style={{ alignItems: "flex-end", gap: 4 }}>
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: "700",
                              color: theme.colors.ink[900],
                            }}
                          >
                            {formatKobo(s.amount_kobo)}
                          </Text>
                          <Badge map={SETTLEMENT_BADGE} status={s.status} />
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ))
            )}
            </View>
          </View>
        )}
      </View>

      <PendingPayoutModal
        visible={showPending}
        breakdown={pendingBreakdown}
        netKobo={pendingBalanceKobo}
        orders={pendingOrders}
        fees={fees}
        onClose={() => setShowPending(false)}
      />

      <PayoutDetailModal
        settlement={selected}
        orders={selected ? ordersBySettlement[selected.id] ?? [] : []}
        fees={fees}
        onClose={() => setSelected(null)}
      />
    </ScrollView>
  );
}

/* ---- Payout detail modal (read-only) ---- */
function PayoutDetailModal({
  settlement,
  orders,
  fees,
  onClose,
}: {
  settlement: SettlementRow | null;
  orders: OrderRow[];
  fees: { merchantChargePct: number; deliveryCommissionPct: number };
  onClose: () => void;
}) {
  const theme = useTheme();
  const SETTLEMENT_BADGE = SETTLEMENT_BADGEFor(theme);
  if (!settlement) return null;
  const computedNet = settlement.amount_kobo;
  const dateLabel = dayLabel(settlement.created_at);

  function dispatchLabel(o: OrderRow): string {
    if (o.fulfillment_type === "pickup") return "Pickup";
    if (o.dispatch_type === "platform_rider") return "Foodo delivery";
    if (o.dispatch_type === "own_rider" || o.dispatch_type === "third_party")
      return "Your delivery";
    return "Delivery";
  }

  return (
    <Sheet onClose={onClose} style={{ maxHeight: "88%" }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 20,
              paddingVertical: 16,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.ink[100],
            }}
          >
            <View>
              <Text style={{ fontSize: 16, fontWeight: "700", color: theme.colors.ink[900] }}>
                Payout
              </Text>
              <Text style={{ fontSize: 12, color: theme.colors.ink[400], marginTop: 2 }}>
                {dateLabel}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
              <X size={22} color={theme.colors.ink[400]} />
            </Pressable>
          </View>

          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 20, gap: 16 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <View>
                <Text style={{ fontSize: 12, color: theme.colors.ink[400] }}>Amount</Text>
                <Text
                  style={{ fontSize: 24, fontWeight: "800", color: theme.colors.ink[900] }}
                >
                  {formatKobo(computedNet)}
                </Text>
              </View>
              <Badge map={SETTLEMENT_BADGE} status={settlement.status} />
            </View>

            <View>
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "600",
                  color: theme.colors.ink[400],
                  textTransform: "uppercase",
                  marginBottom: 8,
                }}
              >
                Orders in this payout ({settlement.order_count || orders.length})
              </Text>
              {orders.length === 0 ? (
                <Text style={{ fontSize: 14, color: theme.colors.ink[400] }}>
                  These orders are older than the ones shown here. See them on the web.
                </Text>
              ) : (
                <View style={{ gap: 8 }}>
                  {orders.map((o) => {
                    const { net } = computeOrderNet(o, fees);
                    return (
                      <View
                        key={o.id}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          borderWidth: 1,
                          borderColor: theme.colors.ink[100],
                          borderRadius: 12,
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                        }}
                      >
                        <View style={{ minWidth: 0, flex: 1 }}>
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: "600",
                              color: theme.colors.ink[900],
                            }}
                          >
                            {o.order_number}
                          </Text>
                          <Text style={{ fontSize: 12, color: theme.colors.ink[400] }}>
                            {`${dayLabel(o.created_at)}, ${timeLabel(o.created_at)}`}
                            {" · "}
                            {dispatchLabel(o)}
                          </Text>
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: "700",
                              color: theme.colors.ink[900],
                            }}
                          >
                            {formatKobo(net)}
                          </Text>
                          <Text style={{ fontSize: 10, color: theme.colors.ink[400] }}>
                            you earned
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </ScrollView>
    </Sheet>
  );
}

/* ---- Outstanding payout modal (read-only) — Foodo's cut shown explicitly ---- */
function PendingBreakdownRow({
  label,
  hint,
  amountKobo,
  negative,
}: {
  label: string;
  hint?: string;
  amountKobo: number;
  negative?: boolean;
}) {
  const theme = useTheme();
  const color = negative ? theme.colors.leaf[700] : theme.colors.ink[900];
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
      <View style={{ minWidth: 0, flex: 1 }}>
        <Text style={{ fontSize: 14, color }}>
          {negative ? "− " : ""}
          {label}
        </Text>
        {hint ? (
          <Text style={{ fontSize: 11, color: theme.colors.ink[400], marginTop: 2 }}>{hint}</Text>
        ) : null}
      </View>
      <Text style={{ fontSize: 14, fontWeight: "500", color, fontVariant: ["tabular-nums"] }}>
        {negative ? `(${formatKobo(amountKobo)})` : formatKobo(amountKobo)}
      </Text>
    </View>
  );
}

function PendingPayoutModal({
  visible,
  breakdown,
  netKobo,
  orders,
  fees,
  onClose,
}: {
  visible: boolean;
  breakdown: PendingPayoutBreakdown;
  netKobo: number;
  orders: OrderRow[];
  fees: { merchantChargePct: number; deliveryCommissionPct: number };
  onClose: () => void;
}) {
  const theme = useTheme();
  const SETTLEMENT_BADGE = SETTLEMENT_BADGEFor(theme);
  if (!visible) return null;
  const reconciles = breakdown.netKobo === netKobo;

  return (
    <Sheet onClose={onClose} style={{ maxHeight: "88%" }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingHorizontal: 20,
              paddingVertical: 16,
              borderBottomWidth: 1,
              borderBottomColor: theme.colors.ink[100],
            }}
          >
            <View>
              <Text style={{ fontSize: 16, fontWeight: "700", color: theme.colors.ink[900] }}>
                Outstanding payout
              </Text>
              <Text style={{ fontSize: 12, color: theme.colors.ink[400], marginTop: 2 }}>
                {breakdown.orderCount} order{breakdown.orderCount === 1 ? "" : "s"} waiting to be paid
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close">
              <X size={22} color={theme.colors.ink[400]} />
            </Pressable>
          </View>

          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 20, gap: 16 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <View>
                <Text style={{ fontSize: 12, color: theme.colors.ink[400] }}>On its way to you</Text>
                <Text style={{ fontSize: 24, fontWeight: "800", color: theme.colors.ink[900] }}>
                  {formatKobo(netKobo)}
                </Text>
              </View>
              <Badge map={SETTLEMENT_BADGE} status="pending" />
            </View>

            {/* Breakdown */}
            <View style={{ backgroundColor: theme.colors.ink[50], borderRadius: 12, padding: 16, gap: 10 }}>
              <PendingBreakdownRow
                label="Food"
                hint="Your menu items, after any promos"
                amountKobo={breakdown.foodKobo}
              />
              {breakdown.deliveryFeesKobo > 0 ? (
                <PendingBreakdownRow
                  label="Delivery fees"
                  hint="Across all your delivery orders"
                  amountKobo={breakdown.deliveryFeesKobo}
                />
              ) : null}

              <View
                style={{
                  borderTopWidth: 1,
                  borderTopColor: theme.colors.ink[200],
                  paddingTop: 10,
                  gap: 10,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: theme.colors.ink[400],
                    textTransform: "uppercase",
                  }}
                >
                  Foodo&rsquo;s cut
                </Text>
                {breakdown.platformRiderFeesKobo > 0 ? (
                  <PendingBreakdownRow
                    label={`Deliveries we handled · ${breakdown.platformRiderCount} ${breakdown.platformRiderCount === 1 ? "ride" : "rides"}`}
                    hint="Orders our riders delivered for you"
                    amountKobo={breakdown.platformRiderFeesKobo}
                    negative
                  />
                ) : null}
                {breakdown.deliveryCommissionKobo > 0 ? (
                  <PendingBreakdownRow
                    label="Delivery commission"
                    hint="Our share of deliveries your team handled"
                    amountKobo={breakdown.deliveryCommissionKobo}
                    negative
                  />
                ) : null}
                <PendingBreakdownRow
                  label="Payment charge"
                  hint="What it costs to take the payment"
                  amountKobo={breakdown.merchantChargeKobo}
                  negative
                />
              </View>

              {reconciles ? (
                <View
                  style={{
                    borderTopWidth: 1,
                    borderTopColor: theme.colors.ink[200],
                    paddingTop: 10,
                    flexDirection: "row",
                    justifyContent: "space-between",
                  }}
                >
                  <Text style={{ fontSize: 14, fontWeight: "700", color: theme.colors.ink[900] }}>
                    On its way to you
                  </Text>
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: "700",
                      color: theme.colors.ink[900],
                      fontVariant: ["tabular-nums"],
                    }}
                  >
                    {formatKobo(netKobo)}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Orders */}
            <View>
              <Text
                style={{
                  fontSize: 11,
                  fontWeight: "600",
                  color: theme.colors.ink[400],
                  textTransform: "uppercase",
                  marginBottom: 8,
                }}
              >
                Orders awaiting payout ({orders.length})
              </Text>
              {orders.length === 0 ? (
                <Text style={{ fontSize: 14, color: theme.colors.ink[400] }}>
                  These orders are older than the ones shown here. See them on the web.
                </Text>
              ) : (
                <View style={{ gap: 8 }}>
                  {orders.map((o) => {
                    const { net } = computeOrderNet(o, fees);
                    return (
                      <View
                        key={o.id}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          borderWidth: 1,
                          borderColor: theme.colors.ink[100],
                          borderRadius: 12,
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                        }}
                      >
                        <View style={{ minWidth: 0, flex: 1 }}>
                          <Text
                            style={{ fontSize: 14, fontWeight: "600", color: theme.colors.ink[900] }}
                          >
                            {o.order_number}
                          </Text>
                          <Text style={{ fontSize: 12, color: theme.colors.ink[400] }}>
                            {`${dayLabel(o.created_at)}, ${timeLabel(o.created_at)}`}
                          </Text>
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          <Text
                            style={{ fontSize: 14, fontWeight: "700", color: theme.colors.ink[900] }}
                          >
                            {formatKobo(net)}
                          </Text>
                          <Text style={{ fontSize: 10, color: theme.colors.ink[400] }}>
                            you earn
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </ScrollView>
    </Sheet>
  );
}
