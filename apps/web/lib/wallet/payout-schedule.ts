/**
 * When automatic payouts land, in the merchant's terms.
 *
 * Mirrors the payout engine: pg_cron fires settle-payouts at 02:00 UTC
 * (03:00 in Lagos) Monday to Friday (`0 2 * * 1-5`), and each run pays every
 * unsettled order whose own hold (settlement_hold_hours, 24 by default) has
 * elapsed by the time the run starts. Keep RUN_UTC_HOUR and the weekday rule
 * in step with that schedule.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const RUN_UTC_HOUR = 2;
const LAGOS = "Africa/Lagos";

/** The first payout run strictly after `after` (epoch ms). */
export function nextPayoutRun(after: number): number {
  const d = new Date(after);
  let run = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), RUN_UTC_HOUR);
  if (run <= after) run += DAY;
  while (new Date(run).getUTCDay() === 0 || new Date(run).getUTCDay() === 6) run += DAY;
  return run;
}

/**
 * Split what's owed between the next run and the one after. An order joins
 * the next run only if it is older than the hold when that run starts; the
 * rest waits for the following run. `balanceKobo` is the authoritative total;
 * `orders` are the unsettled orders we have loaded (the newest ones, which are
 * the only ones that can still be in the hold).
 */
export function splitPendingPayout(
  orders: Array<{ createdAt: number; netKobo: number }>,
  balanceKobo: number,
  nextRun: number,
  holdHours: number,
): { nextKobo: number; laterKobo: number } {
  const cutoff = nextRun - holdHours * HOUR;
  const held = orders
    .filter((o) => o.createdAt > cutoff)
    .reduce((sum, o) => sum + o.netKobo, 0);
  const laterKobo = Math.max(0, Math.min(balanceKobo, held));
  return { nextKobo: Math.max(0, balanceKobo - laterKobo), laterKobo };
}

function lagosDay(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: LAGOS }).format(new Date(ms));
}

/** "this morning", "tomorrow morning" or "Monday morning", in Lagos time. */
export function payoutDayLabel(run: number, now: number): string {
  const day = lagosDay(run);
  if (day === lagosDay(now)) return "this morning";
  if (day === lagosDay(now + DAY)) return "tomorrow morning";
  const weekday = new Intl.DateTimeFormat("en-NG", { timeZone: LAGOS, weekday: "long" }).format(
    new Date(run),
  );
  return `${weekday} morning`;
}

/** Short form for the split line: "Tomorrow", "Today" or "Tuesday". */
export function payoutDayShort(run: number, now: number): string {
  const label = payoutDayLabel(run, now).replace(/ morning$/, "");
  if (label === "this") return "This morning";
  return label.charAt(0).toUpperCase() + label.slice(1);
}
