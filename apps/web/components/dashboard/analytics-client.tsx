"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Download,
  Loader2,
  MessageCircle,
  Pencil,
  Target,
} from "lucide-react";
import { cn } from "@foodo/ui";
import {
  PERIOD_LABELS,
  hourLabel,
  lagosDateKey,
  percentChange,
  type PeriodKey,
  type SalesPoint,
  type SalesTotals,
} from "@foodo/utils";
import { createBrowserClient } from "@/lib/supabase/client";
import { sinceLabel } from "@/lib/customers/customer-insights";
import {
  analyticsCsv,
  goalProgress,
  naira,
  unfinishedMessage,
  type AnalyticsData,
  type Busy,
  type UnfinishedCheckout,
} from "@foodo/utils/src/insights";

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-NG")} ${n === 1 ? one : many}`;

type Goal = { monthlyKobo: number | null; soldKobo: number };

export function AnalyticsClient({
  restaurantId,
  restaurantName,
  storeUrl,
  data,
  unfinished,
  goal,
  now,
}: {
  restaurantId: string;
  restaurantName: string;
  storeUrl: string;
  data: AnalyticsData;
  unfinished: UnfinishedCheckout[];
  goal: Goal | null;
  now: number;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  function choose(key: PeriodKey, dates?: { from: string; to: string }) {
    const q = new URLSearchParams({ period: key, ...dates });
    startTransition(() => router.push(`${pathname}?${q}`, { scroll: false }));
  }

  function download() {
    const url = URL.createObjectURL(new Blob([analyticsCsv(data)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `foodo-sales-${lagosDateKey(data.period.from)}-to-${lagosDateKey(data.period.to - 1)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const empty = data.totals.orders === 0;

  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12">
      <div className="mx-auto max-w-5xl px-4 md:px-8">
        <header className="flex items-center justify-between gap-3 pt-5 pb-4 md:pt-8">
          <h1 className="font-display text-[28px] font-extrabold leading-[34px] tracking-[-0.02em] text-ink-900 md:text-[34px] md:leading-10">
            Analytics
          </h1>
          {!empty && (
            <button
              onClick={download}
              aria-label="Download as a spreadsheet"
              title="Download as a spreadsheet"
              className="flex size-10 flex-shrink-0 items-center justify-center rounded-full text-ink-700 ring-1 ring-inset ring-ink-200 transition-colors hover:bg-ink-50"
            >
              <Download size={18} />
            </button>
          )}
        </header>

        <PeriodPicker data={data} now={now} pending={pending} onChoose={choose} />

        <div
          className={cn("mt-4 space-y-4 transition-opacity duration-200", pending && "pointer-events-none opacity-50")}
          aria-busy={pending}
        >
          <SalesCard data={data} now={now} />

          {goal && <GoalCard restaurantId={restaurantId} goal={goal} now={now} />}

          {data.suggestions.length > 0 && (
            <Card title="Worth doing">
              <ul className="-mx-5 -mb-5 -mt-2 divide-y divide-ink-100">
                {data.suggestions.map((s) => (
                  <li key={s.key}>
                    <Link
                      href={s.href}
                      className="flex min-h-[64px] items-center gap-3 px-5 py-3.5 transition-colors hover:bg-ink-25"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-semibold leading-snug text-ink-900">{s.text}</span>
                        <span className="mt-0.5 block text-[13px] leading-snug text-ink-500">{s.detail}</span>
                      </span>
                      <span className="flex flex-shrink-0 items-center gap-0.5 text-[14px] font-semibold text-leaf-700">
                        {s.action} <ChevronRight size={16} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {unfinished.length > 0 && (
            <Unfinished list={unfinished} restaurantName={restaurantName} storeUrl={storeUrl} now={now} />
          )}

          {!empty && (
            <>
              <div className="grid items-start gap-4 md:grid-cols-2">
                <div className="space-y-4">
                  <CustomersCard c={data.customers} />
                  <BusyCard busy={data.busy} />
                  {data.areas.length > 0 && <AreasCard areas={data.areas} />}
                </div>
                <div className="space-y-4">
                  <MenuCard menu={data.menu} />
                  {data.pairs.length > 0 && (
                    <Card title="Often ordered together">
                      <ul className="space-y-3">
                        {data.pairs.map((p) => (
                          <li key={`${p.a}|${p.b}`} className="flex items-baseline justify-between gap-3">
                            <span className="min-w-0 text-[15px] leading-snug text-ink-900">
                              {p.a} <span className="text-ink-400">+</span> {p.b}
                            </span>
                            <span className="flex-shrink-0 text-[13px] tabular-nums text-ink-500">
                              {plural(p.count, "order")}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  )}
                </div>
              </div>
            </>
          )}

          {data.lost.orders > 0 && <LostCard lost={data.lost} />}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Period                                                              */
/* ------------------------------------------------------------------ */

const QUICK: Array<[PeriodKey, string]> = [
  ["7d", "7 days"],
  ["30d", "30 days"],
  ["90d", "90 days"],
];
const MORE: PeriodKey[] = ["today", "yesterday", "this_month", "last_month"];

function PeriodPicker({
  data,
  now,
  pending,
  onChoose,
}: {
  data: AnalyticsData;
  now: number;
  pending: boolean;
  onChoose: (key: PeriodKey, dates?: { from: string; to: string }) => void;
}) {
  const active = data.period.key;
  const [open, setOpen] = useState(false);
  const today = lagosDateKey(now);
  const [from, setFrom] = useState(lagosDateKey(data.period.from));
  const [to, setTo] = useState(lagosDateKey(data.period.to - 1));
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const chip = (on: boolean) =>
    cn(
      "flex h-9 flex-shrink-0 items-center gap-1 rounded-full px-3 text-[14px] font-semibold transition-colors sm:px-3.5",
      on ? "bg-ink-900 text-canvas" : "bg-surface text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-ink-50",
    );
  const inMore = !QUICK.some(([k]) => k === active);
  const dateInput =
    "h-11 w-full rounded-xl bg-surface px-3 text-[15px] text-ink-900 ring-1 ring-inset ring-ink-200 focus:outline-none focus:ring-2 focus:ring-leaf-500";

  return (
    <div ref={box} className="relative flex flex-wrap items-center gap-1.5 sm:gap-2">
      {QUICK.map(([key, label]) => (
        <button key={key} onClick={() => onChoose(key)} aria-pressed={active === key} className={chip(active === key)}>
          {label}
        </button>
      ))}
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className={chip(inMore)}>
        <span>{inMore ? data.period.label : "More"}</span>
        <ChevronDown size={15} className={cn("flex-shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {pending && <Loader2 size={17} className="animate-spin text-ink-400" aria-label="Updating" />}

      {open && (
        <div className="absolute left-0 right-0 top-full z-30 mt-2 rounded-3xl bg-elevated p-2 shadow-overlay ring-1 ring-ink-200/70 sm:left-auto sm:right-auto sm:w-80">
          {MORE.map((key) => (
            <button
              key={key}
              onClick={() => {
                setOpen(false);
                onChoose(key);
              }}
              aria-pressed={active === key}
              className={cn(
                "flex h-11 w-full items-center rounded-2xl px-3.5 text-left text-[15px] hover:bg-ink-50",
                active === key ? "font-semibold text-leaf-700" : "text-ink-800",
              )}
            >
              {PERIOD_LABELS[key]}
            </button>
          ))}
          <form
            className="mt-1 border-t border-ink-100 px-3 pb-2 pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!from || !to) return;
              setOpen(false);
              onChoose("custom", { from, to });
            }}
          >
            <p className="text-[13px] font-semibold text-ink-500">Pick your dates</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <label className="text-[12px] text-ink-500">
                From
                <input type="date" required max={today} value={from} onChange={(e) => setFrom(e.target.value)} className={dateInput} />
              </label>
              <label className="text-[12px] text-ink-500">
                To
                <input type="date" required max={today} value={to} onChange={(e) => setTo(e.target.value)} className={dateInput} />
              </label>
            </div>
            <button className="mt-3 h-11 w-full rounded-full bg-brand text-[15px] font-semibold text-on-brand hover:bg-brand-hover">
              Show
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Sales                                                               */
/* ------------------------------------------------------------------ */

type Metric = keyof SalesTotals;
const METRICS: Array<[Metric, string]> = [
  ["sales", "Sales"],
  ["orders", "Orders"],
  ["average", "Average order"],
];
const show = (metric: Metric, n: number) => (metric === "orders" ? n.toLocaleString("en-NG") : naira(n));

function Change({ pct, label }: { pct: number; label?: string }) {
  const Icon = pct > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 text-[13px] text-ink-500">
      {pct !== 0 && <Icon size={15} strokeWidth={2.5} className={pct > 0 ? "text-success-600" : "text-pepper-600"} />}
      <span className={cn("font-semibold", pct > 0 ? "text-success-700" : pct < 0 ? "text-pepper-600" : "text-ink-700")}>
        {pct === 0 ? "No change" : `${Math.abs(pct)}% ${pct > 0 ? "up" : "down"}`}
      </span>
      {label && <span>on {label}</span>}
    </span>
  );
}

function SalesCard({ data, now }: { data: AnalyticsData; now: number }) {
  const [metric, setMetric] = useState<Metric>("sales");
  const { totals, previous, period } = data;
  const pct = previous ? percentChange(totals[metric], previous[metric]) : null;
  const orders = data.split.delivery + data.split.pickup;

  return (
    <section className="rounded-3xl border border-ink-200/70 bg-surface p-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <p className="text-[14px] text-ink-500">
            {METRICS.find(([k]) => k === metric)?.[1]}, {period.key === "custom" ? period.label : period.label.toLowerCase()}
          </p>
          <p className="mt-0.5 font-display text-[36px] font-extrabold leading-[42px] tracking-[-0.02em] tabular-nums text-ink-900 md:text-[44px] md:leading-[52px]">
            {show(metric, totals[metric])}
          </p>
          <div className="mt-1 min-h-5">
            {pct !== null ? (
              <Change pct={pct} label={period.compareLabel} />
            ) : (
              totals.orders > 0 && <p className="text-[13px] text-ink-500">{data.compareNote}</p>
            )}
          </div>
        </div>
        <div role="group" aria-label="Show on the chart" className="flex w-full rounded-full bg-ink-50 p-1 sm:w-auto">
          {METRICS.map(([key, label]) => (
            <button
              key={key}
              onClick={() => setMetric(key)}
              aria-pressed={metric === key}
              className={cn(
                "h-8 flex-1 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold transition-colors sm:flex-none",
                metric === key ? "bg-surface text-ink-900 shadow-sm ring-1 ring-ink-200/70" : "text-ink-500 hover:text-ink-900",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {totals.orders === 0 ? (
        <div className="mt-6 rounded-2xl bg-ink-25 px-5 py-10 text-center">
          <p className="text-[15px] font-semibold text-ink-900">No orders in this period</p>
          <p className="mt-1 text-[14px] text-ink-500">Try a longer one, or share your ordering link to get things moving.</p>
        </div>
      ) : (
        <>
          <SalesChart points={data.series} metric={metric} compare={previous ? period.compareLabel : null} now={now} />
          <div className="mt-5 space-y-1.5 border-t border-ink-100 pt-4 text-[15px] leading-snug">
            {data.why && <p className="text-ink-900">{data.why}</p>}
            <p className="text-[14px] text-ink-500">
              {plural(data.split.delivery, "delivery", "deliveries")} and {plural(data.split.pickup, "pickup")}
              {orders >= 5 && `. ${Math.round((data.split.delivery / orders) * 100)}% of orders are delivered.`}
            </p>
          </div>
        </>
      )}
    </section>
  );
}

function SalesChart({
  points: all,
  metric,
  compare,
  now,
}: {
  points: SalesPoint[];
  metric: Metric;
  compare: string | null;
  now: number;
}) {
  const [hover, setHover] = useState<number | null>(null);

  // By the hour, start at 7am unless someone ordered earlier.
  const points = useMemo(() => {
    if (all.length !== 24 || !/^(midnight|\d+[ap]m)$/.test(all[0].tick)) return all;
    const first = all.findIndex((p) => p.totals.orders > 0 || (compare && p.previous.orders > 0));
    return all.slice(Math.min(7, first === -1 ? 7 : first));
  }, [all, compare]);

  const values = points.map((p) => p.totals[metric]);
  const prior = points.map((p) => p.previous[metric]);
  const max = Math.max(...values, ...(compare ? prior : []), 1);
  const n = points.length;
  const every = Math.max(1, Math.ceil(n / (n > 7 ? 6 : 7)));
  const at = hover !== null ? points[hover] : null;

  // The period before, as a line across the middle of each slot.
  const line = prior.map((v, i) => `${i === 0 ? "M" : "L"}${((i + 0.5) / n) * 100},${100 - (v / max) * 100}`).join(" ");

  function track(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    setHover(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n))));
  }

  return (
    <figure className="mt-5">
      <div className="flex min-h-10 items-start justify-between gap-4 text-[13px] text-ink-500">
        {at ? (
          <p aria-live="polite">
            <span className="font-semibold text-ink-900">{at.label}</span>
            <br />
            <span className="font-semibold tabular-nums text-ink-900">
              {metric === "orders" ? plural(at.totals.orders, "order") : show(metric, at.totals[metric])}
            </span>
            {compare && <span className="tabular-nums"> · {show(metric, at.previous[metric])} before</span>}
          </p>
        ) : (
          <p>
            Highest <span className="font-semibold tabular-nums text-ink-900">{show(metric, Math.max(...values))}</span>
            <br />
            {points[values.indexOf(Math.max(...values))].label}
          </p>
        )}
        {compare && (
          <ul className="flex flex-shrink-0 flex-col gap-1 text-[12px] sm:flex-row sm:gap-4">
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px] bg-leaf-500" /> This period
            </li>
            <li className="flex items-center gap-1.5">
              <span className="w-3.5 border-t-2 border-dashed border-ink-400" /> Before
            </li>
          </ul>
        )}
      </div>

      <div
        className="relative mt-2 h-40 touch-pan-y md:h-48"
        onPointerMove={track}
        onPointerDown={track}
        onPointerLeave={() => setHover(null)}
        aria-hidden="true"
      >
        <div className="absolute inset-0 flex flex-col justify-between">
          {[0, 1, 2].map((i) => (
            <span key={i} className={cn("border-t", i === 2 ? "border-ink-200" : "border-ink-100")} />
          ))}
        </div>
        <div className="absolute inset-0 flex items-end">
          {points.map((p, i) => (
            <div key={p.start} className="flex h-full flex-1 items-end justify-center" style={{ padding: "0 1px" }}>
              <div
                className={cn(
                  "w-full max-w-9 rounded-t-[4px] transition-[height,background-color] duration-300",
                  hover === null ? "bg-leaf-500" : hover === i ? "bg-leaf-700" : "bg-leaf-300",
                )}
                style={{ height: values[i] > 0 ? `max(3px, ${(values[i] / max) * 100}%)` : 0 }}
              />
            </div>
          ))}
        </div>
        {compare && (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full overflow-visible">
            <path d={line} fill="none" stroke="rgb(var(--c-ink-400))" strokeWidth="2" strokeDasharray="4 4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
      </div>

      <div className="relative mt-1.5 h-4 text-[11px] text-ink-500" aria-hidden="true">
        {points.map(
          (p, i) =>
            i % every === 0 && (
              <span
                key={p.start}
                className="absolute -translate-x-1/2 whitespace-nowrap"
                style={{ left: `clamp(16px, ${((i + 0.5) / n) * 100}%, calc(100% - 16px))` }}
              >
                {p.tick}
              </span>
            ),
        )}
      </div>

      <table className="sr-only">
        <caption>{METRICS.find(([k]) => k === metric)?.[1]}</caption>
        <tbody>
          {points
            .filter((p) => p.start <= now)
            .map((p) => (
              <tr key={p.start}>
                <th scope="row">{p.label}</th>
                <td>{show(metric, p.totals[metric])}</td>
                {compare && <td>{show(metric, p.previous[metric])} before</td>}
              </tr>
            ))}
        </tbody>
      </table>
    </figure>
  );
}

/* ------------------------------------------------------------------ */
/*  Goal                                                                */
/* ------------------------------------------------------------------ */

function GoalCard({ restaurantId, goal, now }: { restaurantId: string; goal: Goal; now: number }) {
  const [target, setTarget] = useState(goal.monthlyKobo);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const g = target ? goalProgress(target, goal.soldKobo, now) : null;

  function edit() {
    setDraft(target ? (target / 100).toLocaleString("en-NG") : "");
    setError("");
    setEditing(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(draft.replace(/[^\d]/g, ""));
    if (!amount) return setError("Enter how much you want to sell this month.");
    if (amount > 1_000_000_000) return setError("Enter an amount up to ₦1 billion.");
    setSaving(true);
    const { error: failed } = await createBrowserClient()
      .from("restaurant_sales_goals")
      .upsert({ restaurant_id: restaurantId, monthly_kobo: amount * 100, updated_at: new Date().toISOString() });
    setSaving(false);
    if (failed) return setError("We couldn’t save your goal. Check your connection and try again.");
    setTarget(amount * 100);
    setEditing(false);
  }

  if (editing) {
    return (
      <form onSubmit={save} className="rounded-3xl border border-ink-200/70 bg-surface p-5">
        <label htmlFor="goal" className="text-[15px] font-semibold text-ink-900">
          How much do you want to sell each month?
        </label>
        <div className="mt-3 flex gap-2">
          <div className="relative flex-1">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] text-ink-500">₦</span>
            <input
              id="goal"
              autoFocus
              inputMode="numeric"
              value={draft}
              onChange={(e) => {
                const digits = e.target.value.replace(/[^\d]/g, "");
                setDraft(digits ? Number(digits).toLocaleString("en-NG") : "");
              }}
              placeholder="1,000,000"
              aria-invalid={!!error}
              className="h-11 w-full rounded-xl bg-surface pl-8 pr-3 text-[15px] text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-leaf-500"
            />
          </div>
          <button disabled={saving} className="h-11 rounded-full bg-brand px-5 text-[15px] font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-60">
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-[13px] font-medium text-pepper-600">
            {error}
          </p>
        )}
        <button type="button" onClick={() => setEditing(false)} className="mt-2 h-9 text-[14px] font-semibold text-ink-600 hover:text-ink-900">
          Cancel
        </button>
      </form>
    );
  }

  if (!g) {
    return (
      <button
        onClick={edit}
        className="flex min-h-[64px] w-full items-center gap-3 rounded-3xl border border-ink-200/70 bg-surface px-5 py-3.5 text-left transition-colors hover:bg-ink-25"
      >
        <span className="flex size-10 flex-shrink-0 items-center justify-center rounded-2xl bg-leaf-50 text-leaf-700">
          <Target size={19} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-ink-900">Set a monthly goal</span>
          <span className="block text-[13px] text-ink-500">You’ve sold {naira(goal.soldKobo)} so far this month.</span>
        </span>
        <ChevronRight size={18} className="text-ink-300" />
      </button>
    );
  }

  return (
    <section className="rounded-3xl border border-ink-200/70 bg-surface p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-ink-900">This month’s goal</h2>
        <button onClick={edit} className="flex h-9 items-center gap-1.5 text-[14px] font-semibold text-leaf-700">
          <Pencil size={14} /> Change
        </button>
      </div>
      <p className="mt-1 text-[14px] text-ink-500">
        <span className="font-display text-[20px] font-bold tabular-nums text-ink-900">{naira(g.soldKobo)}</span> of {naira(g.goalKobo)}
      </p>
      <div
        role="progressbar"
        aria-label="Progress to this month’s goal"
        aria-valuenow={g.pct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-3 h-2.5 overflow-hidden rounded-full bg-ink-100"
      >
        <div className="h-full rounded-full bg-leaf-500 transition-[width] duration-500" style={{ width: `${g.pct}%` }} />
      </div>
      <p className="mt-2.5 text-[14px] text-ink-700">{g.line}</p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/*  Cards                                                               */
/* ------------------------------------------------------------------ */

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-3xl border border-ink-200/70 bg-surface p-5">
      <h2 className="text-[15px] font-semibold text-ink-900">{title}</h2>
      {note && <p className="mt-0.5 text-[13px] text-ink-500">{note}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Unfinished({
  list,
  restaurantName,
  storeUrl,
  now,
}: {
  list: UnfinishedCheckout[];
  restaurantName: string;
  storeUrl: string;
  now: number;
}) {
  const [all, setAll] = useState(false);
  const total = list.reduce((n, c) => n + c.kobo, 0);
  return (
    <Card
      title="Almost ordered"
      note={`${plural(list.length, "person", "people")} reached payment in the last 7 days but didn’t pay. Worth ${naira(total)}.`}
    >
      <ul className="-mx-5 divide-y divide-ink-100 border-t border-ink-100">
        {(all ? list : list.slice(0, 3)).map((c) => (
          <li key={c.id} className="flex min-h-[64px] items-center gap-3 px-5 py-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold text-ink-900">{c.name ?? c.phone}</span>
              <span className="block truncate text-[13px] text-ink-500">
                <span className="font-semibold tabular-nums text-ink-800">{naira(c.kobo)}</span> · {sinceLabel(c.at, now)}
                {c.basket && ` · ${c.basket}`}
              </span>
            </span>
            {c.whatsapp && (
              <a
                href={`https://wa.me/${c.whatsapp}?text=${encodeURIComponent(unfinishedMessage(c.name, restaurantName, storeUrl))}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Message ${c.name ?? c.phone} on WhatsApp`}
                className="flex h-10 flex-shrink-0 items-center gap-1.5 rounded-full px-3 text-[14px] font-semibold text-ink-900 ring-1 ring-inset ring-ink-200 transition-colors hover:bg-ink-50"
              >
                <MessageCircle size={16} />
                <span className="hidden sm:inline">WhatsApp</span>
              </a>
            )}
          </li>
        ))}
      </ul>
      {list.length > 3 && (
        <button onClick={() => setAll((v) => !v)} className="-mb-2 mt-1 h-10 text-[14px] font-semibold text-leaf-700">
          {all ? "Show fewer" : `Show all ${list.length}`}
        </button>
      )}
    </Card>
  );
}

