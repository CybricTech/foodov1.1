"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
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
 * Open or closed, as one switch. Turning it off asks for the message
 * customers will see (one tap from recent ones and suggestions), then closes.
 * Turning it on opens straight away.
 *
 * Writes go through the merchant client under restaurants_merchant_update.
 */
export function StoreSwitch({
  restaurantId,
  initialAcceptsOrders,
  initialClosureMessage,
  initialHistory,
  openingHours,
}: {
  restaurantId: string;
  initialAcceptsOrders: boolean;
  initialClosureMessage: string | null;
  initialHistory: string[];
  openingHours: OpeningHours | null;
}) {
  const [supabase] = useState(() => createBrowserClient());
  const [acceptsOrders, setAcceptsOrders] = useState(initialAcceptsOrders);
  const [closing, setClosing] = useState(false);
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
    const { error: e } = await supabase
      .from("restaurants")
      .update({ accepts_orders: nextOpen, closure_message: trimmed || null, closure_message_history: nextHistory })
      .eq("id", restaurantId);
    setSaving(false);
    if (e) {
      setError("Couldn't update your store. Try again.");
      return;
    }
    setHistory(nextHistory);
    setAcceptsOrders(nextOpen);
    setClosing(false);
  }

  const title = open ? "You're open" : outsideHours ? "Closed for now" : "You're closed";
  const subtitle = open
    ? "Customers can order now."
    : outsideHours
      ? (nextOpenLabel(openingHours) ?? "Outside your opening hours.")
      : message.trim()
        ? `Customers see: “${message.trim()}”`
        : "Customers can't order until you open.";

  const chips = [...history, ...SUGGESTIONS.filter((s) => !history.includes(s))].slice(0, 6);

  return (
    <section className="rounded-2xl border border-ink-200/70 bg-surface p-5">
      <div className="flex items-center gap-4">
        <span
          aria-hidden
          className={cn(
            "relative flex size-3 flex-shrink-0 rounded-full",
            open ? "bg-leaf-500" : outsideHours ? "bg-saffron-500" : "bg-pepper-500",
          )}
        >
          {open && <span className="absolute inset-0 animate-ping rounded-full bg-leaf-500 opacity-50" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[22px] font-bold leading-7 tracking-[-0.01em] text-ink-900">{title}</h2>
          <p className="mt-0.5 text-[15px] leading-5 text-ink-500">{subtitle}</p>
        </div>
        <button
          role="switch"
          aria-checked={acceptsOrders}
          aria-label={acceptsOrders ? "Close store" : "Open store"}
          disabled={saving}
          onClick={() => (acceptsOrders ? setClosing((c) => !c) : persist(true, ""))}
          className={cn(
            "relative h-[34px] w-[58px] flex-shrink-0 rounded-full transition-colors duration-200 ease-out disabled:opacity-60 cursor-pointer",
            acceptsOrders ? "bg-brand" : "bg-ink-200",
          )}
        >
          <span
            className={cn(
              "absolute top-[3px] left-[3px] size-7 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-transform duration-200 ease-out",
              acceptsOrders && "translate-x-6",
            )}
          />
        </button>
      </div>

      {outsideHours && (
        <p className="mt-4 rounded-xl bg-saffron-50 px-3.5 py-2.5 text-sm leading-5 text-ink-700">
          You&rsquo;re set to take orders, but it&rsquo;s outside your opening hours. Change them in Settings.
        </p>
      )}

      {closing && (
        <div className="mt-5 space-y-3 border-t border-ink-100 pt-4">
          <p className="text-[15px] font-semibold text-ink-900">What should customers see?</p>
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
          <div className="flex gap-2">
            <button
              onClick={() => persist(false, message)}
              disabled={saving}
              className="flex h-12 flex-1 items-center justify-center rounded-xl bg-danger text-[15px] font-semibold text-on-danger hover:bg-danger-hover disabled:bg-ink-100 disabled:text-ink-400 cursor-pointer"
            >
              {saving ? "Closing…" : "Close store"}
            </button>
            <button
              onClick={() => setClosing(false)}
              disabled={saving}
              className="h-12 rounded-xl px-5 text-[15px] font-semibold text-leaf-700 ring-1 ring-inset ring-leaf-700/80 hover:bg-leaf-50 cursor-pointer"
            >
              Stay open
            </button>
          </div>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-pepper-600">{error}</p>}
    </section>
  );
}
