import { describe, expect, it } from "vitest";
import { afterSignIn, safeRedirect } from "@/lib/safe-redirect";
import { notFoundCopy } from "@/lib/not-found";

describe("safeRedirect", () => {
  it("keeps paths on this site", () => {
    expect(safeRedirect("/dashboard/settings?section=payouts", "/")).toBe("/dashboard/settings?section=payouts");
  });
  it.each(["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "javascript:alert(1)", "", null])(
    "refuses %j",
    (bad) => expect(safeRedirect(bad, "/dashboard")).toBe("/dashboard"),
  );
});

describe("afterSignIn", () => {
  it("returns to the exact place, including the part after #", () => {
    expect(afterSignIn("/dashboard/settings?section=payouts", "")).toBe("/dashboard/settings?section=payouts");
    expect(afterSignIn("/dashboard/settings", "#bank-account")).toBe("/dashboard/settings#bank-account");
  });
  it("never loops back to sign-in", () => {
    expect(afterSignIn("/dashboard/login?redirect=/x", "")).toBe("/dashboard");
    expect(afterSignIn(null, "")).toBe("/dashboard");
  });
});

describe("notFoundCopy", () => {
  it("offers the menu on a restaurant's own address", () => {
    expect(notFoundCopy("mnk.foodo.ng", "/men").action).toEqual({ label: "See the menu", href: "/" });
  });
  it("doesn't send people in a circle when the restaurant isn't there", () => {
    expect(notFoundCopy("nope.foodo.ng", "/").action.href).toBe("https://foodo.ng");
    expect(notFoundCopy("nope.foodo.ng", "/nope").title).toContain("restaurant");
  });
  it("knows the dashboard and admin", () => {
    expect(notFoundCopy("dashboard.foodo.ng", "/dashboard/ordrs").action.href).toBe("/dashboard");
    expect(notFoundCopy("localhost:3000", "/admin/x").action.href).toBe("/admin");
    expect(notFoundCopy("foodo.ng", "/dashboards").action.href).toBe("/");
  });
});
