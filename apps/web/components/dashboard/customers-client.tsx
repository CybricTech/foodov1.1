"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Download,
  MessageCircle,
  Phone,
  Search,
  Star,
  Users,
  X,
} from "lucide-react";
import { cn } from "@foodo/ui";
import { formatKobo } from "@foodo/utils";
import type { Database } from "@foodo/database";
import {
  customerTag,
  favouriteDishes,
  inGroup,
  initials,
  sinceLabel,
  whatsappNumber,
  type CustomerGroup,
} from "@/lib/customers/customer-insights";

type CustomerRow = Database["public"]["Tables"]["customers"]["Row"];

type CustomerOrder = {
  id: string;
  order_number: string;
  status: string;
  fulfillment_type: string;
  customer_name: string | null;
  customer_phone: string | null;
  subtotal_kobo: number;
  vat_kobo: number;
  delivery_fee_kobo: number;
  service_fee_kobo: number;
  total_kobo: number;
  created_at: string;
  delivery_address: string | null;
  special_instructions: string | null;
  payment_status: string;
  order_items: Array<{
    id: string;
    item_name: string;
    quantity: number;
    item_price_kobo: number;
    line_total_kobo: number;
    selected_options: Record<string, string> | null;
  }>;
};

type ProfileExtras = {
  notes: string;
  reviews: Array<{ id: string; rating: number; comment: string | null; created_at: string }>;
  loyalty: { stamps: number; required: number; redeemable: boolean; reward: string } | null;
};

const LAGOS = "Africa/Lagos";

const GROUPS: Array<{ key: CustomerGroup; label: string }> = [
  { key: "all", label: "All" },
  { key: "regulars", label: "Regulars" },
  { key: "new", label: "New" },
  { key: "lapsed", label: "Not back in 30 days" },
];

const SORTS = {
  spent: { label: "Top spenders", by: (c: CustomerRow) => c.total_spent_kobo },
  orders: { label: "Most orders", by: (c: CustomerRow) => c.total_orders },
  recent: { label: "Most recent", by: (c: CustomerRow) => (c.last_order_at ? Date.parse(c.last_order_at) : 0) },
} as const;
type SortKey = keyof typeof SORTS;

const STATUS_LABELS: Record<string, string> = {
  pending: "Not paid",
  confirmed: "New",
  preparing: "Preparing",
  ready: "Ready",
  ready_for_pickup: "Ready",
  picked_up: "Picked up",
  in_transit: "On the way",
  delivered: "Delivered",
  completed: "Completed",
  cancelled: "Cancelled",
};

const FULFILLMENT_LABELS: Record<string, string> = {
  delivery: "Delivery",
  pickup: "Pickup",
  dine_in: "Dine in",
};

/** A phone as typed both ways: "+234 805…" also matches a search for "0805". */
function phoneForms(phone: string): string[] {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("234")) return [digits, `0${digits.slice(3)}`];
  if (digits.startsWith("0")) return [digits, `234${digits.slice(1)}`];
  return [digits];
}

function shortDate(iso: string, withYear = false): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    timeZone: LAGOS,
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: LAGOS,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/* ------------------------------------------------------------------ */
/*  List                                                                */
/* ------------------------------------------------------------------ */

interface CustomersClientProps {
  restaurantId: string;
  initialCustomers: CustomerRow[];
  /** Server time, so "2 days ago" reads the same on server and client. */
  now: number;
}

