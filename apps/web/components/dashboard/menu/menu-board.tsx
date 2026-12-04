"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Download, Ellipsis, GripVertical, Plus, Search, Star, Upload, UtensilsCrossed, X } from "lucide-react";
import { cn } from "@foodo/ui";
import type { MenuCategory, MenuItemWithOptions } from "@foodo/database";
import { createBrowserClient } from "@/lib/supabase/client";
import { csvCell, isSoldOut, matchesSearch, menuSummary } from "@/lib/menu/menu-logic";
import { DishRow, type RowDish } from "./dish-row";
import { DishSheet, type DeleteResult } from "./dish-sheet";
import { CsvImport, downloadCsv } from "./csv-import";

const FEATURED = "featured";

/**
 * The owner's Menu (redesign agreed 4 Dec 2026). Built around what happens
 * most: something runs out (find it, one tap), a price changes (tap it, type),
 * a new item goes on (photo, name, price, category, done). Arranging and
 * spreadsheets are a step further away.
 */
export function MenuBoard({
  restaurantId,
  initialCategories,
  initialItems,
  schedulingEnabled,
}: {
  restaurantId: string;
  initialCategories: MenuCategory[];
  initialItems: MenuItemWithOptions[];
  schedulingEnabled: boolean;
}) {
  const [supabase] = useState(() => createBrowserClient());
  const [categories, setCategories] = useState(initialCategories);
  const [items, setItems] = useState(initialItems);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | null>(initialCategories[0]?.id ?? null);
  const [sheet, setSheet] = useState<{ item: MenuItemWithOptions | null } | null>(null);
  const [importing, setImporting] = useState(false);
  const [addingCategory, setAddingCategory] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function say(message: string) {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 4000);
  }

  const patch = (id: string, p: Partial<MenuItemWithOptions>) =>
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...p } : i)));

  const featured = useMemo(
    () =>
      items
        .filter((i) => i.is_featured && !i.is_addon_only)
        .sort((a, b) => a.featured_order - b.featured_order || Date.parse(b.created_at) - Date.parse(a.created_at)),
    [items],
  );
  const catName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);

  // If the open category disappears (deleted), fall back to the first one.
  const activeId =
    active === FEATURED ? (featured.length > 0 ? FEATURED : (categories[0]?.id ?? null)) : categories.some((c) => c.id === active) ? active : (categories[0]?.id ?? null);
  const activeCategory = categories.find((c) => c.id === activeId) ?? null;
  const searching = query.trim().length > 0;
  const visible = searching
    ? items.filter((i) => matchesSearch(i, query))
    : activeId === FEATURED
      ? featured
      : items.filter((i) => i.category_id === activeId);

  // ── Service actions ──

  async function toggle(id: string, current: boolean) {
    const name = items.find((i) => i.id === id)?.name ?? "that item";
    patch(id, { is_available: !current });
    const { error } = await supabase.from("menu_items").update({ is_available: !current }).eq("id", id);
    if (error) {
      patch(id, { is_available: current });
      say(`Couldn’t update ${name}. Try again.`);
    }
  }

  async function stock(id: string, delta: number) {
    const item = items.find((i) => i.id === id);
    if (!item?.track_inventory) return;
    const before = item.stock_quantity ?? 0;
    const next = Math.max(0, before + delta);
    patch(id, { stock_quantity: next });
    const { error } = await supabase.from("menu_items").update({ stock_quantity: next }).eq("id", id);
    if (error) {
      patch(id, { stock_quantity: before });
      say(`Couldn’t update stock for ${item.name}. Try again.`);
    }
  }

  async function savePrice(id: string, kobo: number): Promise<boolean> {
    const { error } = await supabase.from("menu_items").update({ price_kobo: kobo }).eq("id", id);
    if (error) {
      say("Couldn’t change the price. Try again.");
      return false;
    }
    patch(id, { price_kobo: kobo });
    return true;
  }

  async function deleteItem(item: MenuItemWithOptions): Promise<DeleteResult> {
    const { error } = await supabase.from("menu_items").delete().eq("id", item.id);
    // 23503: order history still points at this item.
    if (error) return error.code === "23503" ? "has-orders" : "failed";
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    setSheet(null);
    say(`${item.name} deleted.`);
    return "deleted";
  }

  async function turnOff(item: MenuItemWithOptions) {
    setSheet(null);
    if (item.is_available) await toggle(item.id, true);
    say(`${item.name} is off. Customers won’t see it.`);
  }

  async function moveFeatured(id: string, dir: -1 | 1) {
    const order = [...featured];
    const i = order.findIndex((x) => x.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    const rank = new Map(order.map((x, k) => [x.id, k]));
    setItems((prev) => prev.map((x) => (rank.has(x.id) ? { ...x, featured_order: rank.get(x.id)! } : x)));
    const results = await Promise.all(order.map((x, k) => supabase.from("menu_items").update({ featured_order: k }).eq("id", x.id)));
    if (results.some((r) => r.error)) say("Couldn’t save the new order. Try again.");
  }

  // ── Categories ──

  async function reorderCategories(next: MenuCategory[]) {
    const before = categories;
    setCategories(next.map((c, i) => ({ ...c, display_order: i })));
    const results = await Promise.all(next.map((c, i) => supabase.from("menu_categories").update({ display_order: i }).eq("id", c.id)));
    if (results.some((r) => r.error)) {
      setCategories(before);
      say("Couldn’t save the new order. Try again.");
    }
  }

  async function renameCategory(id: string, name: string) {
    const trimmed = name.trim();
    const before = categories.find((c) => c.id === id);
    if (!before || !trimmed || trimmed === before.name) return;
    setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, name: trimmed } : c)));
    const { error } = await supabase.from("menu_categories").update({ name: trimmed }).eq("id", id);
    if (error) {
      setCategories((prev) => prev.map((c) => (c.id === id ? before : c)));
      say("Couldn’t rename it. Try again.");
    }
  }

  async function deleteCategory(id: string): Promise<boolean> {
    const { error } = await supabase.from("menu_categories").delete().eq("id", id);
    if (error) {
      say("Couldn’t delete it. Try again.");
      return false;
    }
    setCategories((prev) => prev.filter((c) => c.id !== id));
    return true;
  }

  async function addCategory(name: string): Promise<boolean> {
    const { data, error } = await supabase
      .from("menu_categories")
      .insert({ restaurant_id: restaurantId, name: name.trim(), display_order: categories.length })
      .select("*")
      .single();
    if (error) return false;
    setCategories((prev) => [...prev, data as MenuCategory]);
    setActive(data.id);
    setAddingCategory(false);
    return true;
  }

  function exportCsv() {
    const header = "name,description,price,category,is_featured,prep_time_minutes,image_url";
    const lines = items
      .filter((i) => !i.is_addon_only)
      .map((i) =>
        [
          csvCell(i.name),
          csvCell(i.description ?? ""),
          String(i.price_kobo / 100),
          csvCell(i.category_id ? (catName.get(i.category_id) ?? "") : ""),
          String(i.is_featured),
          String((i as { prep_time_minutes?: number | null }).prep_time_minutes ?? ""),
          i.image_url ?? "",
        ].join(","),
      );
    downloadCsv("menu.csv", [header, ...lines].join("\n"));
  }

  const addonCategory = categories.find((c) => c.is_addon_group) ?? null;
  const addons = items.filter((i) => i.is_addon_only).map((i) => ({ id: i.id, name: i.name }));
  const empty = items.length === 0 && categories.length === 0;

  const row = (item: MenuItemWithOptions, withCategory: boolean) => (
    <DishRow
      key={item.id}
      item={item as RowDish}
      categoryName={withCategory ? (item.category_id ? catName.get(item.category_id) : undefined) : undefined}
      onToggle={toggle}
      onStock={stock}
      onOpen={() => setSheet({ item })}
      onSavePrice={savePrice}
    />
  );

  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12">
      <div className="max-w-6xl px-4 md:px-8">
        <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3 pt-7 pb-5">
          <div className="min-w-0">
            <h1 className="font-display text-[32px] font-extrabold leading-[38px] tracking-[-0.02em] text-ink-900">Menu</h1>
            <p className="mt-1 text-[15px] text-ink-500">{menuSummary(items)}</p>
          </div>
          <div className="flex items-center gap-2">
            <SearchField value={query} onChange={setQuery} className="hidden w-64 md:flex" />
            <MoreMenu onImport={() => setImporting(true)} onExport={exportCsv} canExport={items.length > 0} />
            <button
              onClick={() => setSheet({ item: null })}
              className="flex h-11 items-center gap-1.5 rounded-xl bg-brand px-4 text-[15px] font-semibold text-on-brand hover:bg-brand-hover cursor-pointer"
            >
              <Plus size={18} strokeWidth={2.5} /> Add item
            </button>
          </div>
          <SearchField value={query} onChange={setQuery} className="flex w-full md:hidden" />
        </header>

        {empty ? (
          <EmptyMenu onAdd={() => setSheet({ item: null })} onImport={() => setImporting(true)} />
        ) : (
          <div className="overflow-hidden rounded-2xl border border-ink-200/70 bg-surface md:flex">
            {/* Phone: categories as chips */}
            {!searching && (
              <nav aria-label="Categories" className="border-b border-ink-100 md:hidden">
                <div className="scrollbar-hide flex gap-2 overflow-x-auto px-4 py-3">
                  {featured.length > 0 && (
                    <Chip active={activeId === FEATURED} onClick={() => setActive(FEATURED)}>
                      <Star size={13} className="fill-current" /> Featured
                    </Chip>
                  )}
                  {categories.map((c) => (
                    <Chip key={c.id} active={activeId === c.id} onClick={() => setActive(c.id)}>
                      {c.name}
                    </Chip>
                  ))}
                  <Chip active={false} onClick={() => setAddingCategory(true)} dashed>
                    <Plus size={14} /> Category
                  </Chip>
                </div>
              </nav>
            )}

            {/* Desktop: category rail */}
            <CategoryRail
              categories={categories}
              items={items}
              featuredCount={featured.length}
              activeId={searching ? null : activeId}
              onSelect={(id) => {
                setQuery("");
                setActive(id);
              }}
              onReorder={reorderCategories}
              onRename={renameCategory}
              onAdd={() => setAddingCategory(true)}
            />

            <section className="min-h-[420px] min-w-0 flex-1" aria-live="polite">
              {searching ? (
                <PaneHeader title={`Results for “${query.trim()}”`} detail={`${visible.length} found`} />
              ) : activeId === FEATURED ? (
                <PaneHeader title="Featured" detail="Shown first on your storefront, in this order." />
              ) : activeCategory ? (
                <CategoryHeader
                  key={activeCategory.id}
                  category={activeCategory}
                  count={visible.length}
                  soldOut={visible.filter(isSoldOut).length}
                  onRename={(n) => renameCategory(activeCategory.id, n)}
                  onDelete={() => deleteCategory(activeCategory.id)}
                  onAdd={() => setSheet({ item: null })}
                />
              ) : (
                <PaneHeader title="No categories yet" detail="Add one to group your items." />
              )}

              {visible.length === 0 ? (
                <div className="flex flex-col items-center px-6 py-16 text-center">
                  <span className="flex size-12 items-center justify-center rounded-full bg-ink-100">
                    <UtensilsCrossed size={20} className="text-ink-500" />
                  </span>
                  <p className="mt-3 text-base font-semibold text-ink-900">
                    {searching ? "Nothing matches." : "Nothing here yet."}
                  </p>
                  <p className="mt-1 text-[15px] text-ink-500">
                    {searching ? "Try another name." : "Add an item and it shows up here."}
                  </p>
                </div>
              ) : activeId === FEATURED && !searching ? (
                <ol className="divide-y divide-ink-100">
                  {visible.map((item, i) => (
                    <li key={item.id} className="flex items-center">
                      <span className="w-8 flex-shrink-0 pl-4 text-sm font-semibold text-ink-400 tabular-nums md:pl-5">{i + 1}</span>
                      <div className="min-w-0 flex-1">{row(item, true)}</div>
                      <div className="flex flex-col pr-2 md:pr-3">
                        <button
                          onClick={() => void moveFeatured(item.id, -1)}
                          disabled={i === 0}
                          aria-label={`Move ${item.name} up`}
                          className="flex size-9 items-center justify-center rounded-lg text-ink-500 hover:bg-ink-100 disabled:text-ink-200 disabled:hover:bg-transparent cursor-pointer"
                        >
                          <ChevronUp size={18} />
                        </button>
                        <button
                          onClick={() => void moveFeatured(item.id, 1)}
                          disabled={i === visible.length - 1}
                          aria-label={`Move ${item.name} down`}
                          className="flex size-9 items-center justify-center rounded-lg text-ink-500 hover:bg-ink-100 disabled:text-ink-200 disabled:hover:bg-transparent cursor-pointer"
                        >
                          <ChevronDown size={18} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="divide-y divide-ink-100">{visible.map((item) => row(item, searching))}</div>
              )}
            </section>
          </div>
        )}
      </div>

      {sheet && (
        <DishSheet
          key={sheet.item?.id ?? "new"}
          restaurantId={restaurantId}
          categories={categories}
          item={sheet.item}
          defaultCategoryId={activeId && activeId !== FEATURED ? activeId : null}
          addons={addons}
          addonCategory={addonCategory}
          schedulingEnabled={schedulingEnabled}
          onClose={() => setSheet(null)}
          onSaved={(saved) => {
            setItems((prev) => (prev.some((i) => i.id === saved.id) ? prev.map((i) => (i.id === saved.id ? saved : i)) : [...prev, saved]));
            setSheet(null);
            say(sheet.item ? "Saved." : `${saved.name} is on your menu.`);
          }}
          onDelete={deleteItem}
          onTurnOff={turnOff}
          onAddonCreated={(it) => setItems((prev) => (prev.some((p) => p.id === it.id) ? prev : [...prev, it]))}
          onCategoryCreated={(c) => setCategories((prev) => (prev.some((p) => p.id === c.id) ? prev : [...prev, c]))}
        />
      )}

      {importing && (
        <CsvImport
          restaurantId={restaurantId}
          categories={categories}
          onClose={() => setImporting(false)}
          onImported={(newCats, imported, replaced) => {
            setCategories((prev) => [...prev, ...newCats.filter((c) => !prev.some((p) => p.id === c.id))]);
            setItems((prev) => (replaced ? imported : [...prev, ...imported]));
            setImporting(false);
            say(replaced ? "Your menu is replaced." : `${imported.length} ${imported.length === 1 ? "item" : "items"} added.`);
          }}
        />
      )}

      {addingCategory && <NewCategory onCancel={() => setAddingCategory(false)} onCreate={addCategory} />}

      {toast && (
        <div
          role="status"
          className="fixed inset-x-0 bottom-24 z-[60] mx-auto w-fit max-w-[calc(100%-32px)] rounded-full bg-inverse px-5 py-3 text-[15px] font-medium text-on-inverse shadow-overlay md:bottom-8"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

function SearchField({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <label className={cn("relative h-11 items-center", className)}>
      <Search size={16} className="pointer-events-none absolute left-3.5 text-ink-400" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onChange("")}
        placeholder="Search menu"
        aria-label="Search menu"
        className="h-11 w-full rounded-xl bg-surface pr-9 pl-10 text-[15px] text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-focus [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          onClick={() => onChange("")}
          aria-label="Clear search"
          className="absolute right-2 flex size-7 items-center justify-center rounded-full text-ink-500 hover:bg-ink-100 cursor-pointer"
        >
          <X size={15} />
        </button>
      )}
    </label>
  );
}

function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}

const menuItemClass =
  "flex w-full items-center gap-3 px-4 py-3 text-left text-[15px] text-ink-900 hover:bg-ink-50 disabled:text-ink-400 disabled:hover:bg-transparent cursor-pointer";

function MoreMenu({ onImport, onExport, canExport }: { onImport: () => void; onExport: () => void; canExport: boolean }) {
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="More"
        aria-expanded={open}
        className="flex size-11 items-center justify-center rounded-xl bg-surface text-ink-700 ring-1 ring-inset ring-ink-200 hover:bg-ink-50 cursor-pointer"
      >
        <Ellipsis size={20} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-2 w-64 overflow-hidden rounded-2xl bg-elevated py-1 shadow-overlay ring-1 ring-ink-100">
          <button role="menuitem" className={menuItemClass} onClick={() => (setOpen(false), onImport())}>
            <Upload size={17} className="text-ink-500" /> Import from a spreadsheet
          </button>
          <button role="menuitem" className={menuItemClass} disabled={!canExport} onClick={() => (setOpen(false), onExport())}>
            <Download size={17} className="text-ink-500" /> Download as a spreadsheet
          </button>
        </div>
      )}
    </div>
  );
}

