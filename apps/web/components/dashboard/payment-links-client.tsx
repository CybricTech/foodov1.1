"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, Copy, Link2, Minus, Plus, Search, Send, X } from "lucide-react";
import { cn } from "@foodo/ui";
import {
  formatKobo,
  optionsLabel,
  pricePaymentLinkItems,
  type MerchantPaymentLinksData,
  type MerchantPaymentLinkSummary,
  type PaymentLinkLine,
  type PaymentLinkMenuItem,
} from "@foodo/utils";
import { canSell, groupLinks, orderTotal, reviveOrder, shareText, timeLeft, toInput, withLine, type LinkGroup } from "@/lib/payment-link-order";
import { Ask, ErrorNote, inputCls, primaryBtn, quietBtn, TextField } from "./settings/ui";

const TABS: { key: LinkGroup; label: string; empty: string }[] = [
  { key: "waiting", label: "Waiting", empty: "No one owes you a payment right now." },
  { key: "paid", label: "Paid", empty: "Paid links show here, and the order goes straight to your kitchen." },
  { key: "ended", label: "Ended", empty: "Links that ran out or were cancelled show here." },
];
const OFFLINE = "We couldn’t reach Foodo. Check your connection and try again.";
const say = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Something the server said in words meant for the owner, or a plain fallback. */
async function call<T>(url: string, init: RequestInit | undefined, fallback: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error(OFFLINE);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw new Error([409, 422, 429].includes(res.status) && body?.error ? body.error : fallback);
  return body as T;
}

