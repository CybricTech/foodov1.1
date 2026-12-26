/**
 * Owner Customers: who your regulars are, who's drifting away, and a one-tap
 * way to reach them. Groups and wording match the web dashboard
 * (@foodo/utils customer-insights).
 *
 * Order history comes from `/api/dashboard/customers/[id]/orders`, the same
 * endpoint web uses.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { router, useLocalSearchParams } from "expo-router";

import {
  Users,
  Search,
  MessageCircle,
  Phone,
  ChevronDown,
  ChevronUp,
} from "lucide-react-native";

import {
  customerTag,
  fetchAllRows,
  formatKobo,
  inGroup,
  initials,
  koboToNGN,
  lagosDateKey,
  optionsLabel,
  sinceLabel,
  whatsappNumber,
  type CustomerGroup,
} from "@foodo/utils";
import type { Database } from "@foodo/database";

import { getSupabase } from "../../lib/supabase";
import { fetchCustomerOrders, ApiError, type CustomerOrder } from "../../lib/api";
import { useTheme, type AppTheme } from "../../theme";
import { ScreenHeader } from "../../components/screen-header";
import { LoadError } from "../../components/load-error";
import { useConnection } from "../../lib/connection";
import { openLink } from "../../lib/links";
import { shareCsv } from "../../lib/share-csv";
import { openWhatsApp } from "../../lib/whatsapp";

type CustomerRow = Database["public"]["Tables"]["customers"]["Row"];

/** CSV in the same shape as the web export route. */
function customersCsv(rows: CustomerRow[]): string {
  // Stop a name or note like "=1+1" running as a formula in Excel. Phone
  // numbers keep their +, which is how they start on purpose.
  const cell = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) && !/^\+?[\d\s-]+$/.test(v) ? `'${v}` : v;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const header = "Name,Phone,Email,Total Orders,Total Spent (NGN),First Order,Last Order,Notes\n";
  return (
    header +
    rows
      .map((c) =>
        [
          c.full_name ?? "",
          c.phone,
          c.email ?? "",
          c.total_orders.toString(),
          koboToNGN(c.total_spent_kobo).toFixed(2),
          c.first_order_at ? lagosDateKey(Date.parse(c.first_order_at)) : "",
          c.last_order_at ? lagosDateKey(Date.parse(c.last_order_at)) : "",
          c.notes ?? "",
        ]
          .map(cell)
          .join(",")
      )
      .join("\n")
  );
}

const GROUPS: Array<{ key: CustomerGroup; label: string; empty: string }> = [
  { key: "all", label: "All", empty: "No customers yet. They’ll show here after their first order." },
  { key: "regulars", label: "Regulars", empty: "Nobody has ordered three times yet." },
  { key: "new", label: "New", empty: "No first orders in the last 30 days." },
  { key: "lapsed", label: "Not back in 30 days", empty: "Everyone has ordered in the last 30 days." },
];

type SortKey = "total_spent_kobo" | "total_orders" | "last_order_at";

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "total_spent_kobo", label: "Most spent" },
  { key: "total_orders", label: "Most orders" },
  { key: "last_order_at", label: "Latest order" },
];

const ORDER_STATUS_BADGEFor = (theme: AppTheme): Record<string, { label: string; bg: string; fg: string }> => ({
  confirmed: { label: "Confirmed", bg: theme.colors.leaf[50], fg: theme.colors.leaf[700] },
  preparing: { label: "Preparing", bg: theme.colors.saffron[100], fg: theme.colors.saffron[700] },
  ready_for_pickup: { label: "Ready", bg: theme.colors.saffron[100], fg: theme.colors.saffron[700] },
  in_transit: { label: "On the way", bg: theme.colors.leaf[50], fg: theme.colors.leaf[700] },
  delivered: { label: "Delivered", bg: theme.colors.success[100], fg: theme.colors.success[700] },
  cancelled: { label: "Cancelled", bg: theme.colors.pepper[100], fg: theme.colors.pepper[700] },
  pending: { label: "Pending", bg: theme.colors.ink[100], fg: theme.colors.ink[500] },
});
const FULFILLMENT_LABELS: Record<string, string> = {
  delivery: "Delivery",
  pickup: "Pickup",
  dine_in: "Dine in",
};

