/**
 * Analytics: what sold, why it moved, and what's worth doing next. The same
 * cards, words and sums as the web dashboard, laid out for a phone.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
  type GestureResponderEvent,
} from "react-native";
import { router } from "expo-router";
import Svg, { Path } from "react-native-svg";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Download,
  MessageCircle,
  Target,
} from "lucide-react-native";

import {
  PERIOD_LABELS,
  hourLabel,
  lagosDateKey,
  percentChange,
  sinceLabel,
  type PeriodKey,
  type SalesPoint,
  type SalesTotals,
} from "@foodo/utils";
import {
  analyticsCsv,
  goalProgress,
  naira,
  unfinishedMessage,
  type AnalyticsData,
  type Busy,
  type UnfinishedCheckout,
} from "@foodo/utils/src/insights";

import { LoadError } from "../../components/load-error";
import { Sheet } from "../../components/sheet";
import { useConnection } from "../../lib/connection";
import { storefrontUrl } from "../../lib/links";
import { shareCsv } from "../../lib/share-csv";
import { getSupabase } from "../../lib/supabase";
import { openWhatsApp } from "../../lib/whatsapp";
import { useTheme } from "../../theme";
import { loadAnalytics, type AnalyticsView } from "./analytics-data";

const count = (n: number) => n.toLocaleString("en-NG");
const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;

export function AnalyticsScreen({ restaurantId }: { restaurantId: string }) {
  const theme = useTheme();
  const supabase = getSupabase();
  const { onReconnect } = useConnection();

  const [key, setKey] = useState<PeriodKey>("30d");
  const [view, setView] = useState<AnalyticsView | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Only the newest request may answer: tapping 7 days then 90 must end on 90.
  const latest = useRef(0);
  const load = useCallback(async () => {
    if (!supabase) return;
    const id = ++latest.current;
    setBusy(true);
    try {
      const next = await loadAnalytics(supabase, restaurantId, key);
      if (id !== latest.current) return;
      setView(next);
      setFailed(false);
    } catch (e) {
      if (id !== latest.current) return;
      console.warn("[analytics] load failed:", e);
      setFailed(true);
    }
    setBusy(false);
  }, [supabase, restaurantId, key]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => onReconnect(load), [onReconnect, load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const data = view?.data ?? null;
  // Never show one period's numbers under another period's name.
  const stale = failed && data !== null && data.period.key !== key;
  const empty = data?.totals.orders === 0;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.canvas }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 14, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            colors={[theme.colors.brand]}
            tintColor={theme.colors.leaf[700]}
          />
        }
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 }}>
          <Text accessibilityRole="header" style={{ fontSize: 28, fontWeight: "800", color: theme.colors.ink[900], letterSpacing: -0.6 }}>
            Analytics
          </Text>
          {data && !empty && !stale && (
            <Pressable
              onPress={() =>
                shareCsv(
                  `foodo-sales-${lagosDateKey(data.period.from)}-to-${lagosDateKey(data.period.to - 1)}.csv`,
                  analyticsCsv(data),
                  "Sales spreadsheet"
                )
              }
              accessibilityRole="button"
              accessibilityLabel="Share as a spreadsheet"
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                borderRadius: 22,
                borderWidth: 1,
                borderColor: theme.colors.ink[200],
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Download size={18} color={theme.colors.ink[700]} />
            </Pressable>
          )}
        </View>

        <PeriodPicker value={key} busy={busy && !refreshing && view !== null} onChange={setKey} />

        {(failed && !data) || stale ? (
          <LoadError what="your numbers" onRetry={load} />
        ) : !view || !data ? (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 80 }}>
            <ActivityIndicator color={theme.colors.leaf[700]} size="large" />
          </View>
        ) : (
          <View
            pointerEvents={busy && !refreshing ? "none" : "auto"}
            style={{ gap: 14, opacity: busy && !refreshing ? 0.5 : 1 }}
          >
            {failed && (
              <Text accessibilityRole="alert" style={{ fontSize: 13, color: theme.colors.saffron[700] }}>
                We couldn’t update this just now. Pull down to try again.
              </Text>
            )}
            <SalesCard data={data} />
            {view.goal && <GoalCard restaurantId={restaurantId} goal={view.goal} now={view.now} onSaved={load} />}
            <WorthDoing data={data} />
            {view.unfinished.length > 0 && <Unfinished list={view.unfinished} restaurant={view.restaurant} now={view.now} />}
            {!empty && (
              <>
                <CustomersCard c={data.customers} />
                <MenuCard menu={data.menu} />
                <BusyCard busy={data.busy} />
                {data.pairs.length > 0 && (
                  <Card title="Often ordered together">
                    <View style={{ gap: 12 }}>
                      {data.pairs.map((p) => (
                        <Row key={`${p.a}|${p.b}`} left={`${p.a} + ${p.b}`} right={plural(p.count, "order")} />
                      ))}
                    </View>
                  </Card>
                )}
                {data.areas.length > 0 && (
                  <Card title="Where deliveries go">
                    <View style={{ gap: 14 }}>
                      {data.areas.map((a) => (
                        <View key={a.name}>
                          <Row left={a.name} right={`${plural(a.orders, "order")} · ${naira(a.sales)}`} />
                          <Bar pct={(a.orders / data.areas[0].orders) * 100} />
                        </View>
                      ))}
                    </View>
                  </Card>
                )}
              </>
            )}
            {data.lost.orders > 0 && <LostCard lost={data.lost} />}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

/* ---- Pieces ---- */

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: theme.colors.ink[100],
        padding: 18,
        overflow: "hidden",
      }}
    >
      <Text accessibilityRole="header" style={{ fontSize: 16, fontWeight: "600", color: theme.colors.ink[900] }}>
        {title}
      </Text>
      {note && <Text style={{ fontSize: 13, lineHeight: 18, color: theme.colors.ink[500], marginTop: 2 }}>{note}</Text>}
      <View style={{ marginTop: 14 }}>{children}</View>
    </View>
  );
}

