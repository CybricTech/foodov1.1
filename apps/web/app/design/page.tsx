import {
  BarChart3,
  Bike,
  ClipboardList,
  Home,
  Link2,
  Megaphone,
  Search,
  Settings,
  UtensilsCrossed,
  Users,
  Wallet,
  CheckCircle2,
  Clock,
  type LucideIcon,
} from "lucide-react";
import { Button, Logo, LogoSymbol, StatusPill, cn, type PillStatus } from "@foodo/ui";
import { light } from "@foodo/tokens";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { RiderDetailsPanel } from "@/components/dashboard/rider-details-panel";
import type { RiderDetails } from "@/lib/delivery/rider-details";

const RIDER_PREVIEW: RiderDetails = {
  orderId: "preview",
  hasRider: true,
  rideState: "DRIVING_WITH_CLIENT",
  leg: "to_customer",
  riderName: "Emeka O.",
  riderPhone: "0803 555 0142",
  vehicleCategory: "motorbike",
  etaSeconds: 420,
  etaAsOf: null,
  pickupAddress: "Mama Nkechi's Kitchen, 3 Aminu Kano Cres, Wuse 2",
  dropoffAddress: "14 Ademola Adetokunbo Cres, Wuse 2",
  driverAssignedAt: null,
  pickedUpAt: null,
  trackingUrl: "https://bolt.eu",
  attempt: 1,
};

