"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@foodo/ui";
import { formatKobo } from "@foodo/utils";
import { Switch } from "./payout-controls";

export interface AdminWithdrawals {
  /** False until FossaPay's key is set on the server. */
  configured: boolean;
  enabled: boolean;
  /** What FossaPay can send right now; null when it couldn't be read. */
  floatKobo: number | null;
  restaurants: { id: string; name: string; enabled: boolean; owedKobo: number; hasBank: boolean }[];
  recent: {
    id: string;
    restaurant: string;
    amountKobo: number;
    status: "processing" | "paid" | "failed";
    reference: string;
    createdAt: string;
  }[];
}

const STATUS = {
  processing: { label: "On its way", tone: "text-saffron-700" },
  paid: { label: "Paid", tone: "text-success-600" },
  failed: { label: "Failed, money back", tone: "text-pepper-600" },
};

export function WithdrawalsPanel({ data }: { data: AdminWithdrawals }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function set(enabled: boolean, restaurantId?: string) {
    setBusy(restaurantId ?? "all");
    setError(null);
    try {
      const res = await fetch("/api/admin/withdrawals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, restaurant_id: restaurantId }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "That didn’t save. Try again.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "That didn’t save. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const couldTake = data.restaurants.filter((r) => r.enabled).reduce((sum, r) => sum + Math.max(r.owedKobo, 0), 0);
  const short = data.floatKobo !== null && couldTake > data.floatKobo;
  const card = "rounded-3xl border border-ink-200/70 bg-surface";

  return (
    <div className="grid grid-cols-1 gap-4">
      {!data.configured && (
        <p className="rounded-2xl bg-saffron-100 px-4 py-3 text-sm text-ink-900">
          FossaPay isn’t connected yet. Add its key to the server before turning withdrawals on.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-2xl bg-pepper-50 px-4 py-3 text-sm text-ink-900">
          {error}
        </p>
      )}

      <section className={cn(card, "p-5")}>
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ink-900">Withdrawals</h2>
            <p className="mt-0.5 text-sm text-ink-500">Turning this off stops every withdrawal at once. Balances don’t change.</p>
          </div>
          <Switch
            label="Withdrawals for everyone"
            on={data.enabled}
            disabled={busy !== null || (!data.configured && !data.enabled)}
            onClick={() => void set(!data.enabled)}
          />
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-ink-100 pt-4">
          <div>
            <dt className="text-[13px] text-ink-500">In FossaPay</dt>
            <dd className="font-display text-xl font-bold tabular-nums text-ink-900">
              {data.floatKobo === null ? "—" : formatKobo(data.floatKobo)}
            </dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-500">Restaurants could withdraw up to</dt>
            <dd className="font-display text-xl font-bold tabular-nums text-ink-900">{formatKobo(couldTake)}</dd>
          </div>
        </dl>
        {short && <p className="mt-3 text-sm font-medium text-pepper-600">Top up FossaPay. It can’t cover every withdrawal.</p>}
        <p className="mt-3 text-[13px] text-ink-500">This FossaPay account is shared with Shago, so some of this money may be Shago’s.</p>
      </section>

      <section className={card}>
        <h2 className="px-5 pt-4 text-[15px] font-semibold text-ink-900">Who can withdraw</h2>
        <ul className="mt-2 divide-y divide-ink-100">
          {data.restaurants.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-4 px-5 py-3">
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-medium text-ink-900">{r.name}</span>
                <span className="block text-[13px] text-ink-500">
                  {formatKobo(r.owedKobo)} in wallet{!r.hasBank && " · no bank account"}
                </span>
              </span>
              <Switch
                label={`Withdrawals for ${r.name}`}
                on={r.enabled}
                disabled={busy !== null || (!r.hasBank && !r.enabled)}
                onClick={() => void set(!r.enabled, r.id)}
              />
            </li>
          ))}
        </ul>
      </section>

      <section className={card}>
        <h2 className="px-5 pt-4 text-[15px] font-semibold text-ink-900">Latest withdrawals</h2>
        {data.recent.length === 0 ? (
          <p className="px-5 pb-5 pt-2 text-sm text-ink-500">None yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-ink-100">
            {data.recent.map((w) => (
              <li key={w.id} className="flex items-center justify-between gap-4 px-5 py-3">
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium text-ink-900">{w.restaurant}</span>
                  <span className="block truncate text-[13px] text-ink-500">
                    {new Date(w.createdAt).toLocaleString("en-GB", {
                      timeZone: "Africa/Lagos",
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}{" "}
                    · {w.reference}
                  </span>
                </span>
                <span className="flex-shrink-0 text-right">
                  <span className="block text-[15px] font-semibold tabular-nums text-ink-900">{formatKobo(w.amountKobo)}</span>
                  <span className={cn("block text-[13px] font-medium", STATUS[w.status].tone)}>{STATUS[w.status].label}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
