/**
 * Naira typed by a person, in kobo: "1,500", "₦1500" and "1 500.50" all work.
 * Null when it isn't an amount. (parseFloat("1,500") is 1: never use it here.)
 */
export function nairaToKobo(text: string): number | null {
  const clean = text.replace(/[₦,\s]/g, "");
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}
