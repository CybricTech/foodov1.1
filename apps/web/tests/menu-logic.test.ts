import { describe, expect, it } from "vitest";
import {
  hasInlinePrice,
  isSoldOut,
  koboToInput,
  matchesSearch,
  menuSummary,
  parseMenuCsv,
  parseNairaToKobo,
  priceLabel,
  splitCsvLine,
} from "@/lib/menu/menu-logic";

const dish = (over: Record<string, unknown> = {}) => ({
  name: "Jollof Rice",
  description: "Smoky party jollof",
  price_kobo: 250_000,
  is_available: true,
  ...over,
});

describe("matchesSearch", () => {
  it("finds by any word in name or description, ignoring case and accents", () => {
    expect(matchesSearch(dish(), "jollof")).toBe(true);
    expect(matchesSearch(dish(), "PARTY rice")).toBe(true);
    expect(matchesSearch({ name: "Crème brûlée" }, "creme")).toBe(true);
    expect(matchesSearch(dish(), "suya")).toBe(false);
    expect(matchesSearch(dish(), "  ")).toBe(true);
  });
});

describe("parseNairaToKobo", () => {
  it("reads prices the way merchants type them", () => {
    expect(parseNairaToKobo("2500")).toBe(250_000);
    expect(parseNairaToKobo("2,500")).toBe(250_000);
    expect(parseNairaToKobo("₦ 2 500")).toBe(250_000);
    expect(parseNairaToKobo("2500.5")).toBe(250_050);
    expect(parseNairaToKobo("")).toBeNull();
    expect(parseNairaToKobo("abc")).toBeNull();
    expect(parseNairaToKobo("-5")).toBeNull();
    expect(parseNairaToKobo("1.234")).toBeNull();
  });

  it("round-trips through the input format", () => {
    expect(koboToInput(250_000)).toBe("2,500");
    expect(parseNairaToKobo(koboToInput(1_234_567_850))).toBe(1_234_567_850);
    expect(koboToInput(250_050)).toBe("2,500.50");
    expect(koboToInput(0)).toBe("");
  });
});

describe("rows", () => {
  const sized = dish({
    price_kobo: 0,
    options: [
      { is_required: true, max_selections: 1, choices: [{ price_modifier_kobo: 300_000 }, { price_modifier_kobo: 200_000 }] },
    ],
  });

  it("labels price, sizes and add-ons", () => {
    expect(priceLabel(dish())).toBe("₦2,500");
    expect(priceLabel(sized)).toBe("From ₦2,000");
    expect(priceLabel(dish({ is_addon_only: true }))).toBe("Add-on");
  });

  it("only offers in-place price editing for a single price", () => {
    expect(hasInlinePrice(dish())).toBe(true);
    expect(hasInlinePrice(sized)).toBe(false);
    expect(hasInlinePrice(dish({ is_addon_only: true }))).toBe(false);
  });

  it("is sold out when switched off or out of tracked stock", () => {
    expect(isSoldOut(dish())).toBe(false);
    expect(isSoldOut(dish({ is_available: false }))).toBe(true);
    expect(isSoldOut(dish({ track_inventory: true, stock_quantity: 0 }))).toBe(true);
    expect(isSoldOut(dish({ track_inventory: true, stock_quantity: 3 }))).toBe(false);
    expect(isSoldOut(dish({ track_inventory: false, stock_quantity: 0 }))).toBe(false);
  });

  it("summarises the menu without counting add-ons", () => {
    expect(menuSummary([dish(), dish({ is_available: false }), dish({ is_addon_only: true })])).toBe(
      "2 items · 1 sold out",
    );
    expect(menuSummary([dish()])).toBe("1 item");
  });
});

describe("CSV", () => {
  it("splits quoted cells", () => {
    expect(splitCsvLine('Jollof,"Rice, smoky","He said ""hot"""')).toEqual(["Jollof", "Rice, smoky", 'He said "hot"']);
  });

  it("parses rows and flags bad ones", () => {
    const r = parseMenuCsv("﻿Name,Price,Category\nJollof,\"2,500\",Mains\n,100,\nSuya,cheap,Grill\n");
    if (r.headerError) throw new Error(r.headerError);
    expect(r.rows).toHaveLength(3);
    expect(r.rows[0]).toMatchObject({ line: 2, name: "Jollof", priceKobo: 250_000, category: "Mains", errors: [] });
    expect(r.rows[1].errors).toContain("No name");
    expect(r.rows[2].errors).toContain("Price isn’t a number");
  });

  it("explains a missing column", () => {
    const r = parseMenuCsv("title,cost\nJollof,2500\n");
    expect(r.headerError).toMatch(/“name” and a “price”/);
  });
});
