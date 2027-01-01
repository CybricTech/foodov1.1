/**
 * FossaPay (https://api-production.fossapay.com): how merchants are paid when
 * they withdraw. Customers still pay through Paystack. There is no sandbox, only
 * live. Same client as Shago's, cut down to payouts.
 *
 *   - amounts are whole naira, strings back ("300.00")
 *   - FossaPay's fee is charged on top of the amount sent
 *   - our `reference` is unique, so a retry can't pay twice
 */

const BASE = (process.env.FOSSAPAY_BASE_URL ?? "https://api-production.fossapay.com").replace(/\/$/, "");

export function fossapayConfigured(): boolean {
  return Boolean(process.env.FOSSAPAY_API_KEY);
}

export class FossaPayError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

/** "300.00" -> 30000. Anything that isn't a plain amount becomes NaN. */
export function nairaStringToKobo(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/,/g, "")) : NaN;
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

async function call(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<unknown> {
  const key = process.env.FOSSAPAY_API_KEY;
  if (!key) throw new FossaPayError("FossaPay isn't configured");
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        "x-api-key": key,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "X-Idempotency-Key": idempotencyKey } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw new FossaPayError(err instanceof Error ? err.message : "Couldn't reach FossaPay");
  }
  const json = (await res.json().catch(() => null)) as { status?: unknown; data?: unknown; message?: string } | null;
  if (!res.ok) throw new FossaPayError(json?.message ?? `FossaPay answered ${res.status}`, res.status);
  // Some answers come back HTTP 200 with status false (a refusal, not an outage).
  if (json?.status === false || json?.status === "error" || json?.status === "failed") {
    throw new FossaPayError(json?.message ?? "FossaPay refused the request", 422);
  }
  return json?.data;
}

// ── Banks and name enquiry ───────────────────────────────────────────────────

export interface FossaBank {
  name: string;
  /** FossaPay's own code for the bank (NIBSS-style: 100004 is OPay). Not Paystack's. */
  code: string;
}

