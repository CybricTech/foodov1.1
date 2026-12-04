"use client";

/**
 * The stamp card tab in Marketing: how it's doing, who is close to a reward,
 * what customers see, and the settings.
 *
 * One program per restaurant. Writes go through the browser Supabase client
 * under the loyalty_programs_merchant RLS policy (own restaurant only).
 * formatLoyaltyReward keeps the preview identical to what customers see.
 */
import { useMemo, useState } from "react";
import { Check, Loader2, MessageCircle, Search, X } from "lucide-react";
import { cn } from "@foodo/ui";
import { createBrowserClient } from "@/lib/supabase/client";
import { formatLoyaltyReward } from "@foodo/utils";
import type { LoyaltyProgram } from "@foodo/database";
import { StampGrid } from "@/components/storefront/loyalty-progress-card";
import { initials, whatsappNumber } from "@/lib/customers/customer-insights";
import { stampNudgeText } from "@/lib/marketing/offer-insights";

const BRAND_GRADIENT = "linear-gradient(140deg, #0A3D2E 0%, #0D5C45 55%, #1F8A66 100%)";

const INPUT =
  "h-11 w-full rounded-xl bg-surface px-3.5 text-[15px] text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-leaf-500";

/** Minimal menu item shape used by the loyalty item pickers. */
export type LoyaltyMenuItem = {
  id: string;
  name: string;
  price_kobo: number;
  category_id: string | null;
  is_available: boolean;
};

/** How the stamp card is doing, worked out on the server. */
export type LoyaltyStanding = {
  collecting: number;
  ready: number;
  claimed: number;
  close: Array<{ phone: string; balance: number; toGo: number; name: string | null }>;
  closeTotal: number;
};

const REWARD_TYPES: { value: string; label: string }[] = [
  { value: "free_delivery", label: "Free delivery" },
  { value: "free_item", label: "A free dish" },
  { value: "percentage", label: "% off the order" },
  { value: "fixed", label: "₦ off the order" },
];

type FormState = {
  is_active: boolean;
  stamps_required: string;
  earn_min_order_naira: string;
  earn_scope: string; // "order" | "item"
  earn_item_ids: string[];
  reward_type: string;
  reward_value: string; // percent, or naira for fixed
  reward_max_discount_naira: string;
  reward_item_ids: string[];
  reward_label: string;
};

function toForm(p: LoyaltyProgram | null): FormState {
  return {
    is_active: p?.is_active ?? false,
    stamps_required: String(p?.stamps_required ?? 10),
    earn_min_order_naira: p?.earn_min_order_kobo ? String(p.earn_min_order_kobo / 100) : "",
    earn_scope: p?.earn_scope ?? "order",
    earn_item_ids: p?.earn_item_ids ?? [],
    reward_type: p?.reward_type ?? "free_delivery",
    reward_value:
      p?.reward_type === "fixed" && p.reward_value != null
        ? String(p.reward_value / 100)
        : p?.reward_value != null
          ? String(p.reward_value)
          : "",
    reward_max_discount_naira: p?.reward_max_discount_kobo ? String(p.reward_max_discount_kobo / 100) : "",
    reward_item_ids: p?.reward_item_ids ?? [],
    reward_label: p?.reward_label ?? "",
  };
}

