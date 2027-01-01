/**
 * Merchants saved their bank with Paystack's codes; FossaPay has its own. These
 * turn one into the other, and check it's still the same person's account before
 * any money moves.
 */

export interface PayoutBank {
  code: string;
  name: string;
}

/** The app-only banks whose codes have nothing in common. */
const PAYSTACK_TO_FOSSAPAY: Record<string, string> = {
  "50515": "090405", // Moniepoint
  "999992": "100004", // OPay
  "999991": "100033", // PalmPay
  "50211": "090267", // Kuda
};

const FILLER = new Set(["plc", "limited", "ltd", "bank", "mfb", "microfinance", "nigeria", "the", "and", "of", "for"]);

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

const bankKey = (name: string) => words(name).filter((w) => !FILLER.has(w)).join(" ");

/** FossaPay's entry for a bank saved with Paystack's code, or null when we can't be sure. */
export function fossapayBank(
  paystackCode: string,
  paystackBanks: readonly PayoutBank[],
  fossapayBanks: readonly PayoutBank[],
): PayoutBank | null {
  const pinned = PAYSTACK_TO_FOSSAPAY[paystackCode];
  if (pinned) return fossapayBanks.find((b) => b.code === pinned) ?? null;
  const name = paystackBanks.find((b) => b.code === paystackCode)?.name;
  if (!name) return null;
  const key = bankKey(name);
  const matches = fossapayBanks.filter((b) => bankKey(b.name) === key);
  // Two banks with one name: guessing could send money to a stranger.
  return key && matches.length === 1 ? matches[0] : null;
}

const NAME_FILLER = new Set(["ltd", "limited", "plc", "nig", "nigeria", "enterprise", "enterprises", "and", "the"]);
const nameWords = (s: string) => new Set(words(s).filter((w) => w.length > 1 && !NAME_FILLER.has(w)));

/**
 * Is this the account holder we saved? Banks order and shorten names differently,
 * so two shared words are enough, or the whole of a one-word name.
 */
export function sameAccountHolder(saved: string, found: string): boolean {
  const a = nameWords(saved);
  const b = nameWords(found);
  if (a.size === 0 || b.size === 0) return false;
  let shared = 0;
  a.forEach((w) => b.has(w) && shared++);
  return shared >= Math.min(2, a.size, b.size);
}
