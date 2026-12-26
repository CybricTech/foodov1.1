"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createBrowserClient } from "@/lib/supabase/client";
import { formatKobo, type DeliveryZone } from "@foodo/utils";
import { cn } from "@foodo/ui";
import {
  Bike,
  Check,
  ChevronDown,
  Copy,
  Loader2,
  MapPin,
  MessageCircle,
  Pause,
  Pencil,
  Percent,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { Discount, Json, LoyaltyProgram } from "@foodo/database";
import {
  LoyaltyConfig,
  type LoyaltyMenuItem,
  type LoyaltyStanding,
} from "@/components/dashboard/loyalty-config";
import {
  STATUS_LABEL,
  offerGroup,
  offerHeadline,
  offerRowLine,
  offerSentences,
  offerShareText,
  offerStatus,
  offerTemplates,
  type OfferFacts,
  type OfferResult,
  type OfferStatus,
} from "@/lib/marketing/offer-insights";

interface MarketingClientProps {
  restaurantId: string;
  restaurantName: string;
  storeUrl: string | null;
  initialDiscounts: Discount[];
  results: Record<string, OfferResult>;
  month: { orders: number; salesKobo: number };
  loyaltyProgram: LoyaltyProgram | null;
  standing: LoyaltyStanding | null;
  menuItems: LoyaltyMenuItem[];
  now: number;
  /** Open the new-offer sheet straight away (from a suggestion in Analytics). */
  startNew?: boolean;
}

const naira = (kobo: number) => formatKobo(Math.round(kobo / 100) * 100);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

function generateCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

/** The form opens in one of three ways. */
type FormIntent =
  | { kind: "new"; seed?: Partial<OfferFacts> }
  | { kind: "edit"; discount: Discount }
  | { kind: "again"; seed: Partial<OfferFacts> };

/* ------------------------------------------------------------------ */
/*  Page                                                                */
/* ------------------------------------------------------------------ */

export function MarketingClient({
  restaurantId,
  restaurantName,
  storeUrl,
  initialDiscounts,
  results,
  month,
  loyaltyProgram,
  standing,
  menuItems,
  now,
  startNew = false,
}: MarketingClientProps) {
  const supabase = useMemo(() => createBrowserClient(), []);
  const [discounts, setDiscounts] = useState<Discount[]>(initialDiscounts);
  const [tab, setTab] = useState<"offers" | "stamps">("offers");
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<FormIntent | null>(startNew ? { kind: "new" } : null);
  const [showEnded, setShowEnded] = useState(false);
  const [busy, setBusy] = useState(false);

  // Keep the list in sync across staff and devices.
  useEffect(() => {
    const channel = supabase
      .channel(`discounts-${restaurantId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "discounts", filter: `restaurant_id=eq.${restaurantId}` },
        (payload) => {
          if (payload.eventType === "INSERT") {
            const row = payload.new as Discount;
            setDiscounts((prev) => (prev.some((d) => d.id === row.id) ? prev : [row, ...prev]));
          } else if (payload.eventType === "UPDATE") {
            const row = payload.new as Discount;
            setDiscounts((prev) => prev.map((d) => (d.id === row.id ? row : d)));
          } else if (payload.eventType === "DELETE") {
            const id = (payload.old as Discount).id;
            setDiscounts((prev) => prev.filter((d) => d.id !== id));
          }
        },
      )
      .subscribe();
    return () => {
      channel.unsubscribe();
    };
  }, [restaurantId, supabase]);

  const grouped = useMemo(() => {
    const g = { live: [] as Discount[], upcoming: [] as Discount[], ended: [] as Discount[] };
    for (const d of discounts) g[offerGroup(offerStatus(d, now))].push(d);
    return g;
  }, [discounts, now]);

  async function update(d: Discount, patch: Partial<Discount>) {
    setBusy(true);
    setDiscounts((prev) => prev.map((x) => (x.id === d.id ? { ...x, ...patch } : x)));
    const { error } = await supabase.from("discounts").update(patch).eq("id", d.id);
    if (error) setDiscounts((prev) => prev.map((x) => (x.id === d.id ? d : x)));
    setBusy(false);
    return !error;
  }

  const open = discounts.find((d) => d.id === openId) ?? null;
  const liveCount = grouped.live.length;

  const subtitle =
    discounts.length === 0
      ? "Deals that bring customers back."
      : [
          liveCount === 0 ? "No offers live right now" : `${plural(liveCount, "offer")} live`,
          month.orders > 0 ? `${plural(month.orders, "order")} used one this month, worth ${naira(month.salesKobo)}` : null,
        ]
          .filter(Boolean)
          .join(" · ");

  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12">
      <div className="mx-auto max-w-3xl px-4 md:px-8">
        <header className="flex items-end justify-between gap-3 pt-5 pb-4 md:pt-8">
          <div className="min-w-0">
            <h1 className="font-display text-[28px] font-extrabold leading-[34px] tracking-[-0.02em] text-ink-900 md:text-[34px] md:leading-10">
              Marketing
            </h1>
            <p className="mt-0.5 text-[14px] text-ink-500">
              {tab === "offers" ? subtitle : "Reward the customers who keep coming back."}
            </p>
          </div>
          {tab === "offers" && (
            <button
              onClick={() => setForm({ kind: "new" })}
              className="flex h-10 flex-shrink-0 items-center gap-1.5 rounded-full bg-brand px-4 text-[14px] font-semibold text-on-brand transition-colors hover:bg-brand-hover cursor-pointer"
            >
              <Plus size={17} /> New offer
            </button>
          )}
        </header>

        <div role="tablist" aria-label="Marketing" className="flex gap-2">
          {(
            [
              ["offers", "Offers"],
              ["stamps", "Stamp card"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "flex h-9 items-center rounded-full px-4 text-[14px] font-semibold transition-colors cursor-pointer",
                tab === key
                  ? "bg-ink-900 text-canvas"
                  : "bg-surface text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-ink-50",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "offers" ? (
          discounts.length === 0 ? (
            <EmptyOffers now={now} onPick={(seed) => setForm({ kind: "new", seed })} onOwn={() => setForm({ kind: "new" })} />
          ) : (
            <div className="mt-5 space-y-6">
              {grouped.live.length > 0 && (
                <OfferList title="Live" offers={grouped.live} results={results} now={now} onOpen={setOpenId} />
              )}
              {grouped.upcoming.length > 0 && (
                <OfferList
                  title="Coming up & paused"
                  offers={grouped.upcoming}
                  results={results}
                  now={now}
                  onOpen={setOpenId}
                />
              )}
              {grouped.live.length === 0 && grouped.upcoming.length === 0 && (
                <div className="rounded-3xl border border-ink-200/70 bg-surface px-6 py-8 text-center">
                  <p className="text-[15px] font-semibold text-ink-900">Nothing running right now</p>
                  <p className="mt-1 text-[14px] text-ink-500">Start a new offer, or run an old one again.</p>
                </div>
              )}
              {grouped.ended.length > 0 && (
                <section>
                  <button
                    onClick={() => setShowEnded((v) => !v)}
                    aria-expanded={showEnded}
                    className="flex items-center gap-1.5 text-[14px] font-semibold text-ink-600 hover:text-ink-900 cursor-pointer"
                  >
                    <ChevronDown size={17} className={cn("transition-transform", !showEnded && "-rotate-90")} />
                    {plural(grouped.ended.length, "ended offer")}
                  </button>
                  {showEnded && (
                    <div className="mt-2">
                      <OfferList offers={grouped.ended} results={results} now={now} onOpen={setOpenId} />
                    </div>
                  )}
                </section>
              )}
            </div>
          )
        ) : (
          <LoyaltyConfig
            restaurantId={restaurantId}
            restaurantName={restaurantName}
            storeUrl={storeUrl}
            initialProgram={loyaltyProgram}
            standing={standing}
            menuItems={menuItems}
          />
        )}
      </div>

      {open && !form && (
        <OfferSheet
          offer={open}
          result={results[open.id]}
          now={now}
          busy={busy}
          restaurantName={restaurantName}
          storeUrl={storeUrl}
          onClose={() => setOpenId(null)}
          onToggle={() => update(open, { is_active: !open.is_active })}
          onEnd={async () => {
            const ok = await update(open, { archived_at: new Date().toISOString(), is_active: false });
            if (ok) setOpenId(null);
          }}
          onEdit={() => setForm({ kind: "edit", discount: open })}
          onRunAgain={() =>
            setForm({
              kind: "again",
              seed: {
                ...open,
                code: open.trigger === "code" ? generateCode() : null,
                starts_at: null,
                ends_at: null,
              },
            })
          }
        />
      )}

      {form && (
        <OfferForm
          restaurantId={restaurantId}
          intent={form}
          now={now}
          onClose={() => setForm(null)}
          onSaved={(saved) => {
            setDiscounts((prev) =>
              prev.some((d) => d.id === saved.id) ? prev.map((d) => (d.id === saved.id ? saved : d)) : [saved, ...prev],
            );
            setForm(null);
            setOpenId(saved.id);
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  List                                                                */
/* ------------------------------------------------------------------ */

function TypeIcon({ type, size = "md" }: { type: string; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex flex-shrink-0 items-center justify-center rounded-2xl bg-leaf-50 text-leaf-700",
        size === "lg" ? "size-12" : "size-10",
      )}
    >
      {type === "percentage" ? (
        <Percent size={size === "lg" ? 21 : 18} strokeWidth={2.25} />
      ) : type === "fixed" ? (
        <span className={cn("font-display font-extrabold", size === "lg" ? "text-[20px]" : "text-[17px]")}>₦</span>
      ) : (
        <Bike size={size === "lg" ? 22 : 19} strokeWidth={2} />
      )}
    </span>
  );
}

function StatusPill({ status }: { status: OfferStatus }) {
  return (
    <span
      className={cn(
        "inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] font-semibold",
        status === "live" && "bg-success-100 text-success-700",
        status === "scheduled" && "bg-leaf-50 text-leaf-700",
        status === "paused" && "bg-saffron-100 text-saffron-700",
        (status === "expired" || status === "used_up" || status === "archived") && "bg-ink-100 text-ink-500",
      )}
    >
      {status === "live" && <span className="size-1.5 rounded-full bg-current" />}
      {STATUS_LABEL[status]}
    </span>
  );
}

function OfferList({
  title,
  offers,
  results,
  now,
  onOpen,
}: {
  title?: string;
  offers: Discount[];
  results: Record<string, OfferResult>;
  now: number;
  onOpen: (id: string) => void;
}) {
  return (
    <section>
      {title && <h2 className="mb-2 text-[13px] font-semibold text-ink-500">{title}</h2>}
      <ul className="overflow-hidden rounded-3xl border border-ink-200/70 bg-surface divide-y divide-ink-100">
        {offers.map((d) => (
          <OfferRow key={d.id} offer={d} result={results[d.id]} now={now} onOpen={() => onOpen(d.id)} />
        ))}
      </ul>
    </section>
  );
}

function OfferRow({
  offer: d,
  result,
  now,
  onOpen,
}: {
  offer: Discount;
  result?: OfferResult;
  now: number;
  onOpen: () => void;
}) {
  const status = offerStatus(d, now);
  const group = offerGroup(status);
  return (
    <li className="relative transition-colors hover:bg-ink-25">
      {/* The whole row opens the offer; the copy button sits above it. */}
      <button onClick={onOpen} aria-label={`Open ${d.name}`} className="absolute inset-0 cursor-pointer" />
      <div className="pointer-events-none flex gap-3 px-4 py-3.5">
        <TypeIcon type={d.type} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 truncate text-[15px] font-semibold text-ink-900">{d.name}</p>
            <StatusPill status={status} />
          </div>
          <p className="mt-0.5 text-[13px] leading-snug text-ink-500">{offerRowLine(d, status, now)}</p>
          {d.trigger === "code" && d.code && group !== "ended" && (
            <div className="pointer-events-auto relative mt-2 inline-flex">
              <CopyCode code={d.code} />
            </div>
          )}
          {result ? (
            <p className="mt-2.5 border-t border-ink-100 pt-2.5 text-[13px] text-ink-600">
              <span className="font-semibold text-ink-900">{plural(result.orders, "order")}</span>
              {" · "}
              <span className="font-semibold text-ink-900">{naira(result.salesKobo)}</span> sales
              {" · "}
              {naira(result.offKobo)} off
            </p>
          ) : (
            group !== "upcoming" && (
              <p className="mt-2.5 border-t border-ink-100 pt-2.5 text-[13px] text-ink-400">No orders yet</p>
            )
          )}
        </div>
      </div>
    </li>
  );
}

function CopyCode({ code, large }: { code: string; large?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async (e) => {
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(code);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch {
          // Clipboard blocked: the code is on screen to copy by hand.
        }
      }}
      aria-label={copied ? `${code} copied` : `Copy code ${code}`}
      className={cn(
        "inline-flex items-center gap-2 rounded-xl border border-dashed border-leaf-500/60 bg-leaf-50 font-mono font-semibold tracking-wide text-leaf-700 transition-colors hover:bg-leaf-100 cursor-pointer",
        large ? "h-11 px-4 text-[16px]" : "h-8 px-2.5 text-[13px]",
      )}
    >
      {code}
      {copied ? <Check size={large ? 17 : 14} strokeWidth={2.5} /> : <Copy size={large ? 16 : 13} />}
    </button>
  );
}

function EmptyOffers({
  now,
  onPick,
  onOwn,
}: {
  now: number;
  onPick: (seed: Partial<OfferFacts>) => void;
  onOwn: () => void;
}) {
  return (
    <div className="mt-5 rounded-3xl border border-ink-200/70 bg-surface px-5 py-7 md:px-7">
      <Sparkles size={24} className="text-leaf-600" />
      <h2 className="mt-3 font-display text-[20px] font-bold text-ink-900">Run your first offer</h2>
      <p className="mt-1 text-[14px] text-ink-500">Start with one of these. You can change anything before it goes live.</p>
      <TemplatePicker now={now} onPick={onPick} />
      <button
        onClick={onOwn}
        className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-full text-[15px] font-semibold text-ink-800 ring-1 ring-inset ring-ink-200 transition-colors hover:bg-ink-50 cursor-pointer"
      >
        <Plus size={17} /> Make your own
      </button>
    </div>
  );
}

function TemplatePicker({ now, onPick }: { now: number; onPick: (seed: Partial<OfferFacts>) => void }) {
  return (
    <ul className="mt-4 space-y-2">
      {offerTemplates(now).map((t) => (
        <li key={t.key}>
          <button
            type="button"
            onClick={() => onPick(t.draft.trigger === "code" ? { ...t.draft, code: generateCode() } : t.draft)}
            className="flex w-full items-center gap-3 rounded-2xl bg-canvas px-3.5 py-3 text-left ring-1 ring-inset ring-ink-200/70 transition-colors hover:bg-ink-50 cursor-pointer"
          >
            <TypeIcon type={t.draft.type ?? "percentage"} />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-ink-900">{t.title}</span>
              <span className="block text-[13px] text-ink-500">{t.hint}</span>
            </span>
            <ChevronDown size={17} className="-rotate-90 text-ink-300" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/*  Sheets                                                              */
/* ------------------------------------------------------------------ */

function Sheet({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  // Escape closes, like every other sheet in the dashboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-end bg-scrim/40 backdrop-blur-sm sm:items-stretch"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[100dvh] w-full flex-col bg-elevated shadow-overlay sm:w-[480px]"
      >
        {children}
      </aside>
    </div>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button
      onClick={onClose}
      aria-label="Close"
      className="flex size-9 flex-shrink-0 items-center justify-center rounded-full bg-ink-50 text-ink-500 hover:bg-ink-100 cursor-pointer"
    >
      <X size={18} />
    </button>
  );
}

function OfferSheet({
  offer: d,
  result,
  now,
  busy,
  restaurantName,
  storeUrl,
  onClose,
  onToggle,
  onEnd,
  onEdit,
  onRunAgain,
}: {
  offer: Discount;
  result?: OfferResult;
  now: number;
  busy: boolean;
  restaurantName: string;
  storeUrl: string | null;
  onClose: () => void;
  onToggle: () => void;
  onEnd: () => void;
  onEdit: () => void;
  onRunAgain: () => void;
}) {
  const [confirmEnd, setConfirmEnd] = useState(false);
  const status = offerStatus(d, now);
  const ended = offerGroup(status) === "ended";
  const average = result && result.orders > 0 ? result.salesKobo / result.orders : 0;
  const shareHref =
    storeUrl && !ended
      ? `https://wa.me/?text=${encodeURIComponent(offerShareText(d, restaurantName, storeUrl, now))}`
      : null;

  return (
    <Sheet label={d.name} onClose={onClose}>
      <header className="flex items-start gap-3 px-5 pt-5 pb-4">
        <TypeIcon type={d.type} size="lg" />
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 className="font-display text-xl font-bold leading-tight text-ink-900">{d.name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <StatusPill status={status} />
            <span className="text-[14px] text-ink-500">{offerHeadline(d)}</span>
          </div>
        </div>
        <CloseButton onClose={onClose} />
      </header>

      <div className="flex-1 overflow-y-auto px-5 pb-8">
        {(d.code && d.trigger === "code") || shareHref ? (
          <div className="flex flex-wrap items-center gap-2">
            {d.trigger === "code" && d.code && <CopyCode code={d.code} large />}
            {shareHref && (
              <a
                href={shareHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-surface px-4 text-[15px] font-semibold text-ink-900 ring-1 ring-inset ring-ink-200 transition-colors hover:bg-ink-50"
              >
                <MessageCircle size={17} /> Share on WhatsApp
              </a>
            )}
          </div>
        ) : null}

        <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-ink-100 ring-1 ring-ink-100">
          {[
            ["Orders", result ? result.orders.toLocaleString() : "0"],
            ["Sales", result ? naira(result.salesKobo) : "₦0"],
            ["Money off", result ? naira(result.offKobo) : "₦0"],
            ["Average order", average > 0 ? naira(average) : "—"],
          ].map(([label, value]) => (
            <div key={label} className="bg-surface px-4 py-3">
              <dt className="text-[12px] text-ink-500">{label}</dt>
              <dd className="mt-0.5 font-display text-[18px] font-bold tabular-nums text-ink-900">{value}</dd>
            </div>
          ))}
        </dl>

        <section className="mt-6">
          <h3 className="mb-2 text-[13px] font-semibold text-ink-500">How it works</h3>
          <p className="rounded-2xl bg-surface px-4 py-3.5 text-[15px] leading-relaxed text-ink-800 ring-1 ring-inset ring-ink-200/70">
            {offerSentences(d, now).join(" ")}
          </p>
        </section>
      </div>

      <footer className="border-t border-ink-100 px-5 py-4">
        {ended ? (
          <button
            onClick={onRunAgain}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand text-[15px] font-semibold text-on-brand transition-colors hover:bg-brand-hover cursor-pointer"
          >
            <RotateCcw size={17} /> Run again
          </button>
        ) : confirmEnd ? (
          <div>
            <p className="text-[15px] font-semibold text-ink-900">End this offer?</p>
            <p className="mt-0.5 text-[14px] text-ink-500">
              Customers can’t use it any more. Its orders and results stay here.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={() => setConfirmEnd(false)}
                className="h-11 rounded-full text-[15px] font-semibold text-ink-800 ring-1 ring-inset ring-ink-200 hover:bg-ink-50 cursor-pointer"
              >
                Keep it
              </button>
              <button
                onClick={onEnd}
                disabled={busy}
                className="h-11 rounded-full bg-pepper-600 text-[15px] font-semibold text-white hover:bg-pepper-700 disabled:opacity-60 cursor-pointer"
              >
                End offer
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
            <button
              onClick={onToggle}
              disabled={busy}
              className="flex h-11 items-center justify-center gap-1.5 rounded-full text-[15px] font-semibold text-ink-800 ring-1 ring-inset ring-ink-200 hover:bg-ink-50 disabled:opacity-60 cursor-pointer"
            >
              {d.is_active ? <Pause size={16} /> : <Play size={16} />}
              {d.is_active ? "Pause" : "Resume"}
            </button>
            <button
              onClick={onEdit}
              className="flex h-11 items-center justify-center gap-1.5 rounded-full bg-brand text-[15px] font-semibold text-on-brand hover:bg-brand-hover cursor-pointer"
            >
              <Pencil size={16} /> Edit
            </button>
            <button
              onClick={() => setConfirmEnd(true)}
              className="h-11 rounded-full px-4 text-[15px] font-semibold text-pepper-600 hover:bg-pepper-50 cursor-pointer"
            >
              End offer
            </button>
          </div>
        )}
      </footer>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/*  New / edit offer                                                    */
/* ------------------------------------------------------------------ */

type Draft = {
  name: string;
  type: "percentage" | "fixed" | "free_delivery";
  percent: string;
  maxNaira: string;
  amountNaira: string;
  trigger: "code" | "automatic";
  code: string;
  dispatch: "own_rider" | "platform_rider";
  zones: DeliveryZone[];
  minNaira: string;
  fulfillment: "" | "delivery" | "pickup";
  startsAt: string;
  endsAt: string;
  usageTotal: string;
  perCustomer: string;
};

function toDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

const nairaText = (kobo: number | null | undefined) => (kobo ? String(kobo / 100) : "");

function toDraft(src: Partial<OfferFacts>): Draft {
  const type = (src.type as Draft["type"]) ?? "percentage";
  return {
    name: src.name ?? "",
    type,
    percent: type === "percentage" && src.value ? String(src.value) : "",
    maxNaira: nairaText(src.max_discount_kobo),
    amountNaira: type === "fixed" ? nairaText(src.value) : "",
    trigger: (src.trigger as Draft["trigger"]) ?? "code",
    code: src.code ?? "",
    dispatch: (src.free_delivery_dispatch as Draft["dispatch"]) ?? "own_rider",
    zones: Array.isArray(src.delivery_zones) ? (src.delivery_zones as DeliveryZone[]) : [],
    minNaira: nairaText(src.min_order_kobo),
    fulfillment: (src.fulfillment_type as Draft["fulfillment"]) ?? "",
    startsAt: toDatetimeLocal(src.starts_at),
    endsAt: toDatetimeLocal(src.ends_at),
    usageTotal: src.usage_limit_total ? String(src.usage_limit_total) : "",
    perCustomer: src.usage_limit_per_customer ? String(src.usage_limit_per_customer) : "",
  };
}

const kobo = (s: string) => (s ? Math.round(Number(s) * 100) : null);

/** The draft as the fields the database (and the sentence helpers) read. */
function draftFacts(f: Draft, base?: Partial<OfferFacts>): OfferFacts {
  return {
    name: f.name.trim(),
    trigger: f.trigger,
    code: f.trigger === "code" ? f.code.trim().toUpperCase() || null : null,
    type: f.type,
    value: f.type === "percentage" ? Number(f.percent) || 0 : f.type === "fixed" ? kobo(f.amountNaira) ?? 0 : null,
    max_discount_kobo: f.type === "percentage" ? kobo(f.maxNaira) : null,
    min_order_kobo: kobo(f.minNaira) ?? 0,
    fulfillment_type: f.fulfillment || null,
    starts_at: f.startsAt ? new Date(f.startsAt).toISOString() : null,
    ends_at: f.endsAt ? new Date(f.endsAt).toISOString() : null,
    usage_limit_total: f.usageTotal ? Number(f.usageTotal) : null,
    usage_limit_per_customer: f.perCustomer ? Number(f.perCustomer) : null,
    times_redeemed: base?.times_redeemed ?? 0,
    is_active: base?.is_active ?? true,
    archived_at: null,
    delivery_zones: f.type === "free_delivery" && f.zones.length > 0 ? f.zones : null,
    free_delivery_dispatch: f.type === "free_delivery" ? f.dispatch : null,
  };
}

type Errors = Partial<Record<"value" | "code" | "dates" | "form", string>>;

function OfferForm({
  restaurantId,
  intent,
  now,
  onClose,
  onSaved,
}: {
  restaurantId: string;
  intent: FormIntent;
  now: number;
  onClose: () => void;
  onSaved: (d: Discount) => void;
}) {
  const supabase = useMemo(() => createBrowserClient(), []);
  const editing = intent.kind === "edit" ? intent.discount : null;
  const initial = editing ?? (intent.kind === "edit" ? {} : intent.seed ?? {});
  const [f, setF] = useState<Draft>(() => toDraft(initial));
  const [rulesOpen, setRulesOpen] = useState(() => {
    const d = toDraft(initial);
    return Boolean(d.minNaira || d.fulfillment || d.startsAt || d.endsAt || d.usageTotal || d.perCustomer);
  });
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const facts = draftFacts(f, editing ?? undefined);
  const autoName = `${offerHeadline(facts)}${facts.code ? ` · ${facts.code}` : ""}`;
  const [picked, setPicked] = useState(false);
  const fresh = intent.kind === "new" && !intent.seed && !picked;

  function validate(): Errors {
    const e: Errors = {};
    if (f.type === "percentage") {
      const v = Number(f.percent);
      if (!v || v <= 0 || v > 100) e.value = "Enter a percentage from 1 to 100.";
    }
    if (f.type === "fixed" && !(Number(f.amountNaira) > 0)) e.value = "Enter how much to take off.";
    if (f.trigger === "code" && f.code.trim().length < 3) e.code = "A code needs at least 3 letters or numbers.";
    if (f.startsAt && f.endsAt && new Date(f.endsAt) <= new Date(f.startsAt)) {
      e.dates = "The end needs to be after the start.";
    }
    return e;
  }

  async function save() {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) {
      if (e.dates) setRulesOpen(true);
      return;
    }
    setSaving(true);
    const payload = {
      restaurant_id: restaurantId,
      name: facts.name || autoName,
      trigger: facts.trigger,
      code: facts.code,
      type: facts.type,
      value: facts.value,
      max_discount_kobo: facts.max_discount_kobo,
      min_order_kobo: facts.min_order_kobo,
      fulfillment_type: facts.fulfillment_type,
      starts_at: facts.starts_at,
      ends_at: facts.ends_at,
      usage_limit_total: facts.usage_limit_total,
      usage_limit_per_customer: facts.usage_limit_per_customer,
      delivery_zones: facts.delivery_zones as Json | null,
      free_delivery_dispatch: facts.free_delivery_dispatch,
    };
    const result = editing
      ? await supabase.from("discounts").update(payload).eq("id", editing.id).select("*").single()
      : await supabase.from("discounts").insert(payload).select("*").single();
    setSaving(false);

    if (result.error || !result.data) {
      const msg = result.error?.message ?? "";
      if (msg.includes("discounts_restaurant_code_unique")) {
        setErrors({ code: "You’ve used this code before. Pick another." });
      } else {
        setErrors({ form: "We couldn’t save this offer. Check your connection and try again." });
      }
      return;
    }
    onSaved(result.data as Discount);
  }

  const title = editing ? "Edit offer" : intent.kind === "again" ? "Run it again" : "New offer";

  return (
    <Sheet label={title} onClose={onClose}>
      <header className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
        <h2 className="font-display text-xl font-bold text-ink-900">{title}</h2>
        <CloseButton onClose={onClose} />
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto px-5 pb-8">
        {fresh && (
          <section>
            <h3 className="text-[13px] font-semibold text-ink-500">Start from one of these</h3>
            <TemplatePicker
              now={now}
              onPick={(seed) => {
                setF(toDraft(seed));
                setRulesOpen(Boolean(seed.min_order_kobo || seed.starts_at || seed.ends_at));
                setPicked(true);
              }}
            />
          </section>
        )}

        <section>
          <h3 className="mb-2 text-[13px] font-semibold text-ink-500">What’s the offer?</h3>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ["percentage", "% off"],
                ["fixed", "₦ off"],
                ["free_delivery", "Free delivery"],
              ] as const
            ).map(([t, label]) => (
              <Tile key={t} active={f.type === t} onClick={() => set("type", t)}>
                <TypeIcon type={t} />
                <span className="mt-1.5 text-[14px] font-semibold">{label}</span>
              </Tile>
            ))}
          </div>

          <div className="mt-3">
            {f.type === "percentage" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Percent off" error={errors.value}>
                  <Affix suffix="%">
                    <input
                      value={f.percent}
                      onChange={(e) => set("percent", e.target.value.replace(/[^0-9]/g, ""))}
                      inputMode="numeric"
                      placeholder="20"
                      aria-invalid={!!errors.value}
                      className={cn(INPUT, "pr-8", errors.value && "ring-2 ring-pepper-500")}
                    />
                  </Affix>
                </Field>
                <Field label="Most it can take off">
                  <NairaInput value={f.maxNaira} onChange={(v) => set("maxNaira", v)} placeholder="No limit" />
                </Field>
              </div>
            )}
            {f.type === "fixed" && (
              <Field label="Amount off" error={errors.value}>
                <NairaInput
                  value={f.amountNaira}
                  onChange={(v) => set("amountNaira", v)}
                  placeholder="500"
                  invalid={!!errors.value}
                />
              </Field>
            )}
            {f.type === "free_delivery" && (
              <div className="space-y-3">
                <Field label="Who delivers?">
                  <div className="grid grid-cols-2 gap-2">
                    <Tile active={f.dispatch === "own_rider"} onClick={() => set("dispatch", "own_rider")} compact>
                      <span className="text-[14px] font-semibold">My own rider</span>
                    </Tile>
                    <Tile
                      active={f.dispatch === "platform_rider"}
                      onClick={() => set("dispatch", "platform_rider")}
                      compact
                    >
                      <span className="text-[14px] font-semibold">A Foodo rider</span>
                    </Tile>
                  </div>
                  <p className="mt-1.5 text-[13px] text-ink-500">
                    {f.dispatch === "own_rider"
                      ? "You deliver it yourself, so it costs you nothing extra."
                      : "We send a rider, and the delivery fee comes out of your payout."}
                  </p>
                </Field>
                <Field label="Only to these places (optional)">
                  <ZoneEditor zones={f.zones} onChange={(z) => set("zones", z)} />
                </Field>
              </div>
            )}
          </div>
        </section>

        <section>
          <h3 className="mb-2 text-[13px] font-semibold text-ink-500">How do customers get it?</h3>
          <div className="grid grid-cols-2 gap-2">
            <Tile active={f.trigger === "code"} onClick={() => set("trigger", "code")} compact>
              <span className="text-[14px] font-semibold">With a code</span>
            </Tile>
            <Tile active={f.trigger === "automatic"} onClick={() => set("trigger", "automatic")} compact>
              <span className="text-[14px] font-semibold">Automatically</span>
            </Tile>
          </div>
          {f.trigger === "code" && (
            <div className="mt-3">
              <Field label="Code" error={errors.code}>
                <div className="flex gap-2">
                  <input
                    value={f.code}
                    onChange={(e) => set("code", e.target.value.toUpperCase().replace(/\s/g, ""))}
                    placeholder="WELCOME10"
                    aria-invalid={!!errors.code}
                    className={cn(INPUT, "flex-1 font-mono uppercase", errors.code && "ring-2 ring-pepper-500")}
                  />
                  <button
                    type="button"
                    onClick={() => set("code", generateCode())}
                    className="h-11 rounded-xl px-3.5 text-[14px] font-semibold text-leaf-700 ring-1 ring-inset ring-ink-200 hover:bg-leaf-50 cursor-pointer"
                  >
                    Make one
                  </button>
                </div>
              </Field>
            </div>
          )}
        </section>

        <section>
          <button
            type="button"
            onClick={() => setRulesOpen((v) => !v)}
            aria-expanded={rulesOpen}
            className="flex w-full items-center justify-between text-left cursor-pointer"
          >
            <span>
              <span className="block text-[15px] font-semibold text-ink-900">Rules</span>
              <span className="block text-[13px] text-ink-500">Smallest order, dates, how many times</span>
            </span>
            <ChevronDown size={18} className={cn("text-ink-400 transition-transform", rulesOpen && "rotate-180")} />
          </button>
          {rulesOpen && (
            <div className="mt-3 space-y-3">
              <Field label="Smallest order">
                <NairaInput value={f.minNaira} onChange={(v) => set("minNaira", v)} placeholder="Any amount" />
              </Field>
              <Field label="Works on">
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ["", "Both"],
                      ["delivery", "Delivery"],
                      ["pickup", "Pickup"],
                    ] as const
                  ).map(([v, label]) => (
                    <Tile key={v} active={f.fulfillment === v} onClick={() => set("fulfillment", v)} compact>
                      <span className="text-[14px] font-semibold">{label}</span>
                    </Tile>
                  ))}
                </div>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Starts">
                  <input
                    type="datetime-local"
                    value={f.startsAt}
                    onChange={(e) => set("startsAt", e.target.value)}
                    className={INPUT}
                  />
                </Field>
                <Field label="Ends" error={errors.dates}>
                  <input
                    type="datetime-local"
                    value={f.endsAt}
                    onChange={(e) => set("endsAt", e.target.value)}
                    aria-invalid={!!errors.dates}
                    className={cn(INPUT, errors.dates && "ring-2 ring-pepper-500")}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Uses in total">
                  <input
                    value={f.usageTotal}
                    onChange={(e) => set("usageTotal", e.target.value.replace(/[^0-9]/g, ""))}
                    inputMode="numeric"
                    placeholder="No limit"
                    className={INPUT}
                  />
                </Field>
                <Field label="Uses per customer">
                  <input
                    value={f.perCustomer}
                    onChange={(e) => set("perCustomer", e.target.value.replace(/[^0-9]/g, ""))}
                    inputMode="numeric"
                    placeholder="No limit"
                    className={INPUT}
                  />
                </Field>
              </div>
            </div>
          )}
        </section>

        <Field label="Name (only your team sees this)">
          <input
            value={f.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder={autoName}
            className={INPUT}
          />
        </Field>

        <section>
          <h3 className="mb-2 text-[13px] font-semibold text-ink-500">What customers see</h3>
          <div className="rounded-2xl bg-surface px-4 py-3.5 ring-1 ring-inset ring-ink-200/70">
            <div className="flex items-center gap-2">
              <span className="font-display text-[17px] font-bold text-ink-900">{offerHeadline(facts)}</span>
              {facts.code && (
                <span className="rounded-lg border border-dashed border-leaf-500/60 bg-leaf-50 px-2 py-0.5 font-mono text-[12px] font-semibold text-leaf-700">
                  {facts.code}
                </span>
              )}
            </div>
            <p className="mt-1 text-[14px] leading-relaxed text-ink-600">
              {offerSentences({ ...facts, usage_limit_total: null }, now)
                .filter((s) => !s.startsWith("Your own rider") && !s.startsWith("A Foodo rider"))
                .join(" ")}
            </p>
          </div>
        </section>
      </div>

      <footer className="border-t border-ink-100 px-5 py-4">
        {errors.form && (
          <p role="alert" className="mb-3 rounded-2xl bg-pepper-50 px-4 py-2.5 text-[14px] text-pepper-700">
            {errors.form}
          </p>
        )}
        <button
          onClick={save}
          disabled={saving}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-brand text-[15px] font-semibold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60 cursor-pointer"
        >
          {saving && <Loader2 size={17} className="animate-spin" />}
          {saving ? "Saving…" : editing ? "Save changes" : "Start offer"}
        </button>
      </footer>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/*  Form parts                                                          */
/* ------------------------------------------------------------------ */

const INPUT =
  "h-11 w-full rounded-xl bg-surface px-3.5 text-[15px] text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-leaf-500";

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="mb-1.5 block text-[13px] font-medium text-ink-600">{label}</span>
      {children}
      {error && (
        <p role="alert" className="mt-1.5 text-[13px] font-medium text-pepper-600">
          {error}
        </p>
      )}
    </div>
  );
}

function Tile({
  active,
  onClick,
  compact,
  children,
}: {
  active: boolean;
  onClick: () => void;
  compact?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl text-center transition-colors cursor-pointer",
        compact ? "h-11 px-2" : "px-2 py-3",
        active
          ? "bg-leaf-50 text-leaf-800 ring-2 ring-inset ring-leaf-500"
          : "bg-surface text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-ink-50",
      )}
    >
      {children}
    </button>
  );
}

