/**
 * Owner Home / overview — RN port of the web `DashboardHomeClient`.
 *
 * Parity (ported from web):
 *   - Loads the last 30 days of paid, non-cancelled orders (same select) via
 *     Supabase (RLS-protected) — replicating the web server component query.
 *   - Realtime channel `home-${restaurantId}` for orders INSERT/UPDATE and
 *     restaurants.accepts_orders UPDATE, so the store status + lists stay live.
 *   - Time filter (Today / Yesterday / 30m / 12h / 7d / 30d) drives the KPI
 *     window: Revenue, Orders, Avg Order. Active orders + recent orders lists.
 *
 *   - Store status pill opens the open/close sheet (web `StoreStatusControl`),
 *     the one write on this screen. Money via formatKobo (@foodo/utils).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  View,
} from "react-native";

import {
  TrendingUp,
  ShoppingBag,
  BarChart2,
  Bike,
  Store,
  UtensilsCrossed,
} from "lucide-react-native";

import {
  DAY_MS,
  fetchAllRows,
  formatKobo,
  getFrontlineColumn,
  inWindow,
  isSale,
  isWithinOpeningHours,
  lagosDayStart,
  salesTotals,
  type OpeningHours,
} from "@foodo/utils";
import { naira } from "@foodo/utils/src/insights";

import { router } from "expo-router";

import { LoadError } from "../../components/load-error";
import { getSupabase } from "../../lib/supabase";
import { useConnection } from "../../lib/connection";
import { useTheme, type AppTheme } from "../../theme";
import { WhatsNew } from "./whats-new";
import { KitchynWrapped } from "./wrapped/kitchyn-wrapped";
import { StoreStatusSheet } from "./store-status-sheet";
import { AgreementReminder } from "./agreement-reminder";

/* ---- Types ---- */
type TimeFilter =
  | "today"
  | "yesterday"
  | "last_30min"
  | "last_12h"
  | "last_7days"
  | "last_30days";

interface HomeOrder {
  id: string;
  order_number: string | number;
  status: string;
  payment_status: string;
  fulfillment_type: string;
  customer_name: string | null;
  special_instructions: string | null;
  total_kobo: number;
  service_fee_kobo: number;
  scheduled_for: string | null;
  activated_at: string | null;
  created_at: string;
}

interface Restaurant {
  id: string;
  name: string;
  slug: string;
  accepts_orders: boolean;
  opening_hours: OpeningHours | null;
  closure_message: string | null;
  closure_message_history: string[] | null;
}

/* ---- Helpers ---- */
/** Lagos days, whatever the phone's clock is set to. */
function windowFor(filter: TimeFilter, now: number): { from: number; to: number } {
  const today = lagosDayStart(now);
  // A minute's grace: a phone clock running slow mustn't hide a new order.
  const to = now + 60_000;
  switch (filter) {
    case "today":
      return { from: today, to };
    case "yesterday":
      return { from: today - DAY_MS, to: today };
    case "last_30min":
      return { from: now - 30 * 60_000, to };
    case "last_12h":
      return { from: now - DAY_MS / 2, to };
    // Same days as Analytics: today and the ones before it.
    case "last_7days":
      return { from: today - 6 * DAY_MS, to };
    case "last_30days":
      return { from: today - 29 * DAY_MS, to };
  }
}

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  return `${days}d ago`;
}

function formatHeaderDate(date: Date): string {
  return date.toLocaleDateString("en-NG", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "Africa/Lagos",
  });
}

const FILTER_LABELS: Record<TimeFilter, string> = {
  today: "Today",
  yesterday: "Yesterday",
  last_30min: "Last 30 min",
  last_12h: "Last 12 hours",
  last_7days: "Last 7 days",
  last_30days: "Last 30 days",
};
const FILTER_ORDER: TimeFilter[] = [
  "today",
  "yesterday",
  "last_30min",
  "last_12h",
  "last_7days",
  "last_30days",
];

const ACTIVE_STATUSES = ["pending", "confirmed", "preparing", "ready_for_pickup"];

