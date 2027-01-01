"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  Check,
  ChevronRight,
  Copy,
  Download,
  Landmark,
  ReceiptText,
  X,
} from "lucide-react";
import { cn } from "@foodo/ui";
import {
  formatKobo,
  computeOrderNet,
  computePendingPayoutBreakdown,
  type PendingPayoutBreakdown,
} from "@foodo/utils";
import type { Withdrawing, WithdrawalView } from "@/lib/wallet/load-withdrawing";
import { maxWithdrawable } from "@/lib/wallet/withdraw-rules";
import { WithdrawSheet } from "./wallet/withdraw-sheet";
import {
  payoutDayLabel,
  payoutDayShort,
  splitPendingPayout,
} from "@/lib/wallet/payout-schedule";

/* ------------------------------------------------------------------ */
/*  Types                                                               */
/* ------------------------------------------------------------------ */

type TxnRow = {
  id: string;
  type: string;
  direction: string;
  amount_kobo: number;
  status: string;
  description: string | null;
  available_at: string | null;
  created_at: string;
  order_id: string | null;
};

type SettlementRow = {
  id: string;
  amount_kobo: number;
  status: string;
  settlement_type: string;
  bank_reference: string | null;
  receipt_url: string | null;
  period_date: string | null;
  order_count: number;
  gross_total_kobo: number;
  service_fee_total_kobo: number;
  merchant_charge_total_kobo: number;
  delivery_commission_kobo: number;
  paystack_transfer_code: string | null;
  paystack_transfer_ref: string | null;
  monnify_disbursement_reference?: string | null;
  monnify_transaction_reference?: string | null;
  failure_reason: string | null;
  initiated_at: string;
  paid_at: string | null;
  created_at: string;
};

type OrderRow = {
  id: string;
  order_number: string;
  subtotal_kobo: number;
  discount_kobo: number;
  delivery_fee_kobo: number;
  service_fee_kobo: number;
  vat_kobo: number;
  total_kobo: number;
  settlement_id: string | null;
  dispatch_type: string | null;
  fulfillment_type: string;
  status: string;
  created_at: string;
  /** True when this order's discount was a merchant-funded loyalty reward. */
  loyalty_redeemed?: boolean;
};

type Fees = { merchantChargePct: number; deliveryCommissionPct: number };

interface WalletClientProps {
  restaurantId: string;
  transactions: TxnRow[];
  settlements: SettlementRow[];
  orders: OrderRow[];
  /** Authoritative pending payout, recomputed server-side over ALL orders. */
  pendingBalanceKobo: number;
  /** Where payouts go; null when no account is saved yet. */
  bankAccount: { name: string | null; last4: string } | null;
  /** Set only when this merchant is paid automatically, so the date is a real promise. */
  schedule: { nextRun: number; followingRun: number; holdHours: number } | null;
  /** Set only when this merchant withdraws their own money. */
  withdrawing: Withdrawing | null;
  /** Server time, so dates read the same on server and client. */
  now: number;
  platformSettings: Fees;
}

const BANK_SETTINGS = "/dashboard/settings?section=payouts";

/* ------------------------------------------------------------------ */
/*  Helpers                                                             */
/* ------------------------------------------------------------------ */

const LAGOS = "Africa/Lagos";

const BALANCE_CARD =
  "relative overflow-hidden rounded-3xl bg-brand p-5 text-on-brand shadow-[0_12px_32px_-12px_rgba(13,92,69,0.55)] md:p-6";
const BALANCE_GLOW = {
  backgroundImage:
    "radial-gradient(120% 90% at 100% 0%, rgba(255,255,255,0.16), transparent 55%), radial-gradient(80% 70% at 0% 100%, rgba(0,0,0,0.18), transparent 60%)",
};

function lagosDayKey(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: LAGOS }).format(new Date(ms));
}

/** "Today", "Yesterday" or "Wed 2 Dec". */
function dayLabel(iso: string, now: number): string {
  const ms = new Date(iso).getTime();
  const key = lagosDayKey(ms);
  if (key === lagosDayKey(now)) return "Today";
  if (key === lagosDayKey(now - 86_400_000)) return "Yesterday";
  return shortDate(iso);
}

/** "Thu 3 Dec", the way Home writes dates. */
function shortDate(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: LAGOS,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("weekday")} ${get("day")} ${get("month")}`;
}

function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: LAGOS,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function groupBy<T>(items: T[], key: (t: T) => string): Array<{ label: string; items: T[] }> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    const list = groups.get(k);
    if (list) list.push(item);
    else groups.set(k, [item]);
  }
  return Array.from(groups, ([label, items]) => ({ label, items }));
}

function orderLabel(description: string | null, fallback: string | null): string {
  const match = description?.match(/#([A-Z0-9-]+)/);
  if (match) return `Order #${match[1]}`;
  if (fallback) return `Order #${fallback}`;
  return "Order";
}

/** A provider's reason as one sentence, with exactly one full stop. */
function sentence(text: string): string {
  return `${text.trim().replace(/[.\s]+$/, "")}.`;
}

