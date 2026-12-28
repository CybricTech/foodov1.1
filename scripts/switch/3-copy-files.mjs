// Copies photos and signed agreements from Kitchyn's storage to Foodo's.
// Safe to run again: files already there with the same size are skipped.
// Kitchyn is only read. Keys come from .env (Kitchyn) and apps/web/.env (Foodo).
//   node scripts/switch/3-copy-files.mjs          shows what would be copied
//   node scripts/switch/3-copy-files.mjs --copy   copies
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const root = new URL("../../", import.meta.url);
function connect(file, ref) {
  const env = Object.fromEntries(
    readFileSync(new URL(file, root), "utf8").split("\n")
      .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*"?([^"#\s]*)"?/)).filter(Boolean).map((m) => [m[1], m[2]]),
  );
  const url = env.NEXT_PUBLIC_SUPABASE_URL ?? env.SUPABASE_URL ?? "";
  if (!url.includes(ref)) throw new Error(`${file} does not point at ${ref}. Stopped.`);
  return createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
}
const kitchyn = connect(".env", "hcyxbmfbyvgybriloffo");
const foodo = connect("apps/web/.env", "uhaefuadwklrtxndgjsv");
const copying = process.argv.includes("--copy");

async function list(client, bucket, folder = "") {
  const files = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await client.storage.from(bucket).list(folder, { limit: 100, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`${bucket}/${folder}: ${error.message}`);
    for (const f of data) {
      const path = folder ? `${folder}/${f.name}` : f.name;
      if (f.id === null) files.push(...(await list(client, bucket, path)));
      else files.push({ path, size: f.metadata?.size, type: f.metadata?.mimetype, cache: f.metadata?.cacheControl });
    }
    if (data.length < 100) return files;
  }
}

let failed = 0;
for (const bucket of ["menu-images", "blog-images", "merchant-agreements"]) {
  const [from, to] = await Promise.all([list(kitchyn, bucket), list(foodo, bucket)]);
  const have = new Map(to.map((f) => [f.path, f.size]));
  const missing = from.filter((f) => have.get(f.path) !== f.size);
  console.log(`${bucket}: ${from.length} on Kitchyn, ${missing.length} to copy`);
  if (!copying) continue;
  for (const f of missing) {
    const { data, error } = await kitchyn.storage.from(bucket).download(f.path);
    const up = error ? { error } : await foodo.storage.from(bucket).upload(f.path, data, {
      upsert: true, contentType: f.type, cacheControl: f.cache?.match(/\d+/)?.[0] ?? "3600",
    });
    if (up.error) { failed += 1; console.error(`  failed: ${f.path}: ${up.error.message}`); }
  }
}
if (failed) { console.error(`${failed} files failed. Run it again.`); process.exit(1); }
console.log(copying ? "All files are on Foodo." : "Nothing copied. Add --copy to copy.");
