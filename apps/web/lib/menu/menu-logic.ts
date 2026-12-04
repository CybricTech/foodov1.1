/**
 * Pure helpers for the merchant Menu (redesign agreed 4 Dec 2026): search,
 * price input, what a row says about price and stock, and CSV parsing.
 * No React, no Supabase — so it's all unit-tested.
 */

import { formatKobo } from "@foodo/utils";

type OptionLike = {
  is_required: boolean;
  max_selections: number | null;
  choices: { price_modifier_kobo: number | null }[];
};

export type DishLike = {
  name: string;
  description?: string | null;
  price_kobo: number;
  is_available: boolean;
  is_addon_only?: boolean;
  track_inventory?: boolean;
  stock_quantity?: number | null;
  options?: OptionLike[];
};

/** Lowercase and strip accents, so "creme" finds "Crème brûlée". */
function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Every word in the query must appear in the name or description. */
export function matchesSearch(item: Pick<DishLike, "name" | "description">, query: string): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = fold(`${item.name} ${item.description ?? ""}`);
  return words.every((w) => hay.includes(w));
}

/**
 * Naira as typed by a merchant ("2,500", "₦2500", "2500.50", " 1 500 ") to
 * kobo. Null when it isn't a price.
 */
export function parseNairaToKobo(input: string): number | null {
  const cleaned = input.replace(/[₦,\s]/g, "").replace(/^NGN/i, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  return Math.round(parseFloat(cleaned) * 100);
}

/** Kobo back to what goes in a price field: "2,500", or "2,500.50" with kobo. */
export function koboToInput(kobo: number): string {
  if (!kobo) return "";
  const digits = kobo % 100 === 0 ? 0 : 2;
  return (kobo / 100).toLocaleString("en-NG", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** The sizes group of a dish priced by size (price 0, one required pick). */
export function sizeGroup<T extends OptionLike>(item: { price_kobo: number; options?: T[] }): T | undefined {
  if (item.price_kobo !== 0) return undefined;
  return item.options?.find((o) => o.is_required && o.max_selections === 1);
}

/** What the row shows for price. */
export function priceLabel(item: DishLike): string {
  if (item.is_addon_only) return "Add-on";
  const sizes = sizeGroup(item);
  if (sizes && sizes.choices.length > 0) {
    const min = Math.min(...sizes.choices.map((c) => c.price_modifier_kobo ?? 0));
    return `From ${formatKobo(min)}`;
  }
  return formatKobo(item.price_kobo);
}

/** True when the price can be edited in place (one plain price). */
export function hasInlinePrice(item: DishLike): boolean {
  return !item.is_addon_only && item.price_kobo > 0;
}

/** Customers can't order it: switched off, or tracked stock has run out. */
export function isSoldOut(item: DishLike): boolean {
  if (!item.is_available) return true;
  return !!item.track_inventory && (item.stock_quantity ?? 0) <= 0;
}

/** "{n} items · {k} sold out" for the header. */
export function menuSummary(items: DishLike[]): string {
  const sellable = items.filter((i) => !i.is_addon_only);
  const n = sellable.length;
  const out = sellable.filter(isSoldOut).length;
  const base = `${n} ${n === 1 ? "item" : "items"}`;
  return out > 0 ? `${base} · ${out} sold out` : base;
}

// ─── CSV ───────────────────────────────────────────────────────────────────

export interface ParsedCsvRow {
  line: number;
  name: string;
  description: string;
  category: string;
  isFeatured: boolean;
  prepMinutes: number | null;
  imageUrl: string;
  priceKobo: number;
  errors: string[];
}

export const CSV_COLUMNS = "name,description,price,category,is_featured,prep_time_minutes";

export const CSV_TEMPLATE =
  `${CSV_COLUMNS}\n` +
  "Jollof Rice,Smoky party jollof with fried plantain,2500,Mains,false,20\n" +
  "Chicken Suya,Spiced grilled chicken skewers,1800,Starters,false,15\n" +
  "Chapman,The classic Nigerian mocktail,1200,Drinks,false,5\n";

/** Split one CSV line, honouring quotes and doubled quotes. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === "," && !quoted) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** headerError is set when the file can't be read as a menu at all; rows is then empty. */
export type CsvParseResult = { headerError: string | null; rows: ParsedCsvRow[] };

export function parseMenuCsv(text: string): CsvParseResult {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return { headerError: "This file is empty.", rows: [] };
  const headers = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const missing = ["name", "price"].filter((h) => !headers.includes(h));
  if (missing.length > 0) {
    return {
      headerError: `The first row needs a ${missing.map((m) => `“${m}”`).join(" and a ")} column. Start from the template.`,
      rows: [],
    };
  }
  if (lines.length < 2) return { headerError: "There are no items under the header row.", rows: [] };

  const rows: ParsedCsvRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const values = splitCsvLine(lines[i]);
    const get = (h: string) => (values[headers.indexOf(h)] ?? "").trim();
    const errors: string[] = [];
    const name = get("name");
    if (!name) errors.push("No name");
    const priceKobo = parseNairaToKobo(get("price"));
    if (priceKobo === null) errors.push("Price isn’t a number");
    const prep = parseInt(get("prep_time_minutes"), 10);
    rows.push({
      line: i + 1,
      name,
      description: get("description"),
      category: get("category"),
      isFeatured: get("is_featured").toLowerCase() === "true",
      prepMinutes: Number.isFinite(prep) && prep > 0 ? prep : null,
      imageUrl: get("image_url"),
      priceKobo: priceKobo ?? 0,
      errors,
    });
  }
  return { headerError: null, rows };
}

/** One CSV cell, quoted when it has to be. */
export function csvCell(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