export function PaymentLinksClient({ frontline = false, startCreating = false }: { frontline?: boolean; startCreating?: boolean }) {
  const base = frontline ? "/dashboard/frontline" : "/dashboard";
  const [data, setData] = useState<MerchantPaymentLinksData | null>(null);
  const [loadError, setLoadError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [creating, setCreating] = useState(startCreating);
  const [tab, setTab] = useState<LinkGroup>("waiting");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const [readyId, setReadyId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<MerchantPaymentLinkSummary | null>(null);

  // The order being put together. It survives going back to the list.
  const [lines, setLines] = useState<PaymentLinkLine[]>([]);
  const [customer, setCustomer] = useState("");
  const [buildError, setBuildError] = useState("");
  // One key per order: trying again after a dropped connection can't make two links.
  const requestKey = useRef<string | null>(null);
  const resendKeys = useRef(new Map<string, string>());

  const refresh = useCallback(async () => {
    try {
      setData(await call<MerchantPaymentLinksData>("/api/dashboard/payment-links", { cache: "no-store" }, "We couldn’t load your links. Try again."));
      setLoadError("");
    } catch (e) {
      setLoadError(say(e, OFFLINE));
    }
    setNow(Date.now());
  }, []);
  useEffect(() => {
    void refresh();
    const onShow = () => !document.hidden && void refresh();
    const timer = setInterval(onShow, 20_000);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [refresh]);

  const groups = useMemo(() => groupLinks(data?.links ?? []), [data]);
  const ready = data?.links.find((l) => l.id === readyId) ?? null;

  function changeOrder(next: PaymentLinkLine[]) {
    setLines(next);
    setBuildError("");
    requestKey.current = null;
  }

  const post = (key: string, customerName: string, items: PaymentLinkLine[]) =>
    call<{ id: string }>(
      "/api/dashboard/payment-links",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestKey: key, customerName, items: items.map(toInput) }),
      },
      "We couldn’t create the link. Try again.",
    );

  async function showReady(id: string) {
    await refresh();
    setTab("waiting");
    setReadyId(id);
  }

  async function create() {
    if (busy) return;
    setBusy("create");
    setBuildError("");
    requestKey.current ??= crypto.randomUUID();
    try {
      const { id } = await post(requestKey.current, customer.trim(), lines);
      requestKey.current = null;
      setLines([]);
      setCustomer("");
      setCreating(false);
      await showReady(id);
    } catch (e) {
      setBuildError(say(e, OFFLINE));
    }
    setBusy(null);
  }

  async function sendAgain(link: MerchantPaymentLinkSummary) {
    if (busy || !data) return;
    setError("");
    const { lines: order, missing } = reviveOrder(link.items, data.menu);
    if (missing.length > 0) {
      // The menu has moved on: let them fix the order rather than send half of it.
      changeOrder(order);
      setCustomer(link.customerName);
      setBuildError(`${missing.join(" and ")} can’t be sold right now. Check the order, then create the link.`);
      setCreating(true);
      window.scrollTo(0, 0);
      return;
    }
    setBusy(link.id);
    const key = resendKeys.current.get(link.id) ?? crypto.randomUUID();
    resendKeys.current.set(link.id, key);
    try {
      const { id } = await post(key, link.customerName, order);
      resendKeys.current.delete(link.id);
      await showReady(id);
    } catch (e) {
      setError(say(e, OFFLINE));
    }
    setBusy(null);
  }

  async function cancel(link: MerchantPaymentLinkSummary) {
    setBusy(link.id);
    setError("");
    try {
      await call(`/api/dashboard/payment-links/${link.id}`, { method: "DELETE" }, "We couldn’t cancel that link. Try again.");
    } catch (e) {
      setError(say(e, OFFLINE));
    }
    await refresh();
    setCancelling(null);
    setBusy(null);
  }

  async function copy(link: MerchantPaymentLinkSummary) {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(link.id);
      setTimeout(() => setCopied((id) => (id === link.id ? "" : id)), 2000);
    } catch {
      setError(`We couldn’t copy it. Here it is: ${link.url}`);
      setReadyId(null);
    }
  }

  const whatsapp = (link: MerchantPaymentLinkSummary) =>
    `https://wa.me/?text=${encodeURIComponent(shareText(data!.restaurant.name, link.customerName, link.url))}`;

  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12">
      <div className="mx-auto max-w-5xl px-4 md:px-8">
        <header className="flex items-center justify-between gap-3 pb-4 pt-5 md:pt-8">
          <div className="flex min-w-0 items-center gap-1">
            {creating ? (
              <button type="button" onClick={() => setCreating(false)} aria-label="Back to payment links" className={backCls}>
                <ChevronLeft size={24} />
              </button>
            ) : (
              <Link href={`${base}/orders`} aria-label="Back to Orders" className={backCls}>
                <ChevronLeft size={24} />
              </Link>
            )}
            <h1 className="truncate font-display text-[28px] font-extrabold leading-[34px] tracking-[-0.02em] text-ink-900 md:text-[34px] md:leading-10">
              {creating ? "New link" : "Payment links"}
            </h1>
          </div>
          {!creating && (
            <button type="button" onClick={() => { setCreating(true); setError(""); }} className={cn(primaryBtn, "flex-shrink-0")}>
              <Plus size={18} /> New link
            </button>
          )}
        </header>

        {error && <div className="mb-4 break-words rounded-2xl bg-pepper-50 px-4 py-3"><ErrorNote>{error}</ErrorNote></div>}

        {!data ? (
          loadError ? (
            <div className="rounded-3xl border border-ink-200/70 bg-surface p-5">
              <p className="text-[15px] leading-6 text-ink-700">{loadError}</p>
              <button type="button" onClick={() => void refresh()} className={cn(quietBtn, "mt-4")}>Try again</button>
            </div>
          ) : (
            <div aria-label="Loading" className="animate-pulse space-y-3">
              {[0, 1, 2].map((i) => <div key={i} className="h-32 rounded-3xl border border-ink-200/70 bg-surface" />)}
            </div>
          )
        ) : creating ? (
          <Builder
            menu={data.menu}
            lines={lines}
            onLines={changeOrder}
            customer={customer}
            onCustomer={(v) => { setCustomer(v); requestKey.current = null; }}
            error={buildError}
            busy={busy === "create"}
            onCreate={create}
          />
        ) : data.links.length === 0 ? (
          <div className="rounded-3xl border border-ink-200/70 bg-surface px-6 py-14 text-center">
            <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-leaf-50 text-leaf-700"><Link2 size={26} /></span>
            <h2 className="mt-4 font-display text-[22px] font-bold text-ink-900">Take an order from any chat</h2>
            <p className="mx-auto mt-2 max-w-sm text-[15px] leading-6 text-ink-500">
              Pick what the customer asked for and send them a link. When they pay, the order lands in your kitchen.
            </p>
            <button type="button" onClick={() => setCreating(true)} className={cn(primaryBtn, "mt-5")}>Make your first link</button>
          </div>
        ) : (
          <>
            <div role="tablist" aria-label="Payment links" className="mb-4 inline-flex w-full rounded-full bg-ink-100 p-1 sm:w-auto">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    "h-10 flex-1 rounded-full px-5 text-[15px] font-semibold transition-colors sm:flex-none cursor-pointer",
                    tab === t.key ? "bg-surface text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900",
                  )}
                >
                  {t.label}
                  {groups[t.key].length > 0 && <span className="ml-1.5 font-medium tabular-nums text-ink-500">{groups[t.key].length}</span>}
                </button>
              ))}
            </div>
            {groups[tab].length === 0 ? (
              <p className="rounded-3xl border border-ink-200/70 bg-surface px-5 py-10 text-center text-[15px] text-ink-500">
                {TABS.find((t) => t.key === tab)!.empty}
              </p>
            ) : (
              <ul className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
                {groups[tab].map((link) => (
                  <li key={link.id} className="rounded-3xl border border-ink-200/70 bg-surface p-5">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="min-w-0 truncate text-[17px] font-semibold text-ink-900">{link.customerName || "No name"}</h2>
                      <p className="flex-shrink-0 font-display text-[18px] font-bold tabular-nums text-ink-900">{formatKobo(link.subtotalKobo)}</p>
                    </div>
                    <Dishes items={link.items} />
                    <p className={cn("mt-3 text-[14px] leading-5", link.status === "payment_failed" ? "font-medium text-pepper-600" : "text-ink-500")}>
                      {statusLine(link, now)}
                    </p>
                    {(link.status === "awaiting_payment" || link.status === "payment_failed") && (
                      <div className="mt-4 flex flex-wrap items-center gap-2">
                        <a target="_blank" rel="noopener noreferrer" href={whatsapp(link)} className={cn(primaryBtn, "!px-4 sm:!px-5")}><Send size={16} /> WhatsApp</a>
                        <button type="button" onClick={() => copy(link)} className={cn(quietBtn, "!px-4 sm:!px-5")}>
                          {copied === link.id ? <><Check size={16} /> Copied</> : <><Copy size={16} /> Copy</>}
                        </button>
                        <button type="button" disabled={!!busy} onClick={() => setCancelling(link)} className="ml-auto h-11 rounded-full px-2 text-[15px] sm:px-3 font-semibold text-pepper-600 hover:bg-pepper-50 disabled:opacity-60 cursor-pointer">
                          Cancel
                        </button>
                      </div>
                    )}
                    {link.status === "paid" && (
                      <Link href={`${base}/orders`} className="mt-3 inline-flex text-[15px] font-semibold text-leaf-700 hover:underline underline-offset-4">Go to Orders</Link>
                    )}
                    {link.status === "expired" && (
                      <button type="button" disabled={!!busy} onClick={() => void sendAgain(link)} className={cn(quietBtn, "mt-4")}>
                        {busy === link.id ? "Making a new link…" : "Send again"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>

      {ready && data && (
        <Ask
          title="Your link is ready"
          onClose={() => setReadyId(null)}
          actions={
            <>
              <a target="_blank" rel="noopener noreferrer" href={whatsapp(ready)} className={cn(primaryBtn, "h-12")}><Send size={17} /> Share on WhatsApp</a>
              <button type="button" onClick={() => copy(ready)} className={cn(quietBtn, "h-12")}>
                {copied === ready.id ? <><Check size={17} /> Copied</> : <><Copy size={17} /> Copy link</>}
              </button>
              <button type="button" onClick={() => setReadyId(null)} className="h-11 rounded-full text-[15px] font-semibold text-ink-600 hover:bg-ink-50 cursor-pointer">Done</button>
            </>
          }
        >
          {formatKobo(ready.subtotalKobo)}{ready.customerName && ` for ${ready.customerName}`}, before delivery. It works for 24 hours.
        </Ask>
      )}

      {cancelling && (
        <Ask
          title="Cancel this link?"
          onClose={() => !busy && setCancelling(null)}
          actions={
            <>
              <button type="button" disabled={!!busy} onClick={() => void cancel(cancelling)} className="h-12 rounded-full bg-danger text-[15px] font-semibold text-on-danger hover:bg-danger-hover disabled:opacity-60 cursor-pointer">
                {busy ? "Cancelling…" : "Cancel link"}
              </button>
              <button type="button" disabled={!!busy} onClick={() => setCancelling(null)} className={quietBtn}>Keep it</button>
            </>
          }
        >
          {cancelling.customerName || "Your customer"} won’t be able to pay with it any more.
        </Ask>
      )}
    </div>
  );
}

const backCls = "-ml-2 flex size-10 flex-shrink-0 items-center justify-center rounded-full text-ink-700 hover:bg-ink-100 cursor-pointer";

function statusLine(link: MerchantPaymentLinkSummary, now: number): string {
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" }).replace(",", "");
  switch (link.status) {
    case "awaiting_payment": return `Not paid yet. ${timeLeft(link.expiresAt, now)}.`;
    case "payment_started": return "They’re paying now.";
    case "payment_failed": return `Their payment didn’t go through. They can try again with the same link. ${timeLeft(link.expiresAt, now)}.`;
    case "paid": return `Paid. Link made ${day(link.createdAt)}.`;
    case "cancelled": return `You cancelled it. Made ${day(link.createdAt)}.`;
    case "expired": return `Ran out before they paid. Made ${day(link.createdAt)}.`;
  }
}

function Dishes({ items }: { items: PaymentLinkLine[] }) {
  return (
    <ul className="mt-2 space-y-1">
      {items.map((item, i) => (
        <li key={i} className="text-[14px] leading-5 text-ink-700">
          <span className="tabular-nums">{item.quantity}</span> × {item.name}
          {optionsLabel(item.selectedOptions) && <span className="text-ink-500">, {optionsLabel(item.selectedOptions)}</span>}
          {item.specialRequest && <span className="block text-[13px] text-ink-500">“{item.specialRequest}”</span>}
        </li>
      ))}
    </ul>
  );
}

function Stepper({ value, onChange, min = 0, max, label }: { value: number; onChange: (n: number) => void; min?: number; max: number; label: string }) {
  const btn = "flex size-9 items-center justify-center rounded-full bg-surface text-ink-900 ring-1 ring-inset ring-ink-200 hover:bg-ink-50 disabled:opacity-40 cursor-pointer disabled:cursor-default";
  return (
    <div role="group" aria-label={label} className="flex flex-shrink-0 items-center gap-1">
      <button type="button" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`Fewer: ${label}`} className={btn}><Minus size={15} /></button>
      <span aria-live="polite" className="w-7 text-center text-[15px] font-semibold tabular-nums text-ink-900">{value}</span>
      <button type="button" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`More: ${label}`} className={btn}><Plus size={15} /></button>
    </div>
  );
}

function Builder({ menu, lines, onLines, customer, onCustomer, error, busy, onCreate }: {
  menu: PaymentLinkMenuItem[];
  lines: PaymentLinkLine[];
  onLines: (lines: PaymentLinkLine[]) => void;
  customer: string;
  onCustomer: (v: string) => void;
  error: string;
  busy: boolean;
  onCreate: () => void;
}) {
  const [search, setSearch] = useState("");
  const [problem, setProblem] = useState("");
  // On a phone the order is its own step; on a computer both are side by side.
  const [reviewing, setReviewing] = useState(lines.length > 0);
  const [editing, setEditing] = useState<{ item: PaymentLinkMenuItem; index?: number } | null>(null);
  const count = lines.reduce((n, l) => n + l.quantity, 0);
  const total = orderTotal(lines);
  const q = search.trim().toLowerCase();
  const found = menu.filter((i) => i.name.toLowerCase().includes(q)).sort((a, b) => Number(canSell(b)) - Number(canSell(a)));

  /** Null when it worked; otherwise why not. */
  function put(line: PaymentLinkLine, index?: number): string | null {
    try {
      onLines(withLine(lines, line, menu, index));
      setProblem("");
      return null;
    } catch (e) {
      return say(e, "Check this dish and try again.");
    }
  }

  function tap(item: PaymentLinkMenuItem) {
    if (item.options?.length) return setEditing({ item });
    setProblem(put({ menuItemId: item.id, name: item.name, priceKobo: item.price_kobo, quantity: 1, selectedOptions: [] }) ?? "");
  }

  function setQuantity(index: number, quantity: number) {
    if (quantity === 0) return onLines(lines.filter((_, i) => i !== index));
    setProblem(put({ ...lines[index], quantity }, index) ?? "");
  }

  const note = error || problem;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-4">
      <section className={cn("rounded-3xl border border-ink-200/70 bg-surface p-5 lg:block", reviewing && "hidden")}>
        <h2 className="text-[17px] font-semibold text-ink-900">What did they ask for?</h2>
        <div className="relative mt-4">
          <Search size={18} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500" />
          <input type="search" aria-label="Search your menu" placeholder="Search your menu" value={search} onChange={(e) => setSearch(e.target.value)} className={cn(inputCls, "pl-10")} />
        </div>
        {menu.length === 0 ? (
          <p className="py-8 text-center text-[15px] text-ink-500">Add a dish to your menu first, then make a link.</p>
        ) : found.length === 0 ? (
          <p className="py-8 text-center text-[15px] text-ink-500">Nothing on your menu matches “{search.trim()}”.</p>
        ) : (
          <ul className="-mx-2 mt-3">
            {found.map((item) => {
              const inOrder = lines.filter((l) => l.menuItemId === item.id).reduce((n, l) => n + l.quantity, 0);
              const sellable = canSell(item);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={busy || !sellable}
                    onClick={() => tap(item)}
                    aria-label={`Add ${item.name}`}
                    className="flex min-h-[60px] w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-ink-25 disabled:opacity-50 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-medium leading-5 text-ink-900">{item.name}</span>
                      <span className="mt-0.5 block text-[14px] tabular-nums text-ink-500">{sellable ? formatKobo(item.price_kobo) : "Sold out"}</span>
                    </span>
                    {inOrder > 0 && <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-leaf-50 px-2 text-[14px] font-semibold tabular-nums text-leaf-800">{inOrder}</span>}
                    {sellable && <span aria-hidden className="flex size-9 flex-shrink-0 items-center justify-center rounded-full bg-ink-50 text-ink-900"><Plus size={18} /></span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {note && <div className="mt-3 lg:hidden"><ErrorNote>{note}</ErrorNote></div>}
      </section>

      <section className={cn("rounded-3xl border border-ink-200/70 bg-surface p-5 lg:sticky lg:top-6 lg:block", !reviewing && "hidden")}>
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold text-ink-900">Their order</h2>
          <button type="button" onClick={() => setReviewing(false)} className="text-[15px] font-semibold text-leaf-700 hover:underline underline-offset-4 lg:hidden cursor-pointer">Add more</button>
        </div>
        {lines.length === 0 ? (
          <p className="py-8 text-center text-[15px] text-ink-500">Tap a dish to add it.</p>
        ) : (
          <ul className="mt-2 divide-y divide-ink-100">
            {lines.map((line, i) => {
              const item = menu.find((m) => m.id === line.menuItemId);
              return (
                <li key={i} className="flex items-start justify-between gap-3 py-3.5">
                  <button type="button" disabled={busy || !item} onClick={() => setEditing({ item: item!, index: i })} aria-label={`Change ${line.name}`} className="min-w-0 flex-1 text-left cursor-pointer">
                    <span className="block text-[15px] font-medium leading-5 text-ink-900">{line.name}</span>
                    {optionsLabel(line.selectedOptions) && <span className="mt-0.5 block text-[13px] leading-[18px] text-ink-500">{optionsLabel(line.selectedOptions)}</span>}
                    {line.specialRequest && <span className="mt-0.5 block text-[13px] leading-[18px] text-ink-500">“{line.specialRequest}”</span>}
                    <span className="mt-1 flex gap-2 text-[14px] tabular-nums text-ink-700">
                      {formatKobo(line.priceKobo * line.quantity)}
                      <span className="font-semibold text-leaf-700">{line.specialRequest || line.selectedOptions.length ? "Change" : "Add a note"}</span>
                    </span>
                  </button>
                  <Stepper label={line.name} value={line.quantity} max={99} onChange={(n) => !busy && setQuantity(i, n)} />
                </li>
              );
            })}
          </ul>
        )}
        <TextField label="Customer’s name" hint="So you can tell your links apart." value={customer} onChange={onCustomer} maxLength={100} disabled={busy} autoComplete="off" className="border-t border-ink-100 pt-4" />
        <div className="mt-4 flex items-baseline justify-between">
          <span className="text-[15px] font-medium text-ink-700">Total</span>
          <span className="font-display text-[22px] font-bold tabular-nums text-ink-900">{formatKobo(total)}</span>
        </div>
        <p className="mt-1 text-[13px] leading-5 text-ink-500">Before delivery. They choose delivery or pickup when they pay.</p>
        {note && <div className="mt-3"><ErrorNote>{note}</ErrorNote></div>}
        <button type="button" disabled={busy || lines.length === 0} onClick={onCreate} className={cn(primaryBtn, "mt-4 h-12 w-full")}>
          {busy ? "Creating…" : "Create link"}
        </button>
      </section>

      {!reviewing && lines.length > 0 && (
        <button
          type="button"
          onClick={() => { setReviewing(true); window.scrollTo(0, 0); }}
          className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 mt-3 flex h-14 w-full items-center justify-between rounded-full bg-brand px-6 text-[16px] font-semibold text-on-brand shadow-overlay md:bottom-4 lg:hidden cursor-pointer"
        >
          <span>See order ({count})</span>
          <span className="tabular-nums">{formatKobo(total)}</span>
        </button>
      )}

      {editing && (
        <DishSheet
          key={`${editing.item.id}|${editing.index ?? "new"}`}
          item={editing.item}
          line={editing.index !== undefined ? lines[editing.index] : undefined}
          onClose={() => setEditing(null)}
          onDone={(line) => {
            const why = put(line, editing.index);
            if (!why) setEditing(null);
            return why;
          }}
        />
      )}
    </div>
  );
}

function DishSheet({ item, line, onClose, onDone }: {
  item: PaymentLinkMenuItem;
  line?: PaymentLinkLine;
  onClose: () => void;
  onDone: (line: PaymentLinkLine) => string | null;
}) {
  const [quantity, setQuantity] = useState(line?.quantity ?? 1);
  const [request, setRequest] = useState(line?.specialRequest ?? "");
  const [picks, setPicks] = useState<Record<string, number>>(() =>
    Object.fromEntries((line?.selectedOptions ?? []).flatMap((o) => o.choices.map((c) => [`${o.optionId}|${c.choiceId}`, c.quantity]))),
  );
  const [error, setError] = useState("");
  useEffect(() => setError(""), [picks, quantity]);
  const titleId = useId();
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);

  const options = item.options ?? [];
  const picked = (optionId: string) =>
    options.find((o) => o.id === optionId)!.choices.reduce((n, c) => n + (picks[`${optionId}|${c.id}`] ?? 0), 0);
  // Shown before it's valid too, so the price moves as they choose.
  const each = item.price_kobo + options.flatMap((o) => o.choices.map((c) => (picks[`${o.id}|${c.id}`] ?? 0) * (c.price_modifier_kobo ?? 0))).reduce((a, b) => a + b, 0);

  function done() {
    const short = options.find((o) => picked(o.id) < o.min_selections);
    if (short) return setError(`Choose ${short.min_selections === 1 ? "one" : `at least ${short.min_selections}`} for ${short.name}.`);
    try {
      const [priced] = pricePaymentLinkItems(
        [{
          menuItemId: item.id,
          quantity,
          specialRequest: request,
          selectedOptions: options
            .map((o) => ({
              optionId: o.id,
              choices: o.choices.filter((c) => picks[`${o.id}|${c.id}`] > 0).map((c) => ({ choiceId: c.id, quantity: picks[`${o.id}|${c.id}`] })),
            }))
            .filter((o) => o.choices.length > 0),
        }],
        [item],
      );
      setError(onDone(priced) ?? "");
    } catch (e) {
      setError(say(e, "Check your choices and try again."));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/40 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <section
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-3xl bg-elevated shadow-overlay outline-none sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3 p-5 pb-3">
          <div>
            <h2 id={titleId} className="font-display text-[20px] font-bold leading-6 text-ink-900">{item.name}</h2>
            <p className="mt-0.5 text-[14px] tabular-nums text-ink-500">{formatKobo(item.price_kobo)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="flex size-9 flex-shrink-0 items-center justify-center rounded-full bg-ink-50 text-ink-500 hover:bg-ink-100 cursor-pointer"><X size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 pb-5">
          {options.map((o) => {
            const max = o.max_selections && o.max_selections > 0 ? o.max_selections : null;
            const full = max !== null && picked(o.id) >= max;
            return (
              <fieldset key={o.id}>
                <legend className="text-[15px] font-semibold text-ink-900">
                  {o.name}
                  <span className="ml-2 text-[13px] font-normal text-ink-500">
                    {[o.min_selections ? `Choose ${max === o.min_selections ? "" : "at least "}${o.min_selections}` : "Optional", max && max !== o.min_selections && `up to ${max}`].filter(Boolean).join(", ")}
                  </span>
                </legend>
                <div className="mt-2 space-y-2">
                  {o.choices.map((c) => {
                    const key = `${o.id}|${c.id}`;
                    const n = picks[key] ?? 0;
                    const words = (
                      <span className="min-w-0 flex-1 text-[15px] text-ink-900">
                        {c.name}
                        {!c.is_available ? <span className="text-ink-500"> Sold out</span> : !!c.price_modifier_kobo && <span className="tabular-nums text-ink-500"> +{formatKobo(c.price_modifier_kobo)}</span>}
                      </span>
                    );
                    return max === 1 ? (
                      <label key={c.id} className={cn("flex min-h-12 items-center gap-3 rounded-2xl px-4 ring-1 ring-inset", n ? "bg-leaf-50 ring-leaf-500" : "ring-ink-200", c.is_available ? "cursor-pointer" : "opacity-50")}>
                        {words}
                        <input
                          // A checkbox when it's optional, so a choice can be taken back.
                          type={o.min_selections ? "radio" : "checkbox"}
                          name={o.id}
                          checked={n > 0}
                          disabled={!c.is_available}
                          onChange={() => setPicks((p) => ({ ...p, ...Object.fromEntries(o.choices.map((x) => [`${o.id}|${x.id}`, x.id === c.id && !(n && !o.min_selections) ? 1 : 0])) }))}
                          className="size-5 accent-leaf-600"
                        />
                      </label>
                    ) : (
                      <div key={c.id} className={cn("flex min-h-12 items-center gap-3 rounded-2xl py-1.5 pl-4 pr-2 ring-1 ring-inset", n ? "bg-leaf-50 ring-leaf-500" : "ring-ink-200", !c.is_available && "opacity-50")}>
                        {words}
                        <Stepper label={c.name} value={n} max={!c.is_available || full ? n : 20} onChange={(v) => setPicks((p) => ({ ...p, [key]: v }))} />
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
          <TextField label="Note for the kitchen" multiline maxLength={300} value={request} onChange={setRequest} placeholder="No onions" />
          <div className="flex items-center justify-between">
            <span className="text-[15px] font-semibold text-ink-900">How many</span>
            <Stepper label={item.name} value={quantity} min={1} max={99} onChange={setQuantity} />
          </div>
        </div>
        <div className="space-y-3 border-t border-ink-100 p-5 pb-[calc(20px+env(safe-area-inset-bottom))]">
          {error && <ErrorNote>{error}</ErrorNote>}
          <button type="button" onClick={done} className={cn(primaryBtn, "h-12 w-full justify-between px-6")}>
            <span>{line ? "Save" : "Add to order"}</span>
            <span className="tabular-nums">{formatKobo(each * quantity)}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
