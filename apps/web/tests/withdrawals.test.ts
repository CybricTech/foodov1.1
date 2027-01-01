import { describe, expect, it } from "vitest";
import { fossapayBank, sameAccountHolder } from "@/lib/wallet/payout-bank";
import { requestWithdrawal, syncWithdrawal, type PayoutPort, type WithdrawalRow, type WithdrawDeps } from "@/lib/wallet/withdraw-core";
import { maxWithdrawable, payoutErrorIsDefinite, typedNaira, withdrawalProblem } from "@/lib/wallet/withdraw-rules";

const terms = { feeKobo: 35_000, minKobo: 500_000 };

describe("what can be withdrawn", () => {
  it("takes the fee off the balance and leaves the kobo", () => {
    expect(maxWithdrawable(1_000_050, 35_000)).toBe(965_000);
    expect(maxWithdrawable(30_000, 35_000)).toBe(0);
  });
  it("allows from ₦5,000 up to everything", () => {
    expect(withdrawalProblem(500_000, 535_000, terms)).toBeNull();
    expect(withdrawalProblem(499_900, 9_000_000, terms)).toMatch(/smallest/);
    expect(withdrawalProblem(1_000_000, 1_000_000, terms)).toMatch(/up to ₦9,650/);
    expect(withdrawalProblem(500_000, 534_900, terms)).toMatch(/enough/);
  });
  it("reads typed amounts", () => {
    expect(typedNaira("₦25,000")).toBe(2_500_000);
    expect(typedNaira("12.50")).toBeNaN();
    expect(typedNaira("")).toBeNaN();
  });
});

describe("finding the bank at FossaPay", () => {
  const paystack = [{ code: "50515", name: "Moniepoint MFB" }, { code: "058", name: "Guaranty Trust Bank" }, { code: "044", name: "Access Bank" }];
  const fossa = [
    { code: "090405", name: "MONIEPOINT MICROFINANCE BANK" },
    { code: "000013", name: "GUARANTY TRUST BANK PLC" },
    { code: "1", name: "Access Bank" },
    { code: "2", name: "ACCESS BANK PLC" },
  ];
  it("matches known codes and names", () => {
    expect(fossapayBank("50515", paystack, fossa)?.code).toBe("090405");
    expect(fossapayBank("058", paystack, fossa)?.code).toBe("000013");
  });
  it("won't guess", () => {
    expect(fossapayBank("044", paystack, fossa)).toBeNull();
    expect(fossapayBank("999", paystack, fossa)).toBeNull();
    expect(fossapayBank("058", [], fossa)).toBeNull();
  });
  it("checks it's the same person", () => {
    expect(sameAccountHolder("DIZZYS BITES LTD", "Dizzys Bites Limited")).toBe(true);
    expect(sameAccountHolder("ADA NGOZI OBI", "OBI ADA")).toBe(true);
    expect(sameAccountHolder("ADA OBI", "ADA BELLO")).toBe(false);
    expect(sameAccountHolder("SPICES LTD", "TASTY LTD")).toBe(false);
    expect(sameAccountHolder("", "ADA")).toBe(false);
  });
});

const row = (o: Partial<WithdrawalRow> = {}): WithdrawalRow => ({
  id: "w1", restaurant_id: "r1", amount_kobo: 1_000_000, fee_kobo: 35_000, status: "processing", reference: "FDO-1",
  bank_code: "090405", bank_name: "Moniepoint", account_number: "8012345678", account_name: "ADA OBI", provider_payout_id: null,
  failure_reason: null, created_at: new Date().toISOString(), paid_at: null, failed_at: null, ...o,
});

function setup(o: { stored?: WithdrawalRow; rpc?: unknown; restaurant?: unknown; fossa?: Partial<PayoutPort> } = {}) {
  let stored = o.stored ?? row();
  let payouts = 0;
  const alerts: string[] = [];
  const service = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let patch: Record<string, unknown> | null = null;
      const run = async () => {
        if (table === "restaurants") {
          return { data: o.restaurant !== undefined ? o.restaurant : { bank_code: "50515", bank_account_number: "8012345678", bank_account_name: "ADA OBI" } };
        }
        if (patch) {
          if (filters.status && filters.status !== stored.status) return { data: null };
          stored = { ...stored, ...patch };
        }
        return { data: stored };
      };
      const q: Record<string, unknown> = {
        select: () => q,
        update: (p: Record<string, unknown>) => ((patch = p), q),
        eq: (k: string, v: unknown) => ((filters[k] = v), q),
        maybeSingle: run,
        then: (ok: (v: unknown) => unknown) => run().then(ok),
      };
      return q;
    },
    rpc: async () => ({ data: o.rpc ?? { ok: true, duplicate: false, withdrawal: stored }, error: null }),
  };
  const deps = {
    service,
    paystackBanks: async () => [{ code: "50515", name: "Moniepoint" }],
    alert: (t: string) => void alerts.push(t),
    fossa: {
      listBanks: async () => [{ code: "090405", name: "Moniepoint" }],
      nameEnquiry: async () => "ADA OBI",
      getMasterBalanceKobo: async () => 100_000_000,
      createPayout: async () => (payouts++, { payoutId: "p1", status: "processing", feeKobo: 2_000 }),
      getPayoutByReference: async () => null,
      ...o.fossa,
    },
  } as unknown as WithdrawDeps;
  return { deps, alerts, payouts: () => payouts, stored: () => stored };
}
const ask = (deps: WithdrawDeps) => requestWithdrawal(deps, { restaurantId: "r1", userId: "u1", amountKobo: 1_000_000, key: "key-12345" });
const fails = (status?: number) => async () => {
  throw Object.assign(new Error("no"), { status });
};

