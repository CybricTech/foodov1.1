"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight, Minus, Plus, Star, UtensilsCrossed } from "lucide-react";
import { cn } from "@foodo/ui";
import {
  hasInlinePrice,
  isSoldOut,
  koboToInput,
  parseNairaToKobo,
  priceLabel,
  type DishLike,
} from "@/lib/menu/menu-logic";

export type RowDish = DishLike & {
  id: string;
  image_url: string | null;
  is_featured: boolean;
  show_new_badge?: boolean | null;
  is_made_to_order?: boolean | null;
};

/**
 * One menu item. The same row serves the owner's Menu and the kitchen's, so
 * "Sold out" works identically everywhere. The owner gets two more things:
 * tap the item to open it, tap the price to change it in place.
 */
export function DishRow({
  item,
  categoryName,
  onToggle,
  onStock,
  onOpen,
  onSavePrice,
}: {
  item: RowDish;
  /** Shown under the name in search results, where categories are mixed. */
  categoryName?: string;
  onToggle: (id: string, current: boolean) => void;
  onStock: (id: string, delta: number) => void;
  onOpen?: (item: RowDish) => void;
  onSavePrice?: (id: string, kobo: number) => Promise<boolean>;
}) {
  const soldOut = isSoldOut(item);
  const stock = item.stock_quantity ?? 0;
  const outOfStock = !!item.track_inventory && stock <= 0;

  const open = onOpen ? () => onOpen(item) : undefined;
  const nameLine = (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className={cn("truncate text-base font-semibold", soldOut ? "text-ink-500" : "text-ink-900")}>{item.name}</span>
      {item.is_featured && <Star size={13} aria-label="Featured" className="flex-shrink-0 fill-saffron-500 text-saffron-500" />}
      {item.show_new_badge && <Tag tone="leaf">New</Tag>}
      {item.is_made_to_order && <Tag tone="ink">Made to order</Tag>}
    </span>
  );

  return (
    <div className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-ink-50/60 md:px-5">
      {open ? (
        <button onClick={open} tabIndex={-1} aria-hidden className="flex-shrink-0 cursor-pointer">
          <Thumb src={item.image_url} dim={soldOut} />
        </button>
      ) : (
        <Thumb src={item.image_url} dim={soldOut} />
      )}

      <div className="min-w-0 flex-1">
        {open ? (
          <button onClick={open} aria-label={`Open ${item.name}`} className="flex w-full min-w-0 text-left cursor-pointer">
            {nameLine}
          </button>
        ) : (
          nameLine
        )}
        {categoryName && <p className="truncate text-sm text-ink-500">{categoryName}</p>}
        {/* Phone: price, sold out and stock under the name. */}
        <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 sm:hidden">
          <Price item={item} onSave={onSavePrice} compact />
          {soldOut && <span className="text-sm font-medium text-pepper-600">Sold out</span>}
          {item.track_inventory && <StockStepper name={item.name} stock={stock} onStep={(d) => onStock(item.id, d)} />}
        </div>
      </div>

      {/* Larger screens: stock, then price, the two numbers that change during service. */}
      <div className="hidden flex-shrink-0 items-center gap-3 sm:flex">
        {item.track_inventory && <StockStepper name={item.name} stock={stock} onStep={(d) => onStock(item.id, d)} />}
        <Price item={item} onSave={onSavePrice} />
      </div>

      <div className="flex flex-shrink-0 items-center gap-2">
        <span
          className={cn("hidden w-[68px] text-right text-sm font-medium sm:block", soldOut ? "text-pepper-600" : "text-transparent")}
          aria-hidden
        >
          Sold out
        </span>
        <button
          role="switch"
          aria-checked={item.is_available}
          aria-label={`${item.name} available to order`}
          title={outOfStock ? "Out of stock. Add stock to sell it again." : undefined}
          onClick={() => onToggle(item.id, item.is_available)}
          className={cn(
            "relative h-[30px] w-[50px] flex-shrink-0 rounded-full transition-colors duration-200 ease-out cursor-pointer",
            item.is_available ? "bg-brand" : "bg-ink-200",
          )}
        >
          <span
            className={cn(
              "absolute top-[3px] left-[3px] size-6 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-transform duration-200 ease-out",
              item.is_available && "translate-x-5",
            )}
          />
        </button>
        {open && <ChevronRight size={16} className="hidden text-ink-300 md:block" aria-hidden />}
      </div>
    </div>
  );
}

