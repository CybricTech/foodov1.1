"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { formatKobo } from "@foodo/utils";
import { maxWithdrawable, typedNaira, withdrawalProblem, type WithdrawTerms } from "@/lib/wallet/withdraw-rules";
import { Sheet } from "../wallet-client";

type Sent = { id: string; status: "processing" | "paid" | "failed"; amount_kobo: number; failure_reason: string | null };

const PRIMARY =
  "flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-brand text-[16px] font-bold text-on-brand transition-colors hover:bg-brand-hover disabled:cursor-default disabled:opacity-45";

/** Amount, what it costs, where it goes. Then what happened to it, live. */
export function WithdrawSheet({
  availableKobo,
  terms,
  bankAccount,
  onClose,
}: {
  availableKobo: number;
  terms: WithdrawTerms;
  bankAccount: { name: string | null; last4: string };
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  // One key per attempt: a retry after a lost connection is the same withdrawal.
  const attempt = useRef<{ key: string; amountKobo: number } | null>(null);

  const max = maxWithdrawable(availableKobo, terms.feeKobo);
  const amountKobo = typedNaira(text);
  const problem = text ? withdrawalProblem(amountKobo, availableKobo, terms) : null;
  const ready = text !== "" && problem === null;

  // Ask where it is every few seconds, for a couple of minutes.
  const waitingFor = sent?.status === "processing" ? sent.id : null;
  useEffect(() => {
    if (!waitingFor) return;
    let asked = 0;
    const timer = setInterval(async () => {
      if (++asked > 30) return clearInterval(timer);
      const res = await fetch(`/api/merchant/wallet/withdraw/${waitingFor}`).catch(() => null);
      const body = res?.ok ? await res.json().catch(() => null) : null;
      if (body?.withdrawal) setSent(body.withdrawal);
    }, 4000);
    return () => clearInterval(timer);
  }, [waitingFor]);

  async function withdraw() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    if (attempt.current?.amountKobo !== amountKobo) attempt.current = { key: crypto.randomUUID(), amountKobo };
    try {
      const res = await fetch("/api/merchant/wallet/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount_kobo: amountKobo, key: attempt.current.key }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.withdrawal) setSent(body.withdrawal);
      else setError(body?.error ?? "Something went wrong. Try again: you won’t be charged twice.");
    } catch {
      setError("You’re offline. Try again: you won’t be charged twice.");
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    const view = {
      processing: { title: "On its way", body: `${formatKobo(sent.amount_kobo)} is going to ••${bankAccount.last4}. You can close this.` },
      paid: { title: "Sent", body: `${formatKobo(sent.amount_kobo)} is in ••${bankAccount.last4}.` },
      failed: { title: "It didn’t go through", body: "The money is back in your wallet. Try again in a little while." },
    }[sent.status];
    return (
      <Sheet title="Withdraw" onClose={onClose}>
        <div className="flex flex-col items-center py-6 text-center" role="status">
          <span
            className={
              sent.status === "failed"
                ? "flex size-16 items-center justify-center rounded-full bg-pepper-50 text-pepper-600"
                : "flex size-16 items-center justify-center rounded-full bg-leaf-50 text-leaf-700"
            }
          >
            {sent.status === "processing" ? <Loader2 size={30} className="animate-spin" /> : sent.status === "paid" ? <Check size={30} /> : <X size={30} />}
          </span>
          <p className="mt-4 font-display text-2xl font-bold text-ink-900">{view.title}</p>
          <p className="mt-1 max-w-xs text-[15px] text-ink-600">{view.body}</p>
        </div>
        <button onClick={onClose} className={PRIMARY}>
          Done
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet title="Withdraw" subtitle={`${formatKobo(availableKobo)} available`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void withdraw();
        }}
      >
        <label htmlFor="withdraw-amount" className="text-[13px] font-semibold text-ink-600">
          Amount
        </label>
        <div className="mt-1.5 flex h-16 items-center gap-2 rounded-2xl bg-ink-50 px-4 ring-1 ring-inset ring-ink-200 focus-within:ring-2 focus-within:ring-brand">
          <span className="font-display text-[26px] font-bold text-ink-500">₦</span>
          <input
            id="withdraw-amount"
            inputMode="numeric"
            autoComplete="off"
            autoFocus
            placeholder="0"
            value={text}
            disabled={busy}
            aria-invalid={Boolean(problem)}
            aria-describedby="withdraw-help"
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 10);
              setText(digits ? Number(digits).toLocaleString("en-NG") : "");
              setError(null);
            }}
            className="w-full min-w-0 !bg-transparent font-display text-[28px] font-bold tabular-nums text-ink-900 outline-none placeholder:text-ink-300 focus-visible:outline-none"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setText((max / 100).toLocaleString("en-NG"));
              setError(null);
            }}
            className="h-9 flex-shrink-0 cursor-pointer rounded-full bg-surface px-3.5 text-[13px] font-semibold text-leaf-700 ring-1 ring-inset ring-ink-200"
          >
            All
          </button>
        </div>
        <p id="withdraw-help" className={problem ? "mt-2 text-[13px] text-pepper-600" : "mt-2 text-[13px] text-ink-500"}>
          {problem ?? `From ${formatKobo(terms.minKobo)}. Any kobo stay in your wallet.`}
        </p>

        <dl className="my-5 grid gap-2.5 rounded-2xl bg-ink-50 px-4 py-3.5 text-[14px]">
          {[
            ["To", `${bankAccount.name ? `${bankAccount.name} ` : ""}••${bankAccount.last4}`],
            ["Fee", formatKobo(terms.feeKobo)],
            ["Leaves your wallet", ready ? formatKobo(amountKobo + terms.feeKobo) : "—"],
          ].map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4">
              <dt className="flex-shrink-0 text-ink-600">{k}</dt>
              <dd className="text-right font-semibold tabular-nums text-ink-900">{v}</dd>
            </div>
          ))}
        </dl>

        {error && (
          <p role="alert" className="mb-4 rounded-2xl bg-pepper-50 px-4 py-3 text-[14px] text-ink-900">
            {error}
          </p>
        )}
        <button type="submit" disabled={!ready || busy} className={PRIMARY}>
          {busy && <Loader2 size={18} className="animate-spin" />}
          {busy ? "Sending" : ready ? `Withdraw ${formatKobo(amountKobo)}` : "Withdraw"}
        </button>
      </form>
    </Sheet>
  );
}
