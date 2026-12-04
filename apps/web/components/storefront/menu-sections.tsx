"use client";

import { useMemo, useState } from "react";
import type { MenuCategory, MenuItemWithOptions } from "@foodo/database";
import { FeaturedCard, MenuItemCard } from "./menu-item-card";
import { MenuItemSheet } from "./menu-item-sheet";
import { CartBar } from "./cart-bar";
import { CategoryTabs, type CategoryTab } from "./category-tabs";
import { SaleBanner, type MenuSale } from "./menu-price";

interface MenuSectionsProps {
  categories: MenuCategory[];
  items: MenuItemWithOptions[];
  /** Categories that have items, all of them sold out today. */
  soldOutCategoryIds: string[];
  sale: MenuSale | null;
}

/**
 * The whole ordering surface of the store page: category bar, featured strip,
 * every section, the item sheet and the cart bar.
 */
export function MenuSections({ categories, items, soldOutCategoryIds, sale }: MenuSectionsProps) {
  const [selectedItem, setSelectedItem] = useState<MenuItemWithOptions | null>(null);
  const soldOut = useMemo(() => new Set(soldOutCategoryIds), [soldOutCategoryIds]);

  const { byCategory, uncategorized, featured } = useMemo(() => {
    const byCategory = new Map<string, MenuItemWithOptions[]>();
    const uncategorized: MenuItemWithOptions[] = [];
    for (const item of items) {
      if (item.category_id) {
        const list = byCategory.get(item.category_id) ?? [];
        list.push(item);
        byCategory.set(item.category_id, list);
      } else {
        uncategorized.push(item);
      }
    }
    const featured = items
      .filter((i) => i.is_featured && i.is_available)
      .sort(
        (a, b) =>
          a.featured_order - b.featured_order || Date.parse(b.created_at) - Date.parse(a.created_at)
      );
    return { byCategory, uncategorized, featured };
  }, [items]);

  // Only categories that render something: ones with dishes, or sold out today.
  const shown = categories.filter((c) => (byCategory.get(c.id)?.length ?? 0) > 0 || soldOut.has(c.id));

  const tabs: CategoryTab[] = [
    ...(featured.length > 0 ? [{ id: "featured", name: "Featured" }] : []),
    ...shown.map((c) => ({ id: c.id, name: c.name, soldOut: soldOut.has(c.id) })),
    ...(uncategorized.length > 0 ? [{ id: "more", name: "More" }] : []),
  ];

  return (
    <>
      <div id="menu" className="scroll-mt-4" />
      <CategoryTabs tabs={tabs} />

      {sale && (
        <div className="mt-4 [&>div]:mx-4 md:[&>div]:mx-0">
          <SaleBanner sale={sale} />
        </div>
      )}

      {featured.length > 0 && (
        <section id="cat-featured" aria-labelledby="h-featured" className="scroll-mt-16 pt-6">
          <h2 id="h-featured" className="px-4 text-[20px] font-bold tracking-tight text-ink-900 md:px-0">
            Featured
          </h2>
          <div className="scrollbar-hide mt-3 flex gap-3 overflow-x-auto px-4 pb-1 md:px-0">
            {featured.map((item) => (
              <FeaturedCard key={item.id} item={item} onSelect={setSelectedItem} sale={sale} />
            ))}
          </div>
        </section>
      )}

      {shown.map((cat) => {
        const list = byCategory.get(cat.id) ?? [];
        return (
          <section
            key={cat.id}
            id={`cat-${cat.id}`}
            aria-labelledby={`h-${cat.id}`}
            className="scroll-mt-16 px-4 pt-7 md:px-0"
          >
            <h2 id={`h-${cat.id}`} className="text-[20px] font-bold tracking-tight text-ink-900">
              {cat.name}
            </h2>
            {cat.description && (
              <p className="mt-1 text-[13px] leading-relaxed text-ink-500">{cat.description}</p>
            )}
            {list.length === 0 ? (
              <p className="mt-3 rounded-xl bg-ink-50 px-4 py-3 text-[14px] text-ink-500">
                Sold out today. Check back soon.
              </p>
            ) : (
              <ItemList items={list} onSelect={setSelectedItem} sale={sale} />
            )}
          </section>
        );
      })}

      {uncategorized.length > 0 && (
        <section id="cat-more" aria-labelledby="h-more" className="scroll-mt-16 px-4 pt-7 md:px-0">
          <h2 id="h-more" className="text-[20px] font-bold tracking-tight text-ink-900">
            More
          </h2>
          <ItemList items={uncategorized} onSelect={setSelectedItem} sale={sale} />
        </section>
      )}

      {items.length === 0 && shown.length === 0 && (
        <p className="px-4 py-16 text-center text-[15px] text-ink-500">
          The menu is being updated. Check back soon.
        </p>
      )}

      <MenuItemSheet
        item={selectedItem}
        onClose={() => setSelectedItem(null)}
        allItems={items}
        onSelect={setSelectedItem}
        sale={sale}
      />
      <CartBar />
    </>
  );
}

function ItemList({
  items,
  onSelect,
  sale,
}: {
  items: MenuItemWithOptions[];
  onSelect: (item: MenuItemWithOptions) => void;
  sale: MenuSale | null;
}) {
  return (
    <div className="mt-1 divide-y divide-ink-100 md:mt-3 md:grid md:grid-cols-2 md:gap-3 md:divide-y-0">
      {items.map((item) => (
        <MenuItemCard key={item.id} item={item} onSelect={onSelect} sale={sale} />
      ))}
    </div>
  );
}