function Affix({ suffix, children }: { suffix: string; children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[15px] text-ink-400">
        {suffix}
      </span>
    </div>
  );
}

function NairaInput({
  value,
  onChange,
  placeholder,
  invalid,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  invalid?: boolean;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] text-ink-400">₦</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
        inputMode="decimal"
        placeholder={placeholder}
        aria-invalid={invalid}
        className={cn(INPUT, "pl-8", invalid && "ring-2 ring-pepper-500")}
      />
    </div>
  );
}

/** Radius presets shown per zone, in metres. */
const ZONE_RADIUS_OPTIONS = [
  { m: 500, label: "0.5 km" },
  { m: 1000, label: "1 km" },
  { m: 2000, label: "2 km" },
  { m: 3000, label: "3 km" },
];

/**
 * Places-powered editor for a discount's delivery zones. Searches addresses
 * via our server proxy (/api/places/*), resolves the pick to exact
 * coordinates, and stores each as a { name, lat, lng, radius_m } zone. The
 * customer's destination is matched against these at checkout — no string
 * matching, so "Baze University" means the campus, not a same-named street.
 */
function ZoneEditor({
  zones,
  onChange,
}: {
  zones: DeliveryZone[];
  onChange: (zones: DeliveryZone[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [predictions, setPredictions] = useState<
    Array<{ description: string; placeId: string }>
  >([]);
  const [showPred, setShowPred] = useState(false);
  const [resolving, setResolving] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function onQueryChange(val: string) {
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (val.trim().length < 3) {
      setPredictions([]);
      setShowPred(false);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await fetch(
          `/api/places/autocomplete?input=${encodeURIComponent(val)}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          setPredictions([]);
          setShowPred(false);
          return;
        }
        const data = await res.json();
        const mapped = (data.suggestions ?? []) as Array<{
          description: string;
          placeId: string;
        }>;
        setPredictions(mapped);
        setShowPred(mapped.length > 0);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setPredictions([]);
        setShowPred(false);
      }
    }, 300);
  }

  async function addZone(p: { description: string; placeId: string }) {
    setShowPred(false);
    setQuery("");
    setPredictions([]);
    setResolving(true);
    try {
      const res = await fetch(
        `/api/places/resolve?placeId=${encodeURIComponent(p.placeId)}`
      );
      if (res.ok) {
        const d = await res.json();
        if (typeof d.lat === "number" && typeof d.lng === "number") {
          const dup = zones.some(
            (z) =>
              Math.abs(z.lat - d.lat) < 1e-5 && Math.abs(z.lng - d.lng) < 1e-5
          );
          if (!dup) {
            const name = (p.description.split(",")[0] || p.description).trim();
            onChange([...zones, { name, lat: d.lat, lng: d.lng, radius_m: 1000 }]);
          }
        }
      }
    } catch {
      // ignore — merchant can retry
    } finally {
      setResolving(false);
    }
  }

  function setRadius(i: number, radius_m: number) {
    onChange(zones.map((z, idx) => (idx === i ? { ...z, radius_m } : z)));
  }
  function remove(i: number) {
    onChange(zones.filter((_, idx) => idx !== i));
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400">
          {resolving ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
        </span>
        <input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onFocus={() => predictions.length > 0 && setShowPred(true)}
          onBlur={() => setTimeout(() => setShowPred(false), 150)}
          placeholder="Search a place, e.g. Baze University"
          className={cn(INPUT, "pl-9")}
          autoComplete="off"
        />
        {showPred && predictions.length > 0 && (
          <div className="absolute z-50 w-full bg-surface border border-ink-200 rounded-xl shadow-lg mt-1 overflow-hidden">
            {predictions.map((p) => (
              <button
                key={p.placeId}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  void addZone(p);
                }}
                className="w-full text-left px-3 py-2.5 text-sm text-ink-900 hover:bg-ink-50 border-b border-ink-50 last:border-0 flex items-start gap-2"
              >
                <MapPin size={13} className="text-ink-400 mt-0.5 flex-shrink-0" />
                <span>{p.description}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {zones.length === 0 ? (
        <p className="text-[13px] text-ink-500">
          Leave this empty for free delivery everywhere you deliver, or add places like a campus or an estate.
        </p>
      ) : (
        <div className="space-y-1.5">
          {zones.map((z, i) => (
            <div
              key={`${z.lat},${z.lng}`}
              className="flex items-center gap-2 bg-ink-50 rounded-xl px-3 py-2"
            >
              <MapPin size={14} className="text-leaf-600 flex-shrink-0" />
              <span className="text-sm text-ink-800 truncate flex-1">{z.name}</span>
              <select
                value={z.radius_m}
                onChange={(e) => setRadius(i, Number(e.target.value))}
                className="text-xs bg-surface border border-ink-200 rounded-lg px-1.5 py-1 text-ink-600"
                aria-label="Coverage radius"
              >
                {ZONE_RADIUS_OPTIONS.map((o) => (
                  <option key={o.m} value={o.m}>
                    {o.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => remove(i)}
                className="w-6 h-6 rounded-lg hover:bg-ink-100 flex items-center justify-center text-ink-400 flex-shrink-0"
                aria-label={`Remove ${z.name}`}
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
