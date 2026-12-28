"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@foodo/ui";
import { isWithinOpeningHours, nextOpenLabel, type OpeningHours } from "@foodo/utils";
import { createBrowserClient } from "@/lib/supabase/client";

const SUGGESTIONS = [
  "Taking a short break. Back soon.",
  "Closed for today. See you tomorrow.",
  "Fully booked right now. Back in about an hour.",
  "Closed for the public holiday.",
];
const MAX_HISTORY = 6;

/**
 * Open or closed, as a status pill in the Home header. Tapping it opens a
 * small panel: pause orders with the message customers will see (one tap from
 * recent ones and suggestions), or open again.
 *
 * Writes go through the merchant client under restaurants_merchant_update.
 */
export function StoreSwitch({
  restaurantId,
  initialAcceptsOrders,
  initialClosureMessage,
  initialHistory,
  openingHours,
  onChange,
}: {
  restaurantId: string;
  initialAcceptsOrders: boolean;
  initialClosureMessage: string | null;
  initialHistory: string[];
  openingHours: OpeningHours | null;
  /** Told once the change is saved. */
  onChange?: (acceptsOrders: boolean, closureMessage: string | null) => void;
}) {
  const [supabase] = useState(() => createBrowserClient());
  const [acceptsOrders, setAcceptsOrders] = useState(initialAcceptsOrders);
  const [panel, setPanel] = useState(false);
  const [message, setMessage] = useState(initialClosureMessage ?? "");
  const [history, setHistory] = useState<string[]>(initialHistory ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Re-check the schedule each minute so the card flips at opening time.
  const [withinHours, setWithinHours] = useState(() => isWithinOpeningHours(openingHours));
  useEffect(() => {
    setWithinHours(isWithinOpeningHours(openingHours));
    const t = setInterval(() => setWithinHours(isWithinOpeningHours(openingHours)), 60_000);
    return () => clearInterval(t);
  }, [openingHours]);

  // Exactly what customers see on the storefront.
  const open = acceptsOrders && withinHours;
  const outsideHours = acceptsOrders && !withinHours;

  async function persist(nextOpen: boolean, closureMessage: string) {
    setSaving(true);
    setError("");
    const trimmed = closureMessage.trim();
    const nextHistory =
      !nextOpen && trimmed ? [trimmed, ...history.filter((m) => m !== trimmed)].slice(0, MAX_HISTORY) : history;
    const { data, error: e } = await supabase
      .from("restaurants")
      .update({ accepts_orders: nextOpen, closure_message: trimmed || null, closure_message_history: nextHistory })
      .eq("id", restaurantId)
      .select("id");
    setSaving(false);
    if (e || !data?.length) {
      setError("We couldn’t update your store. Check your connection and try again.");
      return;
    }
    setHistory(nextHistory);
    setAcceptsOrders(nextOpen);
    setPanel(false);
    onChange?.(nextOpen, trimmed || null);
  }

  const label = open ? "Open" : outsideHours ? "Closed for now" : "Closed";
  const title = open ? "You’re open" : outsideHours ? "Closed for now" : "You’re closed";
  const subtitle = open
    ? "Customers can order now."
    : outsideHours
      ? (nextOpenLabel(openingHours) ?? "Outside your opening hours.")
      : message.trim()
        ? `Customers see: “${message.trim()}”`
        : "Customers can’t order until you open.";

  const chips = [...history, ...SUGGESTIONS.filter((s) => !history.includes(s))].slice(0, 6);
  const dot = open ? "bg-leaf-500" : outsideHours ? "bg-saffron-500" : "bg-pepper-500";

  return (
    <div className="relative">
      <button
        onClick={() => setPanel((p) => !p)}
        aria-expanded={panel}
        aria-haspopup="dialog"
        className={cn(
          "flex h-9 items-center gap-2 rounded-full pl-3 pr-2.5 text-[14px] font-semibold ring-1 ring-inset transition-colors cursor-pointer",
          open
            ? "bg-leaf-50 text-leaf-800 ring-leaf-200 hover:bg-leaf-100"
            : outsideHours
              ? "bg-saffron-50 text-ink-900 ring-saffron-200 hover:bg-saffron-100"
              : "bg-pepper-50 text-pepper-700 ring-pepper-200 hover:bg-pepper-100",
        )}
      >
        <span aria-hidden className={cn("relative flex size-2 rounded-full", dot)}>
          {open && <span className="absolute inset-0 animate-ping rounded-full bg-leaf-500 opacity-60" />}
        </span>
        {label}
        <ChevronDown size={15} className={cn("transition-transform duration-200", panel && "rotate-180")} />
      </button>

      {panel && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPanel(false)} aria-hidden />
          <div
            role="dialog"
            aria-label="Your store"
            className="absolute right-0 top-full z-50 mt-2 w-[min(calc(100vw-2rem),380px)] rounded-2xl border border-ink-100 bg-surface p-4 shadow-overlay animate-fade-in"
          >
            <div className="flex items-start gap-3">
              <span aria-hidden className={cn("mt-2 size-2.5 flex-shrink-0 rounded-full", dot)} />
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[19px] font-bold leading-6 text-ink-900">{title}</h2>
                <p className="mt-0.5 text-[14px] leading-5 text-ink-500">{subtitle}</p>
              </div>
              <button
                onClick={() => setPanel(false)}
                aria-label="Close"
                className="-mr-1 -mt-1 flex size-9 items-center justify-center rounded-full text-ink-500 hover:bg-ink-50 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {outsideHours && (
              <p className="mt-3 rounded-xl bg-saffron-50 px-3.5 py-2.5 text-sm leading-5 text-ink-700">
                You&rsquo;re set to take orders, but it&rsquo;s outside your{" "}
                <Link href="/dashboard/settings?section=hours" onClick={() => setPanel(false)} className="font-semibold text-leaf-700 underline underline-offset-4">
                  opening hours
                </Link>
                .
              </p>
            )}

            {acceptsOrders ? (
              <div className="mt-4 space-y-3 border-t border-ink-100 pt-4">
                <p className="text-[15px] font-semibold text-ink-900">Pause orders? Tell customers why.</p>
                <div className="flex flex-wrap gap-2">
                  {chips.map((c) => (
                    <button
                      key={c}
                      onClick={() => setMessage(c)}
                      className={cn(
                        "flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-left text-sm transition-colors cursor-pointer",
                        message.trim() === c
                          ? "bg-inverse text-on-inverse"
                          : "bg-ink-50 text-ink-700 ring-1 ring-inset ring-ink-100 hover:bg-ink-100",
                      )}
                    >
                      {message.trim() === c && <Check size={14} />}
                      {c}
                    </button>
                  ))}
                </div>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={2}
                  maxLength={200}
                  placeholder="Or write your own (optional)"
                  className="w-full resize-none rounded-xl px-3.5 py-2.5 text-[15px] text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-focus"
                />
                <button
                  onClick={() => persist(false, message)}
                  disabled={saving}
                  className="flex h-12 w-full items-center justify-center rounded-xl bg-danger text-[15px] font-semibold text-on-danger hover:bg-danger-hover disabled:bg-ink-100 disabled:text-ink-400 cursor-pointer"
                >
                  {saving ? "Pausing…" : "Pause orders"}
                </button>
              </div>
            ) : (
              <button
                onClick={() => persist(true, "")}
                disabled={saving}
                className="mt-4 flex h-12 w-full items-center justify-center rounded-xl bg-brand text-[15px] font-semibold text-on-brand hover:bg-brand-hover disabled:opacity-60 cursor-pointer"
              >
                {saving ? "Opening…" : "Open and take orders"}
              </button>
            )}

            {error && <p className="mt-3 text-sm text-pepper-600">{error}</p>}
          </div>
        </>
      )}
    </div>
  );
}