function Thumb({ src, dim }: { src: string | null; dim: boolean }) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt=""
        loading="lazy"
        className={cn(
          "size-14 flex-shrink-0 rounded-xl bg-ink-100 object-cover transition-[filter,opacity]",
          dim && "opacity-50 grayscale",
        )}
      />
    );
  }
  return (
    <span className="flex size-14 flex-shrink-0 items-center justify-center rounded-xl bg-ink-100">
      <UtensilsCrossed size={18} className="text-ink-400" aria-hidden />
    </span>
  );
}

function Tag({ tone, children }: { tone: "leaf" | "ink"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "flex-shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold",
        tone === "leaf" ? "bg-leaf-100 text-leaf-700" : "bg-ink-100 text-ink-600",
      )}
    >
      {children}
    </span>
  );
}

function StockStepper({ name, stock, onStep }: { name: string; stock: number; onStep: (delta: number) => void }) {
  return (
    <span className="inline-flex items-center rounded-full ring-1 ring-inset ring-ink-200">
      <button
        onClick={() => onStep(-1)}
        disabled={stock <= 0}
        aria-label={`One less ${name}`}
        className="flex size-8 items-center justify-center rounded-full text-ink-600 hover:bg-ink-100 disabled:text-ink-300 disabled:hover:bg-transparent cursor-pointer disabled:cursor-default"
      >
        <Minus size={14} />
      </button>
      <span
        className={cn("min-w-[52px] text-center text-sm font-semibold tabular-nums", stock <= 0 ? "text-pepper-600" : "text-ink-900")}
        aria-live="polite"
      >
        {stock} left
      </span>
      <button
        onClick={() => onStep(1)}
        aria-label={`One more ${name}`}
        className="flex size-8 items-center justify-center rounded-full text-ink-600 hover:bg-ink-100 cursor-pointer"
      >
        <Plus size={14} />
      </button>
    </span>
  );
}

/**
 * The price, editable in place when the owner allows it and the item has one
 * plain price. Enter or leaving the field saves; Escape puts it back.
 */
function Price({
  item,
  onSave,
  compact,
}: {
  item: RowDish;
  onSave?: (id: string, kobo: number) => Promise<boolean>;
  /** Phone: sits left-aligned under the name. */
  compact?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "error">("idle");
  const inputRef = useRef<HTMLInputElement>(null);
  const editable = !!onSave && hasInlinePrice(item);

  useEffect(() => {
    if (editing) inputRef.current?.select();
  }, [editing]);

  async function commit() {
    const kobo = parseNairaToKobo(value);
    if (kobo === null || kobo <= 0) {
      setState("error");
      inputRef.current?.focus();
      return;
    }
    if (kobo === item.price_kobo) {
      setEditing(false);
      return;
    }
    setState("saving");
    const ok = await onSave!(item.id, kobo);
    setState(ok ? "idle" : "error");
    if (ok) setEditing(false);
  }

  if (!editable) {
    return (
      <span className={cn("text-[15px] text-ink-700 tabular-nums", !compact && "min-w-[72px] text-right")}>{priceLabel(item)}</span>
    );
  }

  if (editing) {
    return (
      <span className="relative inline-flex items-center">
        <span className="pointer-events-none absolute left-2.5 text-[15px] text-ink-500">₦</span>
        <input
          ref={inputRef}
          value={value}
          inputMode="decimal"
          aria-label={`Price of ${item.name} in naira`}
          aria-invalid={state === "error"}
          disabled={state === "saving"}
          onChange={(e) => {
            setValue(e.target.value);
            if (state === "error") setState("idle");
          }}
          onBlur={() => void commit()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void commit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              setState("idle");
              setEditing(false);
            }
          }}
          className={cn(
            "h-9 w-[104px] rounded-lg bg-surface pl-6 pr-2 text-right text-[15px] font-semibold text-ink-900 tabular-nums ring-2 ring-inset focus:outline-none",
            state === "error" ? "ring-pepper-500" : "ring-focus",
          )}
        />
      </span>
    );
  }

  return (
    <button
      onClick={() => {
        setValue(koboToInput(item.price_kobo));
        setState("idle");
        setEditing(true);
      }}
      aria-label={`${priceLabel(item)}. Change price of ${item.name}`}
      title="Change price"
      className={cn(
        "rounded-lg text-[15px] text-ink-700 tabular-nums underline decoration-ink-300 decoration-dotted underline-offset-4 hover:bg-ink-100 hover:text-ink-900 cursor-text",
        compact ? "-mx-1.5 px-1.5 py-0.5" : "min-w-[72px] px-2 py-1.5 text-right no-underline hover:underline",
      )}
    >
      {priceLabel(item)}
    </button>
  );
}