function CustomersCard({ c }: { c: AnalyticsData["customers"] }) {
  const pct = (n: number) => (c.total ? (n / c.total) * 100 : 0);
  return (
    <Card title="Customers">
      <div className="grid grid-cols-2 gap-4">
        {(
          [
            ["New", c.new, "bg-leaf-300"],
            ["Came back", c.returning, "bg-leaf-700"],
          ] as const
        ).map(([label, n, dot]) => (
          <div key={label}>
            <p className="flex items-center gap-1.5 text-[13px] text-ink-500">
              <span className={cn("size-2.5 rounded-[3px]", dot)} /> {label}
            </p>
            <p className="mt-0.5 font-display text-[24px] font-bold tabular-nums text-ink-900">{n.toLocaleString("en-NG")}</p>
          </div>
        ))}
      </div>
      <div className="mt-3 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        {c.new > 0 && <span className="bg-leaf-300" style={{ width: `${pct(c.new)}%` }} />}
        {c.returning > 0 && <span className="bg-leaf-700" style={{ width: `${pct(c.returning)}%` }} />}
      </div>
      {c.repeatPct !== null && (
        <p className="mt-4 text-[14px] leading-snug text-ink-700">
          <span className="font-semibold text-ink-900">{c.repeatPct}%</span> of everyone who has ever ordered from you has ordered
          again.
        </p>
      )}
    </Card>
  );
}