function Row({ left, right }: { left: string; right: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
      <Text style={{ flex: 1, fontSize: 15, lineHeight: 20, color: theme.colors.ink[900] }}>{left}</Text>
      <Text style={{ fontSize: 13, lineHeight: 20, color: theme.colors.ink[500], fontVariant: ["tabular-nums"] }}>{right}</Text>
    </View>
  );
}

function Bar({ pct, height = 6 }: { pct: number; height?: number }) {
  const theme = useTheme();
  return (
    <View style={{ marginTop: 6, height, borderRadius: height, backgroundColor: theme.colors.ink[100], overflow: "hidden" }}>
      <View style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: "100%", borderRadius: height, backgroundColor: theme.colors.leaf[500] }} />
    </View>
  );
}

/* ---- Period ---- */

const QUICK: Array<[PeriodKey, string]> = [
  ["7d", "7 days"],
  ["30d", "30 days"],
  ["90d", "90 days"],
];
const MORE: PeriodKey[] = ["today", "yesterday", "this_month", "last_month"];

function PeriodPicker({ value, busy, onChange }: { value: PeriodKey; busy: boolean; onChange: (key: PeriodKey) => void }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const inMore = MORE.includes(value);
  const chip = (on: boolean) => ({
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 4,
    minHeight: 40,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: on ? theme.colors.inverse : theme.colors.ink[200],
    backgroundColor: on ? theme.colors.inverse : theme.colors.surface,
  });
  const label = (on: boolean) => ({
    fontSize: 14,
    fontWeight: "600" as const,
    color: on ? theme.colors.onInverse : theme.colors.ink[700],
  });
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
      {QUICK.map(([k, text]) => (
        <Pressable
          key={k}
          onPress={() => onChange(k)}
          accessibilityRole="button"
          accessibilityState={{ selected: value === k }}
          style={chip(value === k)}
        >
          <Text style={label(value === k)}>{text}</Text>
        </Pressable>
      ))}
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={inMore ? `${PERIOD_LABELS[value]}. Change period` : "More periods"}
        style={chip(inMore)}
      >
        <Text style={label(inMore)}>{inMore ? PERIOD_LABELS[value] : "More"}</Text>
        <ChevronDown size={15} color={inMore ? theme.colors.onInverse : theme.colors.ink[700]} />
      </Pressable>
      {busy && <ActivityIndicator size="small" color={theme.colors.ink[400]} />}

      <Sheet visible={open} onClose={() => setOpen(false)} style={{ padding: 12 }}>
        {MORE.map((k) => (
          <Pressable
            key={k}
            onPress={() => {
              setOpen(false);
              onChange(k);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: value === k }}
            style={({ pressed }) => ({
              minHeight: 52,
              justifyContent: "center",
              paddingHorizontal: 14,
              borderRadius: 14,
              backgroundColor: pressed ? theme.colors.ink[50] : "transparent",
            })}
          >
            <Text
              style={{
                fontSize: 16,
                fontWeight: value === k ? "600" : "400",
                color: value === k ? theme.colors.leaf[700] : theme.colors.ink[900],
              }}
            >
              {PERIOD_LABELS[k]}
            </Text>
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}

/* ---- Sales ---- */

type Metric = keyof SalesTotals;
const METRICS: Array<[Metric, string]> = [
  ["sales", "Sales"],
  ["orders", "Orders"],
  ["average", "Average"],
];
const show = (metric: Metric, n: number) => (metric === "orders" ? count(n) : naira(n));

function SalesCard({ data }: { data: AnalyticsData }) {
  const theme = useTheme();
  const [metric, setMetric] = useState<Metric>("sales");
  const { totals, previous, period } = data;
  const pct = previous ? percentChange(totals[metric], previous[metric]) : null;
  const orders = data.split.delivery + data.split.pickup;
  const tone = pct === null || pct === 0 ? theme.colors.ink[700] : pct > 0 ? theme.colors.success[700] : theme.colors.pepper[700];
  const Arrow = pct !== null && pct > 0 ? ArrowUpRight : ArrowDownRight;

  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: theme.colors.ink[100],
        padding: 18,
      }}
    >
      <Text style={{ fontSize: 14, color: theme.colors.ink[500] }}>
        {metric === "average" ? "Average order" : METRICS.find(([k]) => k === metric)?.[1]}, {period.label.toLowerCase()}
      </Text>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        style={{ fontSize: 36, lineHeight: 44, fontWeight: "800", letterSpacing: -0.8, color: theme.colors.ink[900], fontVariant: ["tabular-nums"] }}
      >
        {show(metric, totals[metric])}
      </Text>
      {pct !== null ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3, marginTop: 2 }}>
          {pct !== 0 && <Arrow size={15} strokeWidth={2.5} color={tone} />}
          <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: theme.colors.ink[500] }}>
            <Text style={{ fontWeight: "600", color: tone }}>
              {pct === 0 ? "No change" : `${Math.abs(pct)}% ${pct > 0 ? "up" : "down"}`}
            </Text>
            {` on ${period.compareLabel}`}
          </Text>
        </View>
      ) : totals.orders > 0 ? (
        <Text style={{ fontSize: 13, lineHeight: 18, color: theme.colors.ink[500], marginTop: 2 }}>{data.compareNote}</Text>
      ) : null}

      {totals.orders === 0 ? (
        <View style={{ marginTop: 16, borderRadius: 16, backgroundColor: theme.colors.ink[50], paddingHorizontal: 18, paddingVertical: 32 }}>
          <Text style={{ fontSize: 15, fontWeight: "600", color: theme.colors.ink[900], textAlign: "center" }}>
            No orders in this period
          </Text>
          <Text style={{ fontSize: 14, lineHeight: 20, color: theme.colors.ink[500], textAlign: "center", marginTop: 4 }}>
            Try a longer one, or share your ordering link to get things moving.
          </Text>
        </View>
      ) : (
        <>
          <View style={{ flexDirection: "row", marginTop: 16, padding: 4, borderRadius: 999, backgroundColor: theme.colors.ink[50] }}>
            {METRICS.map(([k, text]) => {
              const on = metric === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => setMetric(k)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  hitSlop={{ top: 6, bottom: 6 }}
                  style={{
                    flex: 1,
                    minHeight: 34,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: on ? theme.colors.ink[200] : "transparent",
                    backgroundColor: on ? theme.colors.surface : "transparent",
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: "600", color: on ? theme.colors.ink[900] : theme.colors.ink[500] }}>{text}</Text>
                </Pressable>
              );
            })}
          </View>

          <SalesChart points={data.series} metric={metric} compare={previous !== null} hourly={period.bucket === "hour"} />

          <View style={{ marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: theme.colors.ink[100], gap: 6 }}>
            {data.why && <Text style={{ fontSize: 15, lineHeight: 21, color: theme.colors.ink[900] }}>{data.why}</Text>}
            <Text style={{ fontSize: 14, lineHeight: 20, color: theme.colors.ink[500] }}>
              {plural(data.split.delivery, "delivery", "deliveries")} and {plural(data.split.pickup, "pickup")}
              {orders >= 5 ? `. ${Math.round((data.split.delivery / orders) * 100)}% of orders are delivered.` : ""}
            </Text>
          </View>
        </>
      )}
    </View>
  );
}