function OrderStatusBadge({ status }: { status: string }) {
  const theme = useTheme();
  const ORDER_STATUS_BADGE = ORDER_STATUS_BADGEFor(theme);
  const c = ORDER_STATUS_BADGE[status] ?? {
    label: status,
    bg: theme.colors.ink[100],
    fg: theme.colors.ink[500],
  };
  return (
    <View
      style={{ backgroundColor: c.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}
    >
      <Text style={{ fontSize: 11, fontWeight: "600", color: c.fg }}>{c.label}</Text>
    </View>
  );
}

interface CustomersScreenProps {
  restaurantId: string;
}

export function CustomersScreen({ restaurantId }: CustomersScreenProps) {
  const theme = useTheme();
  const supabase = getSupabase();

  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [restaurantName, setRestaurantName] = useState("");
  const [selected, setSelected] = useState<CustomerRow | null>(null);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("total_spent_kobo");
  const params = useLocalSearchParams<{ group?: string }>();
  const [group, setGroup] = useState<CustomerGroup>(
    GROUPS.find((g) => g.key === params.group)?.key ?? "all"
  );
  const { onReconnect } = useConnection();

  async function handleExport() {
    setExporting(true);
    await shareCsv(`customers-${lagosDateKey(Date.now())}.csv`, customersCsv(filtered), "Customers");
    setExporting(false);
  }

  const load = useCallback(async () => {
    if (!supabase) return;
    try {
      const [rows, rest] = await Promise.all([
        fetchAllRows<CustomerRow>((from, to) =>
          supabase
            .from("customers")
            .select("*", { count: "exact" })
            .eq("restaurant_id", restaurantId)
            .order("total_spent_kobo", { ascending: false })
            .order("id")
            .range(from, to)
        ),
        supabase.from("restaurants").select("name").eq("id", restaurantId).maybeSingle(),
      ]);
      setCustomers([...new Map(rows.map((c) => [c.id, c])).values()]);
      setRestaurantName(rest.data?.name ?? "");
      setFailed(false);
    } catch (e) {
      console.warn("[customers] load failed:", e);
      setFailed(true);
    }
  }, [restaurantId, supabase]);

  useEffect(() => {
    void load().then(() => setLoading(false));
  }, [load]);
  useEffect(() => onReconnect(load), [onReconnect, load]);

  const now = Date.now();
  const counts = useMemo(() => {
    const at = Date.now();
    return Object.fromEntries(
      GROUPS.map((g) => [g.key, customers.filter((c) => inGroup(c, g.key, at)).length])
    ) as Record<CustomerGroup, number>;
  }, [customers]);

  const filtered = customers
    .filter((c) => inGroup(c, group, now))
    .filter((c) => {
      if (!search) return true;
      const q = search.trim().toLowerCase();
      const digits = q.replace(/\D/g, "").replace(/^(234|0)/, "");
      return (
        c.full_name?.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
        // "0803…" finds "+234803…", and the other way round.
        (digits.length >= 3 && c.phone.replace(/\D/g, "").includes(digits)) ||
        c.email?.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const av = a[sortKey] ?? 0;
      const bv = b[sortKey] ?? 0;
      if (typeof av === "string" && typeof bv === "string") return bv.localeCompare(av);
      return (bv as number) - (av as number);
    });

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={theme.colors.leaf[700]} size="large" />
      </View>
    );
  }

  if (selected) {
    return (
      <CustomerDetail customer={selected} restaurantName={restaurantName} onBack={() => setSelected(null)} />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.canvas }}>
      <ScreenHeader
        title="Customers"
        subtitle={failed && customers.length === 0 ? undefined : `${customers.length.toLocaleString("en-NG")} ${customers.length === 1 ? "person" : "people"}`}
        onBack={() => router.back()}
        right={
          <Pressable
            onPress={handleExport}
            disabled={exporting || filtered.length === 0}
            accessibilityRole="button"
            style={{
              borderWidth: 1,
              borderColor: theme.colors.ink[200],
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 7,
              opacity: exporting || filtered.length === 0 ? 0.5 : 1,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "600", color: theme.colors.leaf[700] }}>
              {exporting ? "Preparing…" : "Export"}
            </Text>
          </Pressable>
        }
      />

      {/* Search + sort */}
      <View
        style={{
          backgroundColor: theme.colors.surface,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.ink[100],
          paddingHorizontal: 16,
          paddingTop: 14,
          paddingBottom: 14,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            borderWidth: 1,
            borderColor: theme.colors.ink[200],
            borderRadius: 12,
            paddingHorizontal: 14,
          }}
        >
          <Search size={16} color={theme.colors.ink[400]} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search by name or phone"
            accessibilityLabel="Search customers"
            autoCorrect={false}
            clearButtonMode="while-editing"
            keyboardAppearance={theme.keyboard}
            placeholderTextColor={theme.colors.ink[400]}
            style={{
              flex: 1,
              paddingVertical: 10,
              fontSize: 14,
              color: theme.colors.ink[900],
            }}
          />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: 8, marginTop: 10 }}
        >
          {GROUPS.map((g) => {
            const active = group === g.key;
            return (
              <Pressable
                key={g.key}
                onPress={() => setGroup(g.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={{
                  minHeight: 38,
                  justifyContent: "center",
                  paddingHorizontal: 13,
                  borderRadius: 999,
                  backgroundColor: active ? theme.colors.inverse : theme.colors.ink[50],
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: "600", color: active ? theme.colors.onInverse : theme.colors.ink[700] }}>
                  {g.label} {counts[g.key].toLocaleString("en-NG")}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, marginTop: 10 }}
        >
          {SORT_OPTIONS.map((opt) => {
            const active = sortKey === opt.key;
            return (
              <Pressable
                key={opt.key}
                onPress={() => setSortKey(opt.key)}
                style={{
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: active ? theme.colors.brand : theme.colors.ink[200],
                  backgroundColor: active ? theme.colors.leaf[50] : theme.colors.surface,
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "600",
                    color: active ? theme.colors.leaf[700] : theme.colors.ink[500],
                  }}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {failed && customers.length === 0 ? (
        <LoadError
          what="your customers"
          onRetry={async () => {
            setLoading(true);
            await load();
            setLoading(false);
          }}
        />
      ) : (
      <FlatList
        data={filtered}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            colors={[theme.colors.brand]}
            tintColor={theme.colors.leaf[700]}
          />
        }
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        ListEmptyComponent={
          <View style={{ paddingVertical: 48, alignItems: "center", gap: 8 }}>
            <Users size={28} color={theme.colors.ink[200]} strokeWidth={1.5} />
            <Text style={{ fontSize: 14, color: theme.colors.ink[500], textAlign: "center" }}>
              {search ? "Nobody matches that" : GROUPS.find((g) => g.key === group)?.empty}
            </Text>
          </View>
        }
        renderItem={({ item: c }) => (
          <Pressable
            onPress={() => setSelected(c)}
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
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: theme.colors.leaf[50],
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "700", color: theme.colors.leaf[700] }}>
                {initials(c.full_name)}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                style={{ fontSize: 14, fontWeight: "600", color: theme.colors.ink[900] }}
                numberOfLines={1}
              >
                {c.full_name?.trim() || c.phone}
              </Text>
              <Text numberOfLines={1} style={{ fontSize: 12, color: theme.colors.ink[500], marginTop: 2 }}>
                {customerTag(c, now) && (
                  <Text style={{ fontWeight: "600", color: theme.colors.leaf[700] }}>{customerTag(c, now)} · </Text>
                )}
                {c.last_order_at ? `Ordered ${sinceLabel(c.last_order_at, now)}` : "No orders yet"}
              </Text>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={{ fontSize: 14, fontWeight: "700", color: theme.colors.ink[900] }}>
                {formatKobo(c.total_spent_kobo)}
              </Text>
              <Text style={{ fontSize: 12, color: theme.colors.ink[400], marginTop: 2 }}>
                {c.total_orders} order{c.total_orders !== 1 ? "s" : ""}
              </Text>
            </View>
          </Pressable>
        )}
      />
      )}
    </View>
  );
}

/* ---- Per-customer detail + order history ---- */
function CustomerDetail({
  customer,
  restaurantName,
  onBack,
}: {
  customer: CustomerRow;
  restaurantName: string;
  onBack: () => void;
}) {
  const theme = useTheme();
  // Android's back button returns to the list, not out of Customers.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);
  const whatsapp = whatsappNumber(customer.phone);
  const firstName = customer.full_name?.trim().split(/\s+/)[0];

  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchCustomerOrders(customer.id)
      .then((data) => {
        if (!cancelled) setOrders(data.orders);
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof ApiError || err instanceof Error ? err.message : "We couldn’t load their orders.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [customer.id]);

  const toggle = useCallback((id: string) => {
    setExpanded((prev) => (prev === id ? null : id));
  }, []);

  const avgOrderValue =
    customer.total_orders > 0
      ? Math.round(customer.total_spent_kobo / customer.total_orders)
      : 0;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.canvas }}>
      <ScreenHeader title={customer.full_name?.trim() || customer.phone} onBack={onBack} />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      {/* Profile card */}
      <View
        style={{
          backgroundColor: theme.colors.surface,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.ink[100],
          paddingHorizontal: 16,
          paddingVertical: 16,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: theme.colors.leaf[50],
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 16, fontWeight: "700", color: theme.colors.leaf[700] }}>
              {initials(customer.full_name)}
            </Text>
          </View>
          <View>
            <Text style={{ fontSize: 16, fontWeight: "800", color: theme.colors.ink[900] }}>
              {customer.full_name?.trim() || "No name yet"}
            </Text>
            <Text style={{ fontSize: 13, color: theme.colors.ink[400] }}>{customer.phone}</Text>
            {customer.email ? (
              <Text style={{ fontSize: 12, color: theme.colors.ink[400] }}>{customer.email}</Text>
            ) : null}
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
          {whatsapp && (
            <Pressable
              onPress={() =>
                openWhatsApp(
                  whatsapp,
                  `Hi${firstName ? ` ${firstName}` : ""}${restaurantName ? `, this is ${restaurantName}` : ""}. `
                )
              }
              accessibilityRole="button"
              style={{ flex: 1, minHeight: 46, flexDirection: "row", gap: 7, alignItems: "center", justifyContent: "center", borderRadius: 999, backgroundColor: theme.colors.brand }}
            >
              <MessageCircle size={17} color={theme.colors.onBrand} />
              <Text style={{ fontSize: 15, fontWeight: "600", color: theme.colors.onBrand }}>WhatsApp</Text>
            </Pressable>
          )}
          <Pressable
            onPress={() => openLink(`tel:${customer.phone.replace(/[^\d+]/g, "")}`)}
            accessibilityRole="button"
            style={{ flex: 1, minHeight: 46, flexDirection: "row", gap: 7, alignItems: "center", justifyContent: "center", borderRadius: 999, borderWidth: 1, borderColor: theme.colors.ink[200] }}
          >
            <Phone size={16} color={theme.colors.ink[900]} />
            <Text style={{ fontSize: 15, fontWeight: "600", color: theme.colors.ink[900] }}>Call</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 18 }}>
          {[
            {
              label: "Last order",
              value: customer.last_order_at ? sinceLabel(customer.last_order_at, Date.now()) : "None yet",
            },
            { label: "Orders", value: String(customer.total_orders) },
            { label: "Spent", value: formatKobo(customer.total_spent_kobo) },
            { label: "Average order", value: formatKobo(avgOrderValue) },
          ].map((stat) => (
            <View key={stat.label} style={{ width: "50%", marginBottom: 12 }}>
              <Text
                style={{
                  fontSize: 11,
                  color: theme.colors.ink[400],
                  fontWeight: "500",
                }}
              >
                {stat.label}
              </Text>
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "700",
                  color: theme.colors.ink[900],
                  marginTop: 2,
                }}
              >
                {stat.value}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {/* Order history */}
      <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
        <Text
          style={{
            fontSize: 16,
            fontWeight: "800",
            color: theme.colors.ink[900],
            marginBottom: 12,
          }}
        >
          Orders
        </Text>

        {loading ? (
          <View style={{ paddingVertical: 32, alignItems: "center" }}>
            <ActivityIndicator color={theme.colors.leaf[700]} />
          </View>
        ) : error ? (
          <View
            style={{
              backgroundColor: theme.colors.surface,
              borderWidth: 1,
              borderColor: theme.colors.pepper[500],
              borderRadius: 16,
              paddingVertical: 32,
              alignItems: "center",
            }}
          >
            <Text style={{ fontSize: 14, color: theme.colors.pepper[700] }}>{error}</Text>
          </View>
        ) : orders.length === 0 ? (
          <View
            style={{
              backgroundColor: theme.colors.surface,
              borderWidth: 1,
              borderColor: theme.colors.ink[100],
              borderRadius: 16,
              paddingVertical: 32,
              alignItems: "center",
            }}
          >
            <Search size={26} color={theme.colors.ink[200]} strokeWidth={1.5} />
            <Text style={{ fontSize: 14, color: theme.colors.ink[400], marginTop: 8 }}>
              No orders yet
            </Text>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            {orders.map((order) => {
              const isExpanded = expanded === order.id;
              const nameChanged =
                order.customer_name &&
                customer.full_name &&
                order.customer_name !== customer.full_name;
              return (
                <View
                  key={order.id}
                  style={{
                    backgroundColor: theme.colors.surface,
                    borderWidth: 1,
                    borderColor: theme.colors.ink[100],
                    borderRadius: 14,
                    overflow: "hidden",
                  }}
                >
                  <Pressable
                    onPress={() => toggle(order.id)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 12,
                      paddingHorizontal: 14,
                      paddingVertical: 12,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 14,
                            fontWeight: "700",
                            color: theme.colors.ink[900],
                          }}
                        >
                          #{order.order_number}
                        </Text>
                        <OrderStatusBadge status={order.status} />
                        <Text style={{ fontSize: 12, color: theme.colors.ink[400] }}>
                          {FULFILLMENT_LABELS[order.fulfillment_type] ?? order.fulfillment_type}
                        </Text>
                      </View>
                      <Text
                        style={{ fontSize: 12, color: theme.colors.ink[400], marginTop: 4 }}
                      >
                        {new Date(order.created_at).toLocaleDateString("en-NG", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                          timeZone: "Africa/Lagos",
                        })}
                      </Text>
                      {nameChanged ? (
                        <Text
                          style={{ fontSize: 12, color: theme.colors.saffron[700], marginTop: 2 }}
                        >
                          Ordered as: {order.customer_name}
                        </Text>
                      ) : null}
                    </View>
                    <Text
                      style={{ fontSize: 14, fontWeight: "700", color: theme.colors.ink[900] }}
                    >
                      {formatKobo(order.total_kobo)}
                    </Text>
                    {isExpanded ? (
                      <ChevronUp size={16} color={theme.colors.ink[400]} />
                    ) : (
                      <ChevronDown size={16} color={theme.colors.ink[400]} />
                    )}
                  </Pressable>

                  {isExpanded ? (
                    <View style={{ borderTopWidth: 1, borderTopColor: theme.colors.ink[100] }}>
                      {/* Items */}
                      <View
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 12,
                          backgroundColor: theme.colors.ink[50],
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "600",
                            color: theme.colors.ink[500],
                            textTransform: "uppercase",
                            marginBottom: 8,
                          }}
                        >
                          Items
                        </Text>
                        {order.order_items.map((item) => (
                          <View
                            key={item.id}
                            style={{
                              flexDirection: "row",
                              justifyContent: "space-between",
                              gap: 12,
                              marginBottom: 8,
                            }}
                          >
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <Text style={{ fontSize: 14, color: theme.colors.ink[900] }}>
                                <Text style={{ fontWeight: "600" }}>{item.quantity}× </Text>
                                {item.item_name}
                              </Text>
                              {optionsLabel(item.selected_options) ? (
                                <Text style={{ fontSize: 12, color: theme.colors.ink[500], marginTop: 2 }}>
                                  {optionsLabel(item.selected_options)}
                                </Text>
                              ) : null}
                            </View>
                            <View style={{ alignItems: "flex-end" }}>
                              <Text
                                style={{
                                  fontSize: 14,
                                  fontWeight: "500",
                                  color: theme.colors.ink[900],
                                }}
                              >
                                {formatKobo(item.line_total_kobo)}
                              </Text>
                              {item.quantity > 1 ? (
                                <Text style={{ fontSize: 12, color: theme.colors.ink[400] }}>
                                  {formatKobo(item.item_price_kobo)} each
                                </Text>
                              ) : null}
                            </View>
                          </View>
                        ))}
                      </View>

                      {/* Price breakdown */}
                      <View
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 12,
                          borderTopWidth: 1,
                          borderTopColor: theme.colors.ink[100],
                          gap: 4,
                        }}
                      >
                        <PriceRow label="Subtotal" value={order.subtotal_kobo} />
                        {order.vat_kobo > 0 ? <PriceRow label="VAT" value={order.vat_kobo} /> : null}
                        {order.service_fee_kobo > 0 ? (
                          <PriceRow label="Service fee" value={order.service_fee_kobo} />
                        ) : null}
                        {order.delivery_fee_kobo > 0 ? (
                          <PriceRow label="Delivery" value={order.delivery_fee_kobo} />
                        ) : null}
                        {discountOf(order) > 0 ? <PriceRow label="Discount" value={-discountOf(order)} /> : null}
                        <View
                          style={{
                            flexDirection: "row",
                            justifyContent: "space-between",
                            paddingTop: 6,
                            marginTop: 2,
                            borderTopWidth: 1,
                            borderTopColor: theme.colors.ink[100],
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: "700",
                              color: theme.colors.ink[900],
                            }}
                          >
                            Total
                          </Text>
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: "700",
                              color: theme.colors.ink[900],
                            }}
                          >
                            {formatKobo(order.total_kobo)}
                          </Text>
                        </View>
                      </View>

                      {/* Address + instructions */}
                      {order.delivery_address || order.special_instructions ? (
                        <View
                          style={{
                            paddingHorizontal: 14,
                            paddingVertical: 12,
                            borderTopWidth: 1,
                            borderTopColor: theme.colors.ink[100],
                            gap: 8,
                          }}
                        >
                          {order.delivery_address ? (
                            <View>
                              <Text
                                style={{
                                  fontSize: 11,
                                  fontWeight: "500",
                                  color: theme.colors.ink[400],
                                  textTransform: "uppercase",
                                }}
                              >
                                Delivery address
                              </Text>
                              <Text
                                style={{ fontSize: 14, color: theme.colors.ink[900], marginTop: 2 }}
                              >
                                {order.delivery_address}
                              </Text>
                            </View>
                          ) : null}
                          {order.special_instructions ? (
                            <View>
                              <Text
                                style={{
                                  fontSize: 11,
                                  fontWeight: "500",
                                  color: theme.colors.ink[400],
                                  textTransform: "uppercase",
                                }}
                              >
                                Note
                              </Text>
                              <Text
                                style={{
                                  fontSize: 14,
                                  color: theme.colors.ink[900],
                                  marginTop: 2,
                                  fontStyle: "italic",
                                }}
                              >
                                {order.special_instructions}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </View>
      </ScrollView>
    </View>
  );
}

/** What an offer took off: the parts add up to more than was paid. */
function discountOf(o: CustomerOrder): number {
  return o.subtotal_kobo + o.vat_kobo + o.service_fee_kobo + o.delivery_fee_kobo - o.total_kobo;
}

function PriceRow({ label, value }: { label: string; value: number }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <Text style={{ fontSize: 12, color: theme.colors.ink[500] }}>{label}</Text>
      <Text style={{ fontSize: 12, color: theme.colors.ink[500] }}>{value < 0 ? `−${formatKobo(-value)}` : formatKobo(value)}</Text>
    </View>
  );
}
