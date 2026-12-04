"use client";

import { useEffect, useState } from "react";
import { ShoppingBag } from "lucide-react";
import { formatKobo } from "@foodo/utils";
import { useCartStore } from "@/lib/stores/cart";
import { itemCountLabel } from "@/lib/storefront/copy";
import { CartContents, CartSheet } from "./cart-sheet";
import { useRestaurant } from "./restaurant-context";

/** True once the persisted cart has loaded, so server HTML and first paint agree. */
function useHydrated() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready;
}

/**
 * The bar pinned to the bottom of the phone screen while the order has
 * something in it. Hidden on large screens, where the side panel shows the
 * order instead.
 */
export function CartBar() {
  const { restaurant } = useRestaurant();
  const hydrated = useHydrated();
  const totalItems = useCartStore((s) => s.totalItems)();
  const subtotal = useCartStore((s) => s.subtotalKobo)();
  const cartRestaurant = useCartStore((s) => s.restaurantId);
  const [open, setOpen] = useState(false);

  if (!hydrated || totalItems === 0 || cartRestaurant !== restaurant.id) return null;

  return (
    <>
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-4 lg:hidden"
        style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="pointer-events-auto mx-auto flex h-14 w-full max-w-[560px] items-center justify-between rounded-2xl bg-primary pl-3 pr-5 text-white shadow-xl transition-[filter] active:brightness-95 animate-slide-up"
        >
          <span className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-xl bg-white/20 text-[15px] font-bold tabular-nums">
              {totalItems}
            </span>
            <span className="text-[16px] font-semibold">View order</span>
          </span>
          <span className="text-[16px] font-semibold tabular-nums">{formatKobo(subtotal)}</span>
        </button>
      </div>
      <CartSheet open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** The order, always visible beside the menu on large screens. */
export function CartPanel() {
  const { restaurant } = useRestaurant();
  const hydrated = useHydrated();
  const totalItems = useCartStore((s) => s.totalItems)();
  const cartRestaurant = useCartStore((s) => s.restaurantId);
  const empty = !hydrated || totalItems === 0 || cartRestaurant !== restaurant.id;

  return (
    <div className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-3xl border border-ink-100 bg-surface">
      <div className="px-5 pb-2 pt-5">
        <h2 className="text-[20px] font-bold tracking-tight text-ink-900">Your order</h2>
        {!empty && <p className="text-[13px] text-ink-500">{itemCountLabel(totalItems)}</p>}
      </div>
      {empty ? (
        <div className="flex flex-col items-center px-6 pb-8 pt-6 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-ink-100 text-ink-400">
            <ShoppingBag size={22} />
          </span>
          <p className="mt-3 text-[15px] font-semibold text-ink-900">Nothing here yet</p>
          <p className="mt-1 text-[13px] text-ink-500">Choose something from the menu to start your order.</p>
        </div>
      ) : (
        <CartContents />
      )}
    </div>
  );
}