const CHART_H = 160;

function SalesChart({
  points: all,
  metric,
  compare,
  hourly,
}: {
  points: SalesPoint[];
  metric: Metric;
  compare: boolean;
  hourly: boolean;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);

  // By the hour, start at 7am unless someone ordered earlier.
  const points = useMemo(() => {
    if (!hourly) return all;
    const first = all.findIndex((p) => p.totals.orders > 0 || (compare && p.previous.orders > 0));
    return all.slice(Math.min(7, first === -1 ? 7 : first));
  }, [all, compare, hourly]);
  useEffect(() => setPicked(null), [points]);

  const n = points.length;
  const values = points.map((p) => p.totals[metric]);
  const prior = points.map((p) => p.previous[metric]);
  const highest = Math.max(...values);
  const max = Math.max(highest, ...(compare ? prior : []), 1);
  const every = Math.max(1, Math.ceil(n / (n > 7 ? 5 : 7)));
  const slot = width / Math.max(n, 1);
  const at = picked === null ? null : points[picked];
  const line = prior
    .map((v, i) => `${i === 0 ? "M" : "L"}${(i + 0.5) * slot},${CHART_H - (v / max) * CHART_H}`)
    .join(" ");

  const track = (e: GestureResponderEvent) => {
    if (slot > 0) setPicked(Math.max(0, Math.min(n - 1, Math.floor(e.nativeEvent.locationX / slot))));
  };

  return (
    <View style={{ marginTop: 16 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, minHeight: 38 }}>
        <Text style={{ flex: 1, fontSize: 13, lineHeight: 19, color: theme.colors.ink[500] }}>
          <Text style={{ fontWeight: "600", color: theme.colors.ink[900] }}>
            {at ? at.label : `Highest ${show(metric, highest)}`}
          </Text>
          {"\n"}
          {at
            ? `${metric === "orders" ? plural(at.totals.orders, "order") : show(metric, at.totals[metric])}${
                compare ? ` · ${show(metric, at.previous[metric])} before` : ""
              }`
            : points[values.indexOf(highest)]?.label}
        </Text>
        {compare && (
          <View style={{ gap: 4 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: theme.colors.leaf[500] }} />
              <Text style={{ fontSize: 12, color: theme.colors.ink[500] }}>This period</Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View style={{ width: 10, height: 2, backgroundColor: theme.colors.ink[400] }} />
              <Text style={{ fontSize: 12, color: theme.colors.ink[500] }}>Before</Text>
            </View>
          </View>
        )}
      </View>

      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityLabel={`Chart. Highest ${show(metric, highest)}, ${points[values.indexOf(highest)]?.label ?? ""}`}
        // Touch a bar, or slide along them. Up-and-down still scrolls the page.
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => false}
        onResponderTerminationRequest={() => true}
        onResponderGrant={track}
        onResponderMove={track}
        style={{ height: CHART_H, marginTop: 10 }}
      >
        <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, justifyContent: "space-between" }}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={{ height: 1, backgroundColor: i === 2 ? theme.colors.ink[200] : theme.colors.ink[100] }} />
          ))}
        </View>
        <View pointerEvents="none" style={{ flex: 1, flexDirection: "row", alignItems: "flex-end" }}>
          {points.map((p, i) => (
            <View key={p.start} style={{ flex: 1, alignItems: "center", paddingHorizontal: 1 }}>
              <View
                style={{
                  width: "100%",
                  maxWidth: 36,
                  height: values[i] > 0 ? Math.max(3, (values[i] / max) * CHART_H) : 0,
                  borderTopLeftRadius: 4,
                  borderTopRightRadius: 4,
                  backgroundColor:
                    picked === null ? theme.colors.leaf[500] : picked === i ? theme.colors.leaf[700] : theme.colors.leaf[300],
                }}
              />
            </View>
          ))}
        </View>
        {compare && width > 0 && (
          <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0 }}>
            <Svg width={width} height={CHART_H}>
              <Path d={line} fill="none" stroke={theme.colors.ink[400]} strokeWidth={2} strokeDasharray="4 4" strokeLinejoin="round" />
            </Svg>
          </View>
        )}
      </View>

      <View style={{ height: 18, marginTop: 6 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {width > 0 &&
          points.map((p, i) =>
            i % every === 0 ? (
              <Text
                key={p.start}
                numberOfLines={1}
                style={{
                  position: "absolute",
                  width: 56,
                  left: Math.max(-6, Math.min(width - 50, (i + 0.5) * slot - 28)),
                  textAlign: "center",
                  fontSize: 11,
                  color: theme.colors.ink[500],
                }}
              >
                {p.tick}
              </Text>
            ) : null
          )}
      </View>
    </View>
  );
}

