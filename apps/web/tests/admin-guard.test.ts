import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { assuranceLevel } from "@/lib/assurance-level";

const app = fileURLToPath(new URL("../app", import.meta.url));
const files = (dir: string, name: string) =>
  readdirSync(join(app, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(name))
    .map((f) => join(dir, f));
const read = (f: string) => readFileSync(join(app, f), "utf8");

/*
 * A layout can't protect the pages under it: Next sends a page's data alongside,
 * or without, its layout. So each page and each handler has to check for itself.
 */
describe("every admin page checks who is asking", () => {
  const pages = files("admin/(protected)", "page.tsx");
  it("finds the pages", () => expect(pages.length).toBeGreaterThan(20));
  it.each(pages)("%s", (page) => {
    const src = read(page);
    // A client page carries no data of its own; what it fetches is checked below.
    if (src.startsWith('"use client"')) return;
    expect(src).toMatch(/export default async function \w+\([\s\S]*?\)\s*\{\s*await requireAdminPage\(\);/);
    expect(src).not.toMatch(/export (async )?function generateMetadata/);
  });
});

describe("every admin route checks who is asking", () => {
  const routes = files("api/admin", "route.ts");
  it("finds the routes", () => expect(routes.length).toBeGreaterThan(40));
  it.each(routes)("%s", (route) => {
    const src = read(route);
    const handlers = src.match(/export async function (GET|POST|PATCH|PUT|DELETE)\b/g) ?? [];
    expect(handlers.length).toBeGreaterThan(0);
    expect(src).toContain('from "@/lib/api/require-admin"');
    expect(src.match(/await requireAdmin\(\)/g)?.length).toBe(handlers.length);
    expect(src).not.toContain("async function requireAdmin");
  });
});

describe("assuranceLevel", () => {
  const token = (payload: object) => `h.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.s`;
  it("reads the level, and treats anything odd as not proven", () => {
    expect(assuranceLevel(token({ aal: "aal2" }))).toBe("aal2");
    expect(assuranceLevel(token({ aal: "aal1" }))).toBe("aal1");
    expect(assuranceLevel(token({}))).toBeNull();
    expect(assuranceLevel("nonsense")).toBeNull();
  });
});
