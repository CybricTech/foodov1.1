import { describe, expect, it } from "vitest";
import { classifyHost, legacyRedirectHost, storefrontUrl, STOREFRONT_DOMAIN } from "@/lib/site";

describe("foodo.ng is the canonical domain", () => {
  it("defaults to foodo.ng", () => {
    expect(STOREFRONT_DOMAIN).toBe("foodo.ng");
    expect(storefrontUrl("mnk")).toBe("https://mnk.foodo.ng");
  });

  it("classifies foodo.ng hosts", () => {
    expect(classifyHost("foodo.ng")).toEqual({ role: "apex" });
    expect(classifyHost("dashboard.foodo.ng")).toEqual({ role: "dashboard" });
    expect(classifyHost("mnk.foodo.ng")).toEqual({ role: "storefront", slug: "mnk" });
  });
});

describe("legacyRedirectHost: kitchyn.app keeps working", () => {
  it("maps every kitchyn.app host to the same label on foodo.ng", () => {
    expect(legacyRedirectHost("kitchyn.app")).toBe("foodo.ng");
    expect(legacyRedirectHost("www.kitchyn.app")).toBe("www.foodo.ng");
    expect(legacyRedirectHost("spicesenz.kitchyn.app")).toBe("spicesenz.foodo.ng");
    expect(legacyRedirectHost("dashboard.kitchyn.app:443")).toBe("dashboard.foodo.ng");
    expect(legacyRedirectHost("SpiceSenz.Kitchyn.App")).toBe("spicesenz.foodo.ng");
  });

  it("leaves current and unrelated hosts alone", () => {
    expect(legacyRedirectHost("mnk.foodo.ng")).toBeNull();
    expect(legacyRedirectHost("localhost:3000")).toBeNull();
    expect(legacyRedirectHost("notkitchyn.app")).toBeNull();
    expect(legacyRedirectHost("foo.vercel.app")).toBeNull();
    expect(legacyRedirectHost(null)).toBeNull();
  });
});
