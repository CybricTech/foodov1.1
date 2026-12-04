"use client";

import { useMemo, useState } from "react";
import { Search, UtensilsCrossed, X } from "lucide-react";
import { cn } from "@foodo/ui";
import type { MenuCategory } from "@foodo/database";
import { createBrowserClient } from "@/lib/supabase/client";
import { isSoldOut, matchesSearch, menuSummary } from "@/lib/menu/menu-logic";
import { DishRow, type RowDish } from "@/components/dashboard/menu/dish-row";

interface MenuItem {
  id: string;
  name: string;
  description: string | null;
  price_kobo: number;
  image_url: string | null;
  is_available: boolean;
  is_featured: boolean;
  category_id: string | null;
  track_inventory: boolean;
  stock_quantity: number | null;
  is_addon_only?: boolean;
}

/**
 * The kitchen's Menu: find an item, mark it sold out, count stock. The same
 * rows as the owner's Menu, without editing.
 */
export function FrontlineMenuClient({
  initialCategories,
  initialItems,
}: {
  restaurantId: string;
  initialCategories: MenuCategory[];
  initialItems: MenuItem[];
}) {
  const [supabase] = useState(() => createBrowserClient());
  const [items, setItems] = useState(initialItems);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const [toast, setToast] = useState("");

  const patch = (id: string, p: Partial<MenuItem>) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const fail = (message: string) => {
    setToast(message);
    setTimeout(() => setToast(""), 4000);
  };

  async function toggle(id: string, current: boolean) {
    patch(id, { is_available: !current });
    const { error } = await supabase.from("menu_items").update({ is_available: !current }).eq("id", id);
    if (error) {
      patch(id, { is_available: current });
      fail("Couldn’t update that item. Try again.");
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
      fail("Couldn’t update stock. Try again.");
    }
  }

  const catName = useMemo(() => new Map(initialCategories.map((c) => [c.id, c.name])), [initialCategories]);
  const searching = query.trim().length > 0;
  const visible = items.filter((i) =>
    searching ? matchesSearch(i, query) : active === "sold-out" ? isSoldOut(i) : !active || i.category_id === active,
  );
  const soldOutCount = items.filter((i) => !i.is_addon_only && isSoldOut(i)).length;

  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12">
      <div className="max-w-5xl px-4 md:px-8">
        <header className="pt-7 pb-4">
          <h1 className="font-display text-[32px] font-extrabold leading-[38px] tracking-[-0.02em] text-ink-900">Menu</h1>
          <p className="mt-1 text-[15px] text-ink-500">{menuSummary(items)}</p>
          <label className="relative mt-4 flex h-12 items-center">
            <Search size={18} className="pointer-events-none absolute left-4 text-ink-400" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find an item"
              aria-label="Find an item"
              className="h-12 w-full rounded-xl bg-surface pr-11 pl-11 text-base text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-focus [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 flex size-8 items-center justify-center rounded-full text-ink-500 hover:bg-ink-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            )}
          </label>
        </header>

        {!searching && (
          <div className="scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4 pb-4 md:mx-0 md:px-0">
            <Chip active={active === null} onClick={() => setActive(null)}>
              All
            </Chip>
            {soldOutCount > 0 && (
              <Chip active={active === "sold-out"} onClick={() => setActive("sold-out")}>
                Sold out · {soldOutCount}
              </Chip>
            )}
            {initialCategories
              .filter((c) => !c.is_addon_group)
              .map((c) => (
                <Chip key={c.id} active={active === c.id} onClick={() => setActive(c.id)}>
                  {c.name}
                </Chip>
              ))}
          </div>
        )}

        <div className="overflow-hidden rounded-2xl border border-ink-200/70 bg-surface">
          {visible.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-16 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-ink-100">
                <UtensilsCrossed size={20} className="text-ink-500" />
              </span>
              <p className="mt-3 text-base font-semibold text-ink-900">{searching ? "Nothing matches." : "Nothing here."}</p>
            </div>
          ) : (
            <div className="divide-y divide-ink-100">
              {visible.map((item) => (
                <DishRow
                  key={item.id}
                  item={item as RowDish}
                  categoryName={searching || !active || active === "sold-out" ? (item.category_id ? catName.get(item.category_id) : undefined) : undefined}
                  onToggle={toggle}
                  onStock={stock}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {toast && (
        <div role="status" className="fixed inset-x-0 bottom-24 z-[60] mx-auto w-fit rounded-full bg-inverse px-5 py-3 text-[15px] font-medium text-on-inverse shadow-overlay md:bottom-8">
          {toast}
        </div>
      )}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "flex h-10 flex-shrink-0 items-center whitespace-nowrap rounded-full px-4 text-[15px] font-medium transition-colors cursor-pointer",
        active ? "bg-inverse text-on-inverse" : "bg-surface text-ink-700 ring-1 ring-inset ring-ink-200",
      )}
    >
      {children}
    </button>
  );
}