/** Pulls the bank rows out of whatever envelope the list comes in. */
export function parseBankList(data: unknown): FossaBank[] {
  const d = data as Record<string, unknown> | unknown[] | null | undefined;
  const rows: unknown[] = Array.isArray(d)
    ? d
    : Array.isArray((d as Record<string, unknown> | null)?.banks)
    ? ((d as Record<string, unknown>).banks as unknown[])
    : Array.isArray((d as Record<string, unknown> | null)?.data)
    ? ((d as Record<string, unknown>).data as unknown[])
    : Array.isArray((d as Record<string, unknown> | null)?.items)
    ? ((d as Record<string, unknown>).items as unknown[])
    : [];
  const out: FossaBank[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    // FossaPay's list uses lower-case keys (bankname, bankcode); read any casing.
    const b: Record<string, unknown> = {};
    for (const [k, v] of Object.entries((r ?? {}) as Record<string, unknown>)) b[k.toLowerCase()] = v;
    const name = [b.bankname, b.name, b.institutionname].find((v) => typeof v === "string" && v.trim()) as string | undefined;
    const rawCode = [b.bankcode, b.code, b.institutioncode].find((v) => (typeof v === "string" || typeof v === "number") && String(v).trim());
    if (!name || rawCode === undefined) continue;
    const code = String(rawCode).trim();
    if (seen.has(code)) continue;
    seen.add(code);
    out.push({ name: name.trim(), code });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

let bankCache: { at: number; banks: FossaBank[] } | null = null;
const BANK_CACHE_MS = 60 * 60_000;

/**
 * The banks FossaPay can pay out to. The docs say not to hard-code this list,
 * so it is read from FossaPay and kept for an hour per server instance.
 */
export async function listBanks(): Promise<FossaBank[]> {
  if (bankCache && Date.now() - bankCache.at < BANK_CACHE_MS) return bankCache.banks;
  const banks = parseBankList(await call("GET", "/api/v1/transfers/fiat/banks"));
  if (banks.length > 0) bankCache = { at: Date.now(), banks };
  return banks;
}

/**
 * Name enquiry: whose account is this? Returns the registered account name.
 * A successful answer does not reserve money or guarantee a later transfer.
 */
export async function nameEnquiry(args: { bankCode: string; accountNumber: string }): Promise<string> {
  const data = (await call("POST", "/api/v1/transfers/fiat/bank-name-enquiry", {
    accountNumber: args.accountNumber,
    bankCode: args.bankCode,
  })) as { accountName?: unknown; responseCode?: unknown } | null;
  // NIBSS answers "00" for a real account; any other code is the bank saying no.
  if (data?.responseCode !== undefined && String(data.responseCode) !== "00") {
    throw new FossaPayError(`The bank couldn't find that account (code ${String(data.responseCode)})`, 404);
  }
  const name = typeof data?.accountName === "string" ? data.accountName.trim() : "";
  if (!name) throw new FossaPayError("The bank returned no account name", 404);
  return name;
}

// ── Master wallet and payouts ────────────────────────────────────────────────

/** Naira the master wallet can pay out right now, in kobo. */
export async function getMasterBalanceKobo(): Promise<number> {
  const data = (await call("GET", "/api/v1/wallets/fiat/master")) as { availableBalance?: unknown } | null;
  const kobo = nairaStringToKobo(data?.availableBalance);
  if (!Number.isFinite(kobo)) throw new FossaPayError("FossaPay didn't say what the balance is");
  return kobo;
}

export type PayoutStatus = "processing" | "completed" | "failed" | "reversed";

export interface FossaPayout {
  payoutId: string;
  reference: string;
  status: PayoutStatus;
  amountKobo: number;
  /** Charged on top of the amount. */
  feeKobo: number;
}

const PAYOUT_STATUSES: PayoutStatus[] = ["processing", "completed", "failed", "reversed"];

export function parsePayout(raw: unknown): FossaPayout {
  const d = (raw ?? {}) as Record<string, unknown>;
  const s = typeof d.status === "string" ? d.status.toLowerCase() : "";
  // Anything we don't recognise stays "processing": never guessed to be paid.
  const status = (PAYOUT_STATUSES as string[]).includes(s) ? (s as PayoutStatus) : "processing";
  const fee = nairaStringToKobo(d.fee);
  return {
    payoutId: String(d.payoutId ?? d.id ?? ""),
    reference: String(d.reference ?? ""),
    status,
    amountKobo: nairaStringToKobo(d.amount),
    feeKobo: Number.isFinite(fee) ? fee : 0,
  };
}

/**
 * Pay `amountKobo` out of the master wallet to a bank account. FossaPay charges
 * its fee on top (₦100 sent costs ₦120). `reference` must be unique: it is how
 * we find the payout again, and how a retry can't pay twice.
 */
export async function createPayout(args: {
  amountKobo: number;
  reference: string;
  bankCode: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  remarks: string;
}): Promise<FossaPayout> {
  if (!Number.isInteger(args.amountKobo) || args.amountKobo < 100) {
    throw new FossaPayError(`Refusing to pay out ${args.amountKobo} kobo`);
  }
  const data = await call(
    "POST",
    "/api/v1/payouts",
    {
      amount: args.amountKobo / 100,
      currency: "NGN",
      reference: args.reference,
      destinationBankCode: args.bankCode,
      destinationBankName: args.bankName,
      destinationAccountName: args.accountName,
      destinationAccountNumber: args.accountNumber,
      remarks: args.remarks.slice(0, 100),
    },
    args.reference
  );
  return parsePayout(data);
}

/** null when FossaPay has no payout with this reference (never created). */
export async function getPayoutByReference(reference: string): Promise<FossaPayout | null> {
  try {
    return parsePayout(await call("GET", `/api/v1/payouts/reference/${encodeURIComponent(reference)}`));
  } catch (err) {
    if (err instanceof FossaPayError && err.status === 404) return null;
    throw err;
  }
}