export function LoyaltyConfig({
  restaurantId,
  restaurantName,
  storeUrl,
  initialProgram,
  standing,
  menuItems,
}: {
  restaurantId: string;
  restaurantName: string;
  storeUrl: string | null;
  initialProgram: LoyaltyProgram | null;
  standing: LoyaltyStanding | null;
  menuItems: LoyaltyMenuItem[];
}) {
  const supabase = useMemo(() => createBrowserClient(), []);
  const [program, setProgram] = useState<LoyaltyProgram | null>(initialProgram);
  const [form, setForm] = useState<FormState>(toForm(initialProgram));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedAt, setSavedAt] = useState(0);

  const usesValue = form.reward_type === "percentage" || form.reward_type === "fixed";
  const stampsNum = parseInt(form.stamps_required, 10) || 0;
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(program));

  const previewLabel = useMemo(
    () =>
      formatLoyaltyReward({
        reward_type: form.reward_type,
        reward_value:
          form.reward_type === "fixed"
            ? Math.round((parseFloat(form.reward_value) || 0) * 100)
            : parseInt(form.reward_value, 10) || 0,
        reward_label: form.reward_label || null,
      }),
    [form.reward_type, form.reward_value, form.reward_label],
  );

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function toggleId(key: "earn_item_ids" | "reward_item_ids", id: string) {
    setForm((f) => ({
      ...f,
      [key]: f[key].includes(id) ? f[key].filter((x) => x !== id) : [...f[key], id],
    }));
  }

  async function save() {
    setError("");
    const stamps = parseInt(form.stamps_required, 10);
    if (!stamps || stamps < 2 || stamps > 100) {
      setError("A card needs between 2 and 100 stamps.");
      return;
    }
    if (form.reward_type === "percentage") {
      const v = parseInt(form.reward_value, 10);
      if (!v || v < 1 || v > 100) {
        setError("Enter a percentage from 1 to 100.");
        return;
      }
    }
    if (form.reward_type === "fixed" && !(parseFloat(form.reward_value) > 0)) {
      setError("Enter how much to take off.");
      return;
    }

    const payload = {
      restaurant_id: restaurantId,
      is_active: form.is_active,
      stamps_required: stamps,
      earn_min_order_kobo: form.earn_min_order_naira
        ? Math.round(parseFloat(form.earn_min_order_naira) * 100) || 0
        : 0,
      reward_type: form.reward_type,
      reward_value:
        form.reward_type === "percentage"
          ? parseInt(form.reward_value, 10)
          : form.reward_type === "fixed"
            ? Math.round(parseFloat(form.reward_value) * 100)
            : null,
      reward_max_discount_kobo:
        form.reward_type === "percentage" && form.reward_max_discount_naira
          ? Math.round(parseFloat(form.reward_max_discount_naira) * 100)
          : null,
      reward_label: form.reward_label.trim() || null,
      earn_scope: form.earn_scope,
      earn_item_ids: form.earn_scope === "item" ? form.earn_item_ids : [],
      reward_item_ids: form.reward_type === "free_item" ? form.reward_item_ids : [],
    };

    setSaving(true);
    try {
      const { data, error: e } = await supabase
        .from("loyalty_programs")
        .upsert(payload, { onConflict: "restaurant_id" })
        .select("*")
        .single();
      if (e) throw e;
      setProgram(data as LoyaltyProgram);
      setForm(toForm(data as LoyaltyProgram));
      setSavedAt(Date.now());
    } catch {
      setError("We couldn’t save your stamp card. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const justSaved = savedAt > 0 && Date.now() - savedAt < 4000 && !dirty;
  const hasActivity = standing && (standing.collecting > 0 || standing.claimed > 0);
  const savedReward = program ? formatLoyaltyReward(program) : previewLabel;

  return (
    <div className="mt-5 space-y-6">
      {hasActivity && (
        <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-3xl bg-ink-100 ring-1 ring-ink-200/70">
          {[
            ["Collecting", standing.collecting],
            ["Reward ready", standing.ready],
            ["Claimed", standing.claimed],
          ].map(([label, value]) => (
            <div key={label} className="bg-surface px-4 py-3.5">
              <dt className="text-[12px] text-ink-500">{label}</dt>
              <dd className="mt-0.5 font-display text-[22px] font-bold tabular-nums text-ink-900">
                {Number(value).toLocaleString()}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {/* E — closest to a reward */}
      {standing && standing.close.length > 0 && program && (
        <section>
          <h2 className="mb-2 text-[13px] font-semibold text-ink-500">Closest to a reward</h2>
          <ul className="overflow-hidden rounded-3xl border border-ink-200/70 bg-surface divide-y divide-ink-100">
            {standing.close.map((c) => {
              const wa = whatsappNumber(c.phone);
              const text =
                storeUrl &&
                stampNudgeText({
                  firstName: c.name?.trim().split(/\s+/)[0] ?? null,
                  toGo: c.toGo,
                  reward: savedReward,
                  restaurantName,
                  url: storeUrl,
                });
              return (
                <li key={c.phone} className="flex min-h-[64px] items-center gap-3 px-4 py-3">
                  <span
                    aria-hidden="true"
                    className="flex size-10 flex-shrink-0 items-center justify-center rounded-full bg-leaf-50 text-[14px] font-bold text-leaf-700"
                  >
                    {initials(c.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-ink-900">{c.name ?? c.phone}</span>
                    <span className="block text-[13px] text-ink-500">
                      {c.toGo === 0 ? (
                        <span className="font-semibold text-leaf-700">Reward ready</span>
                      ) : (
                        <>
                          <span className="font-semibold text-ink-800">
                            {c.toGo === 1 ? "1 stamp" : `${c.toGo} stamps`} to go
                          </span>{" "}
                          · {c.balance} of {program.stamps_required}
                        </>
                      )}
                    </span>
                  </span>
                  {wa && text && (
                    <a
                      href={`https://wa.me/${wa}?text=${encodeURIComponent(text)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Message ${c.name ?? c.phone} on WhatsApp`}
                      className="flex h-9 flex-shrink-0 items-center gap-1.5 rounded-full bg-surface px-3 text-[14px] font-semibold text-ink-900 ring-1 ring-inset ring-ink-200 transition-colors hover:bg-ink-50"
                    >
                      <MessageCircle size={16} />
                      <span className="hidden sm:inline">WhatsApp</span>
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
          {standing.closeTotal > standing.close.length && (
            <p className="mt-2 px-1 text-[13px] text-ink-500">
              and {standing.closeTotal - standing.close.length} more close to a reward
            </p>
          )}
        </section>
      )}

      {/* What customers see */}
      <section>
        <h2 className="mb-2 text-[13px] font-semibold text-ink-500">What customers see</h2>
        <div
          className="relative overflow-hidden rounded-3xl p-5 text-white md:max-w-md"
          style={{ background: BRAND_GRADIENT }}
        >
          <div
            className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full"
            style={{ background: "rgba(255,255,255,0.07)" }}
          />
          <div className="relative">
            <div className="flex items-center justify-between gap-3">
              <p className="font-display text-[20px] font-bold leading-tight">
                Collect {stampsNum || "—"} stamps
              </p>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[12px] font-semibold",
                  form.is_active ? "bg-white text-[#0D5C45]" : "bg-white/15 text-white/80",
                )}
              >
                {form.is_active ? "On" : "Off"}
              </span>
            </div>
            <p className="mt-1 text-[14px] text-white/75">
              Reward: <span className="font-semibold text-white">{previewLabel}</span>
            </p>
            <div className="mt-4">
              <StampGrid required={stampsNum} filled={0} variant="dark" />
            </div>
          </div>
        </div>
      </section>

      {/* Settings */}
      <section className="rounded-3xl border border-ink-200/70 bg-surface">
        <label className="flex cursor-pointer items-center justify-between gap-4 px-5 py-4">
          <span>
            <span className="block text-[15px] font-semibold text-ink-900">Stamp card</span>
            <span className="mt-0.5 block text-[13px] text-ink-500">
              Customers get a stamp on every paid order. Their phone number is their card.
            </span>
          </span>
          <button
            type="button"
            onClick={() => set("is_active", !form.is_active)}
            className={cn(
              "relative h-7 w-12 flex-shrink-0 rounded-full transition-colors cursor-pointer",
              form.is_active ? "bg-brand" : "bg-ink-200",
            )}
            role="switch"
            aria-checked={form.is_active}
            aria-label="Stamp card on"
          >
            <span
              className={cn(
                "absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-sm transition-transform",
                form.is_active && "translate-x-5",
              )}
            />
          </button>
        </label>

        <div className="space-y-4 border-t border-ink-100 px-5 py-5">
          <h3 className="text-[15px] font-semibold text-ink-900">How they earn</h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Stamps for a reward">
              <input
                type="number"
                min={2}
                max={100}
                inputMode="numeric"
                value={form.stamps_required}
                onChange={(e) => set("stamps_required", e.target.value)}
                className={INPUT}
                placeholder="10"
              />
            </Field>
            <Field label="Smallest order">
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] text-ink-400">
                  ₦
                </span>
                <input
                  type="number"
                  min={0}
                  inputMode="decimal"
                  value={form.earn_min_order_naira}
                  onChange={(e) => set("earn_min_order_naira", e.target.value)}
                  className={cn(INPUT, "pl-8")}
                  placeholder="Any amount"
                />
              </div>
            </Field>
          </div>
          <Field label="What earns a stamp">
            <div className="grid grid-cols-2 gap-2">
              <Choice active={form.earn_scope === "order"} onClick={() => set("earn_scope", "order")}>
                Any order
              </Choice>
              <Choice active={form.earn_scope === "item"} onClick={() => set("earn_scope", "item")}>
                Certain dishes
              </Choice>
            </div>
          </Field>
          {form.earn_scope === "item" && (
            <Field label="Each of these earns a stamp">
              <ItemPicker
                items={menuItems}
                selected={form.earn_item_ids}
                onToggle={(id) => toggleId("earn_item_ids", id)}
                emptyHint="Add dishes to your menu first."
              />
            </Field>
          )}
        </div>

        <div className="space-y-4 border-t border-ink-100 px-5 py-5">
          <h3 className="text-[15px] font-semibold text-ink-900">The reward</h3>
          <div className="grid grid-cols-2 gap-2">
            {REWARD_TYPES.map((r) => (
              <Choice key={r.value} active={form.reward_type === r.value} onClick={() => set("reward_type", r.value)}>
                {r.label}
              </Choice>
            ))}
          </div>

          {form.reward_type === "free_item" && (
            <Field label="Which dish is free">
              <ItemPicker
                items={menuItems}
                selected={form.reward_item_ids}
                onToggle={(id) => toggleId("reward_item_ids", id)}
                emptyHint="Add dishes to your menu first."
              />
            </Field>
          )}

          {usesValue && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={form.reward_type === "percentage" ? "Percent off" : "Amount off"}>
                <input
                  type="number"
                  min={0}
                  inputMode="decimal"
                  value={form.reward_value}
                  onChange={(e) => set("reward_value", e.target.value)}
                  className={INPUT}
                  placeholder={form.reward_type === "percentage" ? "20" : "1000"}
                />
              </Field>
              {form.reward_type === "percentage" && (
                <Field label="Most it can take off">
                  <input
                    type="number"
                    min={0}
                    inputMode="decimal"
                    value={form.reward_max_discount_naira}
                    onChange={(e) => set("reward_max_discount_naira", e.target.value)}
                    className={INPUT}
                    placeholder="No limit"
                  />
                </Field>
              )}
            </div>
          )}

          <Field label={form.reward_type === "free_item" ? "What to call it" : "What to call it (optional)"}>
            <input
              value={form.reward_label}
              onChange={(e) => set("reward_label", e.target.value)}
              className={INPUT}
              placeholder={form.reward_type === "free_item" ? "e.g. A free plate of jollof" : previewLabel}
            />
          </Field>
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-2xl bg-pepper-50 px-4 py-3 text-[14px] text-pepper-700">
          {error}
        </p>
      )}

      {/* Save: always reachable while there are changes. */}
      <div
        className={cn(
          "flex items-center gap-3",
          dirty && "sticky bottom-24 z-10 rounded-full bg-elevated p-1.5 pl-5 shadow-overlay md:bottom-6",
        )}
      >
        {dirty ? (
          <span className="flex-1 text-[14px] font-medium text-ink-700">You have unsaved changes</span>
        ) : justSaved ? (
          <span className="flex flex-1 items-center gap-1.5 text-[14px] font-semibold text-success-700">
            <Check size={16} strokeWidth={3} /> Saved
          </span>
        ) : (
          <span className="flex-1" />
        )}
        {(dirty || !program) && (
          <button
            onClick={save}
            disabled={saving}
            className="flex h-11 items-center gap-2 rounded-full bg-brand px-6 text-[15px] font-semibold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60 cursor-pointer"
          >
            {saving && <Loader2 size={16} className="animate-spin" />}
            {saving ? "Saving…" : program ? "Save" : "Save stamp card"}
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Parts                                                               */
/* ------------------------------------------------------------------ */

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <span className="mb-1.5 block text-[13px] font-medium text-ink-600">{label}</span>
      {children}
    </div>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "h-11 rounded-2xl px-3 text-[14px] font-semibold transition-colors cursor-pointer",
        active
          ? "bg-leaf-50 text-leaf-800 ring-2 ring-inset ring-leaf-500"
          : "bg-surface text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-ink-50",
      )}
    >
      {children}
    </button>
  );
}

/** Searchable multi-select of menu items; picked ones show as removable chips. */
function ItemPicker({
  items,
  selected,
  onToggle,
  emptyHint,
}: {
  items: LoyaltyMenuItem[];
  selected: string[];
  onToggle: (id: string) => void;
  emptyHint: string;
}) {
  const [query, setQuery] = useState("");

  if (items.length === 0) {
    return <p className="rounded-2xl bg-ink-50 px-4 py-3 text-[14px] text-ink-500">{emptyHint}</p>;
  }

  const selectedItems = items.filter((i) => selected.includes(i.id));
  const q = query.trim().toLowerCase();
  const filtered = q ? items.filter((i) => i.name.toLowerCase().includes(q)) : items;

  return (
    <div className="space-y-2.5">
      {selectedItems.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedItems.map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center gap-1.5 rounded-full bg-leaf-50 py-1 pl-3 pr-1.5 text-[13px] font-semibold text-leaf-700"
            >
              {item.name}
              <button
                type="button"
                onClick={() => onToggle(item.id)}
                aria-label={`Remove ${item.name}`}
                className="flex size-5 items-center justify-center rounded-full text-leaf-600 hover:bg-leaf-100 cursor-pointer"
              >
                <X size={12} strokeWidth={3} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl ring-1 ring-inset ring-ink-200">
        <div className="flex items-center gap-2 border-b border-ink-100 px-3.5 py-2.5">
          <Search size={15} className="flex-shrink-0 text-ink-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search your menu"
            className="w-full bg-transparent text-[15px] text-ink-900 placeholder:text-ink-400 focus:outline-none"
          />
        </div>
        <div className="max-h-52 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="px-4 py-4 text-center text-[14px] text-ink-500">Nothing matches “{query}”.</p>
          ) : (
            filtered.map((item) => {
              const on = selected.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onToggle(item.id)}
                  aria-pressed={on}
                  className={cn(
                    "flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer",
                    on ? "bg-leaf-50" : "hover:bg-ink-50",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-5 flex-shrink-0 items-center justify-center rounded-md transition-colors",
                      on ? "bg-brand" : "ring-1 ring-inset ring-ink-300",
                    )}
                  >
                    {on && <Check size={13} strokeWidth={3} className="text-on-brand" />}
                  </span>
                  <span className={cn("flex-1 truncate text-[15px]", on ? "font-semibold text-leaf-800" : "text-ink-900")}>
                    {item.name}
                    {!item.is_available && <span className="ml-1.5 text-[13px] text-ink-400">(sold out)</span>}
                  </span>
                  {item.price_kobo > 0 && (
                    <span className="flex-shrink-0 text-[13px] tabular-nums text-ink-500">
                      ₦{(item.price_kobo / 100).toLocaleString()}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