function Chip({
  active,
  onClick,
  dashed,
  children,
}: {
  active: boolean;
  onClick: () => void;
  dashed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex h-9 flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[15px] font-medium transition-colors cursor-pointer",
        active
          ? "bg-inverse text-on-inverse"
          : dashed
            ? "border border-dashed border-ink-300 text-ink-600"
            : "bg-ink-50 text-ink-700 ring-1 ring-inset ring-ink-100",
      )}
    >
      {children}
    </button>
  );
}

function PaneHeader({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="border-b border-ink-100 px-4 py-4 md:px-5">
      <h2 className="truncate font-display text-[22px] font-bold leading-7 tracking-[-0.01em] text-ink-900">{title}</h2>
      <p className="mt-0.5 text-[15px] text-ink-500">{detail}</p>
    </div>
  );
}

function CategoryHeader({
  category,
  count,
  soldOut,
  onRename,
  onDelete,
  onAdd,
}: {
  category: MenuCategory;
  count: number;
  soldOut: number;
  onRename: (name: string) => void;
  onDelete: () => Promise<boolean>;
  onAdd: () => void;
}) {
  const { open, setOpen, ref } = usePopover();
  const [renaming, setRenaming] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const detail = `${count} ${count === 1 ? "item" : "items"}${soldOut > 0 ? ` · ${soldOut} sold out` : ""}`;

  return (
    <div className="border-b border-ink-100 px-4 py-4 md:px-5">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <NameInput
              initial={category.name}
              onDone={(n) => {
                setRenaming(false);
                if (n !== null) onRename(n);
              }}
            />
          ) : (
            <h2 className="truncate font-display text-[22px] font-bold leading-7 tracking-[-0.01em] text-ink-900">{category.name}</h2>
          )}
          <p className="mt-0.5 text-[15px] text-ink-500">{detail}</p>
        </div>
        <button
          onClick={onAdd}
          className="hidden h-10 items-center gap-1.5 rounded-xl px-3.5 text-[15px] font-semibold text-leaf-700 hover:bg-leaf-50 sm:flex cursor-pointer"
        >
          <Plus size={16} /> Add item
        </button>
        <div ref={ref} className="relative">
          <button
            onClick={() => setOpen((o) => !o)}
            aria-label={`${category.name} options`}
            aria-expanded={open}
            className="flex size-10 items-center justify-center rounded-xl text-ink-600 hover:bg-ink-100 cursor-pointer"
          >
            <Ellipsis size={20} />
          </button>
          {open && (
            <div role="menu" className="absolute right-0 z-30 mt-1 w-52 overflow-hidden rounded-2xl bg-elevated py-1 shadow-overlay ring-1 ring-ink-100">
              <button role="menuitem" className={menuItemClass} onClick={() => (setOpen(false), setRenaming(true))}>
                Rename
              </button>
              <button
                role="menuitem"
                className={cn(menuItemClass, "text-pepper-600")}
                onClick={() => {
                  setOpen(false);
                  if (count > 0) setBlocked(true);
                  else setConfirming(true);
                }}
              >
                Delete category
              </button>
            </div>
          )}
        </div>
      </div>

      {blocked && (
        <Notice onDismiss={() => setBlocked(false)}>
          Move or delete the {count} {count === 1 ? "item" : "items"} in {category.name} first.
        </Notice>
      )}
      {confirming && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl bg-pepper-50 px-4 py-3">
          <p className="flex-1 text-[15px] text-ink-900">Delete {category.name}?</p>
          <button
            onClick={async () => {
              if (await onDelete()) setConfirming(false);
            }}
            className="h-9 rounded-lg bg-danger px-3.5 text-sm font-semibold text-on-danger hover:bg-danger-hover cursor-pointer"
          >
            Delete
          </button>
          <button onClick={() => setConfirming(false)} className="h-9 rounded-lg px-3.5 text-sm font-semibold text-ink-700 hover:bg-surface cursor-pointer">
            Keep it
          </button>
        </div>
      )}
    </div>
  );
}