const STATUS_BADGEFor = (theme: AppTheme): Record<string, { label: string; bg: string; fg: string }> => ({
  pending: { label: "Pending", bg: theme.colors.ink[100], fg: theme.colors.ink[500] },
  confirmed: { label: "Confirmed", bg: theme.colors.info[50], fg: theme.colors.info[700] },
  preparing: { label: "Preparing", bg: theme.colors.saffron[100], fg: theme.colors.saffron[700] },
  ready_for_pickup: { label: "Ready", bg: theme.colors.leaf[50], fg: theme.colors.leaf[700] },
  in_transit: { label: "On the way", bg: theme.colors.leaf[50], fg: theme.colors.leaf[700] },
  delivered: { label: "Delivered", bg: theme.colors.success[100], fg: theme.colors.success[700] },
  cancelled: { label: "Cancelled", bg: theme.colors.pepper[100], fg: theme.colors.pepper[700] },
});

function StatusBadge({ status }: { status: string }) {
  const theme = useTheme();
  const STATUS_BADGE = STATUS_BADGEFor(theme);
  const c = STATUS_BADGE[status] ?? {
    label: status,
    bg: theme.colors.ink[100],
    fg: theme.colors.ink[500],
  };
  return (
    <View
      style={{
        backgroundColor: c.bg,
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 2,
      }}
    >
      <Text style={{ fontSize: 10, fontWeight: "800", color: c.fg }}>{c.label}</Text>
    </View>
  );
}

function KpiCard({
  label,
  value,
  iconBg,
  icon,
}: {
  label: string;
  value: string;
  iconBg: string;
  icon: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: theme.colors.surface,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: theme.colors.ink[100],
        padding: 14,
        gap: 10,
      }}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          backgroundColor: iconBg,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {icon}
      </View>
      <View>
        <Text style={{ fontSize: 11, color: theme.colors.ink[400], fontWeight: "500" }}>
          {label}
        </Text>
        <Text
          style={{
            fontSize: 20,
            fontWeight: "800",
            color: theme.colors.ink[900],
            marginTop: 2,
          }}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.6}
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

interface HomeScreenProps {
  restaurantId: string;
  userId: string;
}

