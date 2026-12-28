"use client";

import { useId, useState } from "react";
import { Check, Landmark } from "lucide-react";
import { cn } from "@foodo/ui";
import type { SettingsRow } from "@/lib/settings-form";
import { Card, ErrorNote, TextField, inputCls, primaryBtn, quietBtn, useForm } from "./ui";

type Bank = { code: string; name: string };
type BankPatch = Pick<SettingsRow, "bank_code" | "bank_account_number" | "bank_account_name" | "paystack_recipient_code" | "monnify_bank_verified_at">;

export function PayoutsSection({ store, banks, bankName, onBank }: {
  store: SettingsRow;
  banks: Bank[];
  bankName: string | null;
  onBank: (patch: BankPatch) => void;
}) {
  const { form, set, error } = useForm();
  return (
    <>
      <BankAccount store={store} banks={banks} bankName={bankName} onBank={onBank} />
      <Card title="VAT" note="Added to the food total at checkout. Leave it empty if you don’t charge VAT.">
        <TextField label="VAT rate" after="%" inputMode="decimal" placeholder="7.5" value={form.vat} onChange={(v) => set("vat", v)} error={error("vat")} />
      </Card>
    </>
  );
}

function BankAccount({ store, banks, bankName, onBank }: Parameters<typeof PayoutsSection>[0]) {
  const has = !!store.bank_account_number;
  const [editing, setEditing] = useState(false);
  const [code, setCode] = useState("");
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [done, setDone] = useState(false);
  const bankField = useId();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!code) return setProblem("Choose your bank.");
    if (number.length !== 10) return setProblem("Your account number should be 10 digits.");
    setBusy(true);
    setProblem("");
    try {
      const res = await fetch("/api/merchant/banking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurant_id: store.id, bank_code: code, account_number: number }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        setProblem(
          res.status === 422
            ? "We couldn’t find that account. Check the bank and the number."
            : "We couldn’t save your account. Nothing has changed. Try again.",
        );
      } else {
        onBank(data);
        setEditing(false);
        setCode("");
        setNumber("");
        setDone(true);
      }
    } catch {
      setProblem("We couldn’t reach Foodo. Check your connection and try again.");
    }
    setBusy(false);
  }

  const verified = store.paystack_recipient_code || store.monnify_bank_verified_at;

  return (
    <Card id="bank-account" title="Bank account" note="Where we send your money.">
      {has && (
        <div className="flex items-center gap-3.5 rounded-2xl bg-ink-50 p-4">
          <span className="flex size-11 flex-shrink-0 items-center justify-center rounded-full bg-surface text-leaf-700">
            <Landmark size={20} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold text-ink-900">{store.bank_account_name}</p>
            <p className="text-[14px] tabular-nums text-ink-500">
              {[bankName, store.bank_account_number].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
      )}
      {has && !editing && (
        <p role="status" className={cn("flex items-center gap-1.5 text-[14px]", verified ? "text-success-700" : "text-ink-500")}>
          {verified && <Check size={16} />}
          {done ? "Saved. Your next payout goes here." : verified ? "Checked with your bank." : "Not checked with your bank yet."}
        </p>
      )}

      {!has && !editing && (
        <p className="text-[15px] leading-6 text-ink-700">Add an account so we can pay you.</p>
      )}

      {editing ? (
        <form onSubmit={save} noValidate className="space-y-4">
          {banks.length === 0 ? (
            <ErrorNote>We couldn’t load the list of banks. Refresh the page to try again.</ErrorNote>
          ) : (
            <div>
              <label htmlFor={bankField} className="mb-1.5 block text-[14px] font-medium text-ink-700">Bank</label>
              <select id={bankField} value={code} onChange={(e) => setCode(e.target.value)} className={cn(inputCls, "cursor-pointer")}>
                <option value="">Choose your bank</option>
                {banks.map((b) => (
                  <option key={b.code} value={b.code}>{b.name}</option>
                ))}
              </select>
            </div>
          )}
          <TextField
            label="Account number"
            inputMode="numeric"
            autoComplete="off"
            maxLength={10}
            value={number}
            onChange={(v) => setNumber(v.replace(/\D/g, "").slice(0, 10))}
            hint="10 digits. We’ll check the name with your bank."
          />
          {problem && <ErrorNote>{problem}</ErrorNote>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy || banks.length === 0} className={primaryBtn}>{busy ? "Checking…" : "Save account"}</button>
            <button type="button" disabled={busy} onClick={() => { setEditing(false); setProblem(""); }} className={quietBtn}>Cancel</button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => { setEditing(true); setDone(false); }} className={has ? quietBtn : primaryBtn}>
          {has ? "Change account" : "Add bank account"}
        </button>
      )}
    </Card>
  );
}
