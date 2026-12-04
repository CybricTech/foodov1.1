"use client";

import Image from "next/image";
import { Plus } from "lucide-react";
import { cn } from "@foodo/ui";
import type { MenuItemWithOptions } from "@foodo/database";
import { transformImage } from "@/lib/images";
import { noticeText } from "@/lib/storefront/copy";
import { ItemPrice, SalePill, type MenuSale } from "./menu-price";

/** Small "New" tag in the store's own colour. */
export function NewBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex flex-shrink-0 items-center rounded-md bg-primary px-1.5 py-[3px] text-[11px] font-bold leading-none text-white",
        className
      )}
    >
      New
    </span>
  );
}

function itemExtras(item: MenuItemWithOptions) {
  const ext = item as unknown as {
    is_made_to_order?: boolean;
    made_to_order_lead_hours?: number | null;
  };
  return {
    madeToOrder: !!ext.is_made_to_order,
    leadHours: ext.made_to_order_lead_hours ?? null,
  };
}

/** "Made to order · 1 day’s notice" — the one quiet line under a dish's name. */
export function madeToOrderLine(item: MenuItemWithOptions): string | null {
  const { madeToOrder, leadHours } = itemExtras(item);
  if (!madeToOrder) return null;
  return leadHours ? `Made to order · ${noticeText(leadHours)}` : "Made to order";
}

interface MenuItemCardProps {
  item: MenuItemWithOptions;
  onSelect: (item: MenuItemWithOptions) => void;
  sale?: MenuSale | null;
}

/**
 * One dish on the menu: name, two lines of description, price, photo on the
 * right with an add button — the row customers already know from delivery
 * apps. The whole row is one tap target. Mobile-first: a divided list on
 * phones, cards from md up.
 */
export function MenuItemCard({ item, onSelect, sale = null }: MenuItemCardProps) {
  const soldOut = !item.is_available;
  const showSale = !!sale && !sale.conditional && !soldOut;
  const mto = soldOut ? null : madeToOrderLine(item);

  return (
    <button
      type="button"
      onClick={() => !soldOut && onSelect(item)}
      disabled={soldOut}
      aria-label={soldOut ? `${item.name}, sold out` : undefined}
      className={cn(
        "group flex w-full gap-3 py-4 text-left transition-colors",
        "md:rounded-2xl md:border md:border-ink-100 md:bg-surface md:p-3",
        soldOut ? "cursor-default" : "cursor-pointer active:bg-ink-50 md:hover:border-ink-200 md:hover:shadow-sm"
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-1.5">
          <p
            className={cn(
              "line-clamp-2 text-[15px] font-semibold leading-snug",
              soldOut ? "text-ink-400" : "text-ink-900"
            )}
          >
            {item.name}
          </p>
          {item.show_new_badge && !soldOut && <NewBadge className="mt-0.5" />}
        </div>
        {item.description && (
          <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-ink-500">{item.description}</p>
        )}
        {mto && <p className="mt-1 text-[12px] font-semibold text-primary">{mto}</p>}
        <div className="mt-2 text-[14px] font-semibold tabular-nums">
          {soldOut ? (
            <span className="text-ink-400">Sold out</span>
          ) : (
            <ItemPrice item={item} sale={sale} />
          )}
        </div>
      </div>

      {item.image_url ? (
        <div className="relative size-[104px] flex-shrink-0">
          <div className="relative size-full overflow-hidden rounded-xl bg-ink-100">
            <Image
              src={transformImage(item.image_url, { width: 208, height: 208, quality: 70 })}
              alt=""
              fill
              unoptimized
              loading="lazy"
              className={cn(
                "object-cover transition-transform duration-300",
                soldOut ? "opacity-60 grayscale" : "md:group-hover:scale-[1.03]"
              )}
              sizes="104px"
            />
          </div>
          {showSale && (
            <div className="absolute left-1.5 top-1.5">
              <SalePill percentOff={sale!.percentOff} />
            </div>
          )}
          {!soldOut && <AddMark className="absolute -bottom-1.5 -right-1.5" />}
        </div>
      ) : (
        !soldOut && <AddMark className="self-center" />
      )}
    </button>
  );
}

/** The round "+" on a dish. Decorative: the whole row is the button. */
function AddMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 items-center justify-center rounded-full bg-surface text-primary shadow-md ring-1 ring-ink-100",
        className
      )}
    >
      <Plus size={18} strokeWidth={2.75} />
    </span>
  );
}

/**
 * A featured dish in the horizontal strip at the top of the menu: photo first,
 * then name and price.
 */
export function FeaturedCard({ item, onSelect, sale = null }: MenuItemCardProps) {
  const showSale = !!sale && !sale.conditional;
  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="group w-[164px] flex-shrink-0 cursor-pointer text-left md:w-[200px]"
    >
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-ink-100">
        {item.image_url ? (
          <Image
            src={transformImage(item.image_url, { width: 400, height: 300, quality: 70 })}
            alt=""
            fill
            unoptimized
            className="object-cover transition-transform duration-300 md:group-hover:scale-[1.03]"
            sizes="200px"
          />
        ) : (
          <div className="flex size-full items-center justify-center bg-primary/10 px-3 text-center text-[13px] font-semibold text-primary">
            {item.name}
          </div>
        )}
        {showSale && (
          <div className="absolute left-2 top-2">
            <SalePill percentOff={sale!.percentOff} />
          </div>
        )}
        <AddMark className="absolute bottom-2 right-2" />
      </div>
      <p className="mt-2 line-clamp-1 text-[14px] font-semibold text-ink-900">{item.name}</p>
      <p className="mt-0.5 text-[13px] font-medium tabular-nums">
        <ItemPrice item={item} sale={sale} />
      </p>
    </button>
  );
}
