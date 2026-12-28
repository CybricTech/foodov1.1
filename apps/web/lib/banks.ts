import { unstable_cache } from "next/cache";

export type Bank = { code: string; name: string };

/** Paystack's list of Nigerian banks: public, and it hardly changes. */
const load = unstable_cache(
  async (): Promise<Bank[]> => {
    const res = await fetch("https://api.paystack.co/bank?country=nigeria", { signal: AbortSignal.timeout(4000) });
    const body = (await res.json()) as { status?: boolean; data?: Bank[] };
    if (!body.status || !body.data?.length) throw new Error("no banks returned");
    const seen = new Set<string>();
    return body.data
      .filter((b) => b.code && !seen.has(b.code) && seen.add(b.code))
      .map(({ code, name }) => ({ code, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
  ["nigerian-banks"],
  { revalidate: 86_400 }
);

/** Empty when the list can't be reached: the page still opens, and says so. */
export async function getBanks(): Promise<Bank[]> {
  try {
    return await load();
  } catch (e) {
    console.warn("[banks] list unavailable:", e);
    return [];
  }
}

const SHORT: Record<string, string> = { "058": "GTBank", "044": "Access Bank", "033": "UBA" };

/** The name people use, short enough to sit beside a menu item. */
export const bankLabel = (banks: Bank[], code: string | null | undefined): string | null =>
  code ? (SHORT[code] ?? banks.find((b) => b.code === code)?.name.replace(/\s*\(.*\)$/, "") ?? null) : null;