/* ---- Goal ---- */

function GoalCard({
  restaurantId,
  goal,
  now,
  onSaved,
}: {
  restaurantId: string;
  goal: NonNullable<AnalyticsView["goal"]>;
  now: number;
  onSaved: () => void;
}) {
  const theme = useTheme();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const g = goal.monthlyKobo ? goalProgress(goal.monthlyKobo, goal.soldKobo, now) : null;

  const edit = () => {
    setDraft(goal.monthlyKobo ? count(goal.monthlyKobo / 100) : "");
    setError("");
    setEditing(true);
  };

  async function save() {
    const amount = Number(draft.replace(/[^\d]/g, ""));
    if (!amount) return setError("Enter how much you want to sell this month.");
    if (amount > 1_000_000_000) return setError("Enter an amount up to ₦1 billion.");
    const supabase = getSupabase();
    if (!supabase) return;
    setSaving(true);
    const { error: e } = await supabase
      .from("restaurant_sales_goals")
      .upsert({ restaurant_id: restaurantId, monthly_kobo: amount * 100, updated_at: new Date().toISOString() });
    setSaving(false);
    if (e) return setError("We couldn’t save your goal. Check your connection and try again.");
    setEditing(false);
    onSaved();
  }

  return (
    <>
      {g ? (
        <Pressable onPress={edit} accessibilityRole="button" accessibilityLabel="Change your monthly goal">
          <Card title="This month’s goal">
            <Text style={{ fontSize: 14, color: theme.colors.ink[500], marginTop: -8 }}>
              <Text style={{ fontSize: 20, fontWeight: "700", color: theme.colors.ink[900] }}>{naira(g.soldKobo)}</Text>
              {` of ${naira(g.goalKobo)}`}
            </Text>
            <Bar pct={g.pct} height={10} />
            <Text style={{ fontSize: 14, lineHeight: 20, color: theme.colors.ink[700], marginTop: 10 }}>{g.line}</Text>
          </Card>
        </Pressable>
      ) : (
        <Pressable
          onPress={edit}
          accessibilityRole="button"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            padding: 16,
            borderRadius: 24,
            borderWidth: 1,
            borderColor: theme.colors.ink[100],
            backgroundColor: theme.colors.surface,
          }}
        >
          <View style={{ width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.leaf[50] }}>
            <Target size={19} color={theme.colors.leaf[700]} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: "600", color: theme.colors.ink[900] }}>Set a monthly goal</Text>
            <Text style={{ fontSize: 13, color: theme.colors.ink[500], marginTop: 1 }}>
              You’ve sold {naira(goal.soldKobo)} so far this month.
            </Text>
          </View>
          <ChevronRight size={18} color={theme.colors.ink[400]} />
        </Pressable>
      )}

      <Sheet visible={editing} onClose={() => setEditing(false)} style={{ padding: 20, gap: 14 }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: theme.colors.ink[900] }}>How much do you want to sell each month?</Text>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            borderWidth: 1,
            borderColor: error ? theme.colors.danger : theme.colors.ink[200],
            borderRadius: 14,
            paddingHorizontal: 14,
          }}
        >
          <Text style={{ fontSize: 18, color: theme.colors.ink[500] }}>₦</Text>
          <TextInput
            autoFocus
            keyboardType="number-pad"
            keyboardAppearance={theme.keyboard}
            accessibilityLabel="Monthly goal in naira"
            value={draft}
            onChangeText={(t) => {
              const digits = t.replace(/[^\d]/g, "");
              setDraft(digits ? count(Number(digits)) : "");
            }}
            placeholder="1,000,000"
            placeholderTextColor={theme.colors.ink[400]}
            style={{ flex: 1, minHeight: 52, fontSize: 18, color: theme.colors.ink[900] }}
          />
        </View>
        {!!error && <Text accessibilityRole="alert" style={{ fontSize: 13, color: theme.colors.pepper[700] }}>{error}</Text>}
        <Pressable
          onPress={save}
          disabled={saving}
          accessibilityRole="button"
          style={{ minHeight: 50, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.brand, opacity: saving ? 0.6 : 1 }}
        >
          <Text style={{ fontSize: 16, fontWeight: "600", color: theme.colors.onBrand }}>{saving ? "Saving…" : "Save"}</Text>
        </Pressable>
      </Sheet>
    </>
  );
}

