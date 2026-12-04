/**
 * Owner Customers — RN port of the web `CustomersClient` (READ-ONLY).
 *
 * Parity (ported from web):
 *   - List loaded via Supabase (RLS), customers for this restaurant ordered by
 *     total_spent_kobo desc (same query as the web server component).
 *   - Client-side search (name / phone / email) + sort.
 *   - Per-customer order history loaded through the Bearer'd dashboard route
 *     `/api/dashboard/customers/[id]/orders` (src/lib/api.ts), the same endpoint
 *     web uses — expandable order rows with items + price breakdown + address.
 *
 *   - Export CSV: same columns as web's /api/merchant/customers/export, built
 *     from the already-loaded (RLS-scoped) list and handed to the share sheet.
 *
 * Money via formatKobo from @foodo/utils.
 */
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { router } from "expo-router";

import {
  Users,
  Search,
  Phone,
  ChevronLeft,
  ChevronDown,
  ChevronUp,
} from "lucide-react-native";

import { formatKobo, koboToNGN } from "@foodo/utils";
import type { Database } from "@foodo/database";

import { getSupabase } from "../../lib/supabase";
import { fetchCustomerOrders, ApiError, type CustomerOrder } from "../../lib/api";
import { useTheme, type AppTheme } from "../../theme";
import { ScreenHeader } from "../../components/screen-header";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

type CustomerRow = Database["public"]["Tables"]["customers"]["Row"];

/** CSV in the same shape as the web export route. */
function customersCsv(rows: CustomerRow[]): string {
  const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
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
          c.first_order_at ? new Date(c.first_order_at).toLocaleDateString() : "",
          c.last_order_at ? new Date(c.last_order_at).toLocaleDateString() : "",
          (c.notes ?? "").replace(/,/g, ";"),
        ]
          .map(cell)
          .join(",")
      )
      .join("\n")
  );
}
type SortKey = "total_spent_kobo" | "total_orders" | "last_order_at" | "first_order_at";

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "total_spent_kobo", label: "Total spent" },
  { key: "total_orders", label: "Total orders" },
  { key: "last_order_at", label: "Last order" },
  { key: "first_order_at", label: "First order" },
];

const ORDER_STATUS_BADGEFor = (theme: AppTheme): Record<string, { label: string; bg: string; fg: string }> => ({
  confirmed: { label: "Confirmed", bg: theme.colors.leaf[50], fg: theme.colors.brand },
  preparing: { label: "Preparing", bg: theme.colors.saffron[100], fg: theme.colors.saffron[700] },
  ready_for_pickup: { label: "Ready", bg: theme.colors.saffron[100], fg: theme.colors.saffron[700] },
  in_transit: { label: "In Transit", bg: theme.colors.leaf[50], fg: theme.colors.brand },
  delivered: { label: "Delivered", bg: theme.colors.success[100], fg: theme.colors.success[700] },
  cancelled: { label: "Cancelled", bg: theme.colors.pepper[100], fg: theme.colors.pepper[500] },
  pending: { label: "Pending", bg: theme.colors.ink[100], fg: theme.colors.ink[500] },
});
const FULFILLMENT_LABELS: Record<string, string> = {
  delivery: "Delivery",
  pickup: "Pickup",
  dine_in: "Dine In",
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

  async function handleExport() {
    setExporting(true);
    try {
      const file = new File(Paths.cache, `customers-${Date.now()}.csv`);
      file.create();
      file.write(customersCsv(customers));
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(file.uri, {
          mimeType: "text/csv",
          UTI: "public.comma-separated-values-text",
          dialogTitle: "Export customers",
        });
      } else {
        Alert.alert("Export unavailable", "Sharing isn't available on this device.");
      }
    } catch (e) {
      Alert.alert("Export failed", (e as Error).message ?? "Please try again.");
    } finally {
      setExporting(false);
    }
  }
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<CustomerRow | null>(null);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("total_spent_kobo");

  useEffect(() => {
    (async () => {
      if (!supabase) {
        setLoading(false);
        return;
      }
      const { data } = await supabase
        .from("customers")
        .select("*")
        .eq("restaurant_id", restaurantId)
        .order("total_spent_kobo", { ascending: false });
      setCustomers((data as CustomerRow[]) ?? []);
      setLoading(false);
    })();
  }, [restaurantId, supabase]);

  if (selected) {
    return <CustomerDetail customer={selected} onBack={() => setSelected(null)} />;
  }

  const filtered = customers
    .filter((c) => {
      if (!search) return true;
      const q = search.toLowerCase();
      return (
        c.full_name?.toLowerCase().includes(q) ||
        c.phone.includes(q) ||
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

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.canvas }}>
      <ScreenHeader
        title="Customers"
        subtitle={`${customers.length} total`}
        onBack={() => router.back()}
        right={
          <Pressable
            onPress={handleExport}
            disabled={exporting || customers.length === 0}
            accessibilityRole="button"
            style={{
              borderWidth: 1,
              borderColor: theme.colors.brand,
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 7,
              opacity: exporting || customers.length === 0 ? 0.5 : 1,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: "600", color: theme.colors.leaf[700] }}>
              {exporting ? "Exporting…" : "Export CSV"}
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
            placeholder="Search by name or phone…"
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
                  backgroundColor: active ? theme.colors.leaf[50] : theme.colors.white,
                }}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "600",
                    color: active ? theme.colors.brand : theme.colors.ink[500],
                  }}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        ListEmptyComponent={
          <View style={{ paddingVertical: 48, alignItems: "center", gap: 8 }}>
            <Users size={28} color={theme.colors.ink[200]} strokeWidth={1.5} />
            <Text style={{ fontSize: 14, color: theme.colors.ink[400] }}>
              {search ? "No matching customers" : "No customers yet"}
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
                {(c.full_name ?? c.phone)[0].toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text
                style={{ fontSize: 14, fontWeight: "600", color: theme.colors.ink[900] }}
                numberOfLines={1}
              >
                {c.full_name ?? "—"}
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  marginTop: 2,
                }}
              >
                <Phone size={11} color={theme.colors.ink[400]} />
                <Text style={{ fontSize: 12, color: theme.colors.ink[400] }}>{c.phone}</Text>
              </View>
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
    </View>
  );
}