describe("asking for a withdrawal", () => {
  it("sends it once and keeps it open until FossaPay confirms", async () => {
    const s = setup();
    expect(await ask(s.deps)).toMatchObject({ ok: true, withdrawal: { status: "processing", provider_payout_id: "p1" } });
    expect(s.payouts()).toBe(1);
  });
  it("sends nothing on a double tap", async () => {
    const s = setup({ rpc: { ok: true, duplicate: true, withdrawal: row() } });
    expect(await ask(s.deps)).toMatchObject({ ok: true });
    expect(s.payouts()).toBe(0);
  });
  it.each([
    ["no bank account", { restaurant: null }, "no_account"],
    ["the balance is too small", { rpc: { ok: false, error: "insufficient" } }, "insufficient"],
    ["the bank account just changed", { rpc: { ok: false, error: "bank_changed" } }, "bank_changed"],
    ["the account belongs to someone else", { fossa: { nameEnquiry: async () => "CHIDI EZE" } }, "account_mismatch"],
    ["the bank doesn't know the account", { fossa: { nameEnquiry: fails(404) } }, "account_not_found"],
    ["FossaPay is down", { fossa: { nameEnquiry: fails(503) } }, "unavailable"],
    ["our FossaPay key is wrong", { fossa: { nameEnquiry: fails(401) } }, "unavailable"],
    ["FossaPay doesn't pay that bank", { fossa: { listBanks: async () => [{ code: "9", name: "Other" }] } }, "bank_not_supported"],
  ])("sends nothing when %s", async (_, given, code) => {
    const s = setup(given);
    expect(await ask(s.deps)).toMatchObject({ ok: false, code });
    expect(s.payouts()).toBe(0);
  });
  it("gives the money back and tells us when FossaPay is short", async () => {
    const s = setup({ fossa: { getMasterBalanceKobo: async () => 1_000_000 } });
    expect(await ask(s.deps)).toMatchObject({ ok: true, withdrawal: { status: "failed" } });
    expect(s.payouts()).toBe(0);
    expect(s.alerts).toHaveLength(1);
  });
  it("gives the money back on a definite no", async () => {
    expect(await ask(setup({ fossa: { createPayout: fails(422) } }).deps)).toMatchObject({ withdrawal: { status: "failed" } });
  });
  it.each([undefined, 500, 502, 408, 409, 429])("keeps it open when the answer is unclear (%s)", async (status) => {
    expect(payoutErrorIsDefinite({ status })).toBe(false);
    expect(await ask(setup({ fossa: { createPayout: fails(status) } }).deps)).toMatchObject({ withdrawal: { status: "processing" } });
  });
});

describe("following a withdrawal", () => {
  const sync = async (stored: WithdrawalRow, status: string | null) => {
    const s = setup({ stored, fossa: { getPayoutByReference: async () => (status ? { payoutId: "p1", status, feeKobo: 1 } : null) } });
    return { after: await syncWithdrawal(s.deps, stored), alerts: s.alerts };
  };
  const old = new Date(Date.now() - 11 * 60_000).toISOString();
  it.each([
    ["completed", "paid"],
    ["failed", "failed"],
    ["reversed", "failed"],
    ["processing", "processing"],
    ["something new", "processing"],
    [null, "processing"],
  ])("%s means %s", async (said, expected) => expect((await sync(row(), said)).after.status).toBe(expected));
  it("gives up on one FossaPay never got, after ten minutes", async () => {
    expect((await sync(row({ created_at: old }), null)).after.status).toBe("failed");
  });
  it("gives the money back when a bank returns it later, and tells us", async () => {
    const { after, alerts } = await sync(row({ status: "paid", paid_at: old }), "reversed");
    expect(after.status).toBe("failed");
    expect(alerts).toHaveLength(1);
  });
  it("never un-pays because FossaPay has no record", async () => {
    expect((await sync(row({ status: "paid", created_at: old }), null)).after.status).toBe("paid");
  });
  it("doesn't undo what another check already settled", async () => {
    const s = setup({ stored: row({ status: "paid" }), fossa: { getPayoutByReference: async () => null } });
    expect((await syncWithdrawal(s.deps, row({ created_at: old }))).status).toBe("paid");
  });
});