/* ---- Worth doing ---- */

/** The web page each suggestion opens, as an app screen. */
function openSuggestion(href: string) {
  if (href.startsWith("/dashboard/menu")) router.push("/(owner)/menu");
  else if (href.startsWith("/dashboard/customers")) router.push({ pathname: "/(owner)/customers", params: { group: "lapsed" } });
  else if (href.startsWith("/dashboard/marketing")) router.push("/(owner)/marketing");
  else router.push("/(owner)/(tabs)/orders");
}

function WorthDoing({ data }: { data: AnalyticsData }) {
  const theme = useTheme();
  if (data.suggestions.length === 0) return null;
  return (
    <Card title="Worth doing">
      <View style={{ marginHorizontal: -18, marginBottom: -18, marginTop: -4 }}>
        {data.suggestions.map((s) => (
          <Pressable
            key={s.key}
            onPress={() => openSuggestion(s.href)}
            accessibilityRole="button"
            accessibilityHint={s.action}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: 18,
              paddingVertical: 14,
              borderTopWidth: 1,
              borderTopColor: theme.colors.ink[100],
              backgroundColor: pressed ? theme.colors.ink[50] : "transparent",
            })}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", color: theme.colors.ink[900] }}>{s.text}</Text>
              <Text style={{ fontSize: 13, lineHeight: 18, color: theme.colors.ink[500], marginTop: 2 }}>{s.detail}</Text>
              <Text style={{ fontSize: 14, fontWeight: "600", color: theme.colors.leaf[700], marginTop: 6 }}>{s.action}</Text>
            </View>
            <ChevronRight size={18} color={theme.colors.ink[400]} />
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

/* ---- Almost ordered ---- */

function Unfinished({ list, restaurant, now }: { list: UnfinishedCheckout[]; restaurant: AnalyticsView["restaurant"]; now: number }) {
  const theme = useTheme();
  const [all, setAll] = useState(false);
  const total = list.reduce((n, c) => n + c.kobo, 0);
  return (
    <Card
      title="Almost ordered"
      note={`${plural(list.length, "person", "people")} reached payment in the last 7 days but didn’t pay. Worth ${naira(total)}.`}
    >
      <View style={{ marginHorizontal: -18, marginBottom: list.length > 3 ? 0 : -18 }}>
        {(all ? list : list.slice(0, 3)).map((c) => (
          <View
            key={c.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              paddingHorizontal: 18,
              paddingVertical: 12,
              borderTopWidth: 1,
              borderTopColor: theme.colors.ink[100],
            }}
          >
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "600", color: theme.colors.ink[900] }}>
                {c.name ?? c.phone}
              </Text>
              <Text numberOfLines={2} style={{ fontSize: 13, lineHeight: 18, color: theme.colors.ink[500], marginTop: 1 }}>
                {naira(c.kobo)} · {sinceLabel(c.at, now)}
                {c.basket ? ` · ${c.basket}` : ""}
              </Text>
            </View>
            {c.whatsapp && (
              <Pressable
                onPress={() => openWhatsApp(c.whatsapp!, unfinishedMessage(c.name, restaurant.name, storefrontUrl(restaurant.slug)))}
                accessibilityRole="button"
                accessibilityLabel={`Message ${c.name ?? c.phone} on WhatsApp`}
                style={({ pressed }) => ({
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  borderWidth: 1,
                  borderColor: theme.colors.ink[200],
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <MessageCircle size={18} color={theme.colors.ink[900]} />
              </Pressable>
            )}
          </View>
        ))}
      </View>
      {list.length > 3 && (
        <Pressable onPress={() => setAll((v) => !v)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center", marginBottom: -10 }}>
          <Text style={{ fontSize: 14, fontWeight: "600", color: theme.colors.leaf[700] }}>
            {all ? "Show fewer" : `Show all ${list.length}`}
          </Text>
        </Pressable>
      )}
    </Card>
  );
}

/* ---- Customers, menu, busy times, lost sales ---- */

function CustomersCard({ c }: { c: AnalyticsData["customers"] }) {
  const theme = useTheme();
  const parts: Array<[string, number, string]> = [
    ["New", c.new, theme.colors.leaf[300]],
    ["Came back", c.returning, theme.colors.leaf[700]],
  ];
  return (
    <Card title="Customers">
      <View style={{ flexDirection: "row", gap: 16 }}>
        {parts.map(([label, n, colour]) => (
          <View key={label} style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: colour }} />
              <Text style={{ fontSize: 13, color: theme.colors.ink[500] }}>{label}</Text>
            </View>
            <Text style={{ fontSize: 24, fontWeight: "700", color: theme.colors.ink[900], marginTop: 2 }}>{count(n)}</Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 2, height: 10, borderRadius: 5, overflow: "hidden", marginTop: 12 }}>
        {parts.map(([label, n, colour]) => (n > 0 ? <View key={label} style={{ flex: n, backgroundColor: colour }} /> : null))}
      </View>
      {c.repeatPct !== null && (
        <Text style={{ fontSize: 14, lineHeight: 20, color: theme.colors.ink[700], marginTop: 14 }}>
          <Text style={{ fontWeight: "600", color: theme.colors.ink[900] }}>{c.repeatPct}%</Text> of everyone who has ever ordered
          from you has ordered again.
        </Text>
      )}
    </Card>
  );
}

function MenuCard({ menu }: { menu: AnalyticsData["menu"] }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const most = menu.top[0]?.quantity ?? 1;
  return (
    <Card title="Best sellers">
      <View style={{ gap: 14 }}>
        {menu.top.map((d, i) => (
          <View key={d.key} style={{ flexDirection: "row", gap: 10 }}>
            <Text style={{ width: 18, fontSize: 14, lineHeight: 20, fontWeight: "600", color: theme.colors.ink[400] }}>{i + 1}</Text>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
                <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, lineHeight: 20, fontWeight: "500", color: theme.colors.ink[900] }}>
                  {d.name}
                </Text>
                <Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: theme.colors.ink[900] }}>{count(d.quantity)} sold</Text>
              </View>
              <Bar pct={(d.quantity / most) * 100} />
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
                <Text style={{ fontSize: 13, color: theme.colors.ink[500] }}>{naira(d.sales)}</Text>
                {d.trend && (
                  <Text style={{ fontSize: 13, fontWeight: "500", color: d.trend === "up" ? theme.colors.success[700] : theme.colors.pepper[700] }}>
                    {d.trend === "up" ? "↗ Selling more" : "↘ Selling less"}
                  </Text>
                )}
              </View>
            </View>
          </View>
        ))}
      </View>
      {menu.notSelling.length > 0 && (
        <View style={{ marginTop: 14, paddingTop: 6, borderTopWidth: 1, borderTopColor: theme.colors.ink[100] }}>
          <Pressable
            onPress={() => setOpen((v) => !v)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 }}
          >
            <Text style={{ fontSize: 14, fontWeight: "600", color: theme.colors.ink[900] }}>
              {plural(menu.notSelling.length, "dish", "dishes")} with no orders
            </Text>
            <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
              <ChevronDown size={17} color={theme.colors.ink[400]} />
            </View>
          </Pressable>
          {open && <Text style={{ fontSize: 14, lineHeight: 21, color: theme.colors.ink[500] }}>{menu.notSelling.join(", ")}</Text>}
        </View>
      )}
    </Card>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function BusyCard({ busy }: { busy: Busy | null }) {
  const theme = useTheme();
  const [at, setAt] = useState<[number, number] | null>(null);
  useEffect(() => setAt(null), [busy]);
  if (!busy) {
    return (
      <Card title="When people order">
        <Text style={{ fontSize: 14, lineHeight: 20, color: theme.colors.ink[500] }}>
          Once this period has 20 orders, you’ll see your busiest days and times here.
        </Text>
      </Card>
    );
  }
  const span = (b: number) => `${hourLabel(busy.blocks[b])} to ${hourLabel(busy.blocks[b] + 2)}`;
  return (
    <Card title="When people order">
      <Text style={{ fontSize: 13, color: theme.colors.ink[500], marginTop: -10, marginBottom: 12 }}>
        {at ? "" : "Busiest: "}
        <Text style={{ fontWeight: "600", color: theme.colors.ink[900] }}>
          {at ? plural(busy.grid[at[0]][at[1]], "order") : busy.peak}
        </Text>
        {at ? `, ${DAYS[at[0]]} ${span(at[1])}` : ""}
      </Text>
      <View style={{ gap: 2 }}>
        {busy.grid.map((row, d) => (
          <View key={DAYS[d]} style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <Text style={{ width: 32, fontSize: 12, color: theme.colors.ink[500] }}>{DAYS[d]}</Text>
            {row.map((n, b) => (
              <Pressable
                key={b}
                onPress={() => setAt([d, b])}
                accessibilityRole="button"
                accessibilityLabel={`${DAYS[d]} ${span(b)}: ${plural(n, "order")}`}
                style={{
                  flex: 1,
                  height: 30,
                  borderRadius: 5,
                  overflow: "hidden",
                  borderWidth: at?.[0] === d && at[1] === b ? 2 : 0,
                  borderColor: theme.colors.ink[900],
                  backgroundColor: n === 0 ? theme.colors.ink[50] : "transparent",
                }}
              >
                {n > 0 && <View style={{ flex: 1, backgroundColor: theme.colors.leaf[600], opacity: 0.18 + (n / busy.max) * 0.82 }} />}
              </Pressable>
            ))}
          </View>
        ))}
        <View style={{ flexDirection: "row", gap: 2, paddingTop: 4 }}>
          <View style={{ width: 32 }} />
          {busy.blocks.map((h, i) => (
            <View key={h} style={{ flex: 1, height: 14 }}>
              {i % 2 === 0 && (
                <Text numberOfLines={1} style={{ position: "absolute", width: 40, fontSize: 11, color: theme.colors.ink[500] }}>
                  {h === 0 ? "12am" : hourLabel(h)}
                </Text>
              )}
            </View>
          ))}
        </View>
      </View>
      <Text style={{ fontSize: 12, color: theme.colors.ink[500], marginTop: 10 }}>The stronger the colour, the more orders.</Text>
    </Card>
  );
}

function LostCard({ lost }: { lost: AnalyticsData["lost"] }) {
  const theme = useTheme();
  return (
    <Card title="Lost sales" note="Orders that were paid for, then cancelled.">
      <Text style={{ fontSize: 24, fontWeight: "700", color: theme.colors.ink[900] }}>{naira(lost.kobo)}</Text>
      <Text style={{ fontSize: 13, color: theme.colors.ink[500] }}>{plural(lost.orders, "order")}</Text>
      <View style={{ gap: 8, marginTop: 12 }}>
        {lost.reasons.slice(0, 4).map((r) => (
          <Row key={r.label} left={r.label} right={count(r.count)} />
        ))}
      </View>
    </Card>
  );
}