export function CustomersClient({ restaurantId, initialCustomers, now }: CustomersClientProps) {
  const [customers, setCustomers] = useState(initialCustomers);
  const [group, setGroup] = useState<CustomerGroup>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("spent");
  const [openId, setOpenId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const counts = useMemo(() => {
    const c = { all: 0, regulars: 0, new: 0, lapsed: 0 } as Record<CustomerGroup, number>;
    for (const row of customers) for (const g of GROUPS) if (inGroup(row, g.key, now)) c[g.key]++;
    return c;
  }, [customers, now]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return customers
      .filter((c) => inGroup(c, group, now))
      .filter(
        (c) =>
          !q ||
          c.full_name?.toLowerCase().includes(q) ||
          c.email?.toLowerCase().includes(q) ||
          (digits.length >= 3 && phoneForms(c.phone).some((f) => f.includes(digits))),
      )
      .sort((a, b) => SORTS[sort].by(b) - SORTS[sort].by(a));
  }, [customers, group, search, sort, now]);

  const open = customers.find((c) => c.id === openId) ?? null;

  async function handleExport() {
    setExporting(true);
    try {
      const res = await fetch(`/api/merchant/customers/export?restaurantId=${restaurantId}`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = "foodo-customers.csv";
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12">
      <div className="mx-auto max-w-3xl px-4 md:px-8">
        <header className="flex items-end justify-between gap-3 pt-5 pb-4 md:pt-8">
          <div>
            <h1 className="font-display text-[28px] font-extrabold leading-[34px] tracking-[-0.02em] text-ink-900 md:text-[34px] md:leading-10">
              Customers
            </h1>
            <p className="mt-0.5 text-[14px] text-ink-500">
              {customers.length === 0
                ? "Everyone who orders from you will show up here."
                : `${customers.length.toLocaleString()} ${customers.length === 1 ? "person has" : "people have"} ordered from you`}
            </p>
          </div>
          {customers.length > 0 && (
            <button
              onClick={handleExport}
              disabled={exporting}
              aria-label="Export customers as CSV"
              title="Export CSV"
              className="flex size-10 flex-shrink-0 items-center justify-center rounded-full text-ink-700 ring-1 ring-inset ring-ink-200 transition-colors hover:bg-ink-50 disabled:opacity-50 cursor-pointer"
            >
              <Download size={18} />
            </button>
          )}
        </header>

        {customers.length > 0 && (
          <>
            <div role="tablist" aria-label="Customer groups" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
              {GROUPS.map((g) => (
                <button
                  key={g.key}
                  role="tab"
                  aria-selected={group === g.key}
                  onClick={() => setGroup(g.key)}
                  className={cn(
                    "flex h-9 flex-shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[14px] font-semibold transition-colors cursor-pointer",
                    group === g.key
                      ? "bg-ink-900 text-canvas"
                      : "bg-surface text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-ink-50",
                  )}
                >
                  {g.label}
                  <span className={cn("tabular-nums", group === g.key ? "text-canvas/70" : "text-ink-400")}>
                    {counts[g.key]}
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-3 flex gap-2">
              <label className="relative flex-1">
                <span className="sr-only">Search customers</span>
                <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name or phone"
                  className="h-11 w-full rounded-full bg-surface pl-10 pr-4 text-[15px] text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-leaf-500"
                />
              </label>
              <label className="relative">
                <span className="sr-only">Sort customers</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortKey)}
                  className="h-11 appearance-none rounded-full bg-surface pl-4 pr-9 text-[14px] font-semibold text-ink-800 ring-1 ring-inset ring-ink-200 focus:outline-none focus:ring-2 focus:ring-leaf-500 cursor-pointer"
                >
                  {(Object.keys(SORTS) as SortKey[]).map((k) => (
                    <option key={k} value={k}>
                      {SORTS[k].label}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-500" />
              </label>
            </div>
          </>
        )}

        <div className="mt-4">
          {customers.length === 0 ? (
            <Empty title="No customers yet" body="Share your ordering link and your first customers will appear here." />
          ) : shown.length === 0 ? (
            <Empty
              title={search ? "No one matches that search" : "No one in this group yet"}
              body={search ? "Try a different name or number." : "Check back as more orders come in."}
            />
          ) : (
            <ul className="overflow-hidden rounded-3xl border border-ink-200/70 bg-surface divide-y divide-ink-100">
              {shown.map((c) => (
                <li key={c.id}>
                  <CustomerRowButton customer={c} now={now} onOpen={() => setOpenId(c.id)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {open && (
        <CustomerSheet
          customer={open}
          now={now}
          onClose={() => setOpenId(null)}
          onNotesSaved={(notes) =>
            setCustomers((list) => list.map((c) => (c.id === open.id ? { ...c, notes: notes || null } : c)))
          }
        />
      )}
    </div>
  );
}

function Avatar({ name, size = "md" }: { name: string | null; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex flex-shrink-0 items-center justify-center rounded-full bg-leaf-50 font-bold text-leaf-700",
        size === "lg" ? "size-14 text-[19px]" : "size-10 text-[14px]",
      )}
    >
      {initials(name)}
    </span>
  );
}

function Tag({ label }: { label: "Regular" | "New" }) {
  return (
    <span
      className={cn(
        "flex-shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
        label === "Regular" ? "bg-leaf-50 text-leaf-700" : "bg-saffron-100 text-saffron-700",
      )}
    >
      {label}
    </span>
  );
}

function CustomerRowButton({ customer: c, now, onOpen }: { customer: CustomerRow; now: number; onOpen: () => void }) {
  const tag = customerTag(c, now);
  return (
    <button
      onClick={onOpen}
      className="flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-ink-25 cursor-pointer"
    >
      <Avatar name={c.full_name} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-ink-900">{c.full_name ?? c.phone}</span>
        <span className="block truncate text-[13px] text-ink-500">
          {tag && (
            <span className={cn("font-semibold", tag === "Regular" ? "text-leaf-700" : "text-saffron-700")}>
              {tag} ·{" "}
            </span>
          )}
          {c.total_orders} {c.total_orders === 1 ? "order" : "orders"}
          {c.last_order_at && ` · ${sinceLabel(c.last_order_at, now)}`}
        </span>
      </span>
      <span className="font-display text-[15px] font-bold tabular-nums text-ink-900">
        {formatKobo(Math.round(c.total_spent_kobo / 100) * 100)}
      </span>
      <ChevronRight size={18} className="hidden flex-shrink-0 text-ink-300 md:block" />
    </button>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-3xl border border-ink-200/70 bg-surface px-6 py-12 text-center">
      <Users size={26} className="mx-auto text-ink-300" />
      <p className="mt-2 text-[15px] font-semibold text-ink-900">{title}</p>
      <p className="mt-1 text-[14px] text-ink-500">{body}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Profile                                                             */
/* ------------------------------------------------------------------ */

function CustomerSheet({
  customer: c,
  now,
  onClose,
  onNotesSaved,
}: {
  customer: CustomerRow;
  now: number;
  onClose: () => void;
  onNotesSaved: (notes: string) => void;
}) {
  const [orders, setOrders] = useState<CustomerOrder[] | null>(null);
  const [extras, setExtras] = useState<ProfileExtras | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setOrders(null);
    setExtras(null);
    setFailed(false);
    Promise.all([
      fetch(`/api/dashboard/customers/${c.id}/orders`).then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch(`/api/dashboard/customers/${c.id}`).then((r) => (r.ok ? r.json() : Promise.reject())),
    ])
      .then(([o, x]: [{ orders: CustomerOrder[] }, ProfileExtras]) => {
        if (cancelled) return;
        setOrders(o.orders);
        setExtras(x);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [c.id]);

  // Escape closes, like every other sheet in the dashboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const wa = whatsappNumber(c.phone);
  const tag = customerTag(c, now);
  const average = c.total_orders > 0 ? Math.round(c.total_spent_kobo / c.total_orders / 100) * 100 : 0;
  const favourites = orders ? favouriteDishes(orders) : [];
  const firstName = c.full_name?.trim().split(/\s+/)[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-scrim/40 backdrop-blur-sm sm:items-stretch"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={c.full_name ?? c.phone}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[100dvh] w-full flex-col bg-elevated shadow-overlay sm:h-auto sm:w-[480px]"
      >
        <header className="flex items-start gap-3 px-5 pt-5 pb-4">
          <Avatar name={c.full_name} size="lg" />
          <div className="min-w-0 flex-1 pt-0.5">
            <div className="flex items-center gap-2">
              <h2 className="truncate font-display text-xl font-bold text-ink-900">{c.full_name ?? "Customer"}</h2>
              {tag && <Tag label={tag} />}
            </div>
            <p className="text-[14px] text-ink-500">{c.phone}</p>
            {c.email && <p className="truncate text-[13px] text-ink-500">{c.email}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex size-9 flex-shrink-0 items-center justify-center rounded-full bg-ink-50 text-ink-500 hover:bg-ink-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 pb-10">
          {/* A — reach them */}
          <div className="grid grid-cols-2 gap-2">
            <a
              href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}
              className="flex h-11 items-center justify-center gap-2 rounded-full bg-surface text-[15px] font-semibold text-ink-900 ring-1 ring-inset ring-ink-200 transition-colors hover:bg-ink-50"
            >
              <Phone size={17} /> Call
            </a>
            {wa ? (
              <a
                href={`https://wa.me/${wa}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-11 items-center justify-center gap-2 rounded-full bg-brand text-[15px] font-semibold text-on-brand transition-colors hover:bg-brand-hover"
              >
                <MessageCircle size={17} /> WhatsApp
              </a>
            ) : (
              <span />
            )}
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-ink-100 ring-1 ring-ink-100">
            {[
              ["Spent with you", formatKobo(Math.round(c.total_spent_kobo / 100) * 100)],
              ["Orders", c.total_orders.toLocaleString()],
              ["Average order", average > 0 ? formatKobo(average) : "—"],
              ["Customer since", shortDate(c.first_order_at ?? c.created_at, true)],
            ].map(([label, value]) => (
              <div key={label} className="bg-surface px-4 py-3">
                <dt className="text-[12px] text-ink-500">{label}</dt>
                <dd className="mt-0.5 font-display text-[18px] font-bold tabular-nums text-ink-900">{value}</dd>
              </div>
            ))}
          </dl>

          {failed ? (
            <p className="mt-6 rounded-2xl bg-pepper-50 px-4 py-3 text-[14px] text-ink-700">
              We couldn’t load {firstName ? `${firstName}’s` : "their"} orders. Close this and try again.
            </p>
          ) : !orders || !extras ? (
            <div className="mt-6 space-y-3" aria-busy="true" aria-label="Loading">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 animate-pulse rounded-2xl bg-ink-50" />
              ))}
            </div>
          ) : (
            <>
              {/* C — stamp card */}
              {extras.loyalty && <StampCard loyalty={extras.loyalty} />}

              {/* B — usually orders */}
              {favourites.length > 0 && (
                <Section title="Usually orders">
                  <ul className="flex flex-wrap gap-2">
                    {favourites.map((f) => (
                      <li
                        key={f.name}
                        className="rounded-full bg-surface px-3 py-1.5 text-[14px] text-ink-800 ring-1 ring-inset ring-ink-200"
                      >
                        {f.name} <span className="font-semibold tabular-nums text-ink-500">×{f.count}</span>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              {/* E — private notes */}
              <Notes customerId={c.id} initial={extras.notes} onSaved={onNotesSaved} />

              {/* D — reviews */}
              {extras.reviews.length > 0 && (
                <Section title={`${extras.reviews.length === 1 ? "Their review" : "Their reviews"}`}>
                  <ul className="space-y-2">
                    {extras.reviews.map((r) => (
                      <li key={r.id} className="rounded-2xl bg-surface px-4 py-3 ring-1 ring-inset ring-ink-200/70">
                        <div className="flex items-center justify-between gap-3">
                          <span className="flex gap-0.5 text-saffron-500" aria-label={`${r.rating} out of 5 stars`}>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Star key={n} size={15} className={n <= r.rating ? "fill-current" : "text-ink-200"} />
                            ))}
                          </span>
                          <span className="text-[12px] text-ink-500">{shortDate(r.created_at, true)}</span>
                        </div>
                        {r.comment && <p className="mt-1.5 text-[14px] leading-snug text-ink-800">{r.comment}</p>}
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              <Section title="Orders">
                {orders.length === 0 ? (
                  <p className="text-[14px] text-ink-500">No orders found.</p>
                ) : (
                  <ul className="overflow-hidden rounded-2xl bg-surface ring-1 ring-inset ring-ink-200/70 divide-y divide-ink-100">
                    {orders.map((o) => (
                      <OrderItem key={o.id} order={o} customerName={c.full_name} />
                    ))}
                  </ul>
                )}
              </Section>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="mb-2 text-[13px] font-semibold text-ink-500">{title}</h3>
      {children}
    </section>
  );
}

function StampCard({ loyalty }: { loyalty: NonNullable<ProfileExtras["loyalty"]> }) {
  const filled = Math.min(loyalty.stamps, loyalty.required);
  const left = loyalty.required - filled;
  return (
    <section className="mt-6 rounded-2xl bg-saffron-50 px-4 py-3.5 ring-1 ring-inset ring-saffron-100">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-semibold text-ink-900">Stamp card</h3>
        <span className="text-[13px] font-semibold tabular-nums text-ink-700">
          {filled} of {loyalty.required}
        </span>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5" aria-hidden="true">
        {Array.from({ length: loyalty.required }, (_, i) => (
          <span
            key={i}
            className={cn("size-5 rounded-full", i < filled ? "bg-saffron-500" : "bg-surface ring-1 ring-inset ring-saffron-200")}
          />
        ))}
      </div>
      <p className="mt-2.5 text-[13px] text-ink-700">
        {loyalty.redeemable
          ? `Reward ready: ${loyalty.reward}. It applies at their next checkout.`
          : `${left} more ${left === 1 ? "order" : "orders"} for ${loyalty.reward}.`}
      </p>
    </section>
  );
}

function Notes({
  customerId,
  initial,
  onSaved,
}: {
  customerId: string;
  initial: string;
  onSaved: (notes: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const dirty = value.trim() !== saved.trim();

  async function save() {
    if (!dirty) return;
    setState("saving");
    try {
      const res = await fetch(`/api/dashboard/customers/${customerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: value }),
      });
      if (!res.ok) throw new Error();
      const { notes } = (await res.json()) as { notes: string };
      setSaved(notes);
      setValue(notes);
      onSaved(notes);
      setState("saved");
    } catch {
      setState("error");
    }
  }

  return (
    <Section title="Notes">
      <textarea
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          if (state !== "saving") setState("idle");
        }}
        onBlur={save}
        maxLength={1000}
        rows={3}
        placeholder="Allergies, how they like their food, anything your team should know"
        className="w-full resize-none rounded-2xl bg-surface px-4 py-3 text-[15px] leading-snug text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-leaf-500"
      />
      <div className="mt-1 flex items-center justify-between gap-3 text-[12px]">
        <span className="text-ink-500">Only your team sees this.</span>
        {state === "saving" ? (
          <span className="text-ink-500">Saving…</span>
        ) : state === "error" ? (
          <button onClick={save} className="font-semibold text-pepper-600 cursor-pointer">
            Couldn’t save. Try again
          </button>
        ) : dirty ? (
          <button onClick={save} className="font-semibold text-leaf-700 cursor-pointer">
            Save note
          </button>
        ) : (
          state === "saved" && <span className="text-leaf-700">Saved</span>
        )}
      </div>
    </Section>
  );
}

function OrderItem({ order: o, customerName }: { order: CustomerOrder; customerName: string | null }) {
  const [expanded, setExpanded] = useState(false);
  const orderedAs = o.customer_name && customerName && o.customer_name !== customerName ? o.customer_name : null;
  return (
    <li>
      <button
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-ink-25 cursor-pointer"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-semibold text-ink-900">
            #{o.order_number}
            <span className="font-normal text-ink-500"> · {STATUS_LABELS[o.status] ?? o.status.replace(/_/g, " ")}</span>
          </span>
          <span className="block text-[12px] text-ink-500">
            {shortDate(o.created_at)}, {timeOf(o.created_at)} · {FULFILLMENT_LABELS[o.fulfillment_type] ?? o.fulfillment_type}
            {orderedAs && ` · as ${orderedAs}`}
          </span>
        </span>
        <span className="text-[14px] font-semibold tabular-nums text-ink-900">{formatKobo(o.total_kobo)}</span>
        <ChevronDown size={16} className={cn("flex-shrink-0 text-ink-300 transition-transform", expanded && "rotate-180")} />
      </button>
      {expanded && (
        <div className="space-y-3 bg-ink-25 px-4 pb-4 pt-1 text-[13px]">
          <ul className="space-y-1.5">
            {o.order_items.map((item) => (
              <li key={item.id} className="flex justify-between gap-3">
                <span className="min-w-0 text-ink-800">
                  {item.quantity} × {item.item_name}
                  {item.selected_options && Object.keys(item.selected_options).length > 0 && (
                    <span className="block text-[12px] text-ink-500">
                      {Object.entries(item.selected_options)
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(", ")}
                    </span>
                  )}
                </span>
                <span className="tabular-nums text-ink-800">{formatKobo(item.line_total_kobo)}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-1 border-t border-ink-100 pt-2 text-ink-500">
            {o.vat_kobo > 0 && <Row label="VAT" kobo={o.vat_kobo} />}
            {o.service_fee_kobo > 0 && <Row label="Service fee" kobo={o.service_fee_kobo} />}
            {o.delivery_fee_kobo > 0 && <Row label="Delivery" kobo={o.delivery_fee_kobo} />}
            <div className="flex justify-between font-semibold text-ink-900">
              <span>Total</span>
              <span className="tabular-nums">{formatKobo(o.total_kobo)}</span>
            </div>
          </div>
          {o.delivery_address && (
            <p className="text-ink-700">
              <span className="text-ink-500">Delivered to </span>
              {o.delivery_address}
            </p>
          )}
          {o.special_instructions && (
            <p className="text-ink-700">
              <span className="text-ink-500">Note: </span>“{o.special_instructions}”
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function Row({ label, kobo }: { label: string; kobo: number }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <span className="tabular-nums">{formatKobo(kobo)}</span>
    </div>
  );
}