function payoutReference(s: SettlementRow): string | null {
  return s.bank_reference ?? s.monnify_disbursement_reference ?? s.paystack_transfer_ref ?? null;
}

function payoutDate(s: SettlementRow): string {
  return s.paid_at ?? s.initiated_at ?? s.created_at;
}

/** Plain-language payout status. */
const PAYOUT_STATUS: Record<string, { label: string; tone: string }> = {
  paid: { label: "Paid", tone: "text-leaf-700" },
  processing: { label: "On the way", tone: "text-saffron-700" },
  pending: { label: "On the way", tone: "text-saffron-700" },
  failed: { label: "Didn’t go through", tone: "text-pepper-600" },
};

/** Plain-language status for one order's earnings. */
const EARNING_STATUS: Record<string, string> = {
  pending: "On hold",
  available: "In next payout",
  settled: "Paid",
};

/* ------------------------------------------------------------------ */
/*  Main component                                                      */
/* ------------------------------------------------------------------ */

type Entry =
  | { kind: "payout"; at: string; payout: SettlementRow }
  | { kind: "withdrawal"; at: string; withdrawal: WithdrawalView }
  | { kind: "earning"; at: string; earning: TxnRow };

type Filter = "all" | "orders" | "payouts";

export function WalletClient({
  transactions,
  settlements,
  orders,
  pendingBalanceKobo,
  bankAccount,
  schedule,
  withdrawing,
  now,
  platformSettings,
}: WalletClientProps) {
  const router = useRouter();
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [openPayout, setOpenPayout] = useState<SettlementRow | null>(null);
  const [showPending, setShowPending] = useState(false);

  const fees = platformSettings;

  const paid = useMemo(() => settlements.filter((s) => s.status === "paid"), [settlements]);
  // Money that reached the bank, however it was sent, newest first.
  const received = useMemo(
    () =>
      [
        ...paid.map((s) => ({ at: payoutDate(s), kobo: s.amount_kobo })),
        ...(withdrawing?.withdrawals ?? [])
          .filter((w) => w.status === "paid")
          .map((w) => ({ at: w.paid_at ?? w.created_at, kobo: w.amount_kobo })),
      ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    [paid, withdrawing],
  );
  const paidToDate = received.reduce((sum, r) => sum + r.kobo, 0);
  const lastPaid = received[0] ?? null;
  const firstPaid = received[received.length - 1] ?? null;

  // Every billable order not yet attached to a payout. The headline stays the
  // authoritative server balance; these itemise it.
  const pendingOrders = useMemo(() => orders.filter((o) => !o.settlement_id), [orders]);
  const pendingBreakdown = useMemo(
    () => computePendingPayoutBreakdown(pendingOrders, fees),
    [pendingOrders, fees],
  );

  const split = useMemo(() => {
    if (!schedule) return null;
    return splitPendingPayout(
      pendingOrders.map((o) => ({
        createdAt: new Date(o.created_at).getTime(),
        netKobo: computeOrderNet(o, fees).net,
      })),
      pendingBalanceKobo,
      schedule.nextRun,
      schedule.holdHours,
    );
  }, [schedule, pendingOrders, pendingBalanceKobo, fees]);

  const ordersBySettlement = useMemo(() => {
    const map: Record<string, OrderRow[]> = {};
    for (const o of orders) {
      if (!o.settlement_id) continue;
      (map[o.settlement_id] ??= []).push(o);
    }
    for (const list of Object.values(map)) {
      list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }
    return map;
  }, [orders]);

  // One statement, newest first: money in from orders, money out to the bank.
  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = [
      ...settlements.map((s) => ({ kind: "payout" as const, at: payoutDate(s), payout: s })),
      ...(withdrawing?.withdrawals ?? []).map((w) => ({ kind: "withdrawal" as const, at: w.created_at, withdrawal: w })),
      ...transactions
        .filter((t) => t.type === "order_credit")
        .map((t) => ({ kind: "earning" as const, at: t.created_at, earning: t })),
    ];
    return list.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  }, [settlements, transactions, withdrawing]);
  const shown = entries.filter(
    (e) => filter === "all" || (filter === "orders" ? e.kind === "earning" : e.kind !== "earning"),
  );

  // A merchant who withdraws isn't waiting for a payout: an order's money is
  // either theirs to take or waiting on the delivery.
  const orderStatus = useMemo(() => new Map(orders.map((o) => [o.id, o.status])), [orders]);
  const earningStatus = (t: TxnRow): string => {
    const usual = EARNING_STATUS[t.status] ?? t.status;
    if (!withdrawing || t.status === "settled") return usual;
    const status = t.order_id ? orderStatus.get(t.order_id) : undefined;
    return !status ? usual : status === "delivered" ? "Delivered" : "Not delivered yet";
  };

  // Only the latest payout matters for the alert: a later success means it's sorted.
  const latest = settlements[0];
  const lastFailed = !withdrawing && latest?.status === "failed" ? latest : null;

  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12">
      <div className="mx-auto max-w-5xl px-4 md:px-8">
        <header className="pt-5 pb-4 md:pt-8">
          <h1 className="font-display text-[28px] font-extrabold leading-[34px] tracking-[-0.02em] text-ink-900 md:text-[34px] md:leading-10">
            Wallet
          </h1>
        </header>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:items-start md:gap-6">
          <div className="grid gap-3 md:sticky md:top-6">
            {!bankAccount ? (
              <Alert
                title="Add your bank account to get paid."
                body="We send your money there once it’s saved."
                action="Add bank account"
              />
            ) : (
              lastFailed && (
                <Alert
                  title={`Your payout on ${shortDate(payoutDate(lastFailed))} didn’t go through.`}
                  body={
                    lastFailed.failure_reason
                      ? `${sentence(lastFailed.failure_reason)} We’ll try again with your next payout.`
                      : "We’ll try again with your next payout."
                  }
                  action="Check bank details"
                />
              )
            )}

            {withdrawing ? (
              <AvailableCard
                withdrawing={withdrawing}
                bankAccount={bankAccount}
                onWithdraw={() => setWithdrawOpen(true)}
              />
            ) : (
              <BalanceCard
                balanceKobo={pendingBalanceKobo}
                bankAccount={bankAccount}
                schedule={schedule}
                split={split}
                now={now}
              />
            )}

            <QuickActions
              onBreakdown={pendingOrders.length > 0 ? () => setShowPending(true) : undefined}
              onExport={shown.length > 0 ? () => exportStatement(shown, earningStatus) : undefined}
            />

            <dl className="grid grid-cols-2 gap-3">
              <Stat
                label="Last payout"
                value={lastPaid ? <Amount kobo={lastPaid.kobo} /> : "—"}
                hint={lastPaid ? `Paid ${shortDate(lastPaid.at)}` : "None yet"}
              />
              <Stat
                label="Paid out so far"
                value={<Amount kobo={paidToDate} />}
                hint={firstPaid ? `Since ${shortDate(firstPaid.at).replace(/^\w+ /, "")}` : "None yet"}
              />
            </dl>
          </div>

          <section aria-labelledby="statement-title">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <h2 id="statement-title" className="text-[17px] font-bold text-ink-900">
                Transactions
              </h2>
              <div role="tablist" aria-label="Show" className="flex gap-1.5">
                {(
                  [
                    ["all", "All"],
                    ["orders", "Orders"],
                    ["payouts", "Payouts"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    role="tab"
                    aria-selected={filter === key}
                    onClick={() => setFilter(key)}
                    className={cn(
                      "h-8 rounded-full px-3.5 text-[13px] font-semibold transition-colors cursor-pointer",
                      filter === key
                        ? "bg-ink-900 text-canvas"
                        : "bg-surface text-ink-600 ring-1 ring-inset ring-ink-200 hover:bg-ink-50",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <Statement
              entries={shown}
              now={now}
              bankAccount={bankAccount}
              earningStatus={earningStatus}
              onOpen={setOpenPayout}
            />
          </section>
        </div>
      </div>

      {openPayout && (
        <PayoutSheet
          settlement={openPayout}
          orders={ordersBySettlement[openPayout.id] ?? []}
          fees={fees}
          bankAccount={bankAccount}
          onClose={() => setOpenPayout(null)}
        />
      )}
      {withdrawOpen && withdrawing && bankAccount && (
        <WithdrawSheet
          availableKobo={withdrawing.availableKobo}
          terms={withdrawing.terms}
          bankAccount={bankAccount}
          onClose={() => {
            setWithdrawOpen(false);
            router.refresh();
          }}
        />
      )}
      {showPending && (
        <PendingSheet
          breakdown={pendingBreakdown}
          balanceKobo={pendingBalanceKobo}
          takenKobo={withdrawing?.spentKobo ?? 0}
          orders={pendingOrders}
          fees={fees}
          onClose={() => setShowPending(false)}
        />
      )}
    </div>
  );
}

/** What can be withdrawn now, and what's still waiting on an order. */
function AvailableCard({
  withdrawing,
  bankAccount,
  onWithdraw,
}: {
  withdrawing: Withdrawing;
  bankAccount: WalletClientProps["bankAccount"];
  onWithdraw: () => void;
}) {
  const { availableKobo, holdingKobo, waitingKobo, onTheWayKobo, terms, pausedUntil } = withdrawing;
  const enough = maxWithdrawable(availableKobo, terms.feeKobo) >= terms.minKobo;
  const lines = [
    holdingKobo > 0 && { label: "Ready within 24 hours", kobo: holdingKobo },
    waitingKobo > 0 && { label: "From orders not delivered yet", kobo: waitingKobo },
    onTheWayKobo > 0 && { label: "On its way to your bank", kobo: onTheWayKobo },
  ].filter((l): l is { label: string; kobo: number } => Boolean(l));

  return (
    <section className={BALANCE_CARD} style={BALANCE_GLOW}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[14px] font-medium text-white/75">Available to withdraw</h2>
        {bankAccount && (
          <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-medium text-white/85">
            <Landmark size={13} /> ••{bankAccount.last4}
          </span>
        )}
      </div>
      <p className="mt-2 font-display text-[42px] font-extrabold leading-[46px] tracking-[-0.025em] tabular-nums">
        <Amount kobo={Math.max(availableKobo, 0)} koboClassName="text-[26px] tracking-normal text-white/80" />
      </p>
      {availableKobo < 0 && (
        <p className="mt-1 text-[14px] text-white/85">
          An order was refunded after you withdrew. Your next sales will cover {formatKobo(-availableKobo)}.
        </p>
      )}

      <button
        onClick={onWithdraw}
        disabled={!enough || !bankAccount || pausedUntil !== null}
        className="mt-4 h-12 w-full cursor-pointer rounded-full bg-white text-[16px] font-bold text-[#0d5c45] transition-opacity hover:opacity-90 disabled:cursor-default disabled:bg-white/20 disabled:text-white/80 disabled:hover:opacity-100"
      >
        Withdraw
      </button>
      {pausedUntil && (
        <p className="mt-2 text-center text-[13px] text-white/85">
          You changed your bank account. To keep your money safe, withdrawals open again {shortDate(pausedUntil)}, {timeOf(pausedUntil)}.
        </p>
      )}
      {!pausedUntil && !enough && availableKobo >= 0 && (
        <p className="mt-2 text-center text-[13px] text-white/75">
          You need {formatKobo(terms.minKobo + terms.feeKobo)}, which includes the {formatKobo(terms.feeKobo)} fee.
        </p>
      )}

      {lines.length > 0 && (
        <dl className="mt-4 grid gap-1.5 border-t border-white/15 pt-3 text-[14px]">
          {lines.map((l) => (
            <div key={l.label} className="flex items-baseline justify-between gap-3">
              <dt className="text-white/75">{l.label}</dt>
              <dd className="font-semibold tabular-nums">
                <Amount kobo={l.kobo} koboClassName="text-[0.8em]" />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

/** Naira with the kobo set smaller, the way banking apps write a balance. */
function Amount({ kobo, koboClassName = "text-[0.6em]" }: { kobo: number; koboClassName?: string }) {
  const [whole, fraction] = formatKobo(kobo).split(".");
  return (
    <>
      {whole}
      {fraction && <span className={koboClassName}>.{fraction}</span>}
    </>
  );
}

/* ------------------------------------------------------------------ */
/*  Balance                                                             */
/* ------------------------------------------------------------------ */

function BalanceCard({
  balanceKobo,
  bankAccount,
  schedule,
  split,
  now,
}: {
  balanceKobo: number;
  bankAccount: WalletClientProps["bankAccount"];
  schedule: WalletClientProps["schedule"];
  split: { nextKobo: number; laterKobo: number } | null;
  now: number;
}) {
  // If everything is still in the hold, the next run pays nothing: lead with the one after.
  const allHeld = split !== null && split.nextKobo === 0 && split.laterKobo > 0;
  const showSplit = split !== null && split.nextKobo > 0 && split.laterKobo > 0;
  const nextPct = showSplit ? Math.max(4, Math.round((split.nextKobo / balanceKobo) * 100)) : 100;

  return (
    <section
      className={BALANCE_CARD}
      style={BALANCE_GLOW}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[14px] font-medium text-white/75">Outstanding payout</h2>
        {bankAccount && (
          <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[12px] font-medium text-white/85">
            <Landmark size={13} /> ••{bankAccount.last4}
          </span>
        )}
      </div>

      <p className="mt-2 font-display text-[42px] font-extrabold leading-[46px] tracking-[-0.025em] tabular-nums">
        <Amount kobo={balanceKobo} koboClassName="text-[26px] tracking-normal text-white/80" />
      </p>

      {balanceKobo <= 0 ? (
        <p className="mt-1 text-[14px] text-white/75">New sales will show up here.</p>
      ) : schedule ? (
        <p className="mt-1 flex items-center gap-1.5 text-[14px] font-medium text-white/90">
          <CalendarClock size={16} />
          Next payout {payoutDayLabel(allHeld ? schedule.followingRun : schedule.nextRun, now)}
        </p>
      ) : (
        <p className="mt-1 text-[14px] text-white/75">Earned from paid orders, not yet sent to your bank.</p>
      )}

      {showSplit && schedule && (
        <div className="mt-5">
          <div className="flex h-1.5 overflow-hidden rounded-full bg-white/20" aria-hidden="true">
            <span className="h-full rounded-full bg-white" style={{ width: `${nextPct}%` }} />
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            <div>
              <dt className="flex items-center gap-1.5 text-[12px] text-white/70">
                <span className="size-1.5 rounded-full bg-white" />
                {payoutDayShort(schedule.nextRun, now)}
              </dt>
              <dd className="mt-0.5 text-[15px] font-semibold tabular-nums">
                <Amount kobo={split.nextKobo} />
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-1.5 text-[12px] text-white/70">
                <span className="size-1.5 rounded-full bg-white/40" />
                {payoutDayShort(schedule.followingRun, now)}
              </dt>
              <dd className="mt-0.5 text-[15px] font-semibold tabular-nums">
                <Amount kobo={split.laterKobo} />
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-[12px] leading-snug text-white/65">
            Orders join a payout once they’re {schedule.holdHours} hours old.
          </p>
        </div>
      )}
    </section>
  );
}

function QuickActions({ onBreakdown, onExport }: { onBreakdown?: () => void; onExport?: () => void }) {
  const actions = [
    { label: "Breakdown", Icon: ReceiptText, onClick: onBreakdown },
    { label: "Bank account", Icon: Landmark, href: BANK_SETTINGS },
    { label: "Statement", Icon: Download, onClick: onExport },
  ];
  const tile =
    "flex flex-col items-center gap-1.5 rounded-2xl bg-surface py-3 text-[13px] font-semibold text-ink-800 ring-1 ring-inset ring-ink-200/70 transition-colors";
  const icon = (Icon: typeof Landmark) => (
    <span className="flex size-10 items-center justify-center rounded-full bg-leaf-50 text-leaf-700">
      <Icon size={19} />
    </span>
  );
  return (
    <div className="grid grid-cols-3 gap-3">
      {actions.map(({ label, Icon, onClick, href }) =>
        href ? (
          <Link key={label} href={href} className={cn(tile, "hover:bg-ink-25")}>
            {icon(Icon)}
            {label}
          </Link>
        ) : (
          <button
            key={label}
            onClick={onClick}
            disabled={!onClick}
            className={cn(tile, "hover:bg-ink-25 cursor-pointer disabled:cursor-default disabled:opacity-45 disabled:hover:bg-surface")}
          >
            {icon(Icon)}
            {label}
          </button>
        ),
      )}
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint: string }) {
  return (
    <div className="rounded-2xl bg-surface px-4 py-3 ring-1 ring-inset ring-ink-200/70">
      <dt className="text-[13px] text-ink-500">{label}</dt>
      <dd className="mt-0.5 truncate font-display text-[19px] font-bold tabular-nums text-ink-900">{value}</dd>
      <dd className="text-[12px] text-ink-500">{hint}</dd>
    </div>
  );
}

function Alert({ title, body, action }: { title: string; body: string; action: string }) {
  return (
    <div role="alert" className="flex gap-3 rounded-2xl bg-pepper-50 px-4 py-3.5 ring-1 ring-inset ring-pepper-100">
      <AlertCircle size={20} className="mt-0.5 flex-shrink-0 text-pepper-600" />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-ink-900">{title}</p>
        <p className="mt-0.5 text-[13px] leading-snug text-ink-600">{body}</p>
        <Link
          href={BANK_SETTINGS}
          className="mt-2 inline-flex items-center gap-0.5 text-[14px] font-semibold text-pepper-700 hover:underline underline-offset-4"
        >
          {action} <ChevronRight size={16} />
        </Link>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Statement                                                           */
/* ------------------------------------------------------------------ */

function Statement({
  entries,
  now,
  bankAccount,
  earningStatus,
  onOpen,
}: {
  entries: Entry[];
  now: number;
  earningStatus: (t: TxnRow) => string;
  bankAccount: WalletClientProps["bankAccount"];
  onOpen: (s: SettlementRow) => void;
}) {
  if (entries.length === 0) {
    return (
      <div className="rounded-3xl border border-ink-200/70 bg-surface px-6 py-12 text-center">
        <p className="text-[15px] font-semibold text-ink-900">Nothing here yet</p>
        <p className="mt-1 text-[14px] text-ink-500">Paid orders and payouts will show up here.</p>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4">
      {groupBy(entries, (e) => dayLabel(e.at, now)).map(({ label, items }) => (
        <div key={label}>
          <h3 className="mb-1.5 px-1 text-[13px] font-semibold text-ink-500">{label}</h3>
          <ul className="overflow-hidden rounded-3xl border border-ink-200/70 bg-surface divide-y divide-ink-100">
            {items.map((e) =>
              e.kind === "payout" ? (
                <li key={e.payout.id}>
                  <PayoutRow payout={e.payout} bankAccount={bankAccount} onOpen={onOpen} />
                </li>
              ) : e.kind === "withdrawal" ? (
                <li key={e.withdrawal.id}>
                  <WithdrawalRowView withdrawal={e.withdrawal} />
                </li>
              ) : (
                <li key={e.earning.id}>
                  <EarningRow earning={e.earning} status={earningStatus(e.earning)} />
                </li>
              ),
            )}
          </ul>
        </div>
      ))}
    </div>
  );
}

function PayoutRow({
  payout,
  bankAccount,
  onOpen,
}: {
  payout: SettlementRow;
  bankAccount: WalletClientProps["bankAccount"];
  onOpen: (s: SettlementRow) => void;
}) {
  const status = PAYOUT_STATUS[payout.status] ?? { label: payout.status, tone: "text-ink-500" };
  return (
    <button
      onClick={() => onOpen(payout)}
      className="flex min-h-[64px] w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-ink-25 cursor-pointer"
    >
      <span
        className={cn(
          "flex size-10 flex-shrink-0 items-center justify-center rounded-full",
          payout.status === "failed" ? "bg-pepper-50 text-pepper-600" : "bg-ink-50 text-ink-700",
        )}
      >
        <ArrowUpRight size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-ink-900">
          Payout to {bankAccount ? `••${bankAccount.last4}` : "your bank"}
        </span>
        <span className="block text-[13px] text-ink-500">
          {payout.order_count} {payout.order_count === 1 ? "order" : "orders"}
        </span>
      </span>
      <span className="text-right">
        <span className="block text-[15px] font-bold tabular-nums text-ink-900">
          <Amount kobo={payout.amount_kobo} koboClassName="text-[0.8em]" />
        </span>
        <span className={cn("block text-[12px] font-medium", payout.status === "paid" ? "text-ink-500" : status.tone)}>
          {status.label}
        </span>
      </span>
      <ChevronRight size={16} className="flex-shrink-0 text-ink-300" />
    </button>
  );
}

function WithdrawalRowView({ withdrawal: w }: { withdrawal: WithdrawalView }) {
  const status = PAYOUT_STATUS[w.status];
  return (
    <div className="flex min-h-[64px] items-center gap-3 px-4 py-3">
      <span
        className={cn(
          "flex size-10 flex-shrink-0 items-center justify-center rounded-full",
          w.status === "failed" ? "bg-pepper-50 text-pepper-600" : "bg-ink-50 text-ink-700",
        )}
      >
        <ArrowUpRight size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-ink-900">Withdrawal to ••{w.last4}</span>
        <span className="block text-[13px] text-ink-500">
          {w.status === "failed" ? "Money back in your wallet" : `${timeOf(w.created_at)} · ${formatKobo(w.fee_kobo)} fee`}
        </span>
      </span>
      <span className="text-right">
        <span className="block text-[15px] font-bold tabular-nums text-ink-900">
          <Amount kobo={w.amount_kobo} koboClassName="text-[0.8em]" />
        </span>
        <span className={cn("block text-[12px] font-medium", w.status === "paid" ? "text-ink-500" : status.tone)}>
          {status.label}
        </span>
      </span>
      <span className="w-4 flex-shrink-0" aria-hidden="true" />
    </div>
  );
}

function EarningRow({ earning, status }: { earning: TxnRow; status: string }) {
  return (
    <div className="flex min-h-[64px] items-center gap-3 px-4 py-3">
      <span className="flex size-10 flex-shrink-0 items-center justify-center rounded-full bg-leaf-50 text-leaf-700">
        <ArrowDownLeft size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-ink-900">
          {orderLabel(earning.description, earning.order_id)}
        </span>
        <span className="block text-[13px] text-ink-500">{timeOf(earning.created_at)}</span>
      </span>
      <span className="text-right">
        <span className="block text-[15px] font-bold tabular-nums text-leaf-700">
          +<Amount kobo={earning.amount_kobo} koboClassName="text-[0.8em]" />
        </span>
        <span className="block text-[12px] font-medium text-ink-500">
          {status}
        </span>
      </span>
      {/* Keeps amounts aligned with payout rows, which carry a chevron. */}
      <span className="w-4 flex-shrink-0" aria-hidden="true" />
    </div>
  );
}

/** Download what's on screen as a CSV statement. */
function exportStatement(entries: Entry[], earningStatus: (t: TxnRow) => string) {
  const rows = [
    ["Date", "Type", "Description", "Amount (NGN)", "Status"],
    ...entries.map((e) =>
      e.kind === "payout"
        ? [
            new Date(e.at).toLocaleDateString("en-NG"),
            "Payout",
            `${e.payout.order_count} orders${payoutReference(e.payout) ? ` · ${payoutReference(e.payout)}` : ""}`,
            (-e.payout.amount_kobo / 100).toFixed(2),
            PAYOUT_STATUS[e.payout.status]?.label ?? e.payout.status,
          ]
        : e.kind === "withdrawal"
          ? [
              new Date(e.at).toLocaleDateString("en-NG"),
              "Withdrawal",
              `${e.withdrawal.reference} · fee ${(e.withdrawal.fee_kobo / 100).toFixed(2)}`,
              (e.withdrawal.status === "failed" ? 0 : -(e.withdrawal.amount_kobo + e.withdrawal.fee_kobo) / 100).toFixed(2),
              PAYOUT_STATUS[e.withdrawal.status].label,
            ]
        : [
            new Date(e.at).toLocaleDateString("en-NG"),
            "Order",
            orderLabel(e.earning.description, e.earning.order_id),
            (e.earning.amount_kobo / 100).toFixed(2),
            earningStatus(e.earning),
          ],
    ),
  ];
  const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `foodo-statement-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/* ------------------------------------------------------------------ */
/*  Breakdown                                                           */
/* ------------------------------------------------------------------ */

type PayoutBreakdown = {
  /** Pre-discount food + VAT: the menu value of what was sold. */
  foodKobo: number;
  /** Promos the merchant funded. */
  discountKobo: number;
  /** Loyalty rewards the merchant funded. */
  loyaltyKobo: number;
  /** What the merchant keeps on deliveries their own team handled (after our cut). */
  ownDeliveryKobo: number;
  /** Payment-processing fee. */
  merchantChargeKobo: number;
  /** Sum of per-order net: equals the payout when the order list is complete. */
  netKobo: number;
};

/**
 * Decompose a payout into the figures the merchant cares about. Foodo-rider
 * delivery fees and our delivery commission are left out: for a Foodo delivery
 * the fee is entirely ours, so it cancels out of net. The lines always sum to
 * net: food − promos − loyalty + own-delivery-kept − payment processing.
 */
function computeMerchantBreakdown(orders: OrderRow[], fees: Fees): PayoutBreakdown {
  const b: PayoutBreakdown = {
    foodKobo: 0,
    discountKobo: 0,
    loyaltyKobo: 0,
    ownDeliveryKobo: 0,
    merchantChargeKobo: 0,
    netKobo: 0,
  };
  for (const o of orders) {
    const n = computeOrderNet(o, fees);
    const fee = o.delivery_fee_kobo ?? 0;
    const discount = o.discount_kobo ?? 0;
    // gross = food_post + delivery_fee, so post-discount food (+VAT) = gross − fee.
    b.foodKobo += n.gross - fee + discount;
    if (o.loyalty_redeemed) b.loyaltyKobo += discount;
    else b.discountKobo += discount;
    if (o.dispatch_type !== "platform_rider" && fee > 0) {
      b.ownDeliveryKobo += fee - n.deliveryCommission;
    }
    b.merchantChargeKobo += n.merchantCharge;
    b.netKobo += n.net;
  }
  return b;
}

const IN_HOUSE_DISPATCH = new Set(["own_rider", "third_party"]);

/** How an order was fulfilled, in plain words. */
function dispatchLabel(o: OrderRow): string {
  if (o.fulfillment_type === "pickup") return "Pickup";
  if (o.dispatch_type === "platform_rider") return "Foodo delivery";
  if (IN_HOUSE_DISPATCH.has(o.dispatch_type ?? "")) return "Your delivery";
  return "Delivery";
}

function Line({ label, amountKobo, minus }: { label: string; amountKobo: number; minus?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-[14px]">
      <span className="text-ink-700">{label}</span>
      <span className="tabular-nums text-ink-900">
        {minus ? "− " : ""}
        {formatKobo(amountKobo)}
      </span>
    </div>
  );
}

function Total({ label, amountKobo }: { label: string; amountKobo: number }) {
  return (
    <div className="mt-1.5 flex items-baseline justify-between gap-3 border-t border-ink-200 pt-2.5 text-[15px] font-bold text-ink-900">
      <span>{label}</span>
      <span className="tabular-nums">{formatKobo(amountKobo)}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Sheets                                                              */
/* ------------------------------------------------------------------ */

export function Sheet({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/40 backdrop-blur-sm md:items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full flex-col rounded-t-3xl bg-elevated shadow-overlay md:max-w-lg md:rounded-3xl"
      >
        <header className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-bold text-ink-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-[14px] text-ink-500">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex size-9 flex-shrink-0 items-center justify-center rounded-full bg-ink-50 text-ink-500 hover:bg-ink-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </header>
        <div className="overflow-y-auto px-5 pb-8">{children}</div>
      </div>
    </div>
  );
}

function OrderLines({ title, orders, fees }: { title: string; orders: OrderRow[]; fees: Fees }) {
  return (
    <div className="mt-6">
      <h3 className="mb-1 text-[13px] font-semibold text-ink-500">{title}</h3>
      {orders.length === 0 ? (
        <p className="text-[14px] text-ink-500">Orders from older payouts aren’t listed here.</p>
      ) : (
        <ul className="divide-y divide-ink-100">
          {orders.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block text-[14px] font-semibold text-ink-900">#{o.order_number}</span>
                <span className="block text-[12px] text-ink-500">
                  {shortDate(o.created_at)}, {timeOf(o.created_at)} · {dispatchLabel(o)}
                </span>
              </span>
              <span className="text-[14px] font-semibold tabular-nums text-ink-900">
                {formatKobo(computeOrderNet(o, fees).net)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CopyReference({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-ink-50 px-4 py-3">
      <span className="min-w-0">
        <span className="block text-[12px] text-ink-500">Bank reference</span>
        <span className="block truncate font-mono text-[13px] text-ink-900">{value}</span>
      </span>
      <button
        onClick={() => {
          void navigator.clipboard?.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          });
        }}
        aria-label="Copy bank reference"
        className="flex size-9 flex-shrink-0 items-center justify-center rounded-full text-ink-600 ring-1 ring-inset ring-ink-200 transition-colors hover:bg-surface cursor-pointer"
      >
        {copied ? <Check size={16} className="text-leaf-700" /> : <Copy size={16} />}
      </button>
    </div>
  );
}

function PayoutSheet({
  settlement,
  orders,
  fees,
  bankAccount,
  onClose,
}: {
  settlement: SettlementRow;
  orders: OrderRow[];
  fees: Fees;
  bankAccount: WalletClientProps["bankAccount"];
  onClose: () => void;
}) {
  const status = PAYOUT_STATUS[settlement.status] ?? { label: settlement.status, tone: "text-ink-500" };
  // Itemise only when every order is loaded and the lines add up to what was
  // actually paid, so the breakdown can never disagree with the payout.
  const b = computeMerchantBreakdown(orders, fees);
  const showBreakdown =
    orders.length > 0 && orders.length === settlement.order_count && b.netKobo === settlement.amount_kobo;
  const reference = payoutReference(settlement);

  return (
    <Sheet title="Payout" subtitle={shortDate(payoutDate(settlement))} onClose={onClose}>
      <p className="font-display text-[34px] font-extrabold leading-10 tracking-[-0.02em] text-ink-900 tabular-nums">
        {formatKobo(settlement.amount_kobo)}
      </p>
      <p className={cn("mt-1 text-[14px] font-semibold", status.tone)}>
        {status.label}
        {settlement.status === "paid" && bankAccount && (
          <span className="font-normal text-ink-500"> · into ••{bankAccount.last4}</span>
        )}
      </p>

      {settlement.status === "failed" && (
        <p className="mt-3 rounded-2xl bg-pepper-50 px-4 py-3 text-[13px] leading-snug text-ink-700">
          {settlement.failure_reason ? `${sentence(settlement.failure_reason)} ` : ""}
          These orders will be paid with your next payout.
        </p>
      )}

      {showBreakdown && (
        <div className="mt-5 rounded-2xl bg-ink-50 px-4 py-2.5">
          <Line label="Your food sales" amountKobo={b.foodKobo} />
          {b.discountKobo > 0 && <Line label="Promos you ran" amountKobo={b.discountKobo} minus />}
          {b.loyaltyKobo > 0 && <Line label="Loyalty rewards" amountKobo={b.loyaltyKobo} minus />}
          {b.ownDeliveryKobo > 0 && <Line label="Delivery by your riders" amountKobo={b.ownDeliveryKobo} />}
          <Line label="Payment processing" amountKobo={b.merchantChargeKobo} minus />
          <Total label="Paid to you" amountKobo={settlement.amount_kobo} />
        </div>
      )}

      {reference && <CopyReference value={reference} />}

      <OrderLines
        title={`${settlement.order_count} ${settlement.order_count === 1 ? "order" : "orders"} in this payout`}
        orders={orders}
        fees={fees}
      />
    </Sheet>
  );
}

function PendingSheet({
  breakdown,
  balanceKobo,
  takenKobo,
  orders,
  fees,
  onClose,
}: {
  breakdown: PendingPayoutBreakdown;
  balanceKobo: number;
  /** Already withdrawn from these orders, fees included. */
  takenKobo: number;
  orders: OrderRow[];
  fees: Fees;
  onClose: () => void;
}) {
  // The headline is the authoritative balance; the lines come from the loaded
  // orders. Show the total line only when they agree.
  const reconciles = breakdown.netKobo - takenKobo === balanceKobo;
  const cut =
    breakdown.platformRiderFeesKobo + breakdown.deliveryCommissionKobo + breakdown.merchantChargeKobo;

  return (
    <Sheet
      title="How it adds up"
      subtitle={takenKobo > 0
          ? `From ${breakdown.orderCount} ${breakdown.orderCount === 1 ? "order" : "orders"}`
          : `${breakdown.orderCount} ${breakdown.orderCount === 1 ? "order" : "orders"} not paid yet`}
      onClose={onClose}
    >
      <div className="rounded-2xl bg-ink-50 px-4 py-2.5">
        <Line label="Your food sales" amountKobo={breakdown.foodKobo} />
        {breakdown.deliveryFeesKobo > 0 && <Line label="Delivery fees paid by customers" amountKobo={breakdown.deliveryFeesKobo} />}

        <p className="mt-2 border-t border-ink-200 pt-2.5 text-[13px] font-semibold text-ink-500">
          Foodo’s cut · {formatKobo(cut)}
        </p>
        {breakdown.platformRiderFeesKobo > 0 && (
          <Line
            label={`Foodo riders · ${breakdown.platformRiderCount} ${breakdown.platformRiderCount === 1 ? "delivery" : "deliveries"}`}
            amountKobo={breakdown.platformRiderFeesKobo}
            minus
          />
        )}
        {breakdown.deliveryCommissionKobo > 0 && (
          <Line label="Commission on your deliveries" amountKobo={breakdown.deliveryCommissionKobo} minus />
        )}
        <Line label="Payment processing" amountKobo={breakdown.merchantChargeKobo} minus />

        {takenKobo > 0 && <Line label="Withdrawn, with fees" amountKobo={takenKobo} minus />}
        {reconciles && <Total label={takenKobo > 0 ? "Left in your wallet" : "On its way to you"} amountKobo={balanceKobo} />}
      </div>

      <OrderLines title={takenKobo > 0 ? "Orders" : "Orders not paid yet"} orders={orders} fees={fees} />
    </Sheet>
  );
}