function Notice({ children, onDismiss }: { children: React.ReactNode; onDismiss: () => void }) {
  return (
    <div className="mt-3 flex items-center gap-3 rounded-xl bg-ink-50 px-4 py-3">
      <p className="flex-1 text-[15px] text-ink-700">{children}</p>
      <button onClick={onDismiss} className="text-sm font-semibold text-ink-900 cursor-pointer">
        OK
      </button>
    </div>
  );
}

function NameInput({ initial, onDone }: { initial: string; onDone: (name: string | null) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <input
      value={value}
      autoFocus
      aria-label="Category name"
      onFocus={(e) => e.target.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => onDone(value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") onDone(value);
        if (e.key === "Escape") onDone(null);
      }}
      className="w-full rounded-lg bg-surface px-2 py-0.5 font-display text-[22px] font-bold text-ink-900 ring-2 ring-inset ring-focus focus:outline-none"
    />
  );
}

function CategoryRail({
  categories,
  items,
  featuredCount,
  activeId,
  onSelect,
  onReorder,
  onRename,
  onAdd,
}: {
  categories: MenuCategory[];
  items: MenuItemWithOptions[];
  featuredCount: number;
  activeId: string | null;
  onSelect: (id: string) => void;
  onReorder: (next: MenuCategory[]) => void;
  onRename: (id: string, name: string) => void;
  onAdd: () => void;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);

  function drop() {
    const from = categories.findIndex((c) => c.id === dragId);
    const to = dropAt;
    setDragId(null);
    setDropAt(null);
    if (from < 0 || to === null) return;
    const next = [...categories];
    const [moved] = next.splice(from, 1);
    const at = from < to ? to - 1 : to;
    if (at === from) return;
    next.splice(at, 0, moved);
    onReorder(next);
  }

  const entry = (selected: boolean) =>
    cn(
      "relative flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer",
      selected ? "bg-ink-100" : "hover:bg-ink-50",
    );

  return (
    <nav aria-label="Categories" className="hidden w-60 flex-shrink-0 border-r border-ink-100 p-2 md:block">
      {featuredCount > 0 && (
        <button onClick={() => onSelect(FEATURED)} className={cn(entry(activeId === FEATURED), "mb-1")} aria-current={activeId === FEATURED}>
          <Star size={15} className="flex-shrink-0 fill-saffron-500 text-saffron-500" />
          <span className="flex-1 text-[15px] font-medium text-ink-900">Featured</span>
          <span className="text-sm text-ink-500 tabular-nums">{featuredCount}</span>
        </button>
      )}
      <ul>
        {categories.map((c, idx) => {
          const mine = items.filter((i) => i.category_id === c.id);
          const out = mine.filter(isSoldOut).length;
          return (
            <li
              key={c.id}
              draggable={renaming !== c.id}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                setDragId(c.id);
              }}
              onDragEnd={() => {
                setDragId(null);
                setDropAt(null);
              }}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                setDropAt(e.clientY < r.top + r.height / 2 ? idx : idx + 1);
              }}
              onDrop={drop}
              className={cn(
                "group relative",
                dragId === c.id && "opacity-40",
                dragId && dropAt === idx && "before:absolute before:inset-x-3 before:-top-px before:h-0.5 before:rounded-full before:bg-brand",
                dragId && dropAt === categories.length && idx === categories.length - 1 &&
                  "after:absolute after:inset-x-3 after:-bottom-px after:h-0.5 after:rounded-full after:bg-brand",
              )}
            >
              {renaming === c.id ? (
                <div className="px-1 py-1">
                  <input
                    defaultValue={c.name}
                    autoFocus
                    aria-label="Category name"
                    onFocus={(e) => e.target.select()}
                    onBlur={(e) => {
                      setRenaming(null);
                      onRename(c.id, e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                    className="w-full rounded-lg bg-surface px-2.5 py-2 text-[15px] font-medium ring-2 ring-inset ring-focus focus:outline-none"
                  />
                </div>
              ) : (
                <button
                  onClick={() => onSelect(c.id)}
                  onDoubleClick={() => setRenaming(c.id)}
                  aria-current={activeId === c.id}
                  className={entry(activeId === c.id)}
                >
                  <GripVertical
                    size={14}
                    className="-ml-1.5 flex-shrink-0 text-ink-300 opacity-0 transition-opacity group-hover:opacity-100 cursor-grab"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-ink-900">{c.name}</span>
                    {out > 0 && <span className="block text-sm text-pepper-600">{out} sold out</span>}
                  </span>
                  <span className="text-sm text-ink-500 tabular-nums">{mine.length}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <button
        onClick={onAdd}
        className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-[15px] font-medium text-leaf-700 hover:bg-leaf-50 cursor-pointer"
      >
        <Plus size={16} /> New category
      </button>
    </nav>
  );
}

function NewCategory({ onCancel, onCreate }: { onCancel: () => void; onCreate: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const ok = await onCreate(name);
    setBusy(false);
    if (!ok) setError("Couldn’t add it. Try again.");
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={onCancel}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="New category"
        className="w-full max-w-sm rounded-t-3xl bg-elevated p-6 shadow-overlay sm:rounded-3xl"
      >
        <h2 className="font-display text-xl font-bold text-ink-900">New category</h2>
        <p className="mt-1 text-[15px] text-ink-500">Group items the way customers look for them.</p>
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
          autoFocus
          placeholder="Starters, Mains, Drinks"
          aria-label="Category name"
          className="mt-4 w-full rounded-xl bg-surface px-3.5 py-3 text-base text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-focus"
        />
        {error && <p className="mt-2 text-sm text-pepper-700">{error}</p>}
        <div className="mt-5 flex gap-2">
          <button
            type="submit"
            disabled={!name.trim() || busy}
            className="h-12 flex-1 rounded-xl bg-brand text-base font-semibold text-on-brand hover:bg-brand-hover disabled:bg-ink-100 disabled:text-ink-400 cursor-pointer disabled:cursor-default"
          >
            {busy ? "Adding…" : "Add category"}
          </button>
          <button type="button" onClick={onCancel} className="h-12 rounded-xl px-5 text-base font-semibold text-ink-700 hover:bg-ink-50 cursor-pointer">
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

function EmptyMenu({ onAdd, onImport }: { onAdd: () => void; onImport: () => void }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-ink-200/70 bg-surface px-6 py-20 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-leaf-50">
        <UtensilsCrossed size={24} className="text-leaf-700" />
      </span>
      <h2 className="mt-4 font-display text-[22px] font-bold text-ink-900">Build your menu</h2>
      <p className="mt-1.5 max-w-sm text-[15px] text-ink-500">
        Add items one by one, or bring your whole menu in from a spreadsheet.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <button onClick={onAdd} className="flex h-11 items-center gap-1.5 rounded-xl bg-brand px-4 text-[15px] font-semibold text-on-brand hover:bg-brand-hover cursor-pointer">
          <Plus size={18} /> Add item
        </button>
        <button
          onClick={onImport}
          className="flex h-11 items-center gap-1.5 rounded-xl px-4 text-[15px] font-semibold text-leaf-700 ring-1 ring-inset ring-leaf-700/80 hover:bg-leaf-50 cursor-pointer"
        >
          <Upload size={17} /> Import a spreadsheet
        </button>
      </div>
    </div>
  );
}