export function HomeScreen({ restaurantId, userId }: HomeScreenProps) {
  const theme = useTheme();
  const supabase = getSupabase();
  const { reportRealtimeStatus, onReconnect } = useConnection();

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  // Hold "What's New" until Kitchyn Wrapped has had its turn (they never stack).
  const [wrappedBusy, setWrappedBusy] = useState(true);
  const [acceptsOrders, setAcceptsOrders] = useState(false);
  const [orders, setOrders] = useState<HomeOrder[]>([]);
  const ordersRef = useRef(orders);
  ordersRef.current = orders;
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState<TimeFilter>("today");
  const [filterOpen, setFilterOpen] = useState(false);
  const [statusSheetOpen, setStatusSheetOpen] = useState(false);
  const [, setTick] = useState(0);

  const ORDERS_SELECT =
    "id, order_number, status, payment_status, fulfillment_type, customer_name, special_instructions, total_kobo, service_fee_kobo, scheduled_for, activated_at, created_at";

  const fetchData = useCallback(async () => {
    if (!supabase) return;
    const since = new Date(lagosDayStart(Date.now()) - 29 * DAY_MS).toISOString();
    try {
      const [rest, ord] = await Promise.all([
        supabase
          .from("restaurants")
          .select("id, name, slug, accepts_orders, opening_hours, closure_message, closure_message_history")
          .eq("id", restaurantId)
          .single(),
        // Every order, not the first 1,000: these get added up.
        fetchAllRows<HomeOrder>((from, to) =>
          supabase
            .from("orders")
            .select(ORDERS_SELECT, { count: "exact" })
            .eq("restaurant_id", restaurantId)
            .neq("status", "cancelled")
            .eq("payment_status", "paid")
            .gte("created_at", since)
            .order("created_at", { ascending: false })
            .order("id")
            .range(from, to)
        ),
      ]);
      if (rest.error) throw new Error(rest.error.message);
      setRestaurant(rest.data as unknown as Restaurant);
      setAcceptsOrders((rest.data as unknown as Restaurant).accepts_orders);
      setOrders([...new Map(ord.map((o) => [o.id, o])).values()]);
      setFailed(false);
    } catch (e) {
      // Keep whatever is on screen; a wrong ₦0 is worse than a few minutes old.
      console.warn("[home] load failed:", e);
      setFailed(true);
    }
  }, [restaurantId, supabase]);

  useEffect(() => {
    (async () => {
      await fetchData();
      setLoading(false);
    })();
  }, [fetchData]);

  useEffect(() => onReconnect(fetchData), [onReconnect, fetchData]);

  // Refresh relative timestamps every 60s.
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60_000);
    return () => clearInterval(id);
  }, []);

  /* ---- Realtime: orders + restaurant accepts_orders (ported from web) ---- */
  useEffect(() => {
    if (!supabase) return;
    let intentional = false;
    const channel = supabase
      .channel(`home-${restaurantId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        async (payload) => {
          if (payload.eventType === "DELETE") return;
          const change = payload.new as Partial<HomeOrder> & { id: string };
          if (ordersRef.current.some((o) => o.id === change.id)) {
            setOrders((prev) => prev.map((o) => (o.id === change.id ? { ...o, ...change } : o)));
            return;
          }
          // Live updates leave out the name, note and fee, so read the order.
          const { data } = await supabase
            .from("orders")
            .select(ORDERS_SELECT)
            .eq("id", change.id)
            .maybeSingle();
          if (!data) return;
          const order = data as unknown as HomeOrder;
          setOrders((prev) =>
            prev.some((o) => o.id === order.id)
              ? prev
              : [order, ...prev].sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at))
          );
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "restaurants",
          filter: `id=eq.${restaurantId}`,
        },
        (payload) => {
          const updated = payload.new as { accepts_orders?: boolean };
          if (typeof updated.accepts_orders === "boolean") {
            setAcceptsOrders(updated.accepts_orders);
          }
        }
      )
      .subscribe((status) => {
        if (intentional) return;
        if (status === "SUBSCRIBED") reportRealtimeStatus(true);
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT")
          reportRealtimeStatus(false);
      });

    return () => {
      intentional = true;
      reportRealtimeStatus(true);
      channel.unsubscribe();
    };
  }, [restaurantId, supabase, reportRealtimeStatus]);

  /* ---- Derived ---- */
  const now = Date.now();
  const view = windowFor(activeFilter, now);
  // The same rule as Analytics and the web dashboard: paid, not cancelled,
  // without Foodo's service fee.
  const filteredOrders = orders.filter((o) => isSale(o) && inWindow(o.created_at, view));
  const { sales: revenue, orders: orderCount, average: avgOrderValue } = salesTotals(filteredOrders);

  // Pre-orders booked for later don't need anyone yet.
  const activeOrders = useMemo(
    () => orders.filter((o) => ACTIVE_STATUSES.includes(o.status) && getFrontlineColumn(o) !== "scheduled"),
    [orders]
  );

  // EFFECTIVE store status — matches the storefront: accepting orders AND within
  // opening hours. The minute tick above re-renders so this flips on schedule.
  const withinHours = isWithinOpeningHours(restaurant?.opening_hours ?? null);
  const effectiveOpen = acceptsOrders && withinHours;
  const scheduleClosed = acceptsOrders && !withinHours;
  const recentOrders = filteredOrders.slice(0, 5);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, [fetchData]);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={theme.colors.leaf[700]} size="large" />
      </View>
    );
  }

  if (failed && !restaurant) {
    return (
      <LoadError
        what="your restaurant"
        onRetry={async () => {
          setLoading(true);
          await fetchData();
          setLoading(false);
        }}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.canvas }}>
      <AgreementReminder />
      {failed && (
        <Text
          accessibilityRole="alert"
          style={{
            backgroundColor: theme.colors.saffron[100],
            color: theme.colors.ink[900],
            fontSize: 13,
            paddingHorizontal: 16,
            paddingVertical: 9,
          }}
        >
          We couldn’t update this just now. Pull down to try again.
        </Text>
      )}
      {/* Header */}
      <View
        style={{
          backgroundColor: theme.colors.surface,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.ink[100],
          paddingHorizontal: 16,
          paddingTop: 16,
          paddingBottom: 14,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 12, color: theme.colors.ink[400], fontWeight: "500" }}>
              {formatHeaderDate(new Date())}
            </Text>
            <Text
              style={{
                fontSize: 20,
                fontWeight: "800",
                color: theme.colors.ink[900],
                marginTop: 2,
              }}
            >
              {restaurant?.name ?? "Dashboard"}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <KitchynWrapped userId={userId} restaurantId={restaurantId} onBusyChange={setWrappedBusy} />
            <WhatsNew userId={userId} autoOpenBlocked={wrappedBusy} />
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 }}>
          {/* Time filter */}
          <Pressable
            onPress={() => setFilterOpen((o) => !o)}
            style={{
              backgroundColor: filterOpen ? theme.colors.brand : theme.colors.leaf[50],
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 9,
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: "700",
                color: filterOpen ? theme.colors.onBrand : theme.colors.leaf[700],
              }}
            >
              {FILTER_LABELS[activeFilter]} ▾
            </Text>
          </Pressable>

          {/* Store status — tap to open / close the store */}
          {restaurant && (
            <Pressable
              onPress={() => setStatusSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Manage store status"
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                backgroundColor: effectiveOpen
                  ? theme.colors.success[100]
                  : scheduleClosed
                    ? theme.colors.saffron[100]
                    : theme.colors.pepper[100],
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 9,
              }}
            >
              <View
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: effectiveOpen
                    ? theme.colors.success[500]
                    : scheduleClosed
                      ? theme.colors.saffron[500]
                      : theme.colors.pepper[700],
                }}
              />
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "700",
                  color: effectiveOpen
                    ? theme.colors.success[700]
                    : scheduleClosed
                      ? theme.colors.saffron[700]
                      : theme.colors.pepper[700],
                }}
              >
                {effectiveOpen ? "Open" : "Closed"} ▾
              </Text>
            </Pressable>
          )}
        </View>

        {filterOpen && (
          <View
            style={{
              marginTop: 8,
              backgroundColor: theme.colors.surface,
              borderWidth: 1,
              borderColor: theme.colors.ink[100],
              borderRadius: 16,
              overflow: "hidden",
            }}
          >
            {FILTER_ORDER.map((f) => (
              <Pressable
                key={f}
                onPress={() => {
                  setActiveFilter(f);
                  setFilterOpen(false);
                }}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  backgroundColor:
                    activeFilter === f ? theme.colors.leaf[50] : "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: activeFilter === f ? "700" : "500",
                    color:
                      activeFilter === f ? theme.colors.leaf[700] : theme.colors.ink[900],
                  }}
                >
                  {FILTER_LABELS[f]}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      <FlatList
        data={recentOrders}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[theme.colors.brand]}
            tintColor={theme.colors.leaf[700]}
          />
        }
        ListHeaderComponent={
          <View style={{ gap: 16, marginBottom: 16 }}>
            {/* KPI cards */}
            <View style={{ flexDirection: "row", gap: 12 }}>
              <KpiCard
                label="Sales"
                value={naira(revenue)}
                iconBg={theme.colors.leaf[100]}
                icon={<TrendingUp size={16} color={theme.colors.leaf[600]} strokeWidth={2.5} />}
              />
              <KpiCard
                label="Orders"
                value={orderCount.toString()}
                iconBg={theme.colors.success[100]}
                icon={<ShoppingBag size={16} color={theme.colors.success[500]} strokeWidth={2.5} />}
              />
              <KpiCard
                label="Average"
                value={naira(avgOrderValue)}
                iconBg={theme.colors.saffron[100]}
                icon={<BarChart2 size={16} color={theme.colors.saffron[700]} strokeWidth={2.5} />}
              />
            </View>

            {/* Active orders */}
            {activeOrders.length > 0 && (
              <View
                style={{
                  backgroundColor: theme.colors.saffron[100],
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: theme.colors.saffron[500],
                  overflow: "hidden",
                }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    borderBottomWidth: 1,
                    borderBottomColor: theme.colors.saffron[500],
                  }}
                >
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: theme.colors.saffron[500],
                    }}
                  />
                  <Text
                    style={{ fontSize: 14, fontWeight: "700", color: theme.colors.saffron[700] }}
                  >
                    {activeOrders.length === 1 ? "1 order to handle" : `${activeOrders.length} orders to handle`}
                  </Text>
                </View>
                {activeOrders.slice(0, 5).map((order) => (
                  <Pressable
                    key={order.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Order ${order.order_number}. Open orders`}
                    onPress={() => router.push("/(owner)/(tabs)/orders")}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      paddingHorizontal: 16,
                      paddingVertical: 12,
                      borderTopWidth: 1,
                      borderTopColor: theme.colors.saffron[100],
                    }}
                  >
                    <View
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 10,
                        backgroundColor: theme.colors.surface,
                        borderWidth: 1,
                        borderColor: theme.colors.saffron[500],
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {order.fulfillment_type === "delivery" ? (
                        <Bike size={15} color={theme.colors.ink[500]} />
                      ) : (
                        <Store size={15} color={theme.colors.ink[500]} />
                      )}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Text
                          style={{ fontSize: 14, fontWeight: "700", color: theme.colors.ink[900] }}
                        >
                          #{order.order_number}
                        </Text>
                        <StatusBadge status={order.status} />
                      </View>
                      <Text
                        style={{ fontSize: 12, color: theme.colors.ink[500], marginTop: 2 }}
                        numberOfLines={1}
                      >
                        {order.customer_name ?? "Customer"}
                      </Text>
                      {!!order.special_instructions && (
                        <Text
                          style={{ fontSize: 11, color: theme.colors.ink[500], marginTop: 2 }}
                          numberOfLines={2}
                        >
                          Note: {order.special_instructions}
                        </Text>
                      )}
                    </View>
                    <Text
                      style={{ fontSize: 14, fontWeight: "700", color: theme.colors.ink[900] }}
                    >
                      {formatKobo(order.total_kobo)}
                    </Text>
                  </Pressable>
                ))}
                {activeOrders.length > 5 && (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push("/(owner)/(tabs)/orders")}
                    style={{ paddingHorizontal: 16, paddingVertical: 13 }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: "600", color: theme.colors.saffron[700] }}>
                      See all {activeOrders.length}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            <Text
              style={{
                fontSize: 14,
                fontWeight: "700",
                color: theme.colors.ink[900],
              }}
            >
              Recent orders
            </Text>
          </View>
        }
        ListEmptyComponent={
          <View
            style={{
              backgroundColor: theme.colors.surface,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: theme.colors.ink[100],
              paddingVertical: 48,
              alignItems: "center",
            }}
          >
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                backgroundColor: theme.colors.ink[100],
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 12,
              }}
            >
              <UtensilsCrossed size={22} color={theme.colors.ink[400]} strokeWidth={1.5} />
            </View>
            <Text style={{ fontSize: 14, fontWeight: "600", color: theme.colors.ink[500] }}>
              No orders yet
            </Text>
            <Text style={{ fontSize: 12, color: theme.colors.ink[400], marginTop: 4 }}>
              They’ll show here as they come in
            </Text>
          </View>
        }
        renderItem={({ item: order }) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              backgroundColor: theme.colors.surface,
              borderWidth: 1,
              borderColor: theme.colors.ink[100],
              borderRadius: 14,
              paddingHorizontal: 14,
              paddingVertical: 12,
              marginBottom: 8,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text
                  style={{ fontSize: 14, fontWeight: "700", color: theme.colors.ink[900] }}
                >
                  #{order.order_number}
                </Text>
                <StatusBadge status={order.status} />
              </View>
              <Text
                style={{ fontSize: 12, color: theme.colors.ink[400], marginTop: 2 }}
                numberOfLines={1}
              >
                {order.customer_name ?? "Customer"}
              </Text>
              {!!order.special_instructions && (
                <Text
                  style={{ fontSize: 11, color: theme.colors.ink[500], marginTop: 2 }}
                  numberOfLines={2}
                >
                  Note: {order.special_instructions}
                </Text>
              )}
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text
                style={{ fontSize: 14, fontWeight: "700", color: theme.colors.ink[900] }}
              >
                {formatKobo(order.total_kobo)}
              </Text>
              <Text style={{ fontSize: 11, color: theme.colors.ink[400], marginTop: 2 }}>
                {timeAgo(order.created_at)}
              </Text>
            </View>
          </View>
        )}
      />

      {restaurant && (
        <StoreStatusSheet
          visible={statusSheetOpen}
          onClose={() => setStatusSheetOpen(false)}
          restaurantId={restaurantId}
          acceptsOrders={acceptsOrders}
          withinHours={withinHours}
          openingHours={restaurant.opening_hours}
          initialClosureMessage={restaurant.closure_message ?? null}
          initialHistory={restaurant.closure_message_history ?? []}
          onAcceptsOrdersChange={(next, closureMessage, history) => {
            setAcceptsOrders(next);
            setRestaurant((r) =>
              r ? { ...r, accepts_orders: next, closure_message: closureMessage, closure_message_history: history } : r
            );
          }}
        />
      )}
    </View>
  );
}