/**
 * Internal design reference: every token and core component, in whichever
 * theme the toggle picks. Mock data only (examples from the brand book).
 * Check polish here before rolling a component out.
 */

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`;

function SectionTitle({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div className="mb-6">
      <p className="text-xs font-semibold text-leaf-600">{kicker}</p>
      <h2 className="mt-1 font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-ink-900">
        {title}
      </h2>
    </div>
  );
}

// ── Dashboard preview ───────────────────────────────────────────────────────

const NAV: { label: string; icon: LucideIcon; active?: boolean; badge?: number }[] = [
  { label: "Home", icon: Home },
  { label: "Orders", icon: ClipboardList, active: true, badge: 3 },
  { label: "Menu", icon: UtensilsCrossed },
  { label: "Customers", icon: Users },
  { label: "Marketing", icon: Megaphone },
  { label: "Analytics", icon: BarChart3 },
  { label: "Wallet", icon: Wallet },
  { label: "Settings", icon: Settings },
];

function Sidebar() {
  return (
    <aside className="hidden w-56 shrink-0 flex-col border-r border-ink-100 bg-surface lg:flex">
      <div className="flex h-16 items-center border-b border-ink-100 px-5">
        <Logo className="h-6" />
      </div>
      <div className="px-3 pt-4">
        <div className="flex items-center gap-2.5 rounded-xl px-2 py-2">
          <span className="flex size-8 items-center justify-center rounded-[10px] bg-saffron-100 font-display text-sm font-extrabold text-saffron-700">
            MN
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink-900">Mama Nkechi&rsquo;s</p>
            <p className="flex items-center gap-1 text-xs text-ink-500">
              <span className="size-1.5 rounded-full bg-leaf-500" /> Open · Wuse 2
            </p>
          </div>
        </div>
      </div>
      <nav className="flex-1 space-y-0.5 px-3 py-3">
        {NAV.map(({ label, icon: Icon, active, badge }) => (
          <span
            key={label}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
              active ? "bg-leaf-50 text-leaf-700" : "text-ink-500 hover:bg-ink-50 hover:text-ink-900",
            )}
          >
            <Icon size={17} strokeWidth={active ? 2.5 : 2} />
            <span className="flex-1">{label}</span>
            {badge ? (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[11px] font-bold text-on-accent tabular-nums">
                {badge}
              </span>
            ) : null}
          </span>
        ))}
      </nav>
      <div className="border-t border-ink-100 p-3">
        <ThemeToggle compact />
      </div>
    </aside>
  );
}

function StatTile({
  label,
  value,
  delta,
  spark,
}: {
  label: string;
  value: string;
  delta: string;
  spark: number[];
}) {
  const max = Math.max(...spark);
  const pts = spark.map((v, i) => `${(i / (spark.length - 1)) * 100},${28 - (v / max) * 24}`).join(" ");
  return (
    <div className="rounded-2xl border border-ink-100 bg-surface p-4 shadow-card">
      <p className="text-[13px] font-medium text-ink-500">{label}</p>
      <div className="mt-2 flex items-end justify-between gap-3">
        <p className="font-display text-[28px] font-extrabold leading-none tracking-[-0.02em] text-ink-900 tabular-nums">
          {value}
        </p>
        <svg viewBox="0 0 100 30" className="h-7 w-20 overflow-visible text-leaf-500" aria-hidden>
          <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <p className="mt-2 text-xs font-medium text-leaf-600">{delta}</p>
    </div>
  );
}

interface MockOrder {
  id: number;
  name: string;
  time: string;
  where: string;
  status: PillStatus;
  items: { qty: number; name: string; price: number }[];
}

const ORDERS: MockOrder[] = [
  {
    id: 1042,
    name: "Tolu A.",
    time: "12:40pm",
    where: "Delivery to Wuse 2",
    status: "new",
    items: [
      { qty: 2, name: "Jollof rice and chicken", price: 13000 },
      { qty: 1, name: "Zobo, chilled", price: 1200 },
    ],
  },
  {
    id: 1041,
    name: "Chidi O.",
    time: "12:31pm",
    where: "Pickup",
    status: "preparing",
    items: [
      { qty: 1, name: "Peppered snail", price: 4200 },
      { qty: 1, name: "Small chops platter", price: 6500 },
    ],
  },
  {
    id: 1040,
    name: "Amara E.",
    time: "12:18pm",
    where: "Delivery to Maitama",
    status: "out_for_delivery",
    items: [{ qty: 3, name: "Pepper soup, goat", price: 10500 }],
  },
];

function OrderCard({ order }: { order: MockOrder }) {
  const total = order.items.reduce((s, i) => s + i.price, 0);
  const isNew = order.status === "new";
  return (
    <article
      className={cn(
        "rounded-2xl border bg-surface p-4 shadow-card transition-colors",
        isNew ? "border-saffron-300" : "border-ink-100",
      )}
    >
      <header className="flex items-start justify-between gap-3">
        <div>
          <p className="text-base font-semibold text-ink-900">
            #{order.id} · {order.name}
          </p>
          <p className="mt-0.5 text-[13px] text-ink-500">
            {order.time} · {order.where}
          </p>
        </div>
        <StatusPill status={order.status} />
      </header>
      <ul className="mt-3 space-y-1.5 border-t border-dashed border-ink-200 pt-3 text-sm">
        {order.items.map((i) => (
          <li key={i.name} className="flex justify-between gap-3">
            <span className="text-ink-700">
              <span className="text-ink-500 tabular-nums">{i.qty} ×</span> {i.name}
            </span>
            <span className="text-ink-900 tabular-nums">{naira(i.price)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center justify-between border-t border-ink-100 pt-3">
        <span className="flex items-center gap-1.5 text-[13px] text-ink-500">
          <CheckCircle2 size={14} className="text-leaf-500" /> Paid via Paystack
        </span>
        <span className="font-semibold text-ink-900 tabular-nums">{naira(total)}</span>
      </div>
      {isNew ? (
        <div className="mt-4 grid grid-cols-[1fr_auto] gap-2">
          <Button>Accept order</Button>
          <Button variant="secondary">Decline</Button>
        </div>
      ) : order.status === "preparing" ? (
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Button variant="secondary">
            <Clock size={16} /> Ready in 10 min
          </Button>
          <Button variant="secondary">
            <Bike size={16} /> Book delivery
          </Button>
        </div>
      ) : (
        <p className="mt-4 rounded-xl bg-info-50 px-3 py-2.5 text-[13px] text-info-700">
          Emeka is 6 min away · 2.4 km
        </p>
      )}
    </article>
  );
}

function DashboardPreview() {
  return (
    <div className="overflow-hidden rounded-[20px] border border-ink-100 shadow-overlay">
      <div className="flex min-h-[640px] bg-canvas">
        <Sidebar />
        <main className="min-w-0 flex-1 p-5 md:p-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm text-ink-500">Thursday, 3 Dec</p>
              <h1 className="mt-1 font-display text-[40px] font-extrabold leading-[44px] tracking-[-0.02em] text-ink-900">
                Today&rsquo;s orders
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden h-11 items-center gap-2 rounded-xl bg-surface px-3 text-sm text-ink-400 ring-1 ring-inset ring-ink-200 sm:flex">
                <Search size={16} /> Search orders
                <kbd className="ml-6 rounded-md bg-ink-50 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-ink-500 ring-1 ring-inset ring-ink-200">
                  ⌘K
                </kbd>
              </span>
              <Button variant="secondary">
                <Link2 size={16} /> Share link
              </Button>
            </div>
          </div>

          {/* Dashboard alert, voice from the brand book */}
          <div className="mt-6 flex items-center gap-3 rounded-2xl border border-saffron-200 bg-saffron-50 px-4 py-3">
            <span className="relative flex size-2.5 shrink-0">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-saffron-500 opacity-70" />
              <span className="relative inline-flex size-2.5 rounded-full bg-saffron-500" />
            </span>
            <p className="text-sm text-ink-900">
              <span className="font-semibold">New order from Tolu. ₦13,000, paid.</span>{" "}
              <span className="text-ink-600">Accept within 3 minutes to keep your prep time.</span>
            </p>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
            <StatTile label="Orders" value="23" delta="+4 on last Thursday" spark={[3, 5, 4, 7, 6, 9, 8, 11]} />
            <StatTile label="Revenue" value="₦286,500" delta="+12% this week" spark={[4, 6, 5, 8, 7, 7, 10, 12]} />
            <StatTile label="Avg. prep" value="14 min" delta="2 min faster" spark={[9, 8, 8, 7, 7, 6, 6, 5]} />
            <StatTile label="Came back" value="38%" delta="+5 regulars" spark={[2, 3, 3, 4, 5, 5, 6, 7]} />
          </div>

          <div className="mt-8 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-ink-900">Queue</h2>
            <div className="flex gap-1 rounded-xl bg-ink-50 p-1 ring-1 ring-inset ring-ink-100">
              {["All", "New", "Preparing", "Out"].map((t, i) => (
                <span
                  key={t}
                  className={cn(
                    "rounded-[9px] px-3 py-1.5 text-xs font-semibold",
                    i === 0 ? "bg-surface text-ink-900 shadow-card" : "text-ink-500",
                  )}
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-4 grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {ORDERS.map((o) => (
              <OrderCard key={o.id} order={o} />
            ))}
          </div>
        </main>
      </div>
    </div>
  );
}

// ── Tokens ──────────────────────────────────────────────────────────────────

const SURFACES = [
  { name: "canvas", cls: "bg-canvas", use: "Page ground" },
  { name: "surface", cls: "bg-surface", use: "Cards, nav, inputs" },
  { name: "elevated", cls: "bg-elevated", use: "Sheets, menus" },
  { name: "brand", cls: "bg-brand", use: "Primary action" },
  { name: "accent", cls: "bg-accent", use: "The ping, promo" },
  { name: "inverse", cls: "bg-inverse", use: "Toasts, tooltips" },
  { name: "danger", cls: "bg-danger", use: "Destructive" },
];

// Literal class lists so Tailwind's scanner sees every step.
const SCALES: { name: string; steps: string[] }[] = [
  {
    name: "ink",
    steps: ["bg-ink-25", "bg-ink-50", "bg-ink-100", "bg-ink-200", "bg-ink-300", "bg-ink-400", "bg-ink-500", "bg-ink-600", "bg-ink-700", "bg-ink-800", "bg-ink-900", "bg-ink-950"],
  },
  {
    name: "leaf",
    steps: ["bg-leaf-50", "bg-leaf-100", "bg-leaf-200", "bg-leaf-300", "bg-leaf-400", "bg-leaf-500", "bg-leaf-600", "bg-leaf-700", "bg-leaf-800", "bg-leaf-900"],
  },
  {
    name: "saffron",
    steps: ["bg-saffron-50", "bg-saffron-100", "bg-saffron-200", "bg-saffron-300", "bg-saffron-400", "bg-saffron-500", "bg-saffron-600", "bg-saffron-700", "bg-saffron-800", "bg-saffron-900"],
  },
  {
    name: "pepper",
    steps: ["bg-pepper-50", "bg-pepper-100", "bg-pepper-200", "bg-pepper-300", "bg-pepper-400", "bg-pepper-500", "bg-pepper-600", "bg-pepper-700", "bg-pepper-800", "bg-pepper-900"],
  },
  {
    name: "info",
    steps: ["bg-info-50", "bg-info-100", "bg-info-200", "bg-info-300", "bg-info-400", "bg-info-500", "bg-info-600", "bg-info-700", "bg-info-800", "bg-info-900"],
  },
];

function Tokens() {
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {SURFACES.map((s) => (
          <div key={s.name} className="overflow-hidden rounded-2xl border border-ink-100 bg-surface">
            <div className={cn("h-16 border-b border-ink-100", s.cls)} />
            <div className="p-3">
              <p className="text-sm font-semibold text-ink-900">{s.name}</p>
              <p className="text-xs text-ink-500">{s.use}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="space-y-3">
        {SCALES.map((scale) => (
          <div key={scale.name} className="grid grid-cols-[64px_1fr] items-center gap-3">
            <p className="text-sm font-semibold text-ink-700">{scale.name}</p>
            <div className="flex overflow-hidden rounded-xl ring-1 ring-inset ring-ink-100">
              {scale.steps.map((cls) => (
                <div key={cls} className={cn("h-10 flex-1", cls)} title={cls.replace("bg-", "")} />
              ))}
            </div>
          </div>
        ))}
        <p className="pl-[76px] text-xs text-ink-500">
          Steps keep their role in both themes: 50 is a tint, 900 is text. Light values are the brand book&rsquo;s (Leaf
          700 {light.brand}, Cream {light.canvas}, Ink {light.ink[900]}).
        </p>
      </div>
    </div>
  );
}

// ── Type ────────────────────────────────────────────────────────────────────

function Type() {
  const rows = [
    { name: "Display · Gabarito 800 · 56/60", el: <p className="font-display text-[56px] font-extrabold leading-[60px] tracking-[-0.02em]">Keep the 30%.</p> },
    { name: "H1 · Gabarito 800 · 40/44", el: <p className="font-display text-[40px] font-extrabold leading-[44px] tracking-[-0.02em]">Today&rsquo;s orders</p> },
    { name: "H2 · Gabarito 700 · 28/34", el: <p className="font-display text-[28px] font-bold leading-[34px] tracking-[-0.02em]">Customers who came back</p> },
    { name: "H3 · Inter 600 · 20/28", el: <p className="text-xl font-semibold">Order #1042 · Tolu A.</p> },
    { name: "Body · Inter 400 · 16/24", el: <p className="text-base">Paystack confirmed ₦13,000. Start preparing when you&rsquo;re ready; we&rsquo;ll book delivery when it&rsquo;s ready.</p> },
    { name: "Small · Inter 500 · 14/20", el: <p className="text-sm font-medium text-ink-600">Delivered in 28 min · 2.4 km</p> },
    { name: "Caption · Inter 400 · 13/18", el: <p className="text-[13px] leading-[18px] text-ink-500">Prices include VAT. Delivery fee shown at checkout.</p> },
  ];
  return (
    <div className="divide-y divide-ink-100 rounded-2xl border border-ink-100 bg-surface">
      {rows.map((r) => (
        <div key={r.name} className="grid gap-2 p-5 text-ink-900 md:grid-cols-[220px_1fr] md:items-center">
          <p className="text-xs font-medium text-ink-500">{r.name}</p>
          {r.el}
        </div>
      ))}
    </div>
  );
}

// ── Components ──────────────────────────────────────────────────────────────

function Components() {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-2xl border border-ink-100 bg-surface p-5">
        <p className="mb-4 text-sm font-semibold text-ink-900">Buttons</p>
        <div className="flex flex-wrap gap-2">
          <Button>Accept order</Button>
          <Button variant="secondary">View details</Button>
          <Button variant="promo">Start free trial</Button>
          <Button variant="destructive">Cancel order</Button>
          <Button variant="ghost">Skip</Button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm">Small</Button>
          <Button loading>Accepting</Button>
          <Button disabled>Disabled</Button>
        </div>
      </div>

      <div className="rounded-2xl border border-ink-100 bg-surface p-5">
        <p className="mb-4 text-sm font-semibold text-ink-900">Order status</p>
        <div className="flex flex-wrap gap-2">
          <StatusPill status="new" />
          <StatusPill status="preparing" />
          <StatusPill status="out_for_delivery" />
          <StatusPill status="delivered" />
          <StatusPill status="cancelled" />
        </div>
        <p className="mt-4 text-xs text-ink-500">
          Five states, identical on web, the merchant app and the rider app. Only New pings.
        </p>
      </div>

      <div className="rounded-2xl border border-ink-100 bg-surface p-5">
        <p className="mb-4 text-sm font-semibold text-ink-900">Inputs</p>
        <label className="block">
          <span className="text-sm font-medium text-ink-900">Phone number</span>
          <input
            defaultValue="0803 555 0142"
            className="mt-1.5 h-11 w-full rounded-xl bg-surface px-3 text-sm text-ink-900 ring-1 ring-inset ring-ink-200 transition-shadow placeholder:text-ink-400 hover:ring-ink-300 focus:outline-none focus:ring-2 focus:ring-focus"
          />
          <span className="mt-1.5 block text-[13px] text-ink-500">We&rsquo;ll text order updates here.</span>
        </label>
        <label className="mt-4 block">
          <span className="text-sm font-medium text-ink-900">Delivery address</span>
          <input
            defaultValue="Wuse"
            aria-invalid
            className="mt-1.5 h-11 w-full rounded-xl bg-surface px-3 text-sm text-ink-900 ring-2 ring-inset ring-pepper-500 focus:outline-none"
          />
          <span className="mt-1.5 block text-[13px] text-pepper-600">
            Add a street and house number so the rider can find you.
          </span>
        </label>
      </div>

      <div className="space-y-4">
        <div className="rounded-2xl border border-ink-100 bg-surface p-5">
          <p className="mb-4 text-sm font-semibold text-ink-900">Toast and loading</p>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-inverse px-4 py-3 text-sm text-on-inverse shadow-overlay">
            <span>Order #1042 accepted</span>
            <button className="font-semibold text-leaf-300 underline-offset-4 hover:underline">Undo</button>
          </div>
          <div className="mt-4 space-y-2" aria-hidden>
            <div className="h-4 w-2/3 animate-pulse rounded-md bg-ink-100" />
            <div className="h-4 w-1/2 animate-pulse rounded-md bg-ink-100" />
            <div className="h-10 w-full animate-pulse rounded-xl bg-ink-50" />
          </div>
        </div>
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-ink-200 bg-surface px-5 py-8 text-center">
          <span className="flex size-11 items-center justify-center rounded-2xl bg-leaf-50 text-leaf-600">
            <ClipboardList size={20} />
          </span>
          <p className="mt-3 text-sm font-semibold text-ink-900">No orders yet</p>
          <p className="mt-1 text-[13px] text-ink-500">Share your link: mnk.foodo.ng</p>
          <Button variant="secondary" size="sm" className="mt-4">
            <Link2 size={14} /> Copy link
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-ink-100 bg-surface p-5">
        <p className="mb-4 text-sm font-semibold text-ink-900">Rider on the order card (Bolt)</p>
        <RiderDetailsPanel orderId="preview" dispatchState="picked_up" preview={RIDER_PREVIEW} />
        <p className="mt-3 text-xs text-ink-500">
          Live: refreshes every minute while open; the ETA counts down between refreshes.
        </p>
      </div>

      <div className="flex items-center gap-6 rounded-2xl border border-ink-100 bg-surface p-5 lg:col-span-2">
        <Logo className="h-8" />
        <LogoSymbol className="size-10" />
        <LogoSymbol variant="saffron" className="size-10" />
        <div className="ml-auto flex items-center gap-2 rounded-xl bg-ink-50 px-3 py-2 text-xs text-ink-500">
          Ordering by <Logo tone="mono" className="h-3 text-ink-500" />
        </div>
      </div>
    </div>
  );
}

export default function DesignPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink-900">
      <header className="sticky top-0 z-20 border-b border-ink-100 bg-surface/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 md:px-8">
          <Logo className="h-6" />
          <span className="text-sm font-medium text-ink-500">Design system</span>
          <ThemeToggle className="ml-auto w-[300px] max-sm:w-auto" />
        </div>
      </header>
      <div className="mx-auto max-w-7xl space-y-16 px-4 py-10 md:px-8">
        <section>
          <SectionTitle kicker="Preview" title="Merchant dashboard" />
          <DashboardPreview />
        </section>
        <section>
          <SectionTitle kicker="Foundations" title="Colour" />
          <Tokens />
        </section>
        <section>
          <SectionTitle kicker="Foundations" title="Type" />
          <Type />
        </section>
        <section>
          <SectionTitle kicker="Components" title="Core set" />
          <Components />
        </section>
      </div>
    </div>
  );
}
