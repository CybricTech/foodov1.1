import { formatKobo } from "@foodo/utils";

/** What the wallet page needs to offer a withdrawal. Amounts in kobo. */
export interface WithdrawTerms {
  feeKobo: number;
  minKobo: number;
}

/** The most that can reach the bank: the fee comes off the balance, in whole naira. */
export function maxWithdrawable(availableKobo: number, feeKobo: number): number {
  const room = availableKobo - feeKobo;
  return room <= 0 ? 0 : Math.floor(room / 100) * 100;
}

/** Why this amount can't go, in words for the merchant. Null when it can. */
export function withdrawalProblem(amountKobo: number, availableKobo: number, { feeKobo, minKobo }: WithdrawTerms): string | null {
  const max = maxWithdrawable(availableKobo, feeKobo);
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) return "Enter an amount.";
  if (amountKobo % 100 !== 0) return "Enter a whole naira amount.";
  if (amountKobo < minKobo) return `The smallest withdrawal is ${formatKobo(minKobo)}.`;
  if (amountKobo > max) {
    return max >= minKobo
      ? `You can withdraw up to ${formatKobo(max)} after the fee.`
      : "You don’t have enough available yet.";
  }
  return null;
}

/** "25,000" or "₦25000" as kobo. NaN when it isn't a whole amount. */
export function typedNaira(text: string): number {
  const digits = text.replace(/[₦,\s]/g, "");
  return /^\d{1,10}$/.test(digits) ? Number(digits) * 100 : NaN;
}

/**
 * Did FossaPay definitely say no? A 4xx is: no money moved. A timeout or a 5xx is
 * not: the money may have gone, so the withdrawal stays open and we ask again.
 * Treating that as a failure would let the same money be spent twice.
 */
export function payoutErrorIsDefinite(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === "number" && status >= 400 && status < 500 && status !== 408 && status !== 409 && status !== 429;
}
