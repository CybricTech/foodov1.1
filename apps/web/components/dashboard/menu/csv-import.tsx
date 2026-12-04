"use client";

import { useRef, useState } from "react";
import { Check, Download, FileUp, X } from "lucide-react";
import { cn } from "@foodo/ui";
import { formatKobo } from "@foodo/utils";
import type { MenuCategory, MenuItemWithOptions } from "@foodo/database";
import { createBrowserClient } from "@/lib/supabase/client";
import { CSV_COLUMNS, CSV_TEMPLATE, parseMenuCsv, type ParsedCsvRow } from "@/lib/menu/menu-logic";

const WITH_OPTIONS = "*, options:menu_item_options(*, choices:menu_item_option_choices(*))";

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function downloadTemplate() {
  download("foodo-menu-template.csv", CSV_TEMPLATE);
}

export { download as downloadCsv };

/**
 * Bring a whole menu in from a spreadsheet.
 *
 * "Replace" never deletes: items already ordered can't be (order history
 * points at them). It turns everything off, then turns back on and updates
 * the items whose names match the file, and adds the rest.
 */
export function CsvImport({
  restaurantId,
  categories,
  onClose,
  onImported,
}: {
  restaurantId: string;
  categories: MenuCategory[];
  onClose: () => void;
  onImported: (newCategories: MenuCategory[], items: MenuItemWithOptions[], replaced: boolean) => void;
}) {
  const [supabase] = useState(() => createBrowserClient());
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ParsedCsvRow[]>([]);
  const [headerError, setHeaderError] = useState("");
  const [mode, setMode] = useState<"add" | "replace">("add");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const valid = rows.filter((r) => r.errors.length === 0);
  const invalid = rows.filter((r) => r.errors.length > 0);
  const plural = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setFileName(file.name);
    setError("");
    const reader = new FileReader();
    reader.onload = () => {
      const result = parseMenuCsv(String(reader.result ?? ""));
      if (result.headerError) {
        setHeaderError(result.headerError);
        setRows([]);
      } else {
        setHeaderError("");
        setRows(result.rows);
      }
    };
    reader.readAsText(file);
  }

  async function run() {
    if (valid.length === 0) return;
    setBusy(true);
    setError("");
    try {
      // Categories by name, creating the missing ones.
      const byName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
      const created: MenuCategory[] = [];
      for (const name of [...new Set(valid.map((r) => r.category).filter(Boolean))]) {
        if (byName.has(name.toLowerCase())) continue;
        const { data, error: e } = await supabase
          .from("menu_categories")
          .insert({ restaurant_id: restaurantId, name, display_order: categories.length + created.length })
          .select("*")
          .single();
        if (e) throw e;
        byName.set(name.toLowerCase(), data.id);
        created.push(data as MenuCategory);
      }
      const fields = (r: ParsedCsvRow) => ({
        name: r.name,
        description: r.description || null,
        price_kobo: r.priceKobo,
        price: r.priceKobo,
        category_id: r.category ? (byName.get(r.category.toLowerCase()) ?? null) : null,
        is_featured: r.isFeatured,
        prep_time_minutes: r.prepMinutes,
        image_url: r.imageUrl || null,
        is_available: true,
      });

      if (mode === "replace") {
        const { data: existing, error: fe } = await supabase
          .from("menu_items")
          .select("id, name")
          .eq("restaurant_id", restaurantId)
          .eq("is_addon_only", false);
        if (fe) throw fe;
        const { error: he } = await supabase
          .from("menu_items")
          .update({ is_available: false })
          .eq("restaurant_id", restaurantId)
          .eq("is_addon_only", false);
        if (he) throw he;
        const idByName = new Map((existing ?? []).map((i) => [i.name.toLowerCase(), i.id]));
        const updates = valid.filter((r) => idByName.has(r.name.toLowerCase()));
        const inserts = valid.filter((r) => !idByName.has(r.name.toLowerCase()));
        const results = await Promise.all(
          updates.map((r) => supabase.from("menu_items").update(fields(r)).eq("id", idByName.get(r.name.toLowerCase())!)),
        );
        const failed = results.find((r) => r.error);
        if (failed?.error) throw failed.error;
        if (inserts.length > 0) {
          const { error: ie } = await supabase
            .from("menu_items")
            .insert(inserts.map((r) => ({ ...fields(r), restaurant_id: restaurantId, display_order: 0 })));
          if (ie) throw ie;
        }
        // The whole menu, so the switched-off items show as Sold out.
        const { data: all, error: ae } = await supabase
          .from("menu_items")
          .select(WITH_OPTIONS)
          .eq("restaurant_id", restaurantId)
          .order("display_order", { ascending: true });
        if (ae) throw ae;
        onImported(created, all as unknown as MenuItemWithOptions[], true);
      } else {
        const { data, error: ie } = await supabase
          .from("menu_items")
          .insert(valid.map((r) => ({ ...fields(r), restaurant_id: restaurantId, display_order: 0 })))
          .select(WITH_OPTIONS);
        if (ie) throw ie;
        onImported(created, data as unknown as MenuItemWithOptions[], false);
      }
    } catch {
      setError("The import didn’t finish. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import a menu"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-3xl bg-elevated shadow-overlay sm:rounded-3xl"
      >
        <header className="flex items-start justify-between gap-3 px-6 pt-6 pb-2">
          <div>
            <h2 className="font-display text-xl font-bold text-ink-900">Import a menu</h2>
            <p className="mt-1 text-[15px] text-ink-500">Add many items at once from a spreadsheet.</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex size-9 flex-shrink-0 items-center justify-center rounded-full bg-ink-50 text-ink-500 hover:bg-ink-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-6 pt-3 pb-6">
          <ol className="space-y-5">
            <li className="flex gap-4">
              <Step n={1} />
              <div className="min-w-0 flex-1">
                <p className="text-base font-semibold text-ink-900">Fill in the template</p>
                <p className="mt-1 text-[15px] text-ink-600">
                  One row per item. Name and price are required. Tip: paste your menu and the template into an AI assistant
                  and ask it to fill the rows.
                </p>
                <button
                  onClick={downloadTemplate}
                  className="mt-3 inline-flex h-10 items-center gap-2 rounded-xl px-3.5 text-[15px] font-semibold text-leaf-700 ring-1 ring-inset ring-leaf-700/80 hover:bg-leaf-50 cursor-pointer"
                >
                  <Download size={16} /> Download template
                </button>
                <p className="mt-2 font-mono text-xs text-ink-500">{CSV_COLUMNS}</p>
              </div>
            </li>

            <li className="flex gap-4">
              <Step n={2} />
              <div className="min-w-0 flex-1">
                <p className="text-base font-semibold text-ink-900">Choose the file</p>
                <button
                  onClick={() => fileRef.current?.click()}
                  className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-ink-50 px-4 py-4 text-left ring-1 ring-inset ring-ink-200 hover:bg-ink-100 cursor-pointer"
                >
                  <FileUp size={20} className="flex-shrink-0 text-ink-500" />
                  <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink-800">
                    {fileName || "Choose a .csv file"}
                  </span>
                  {fileName && <span className="text-sm font-semibold text-leaf-700">Change</span>}
                </button>
                <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={pick} className="hidden" />
                {headerError && <p className="mt-3 text-[15px] text-pepper-700">{headerError}</p>}
              </div>
            </li>
          </ol>

          {rows.length > 0 && (
            <div className="mt-6">
              <p className="text-[15px] text-ink-700">
                <span className="font-semibold text-ink-900">{plural(valid.length)} ready.</span>
                {invalid.length > 0 && ` ${invalid.length} ${invalid.length === 1 ? "row needs" : "rows need"} fixing and will be skipped.`}
              </p>
              <ul className="mt-3 max-h-56 divide-y divide-ink-100 overflow-y-auto rounded-2xl ring-1 ring-inset ring-ink-100">
                {rows.map((r) => (
                  <li key={r.line} className="flex items-center gap-3 px-4 py-2.5">
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-[15px]", r.errors.length ? "text-ink-500" : "text-ink-900")}>
                        {r.name || "No name"}
                      </span>
                      <span className="block truncate text-sm text-ink-500">
                        {r.errors.length ? `Row ${r.line}: ${r.errors.join(", ")}` : r.category || "No category"}
                      </span>
                    </span>
                    {r.errors.length === 0 && (
                      <span className="text-[15px] text-ink-700 tabular-nums">{formatKobo(r.priceKobo)}</span>
                    )}
                  </li>
                ))}
              </ul>

              {valid.length > 0 && (
                <fieldset className="mt-5 space-y-2">
                  <legend className="mb-2 text-base font-semibold text-ink-900">What should happen to your current menu?</legend>
                  <Choice
                    checked={mode === "add"}
                    onSelect={() => setMode("add")}
                    title="Keep it"
                    detail={`Add these ${plural(valid.length)} next to what you have.`}
                  />
                  <Choice
                    checked={mode === "replace"}
                    onSelect={() => setMode("replace")}
                    title="Replace it"
                    detail="Only the items in this file stay on sale. Everything else is turned off, not deleted, so you can switch it back on. Items with the same name are updated."
                  />
                </fieldset>
              )}
            </div>
          )}

          {error && <p role="alert" className="mt-4 text-[15px] text-pepper-700">{error}</p>}
        </div>

        <footer className="border-t border-ink-100 px-6 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
          <button
            onClick={() => void run()}
            disabled={valid.length === 0 || busy}
            className="h-12 w-full rounded-xl bg-brand text-base font-semibold text-on-brand hover:bg-brand-hover disabled:bg-ink-100 disabled:text-ink-400 cursor-pointer disabled:cursor-default"
          >
            {busy
              ? "Importing…"
              : valid.length === 0
                ? "Import"
                : mode === "replace"
                  ? `Replace with ${plural(valid.length)}`
                  : `Add ${plural(valid.length)}`}
          </button>
        </footer>
      </div>
    </div>
  );
}

function Step({ n }: { n: number }) {
  return (
    <span className="flex size-7 flex-shrink-0 items-center justify-center rounded-full bg-inverse text-sm font-bold text-on-inverse">
      {n}
    </span>
  );
}

function Choice({ checked, onSelect, title, detail }: { checked: boolean; onSelect: () => void; title: string; detail: string }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-2xl p-4 ring-1 ring-inset transition-colors",
        checked ? "bg-leaf-50 ring-leaf-700/60" : "ring-ink-200 hover:bg-ink-50",
      )}
    >
      <input type="radio" checked={checked} onChange={onSelect} className="sr-only" />
      <span
        aria-hidden
        className={cn(
          "mt-0.5 flex size-5 flex-shrink-0 items-center justify-center rounded-full ring-1 ring-inset",
          checked ? "bg-brand ring-brand text-on-brand" : "ring-ink-300",
        )}
      >
        {checked && <Check size={13} strokeWidth={3} />}
      </span>
      <span>
        <span className="block text-[15px] font-semibold text-ink-900">{title}</span>
        <span className="mt-0.5 block text-sm text-ink-600">{detail}</span>
      </span>
    </label>
  );
}