/* ---- Per-customer detail + order history ---- */
function CustomerDetail({
  customer,
  onBack,
}: {
  customer: CustomerRow;
  onBack: () => void;
}) {
  const theme = useTheme();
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
          setError(err instanceof ApiError || err instanceof Error ? err.message : "Failed to load orders");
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
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.colors.canvas }}
      contentContainerStyle={{ paddingBottom: 32 }}
    >
      {/* Back */}
      <View
        style={{
          backgroundColor: theme.colors.surface,
          paddingHorizontal: 16,
          paddingTop: 16,
          paddingBottom: 8,
        }}
      >
        <Pressable
          onPress={onBack}
          hitSlop={8}
          style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 2 }}
        >
          <ChevronLeft size={18} color={theme.colors.ink[500]} />
          <Text style={{ fontSize: 14, color: theme.colors.ink[500], fontWeight: "600" }}>
            Back to customers
          </Text>
        </Pressable>
      </View>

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
              {(customer.full_name ?? customer.phone)[0].toUpperCase()}
            </Text>
          </View>
          <View>
            <Text style={{ fontSize: 16, fontWeight: "800", color: theme.colors.ink[900] }}>
              {customer.full_name ?? "Unknown"}
            </Text>
            <Text style={{ fontSize: 13, color: theme.colors.ink[400] }}>{customer.phone}</Text>
            {customer.email ? (
              <Text style={{ fontSize: 12, color: theme.colors.ink[400] }}>{customer.email}</Text>
            ) : null}
          </View>
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 16 }}>
          {[
            {
              label: "Member Since",
              value: new Date(customer.created_at).toLocaleDateString("en-NG", {
                day: "numeric",
                month: "short",
                year: "numeric",
              }),
            },
            { label: "Total Orders", value: String(customer.total_orders) },
            { label: "Total Spent", value: formatKobo(customer.total_spent_kobo) },
            { label: "Avg Order Value", value: formatKobo(avgOrderValue) },
          ].map((stat) => (
            <View key={stat.label} style={{ width: "50%", marginBottom: 12 }}>
              <Text
                style={{
                  fontSize: 11,
                  color: theme.colors.ink[400],
                  fontWeight: "500",
                  textTransform: "uppercase",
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
          Order History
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
            <Text style={{ fontSize: 14, color: theme.colors.pepper[500] }}>{error}</Text>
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
              No orders found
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
                              {item.selected_options &&
                              Object.keys(item.selected_options).length > 0 ? (
                                <Text
                                  style={{
                                    fontSize: 12,
                                    color: theme.colors.ink[400],
                                    marginTop: 2,
                                  }}
                                >
                                  {Object.entries(item.selected_options)
                                    .map(([k, v]) => `${k}: ${v}`)
                                    .join(", ")}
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
                          <PriceRow label="Service Fee" value={order.service_fee_kobo} />
                        ) : null}
                        {order.delivery_fee_kobo > 0 ? (
                          <PriceRow label="Delivery Fee" value={order.delivery_fee_kobo} />
                        ) : null}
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
                                Delivery Address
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
                                Special Instructions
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
  );
}

function PriceRow({ label, value }: { label: string; value: number }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
      <Text style={{ fontSize: 12, color: theme.colors.ink[500] }}>{label}</Text>
      <Text style={{ fontSize: 12, color: theme.colors.ink[500] }}>{formatKobo(value)}</Text>
    </View>
  );
}