function MenuCard({ menu }: { menu: AnalyticsData["menu"] }) {
  const [openList, setOpenList] = useState(false);
  const most = menu.top[0]?.quantity ?? 1;
  return (
    <Card title="Best sellers">
      <ol className="space-y-3.5">
        {menu.top.map((d, i) => (
          <li key={d.key} className="flex gap-3">
            <span className="w-4 flex-shrink-0 pt-px text-[14px] font-semibold tabular-nums text-ink-400">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate text-[15px] font-medium text-ink-900">{d.name}</span>
                <span className="flex-shrink-0 text-[14px] font-semibold tabular-nums text-ink-900">
                  {d.quantity.toLocaleString("en-NG")} sold
                </span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-50">
                <div className="h-full rounded-full bg-leaf-500" style={{ width: `${(d.quantity / most) * 100}%` }} />
              </div>
              <div className="mt-1 flex justify-between text-[13px] text-ink-500">
                <span className="tabular-nums">{naira(d.sales)}</span>
                {d.trend && (
                  <span className={cn("flex items-center gap-0.5 font-medium", d.trend === "up" ? "text-success-700" : "text-pepper-600")}>
                    {d.trend === "up" ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                    {d.trend === "up" ? "Selling more" : "Selling less"}
                  </span>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>
      {menu.notSelling.length > 0 && (
        <div className="mt-4 border-t border-ink-100 pt-3">
          <button
            onClick={() => setOpenList((v) => !v)}
            aria-expanded={openList}
            className="flex h-9 w-full items-center justify-between text-left text-[14px] font-semibold text-ink-800"
          >
            {plural(menu.notSelling.length, "dish", "dishes")} with no orders
            <ChevronDown size={17} className={cn("text-ink-400 transition-transform", openList && "rotate-180")} />
          </button>
          {openList && <p className="pb-1 text-[14px] leading-relaxed text-ink-500">{menu.notSelling.join(", ")}</p>}
        </div>
      )}
    </Card>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function BusyCard({ busy }: { busy: Busy | null }) {
  const [at, setAt] = useState<[number, number] | null>(null);
  if (!busy) {
    return (
      <Card title="When people order">
        <p className="text-[14px] leading-snug text-ink-500">
          Once this period has 20 orders, you’ll see your busiest days and times here.
        </p>
      </Card>
    );
  }
  const cols = { gridTemplateColumns: `32px repeat(${busy.blocks.length}, minmax(0, 1fr))` };
  const span = (b: number) => `${hourLabel(busy.blocks[b])} to ${hourLabel(busy.blocks[b] + 2)}`;
  return (
    <Card title="When people order">
      <p className="-mt-3 mb-4 min-h-5 text-[13px] text-ink-500" aria-live="polite">
        {at ? (
          <>
            <span className="font-semibold text-ink-900">{plural(busy.grid[at[0]][at[1]], "order")}</span>, {DAYS[at[0]]} {span(at[1])}
          </>
        ) : (
          <>
            Busiest: <span className="font-semibold text-ink-900">{busy.peak}</span>
          </>
        )}
      </p>
      <div className="space-y-0.5" onPointerLeave={() => setAt(null)}>
        {busy.grid.map((row, d) => (
          <div key={DAYS[d]} className="grid items-center gap-0.5" style={cols}>
            <span className="text-[12px] text-ink-500">{DAYS[d]}</span>
            {row.map((n, b) => (
              <button
                key={b}
                type="button"
                aria-label={`${DAYS[d]} ${span(b)}: ${plural(n, "order")}`}
                onPointerEnter={() => setAt([d, b])}
                onFocus={() => setAt([d, b])}
                onClick={() => setAt([d, b])}
                className="h-7 rounded-[5px] ring-inset hover:ring-2 hover:ring-ink-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink-900"
                style={{
                  backgroundColor:
                    n === 0
                      ? "rgb(var(--c-ink-50))"
                      : `color-mix(in srgb, rgb(var(--c-leaf-600)) ${Math.round(18 + (n / busy.max) * 82)}%, rgb(var(--c-surface)))`,
                }}
              />
            ))}
          </div>
        ))}
        <div className="grid gap-0.5 pt-1 text-[11px] text-ink-500" style={cols} aria-hidden="true">
          <span />
          {busy.blocks.map((h, i) => (
            <span key={h} className="whitespace-nowrap">
              {i % 2 === 0 ? (h === 0 ? "12am" : hourLabel(h)) : ""}
            </span>
          ))}
        </div>
      </div>
      <p className="mt-3 text-[12px] text-ink-500">The stronger the colour, the more orders.</p>
    </Card>
  );
}

function AreasCard({ areas }: { areas: AnalyticsData["areas"] }) {
  return (
    <Card title="Where deliveries go">
      <ul className="space-y-3">
        {areas.map((a) => (
          <li key={a.name}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="truncate text-[15px] text-ink-900">{a.name}</span>
              <span className="flex-shrink-0 text-[13px] tabular-nums text-ink-500">
                {plural(a.orders, "order")} · {naira(a.sales)}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-50">
              <div className="h-full rounded-full bg-leaf-500" style={{ width: `${(a.orders / areas[0].orders) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function LostCard({ lost }: { lost: AnalyticsData["lost"] }) {
  return (
    <Card title="Lost sales" note="Orders that were paid for, then cancelled.">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <p>
          <span className="block font-display text-[24px] font-bold tabular-nums text-ink-900">{naira(lost.kobo)}</span>
          <span className="text-[13px] text-ink-500">{plural(lost.orders, "order")}</span>
        </p>
        <ul className="flex flex-wrap gap-2">
          {lost.reasons.slice(0, 4).map((r) => (
            <li key={r.label} className="max-w-full truncate rounded-full px-3 py-1.5 text-[13px] text-ink-800 ring-1 ring-inset ring-ink-200">
              {r.label} <span className="font-semibold tabular-nums text-ink-500">×{r.count}</span>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
