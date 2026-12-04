"use client";

import Link from "next/link";
import { X, UtensilsCrossed, Minus, Plus, Trash2 } from "lucide-react";
import { formatKobo } from "@foodo/utils";
import { cn } from "@foodo/ui";
import { useCartStore, type CartItem } from "@/lib/stores/cart";
import { useScrollLock } from "@/lib/hooks/use-scroll-lock";
import { transformImage } from "@/lib/images";
import { itemCountLabel } from "@/lib/storefront/copy";
import { useRestaurant } from "./restaurant-context";
import { useStoreStatus, type StoreStatus } from "./store-status";

/** What the checkout button can honestly promise right now. */
export function checkoutGate(status: StoreStatus, storeName: string): string | null {
  if (status.hardClosed) return `${storeName} isn’t taking orders right now`;
  if (status.scheduleClosed && !status.canOrderAhead) {
    return status.nextOpen ? `Closed · ${status.nextOpen}` : "Closed right now";
  }
  return null;
}

function optionsSummary(item: CartItem): string {
  return item.selectedOptions
    .flatMap((opt) =>
      opt.choices.map((c) => ((c.quantity ?? 1) > 1 ? `${c.quantity}× ${c.choiceName}` : c.choiceName))
    )
    .join(", ");
}

/**
 * The order's lines and its checkout button. Shared by the phone sheet and
 * the desktop side panel so both always agree.
 */
export function CartContents({ onCheckout }: { onCheckout?: () => void }) {
  const { restaurant } = useRestaurant();
  const status = useStoreStatus();
  const items = useCartStore((s) => s.items);
  const subtotal = useCartStore((s) => s.subtotalKobo)();
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const gate = checkoutGate(status, restaurant.name);

  return (
    <>
      <ul className="min-h-0 flex-1 divide-y divide-ink-100 overflow-y-auto overscroll-contain">
        {items.map((item) => {
          const summary = optionsSummary(item);
          return (
            <li key={item.optionsKey} className="flex items-start gap-3 px-5 py-4">
              {item.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={transformImage(item.imageUrl, { width: 112, height: 112 })}
                  alt=""
                  className="size-14 flex-shrink-0 rounded-xl bg-ink-100 object-cover"
                />
              ) : (
                <div className="flex size-14 flex-shrink-0 items-center justify-center rounded-xl bg-ink-50">
                  <UtensilsCrossed size={20} className="text-ink-300" />
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-[15px] font-semibold leading-snug text-ink-900">{item.name}</p>
                  <p className="flex-shrink-0 text-[15px] font-semibold tabular-nums text-ink-900">
                    {formatKobo(item.lineTotal)}
                  </p>
                </div>
                {summary && <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-500">{summary}</p>}
                {item.specialRequest && (
                  <p className="mt-0.5 line-clamp-1 text-[13px] italic text-ink-500">
                    &ldquo;{item.specialRequest}&rdquo;
                  </p>
                )}

                <div className="mt-2.5 inline-flex h-10 items-center rounded-full border border-ink-200">
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.menuItemId, item.optionsKey, item.quantity - 1)}
                    aria-label={item.quantity === 1 ? `Remove ${item.name}` : `One less ${item.name}`}
                    className="flex size-10 items-center justify-center rounded-full text-ink-700 hover:bg-ink-50"
                  >
                    {item.quantity === 1 ? (
                      <Trash2 size={16} className="text-pepper-600" />
                    ) : (
                      <Minus size={16} strokeWidth={2.5} />
                    )}
                  </button>
                  <span className="w-6 text-center text-[15px] font-semibold tabular-nums text-ink-900">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.menuItemId, item.optionsKey, item.quantity + 1)}
                    aria-label={`One more ${item.name}`}
                    className="flex size-10 items-center justify-center rounded-full text-ink-900 hover:bg-ink-50"
                  >
                    <Plus size={16} strokeWidth={2.5} />
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <div
        className="flex-shrink-0 space-y-3 border-t border-ink-100 bg-surface px-5 pt-4"
        style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
      >
        <div className="flex items-baseline justify-between">
          <span className="text-[15px] text-ink-600">Subtotal</span>
          <span className="text-[17px] font-semibold tabular-nums text-ink-900">{formatKobo(subtotal)}</span>
        </div>
        <p className="text-[13px] text-ink-500">Delivery and any fees are added at checkout.</p>
        {gate ? (
          <p className="flex min-h-12 items-center justify-center rounded-2xl bg-ink-100 px-4 text-center text-[15px] font-semibold text-ink-500">
            {gate}
          </p>
        ) : (
          <Link
            href={`/${restaurant.slug}/checkout`}
            onClick={onCheckout}
            prefetch
            className="flex h-12 w-full items-center justify-center rounded-2xl bg-primary text-[16px] font-semibold text-white transition-[filter] hover:brightness-110 active:brightness-95"
          >
            Go to checkout
          </Link>
        )}
      </div>
    </>
  );
}

/** The cart on phones: a bottom sheet over the menu. */
export function CartSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const totalItems = useCartStore((s) => s.totalItems)();
  useScrollLock(open);

  if (!open) return null;

  return (
    <>
      <div className="fixed inset-0 z-40 bg-scrim/50 animate-fade-in" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-title"
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col rounded-t-3xl bg-surface animate-slide-up",
          "md:inset-x-auto md:right-6 md:bottom-6 md:w-[420px] md:rounded-3xl md:shadow-2xl"
        )}
      >
        <div className="flex flex-shrink-0 items-center justify-between px-5 pb-2 pt-5">
          <div>
            <h2 id="cart-title" className="text-[22px] font-bold tracking-tight text-ink-900">
              Your order
            </h2>
            <p className="text-[13px] text-ink-500">{itemCountLabel(totalItems)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-10 items-center justify-center rounded-full bg-ink-100 text-ink-700 hover:bg-ink-200"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <CartContents onCheckout={onClose} />
      </div>
    </>
  );
}
