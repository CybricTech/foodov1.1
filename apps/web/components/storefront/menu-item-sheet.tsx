"use client";

import { useState, useEffect, useRef } from "react";
import { X, CalendarClock, Minus, Plus, Check } from "lucide-react";
import Image from "next/image";
import { formatKobo } from "@foodo/utils";
import { cn } from "@foodo/ui";
import { useCartStore } from "@/lib/stores/cart";
import { useScrollLock } from "@/lib/hooks/use-scroll-lock";
import { transformImage } from "@/lib/images";
import { useRestaurant } from "./restaurant-context";
import { useStoreStatus } from "./store-status";
import { noticeText } from "@/lib/storefront/copy";
import { FeaturedCard, NewBadge } from "./menu-item-card";
import { applyPercent, type MenuSale } from "./menu-price";
import type { MenuItemWithOptions, SelectedOptionSnapshot } from "@foodo/database";

interface MenuItemSheetProps {
  item: MenuItemWithOptions | null;
  onClose: () => void;
  allItems?: MenuItemWithOptions[];
  onSelect?: (item: MenuItemWithOptions) => void;
  sale?: MenuSale | null;
}

// choiceQtys: optionId → choiceId → quantity (0 means unselected)
type ChoiceQtys = Record<string, Record<string, number>>;

const MAX_CHOICE_QTY = 20;

export function MenuItemSheet({ item, onClose, allItems = [], onSelect, sale = null }: MenuItemSheetProps) {
  const { restaurant } = useRestaurant();
  const { hardClosed } = useStoreStatus();
  const addItem = useCartStore((s) => s.addItem);

  const [quantity, setQuantity] = useState(1);
  const [choiceQtys, setChoiceQtys] = useState<ChoiceQtys>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [specialRequest, setSpecialRequest] = useState("");
  const [added, setAdded] = useState(false);
  const [imageExpanded, setImageExpanded] = useState(false);

  // Reset state when item changes
  useEffect(() => {
    if (item) {
      setQuantity(1);
      const defaults: ChoiceQtys = {};
      item.options?.forEach((opt) => {
        defaults[opt.id] = {};
        // Pre-select the single required choice if there's only one
        if (opt.min_selections > 0 && opt.choices.length === 1) {
          defaults[opt.id][opt.choices[0].id] = 1;
        }
      });
      setChoiceQtys(defaults);
      setErrors({});
      setSpecialRequest("");
      setAdded(false);
      setImageExpanded(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.id]);

  const sheetRef = useRef<HTMLDivElement>(null);
  const dragStartY = useRef<number | null>(null);
  const dragCurrentY = useRef(0);
  const dismissing = useRef(false);

  // iOS-compatible scroll lock. Keyed on open/closed rather than on the item, so
  // opening the sheet cannot run a previous cleanup that scrolls the page — the
  // bug that sent a customer back to the top of the menu on every item they
  // tapped. See use-scroll-lock.ts.
  useScrollLock(Boolean(item));

  // Escape closes the sheet on desktop (the lightbox handles its own).
  useEffect(() => {
    if (!item || imageExpanded) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, imageExpanded, onClose]);

  if (!item) return null;

  /** For single-select groups: toggle choice on/off (qty 0 or 1). */
  function handleSingleSelect(optionId: string, choiceId: string) {
    setChoiceQtys((prev) => {
      const current = prev[optionId] ?? {};
      const already = current[choiceId] === 1;
      // Deselect all others, set this to 1 (or 0 if already selected)
      const next: Record<string, number> = {};
      if (!already) next[choiceId] = 1;
      return { ...prev, [optionId]: next };
    });
    setErrors((prev) => ({ ...prev, [optionId]: "" }));
  }

  /** For multi-select groups: set an explicit quantity for a choice. */
  function handleChoiceQty(optionId: string, choiceId: string, delta: number) {
    setChoiceQtys((prev) => {
      const current = prev[optionId] ?? {};
      const current_qty = current[choiceId] ?? 0;
      const next_qty = Math.max(0, Math.min(MAX_CHOICE_QTY, current_qty + delta));
      return {
        ...prev,
        [optionId]: { ...current, [choiceId]: next_qty },
      };
    });
    setErrors((prev) => ({ ...prev, [optionId]: "" }));
  }

  /** Sum of all choice quantities for a given option group. */
  function totalSelected(optionId: string): number {
    return Object.values(choiceQtys[optionId] ?? {}).reduce((s, q) => s + q, 0);
  }

  function validate(): boolean {
    const newErrors: Record<string, string> = {};
    item!.options?.forEach((opt) => {
      const count = totalSelected(opt.id);
      if (count < opt.min_selections) {
        newErrors[opt.id] =
          opt.max_selections === 1 ? "Choose one to continue." : `Choose at least ${opt.min_selections}.`;
      }
      if (opt.max_selections && count > opt.max_selections) {
        newErrors[opt.id] = `Choose up to ${opt.max_selections}.`;
      }
    });
    setErrors(newErrors);
    const first = item!.options?.find((o) => newErrors[o.id]);
    if (first) {
      document.getElementById(`opt-${first.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    return Object.keys(newErrors).length === 0;
  }

  function computeUnitPrice(): number {
    let price = item!.price_kobo;
    item!.options?.forEach((opt) => {
      const qtys = choiceQtys[opt.id] ?? {};
      opt.choices.forEach((choice) => {
        const qty = qtys[choice.id] ?? 0;
        if (qty > 0) price += (choice.price_modifier_kobo ?? 0) * qty;
      });
    });
    return price;
  }

  function buildSnapshot(): SelectedOptionSnapshot[] {
    return (item!.options ?? [])
      .map((opt) => {
        const qtys = choiceQtys[opt.id] ?? {};
        const selectedChoices = opt.choices
          .filter((c) => (qtys[c.id] ?? 0) > 0)
          .map((c) => ({
            choiceId: c.id,
            choiceName: c.name,
            priceModifierKobo: c.price_modifier_kobo ?? 0,
            quantity: qtys[c.id] ?? 1,
          }));
        return { optionId: opt.id, optionName: opt.name, choices: selectedChoices };
      })
      .filter((opt) => opt.choices.length > 0);
  }

  function handleAddToCart() {
    if (!item) return;
    if (!validate()) return;

    const snapshot = buildSnapshot();
    const unitPrice = computeUnitPrice();
    const req = specialRequest.trim();
    // Include quantities in key so 2× Extra Cheese is a different cart line than 1×
    const optionsKey =
      buildOptionsKeyWithQty(snapshot) + (req ? `|req:${req}` : "");

    addItem(restaurant.id, restaurant.slug, {
      menuItemId: item.id,
      name: item.name,
      imageUrl: item.image_url ?? undefined,
      price: unitPrice,
      quantity,
      selectedOptions: snapshot,
      specialRequest: req || undefined,
      optionsKey,
    });

    setAdded(true);
    setTimeout(onClose, 700);
  }

  function onDragStart(e: React.TouchEvent) {
    if (dismissing.current) return;
    dragStartY.current = e.touches[0].clientY;
    dragCurrentY.current = 0;
    if (sheetRef.current) sheetRef.current.style.transition = "none";
  }

  function onDragMove(e: React.TouchEvent) {
    if (dragStartY.current === null || dismissing.current) return;
    const delta = Math.max(0, e.touches[0].clientY - dragStartY.current);
    dragCurrentY.current = delta;
    if (sheetRef.current) sheetRef.current.style.transform = `translateY(${delta}px)`;
  }

  function onDragEnd() {
    if (dragStartY.current === null || dismissing.current) return;
    dragStartY.current = null;
    if (dragCurrentY.current > 80) {
      dismissing.current = true;
      if (sheetRef.current) {
        sheetRef.current.style.transition = "transform 0.28s cubic-bezier(0.32,0.72,0,1)";
        sheetRef.current.style.transform = "translateY(100%)";
      }
      setTimeout(() => { dismissing.current = false; onClose(); }, 280);
    } else {
      if (sheetRef.current) {
        sheetRef.current.style.transition = "transform 0.3s cubic-bezier(0.32,0.72,0,1)";
        sheetRef.current.style.transform = "translateY(0)";
      }
    }
  }

  const unitPrice = computeUnitPrice();
  const totalPrice = unitPrice * quantity;

  const related = allItems
    .filter((i) => i.id !== item.id && i.is_available && i.category_id === item.category_id)
    .slice(0, 8);

  const itemExt = item as unknown as {
    is_made_to_order?: boolean;
    made_to_order_lead_hours?: number | null;
  };
  const madeToOrderLeadHours = itemExt.is_made_to_order
    ? itemExt.made_to_order_lead_hours ?? null
    : null;

  const isSizedItem =
    item.price_kobo === 0 &&
    item.options?.some((o) => o.is_required && o.max_selections === 1);
  const minSizePrice = isSizedItem
    ? Math.min(
        ...(item.options?.flatMap((o) =>
          o.is_required && o.max_selections === 1
            ? o.choices.map((c) => c.price_modifier_kobo ?? 0)
            : []
        ) ?? [0])
      )
    : 0;

  return (
    <>
      {/* Image lightbox — tap/click anywhere or press Esc to close */}
      {imageExpanded && item.image_url && (
        <Lightbox
          src={transformImage(item.image_url, { width: 900, height: 900, quality: 80, resize: "contain" })}
          alt={item.name}
          brandColor={restaurant.primary_color ?? "#0D5C45"}
          onClose={() => setImageExpanded(false)}
        />
      )}

      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-scrim/50 z-40 animate-fade-in"
        onClick={onClose}
      />

      {/* Sheet — bottom sheet on phones, a centred card on larger screens.
          The outer wrapper does the centring so the slide-up and drag
          transforms on the sheet itself never fight a translate. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center md:bottom-8">
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={item.name}
        className="pointer-events-auto relative flex w-full flex-col rounded-t-3xl bg-surface animate-slide-up md:max-w-[480px] md:rounded-3xl md:shadow-2xl overflow-hidden"
        style={{ maxHeight: "92dvh" }}
      >
        {/* Image */}
        {item.image_url ? (
          <div
            className="relative w-full aspect-[15/8] max-h-[34dvh] flex-shrink-0 cursor-zoom-in"
            onClick={() => setImageExpanded(true)}
          >
            <Image
              src={transformImage(item.image_url, { width: 480, height: 256, quality: 75 })}
              alt={item.name}
              fill
              unoptimized
              className="object-cover"
              sizes="(min-width: 768px) 480px, 100vw"
              priority
            />
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              className="absolute right-3 top-3 flex size-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm"
              aria-label="Close"
            >
              <X size={18} strokeWidth={2.5} />
            </button>
          </div>
        ) : (
          <div className="flex justify-end px-3 pt-3 flex-shrink-0">
            <button
              onClick={onClose}
              className="flex size-10 items-center justify-center rounded-full bg-ink-100 text-ink-700"
              aria-label="Close"
            >
              <X size={18} strokeWidth={2.5} />
            </button>
          </div>
        )}

        {/* Drag handle — sits on the photo's top edge when there is one.
            44px touch target; touch-action:none lets our gesture run unblocked. */}
        <div
          className={
            item.image_url
              ? "absolute left-1/2 top-0 z-10 flex h-8 w-28 -translate-x-1/2 cursor-grab items-center justify-center active:cursor-grabbing md:hidden"
              : "flex h-6 flex-shrink-0 cursor-grab items-center justify-center active:cursor-grabbing md:hidden"
          }
          style={{ touchAction: "none" }}
          onTouchStart={onDragStart}
          onTouchMove={onDragMove}
          onTouchEnd={onDragEnd}
        >
          <div className={`h-1 w-10 rounded-full ${item.image_url ? "bg-white/90 shadow-[0_0_0_1px_rgba(0,0,0,0.08),0_1px_3px_rgba(0,0,0,0.3)]" : "bg-ink-300"}`} />
        </div>

        {/* Scrollable content — overscroll-contain stops body from scrolling at boundary */}
        <div
          className={`flex-1 overflow-y-auto px-4 pb-4 ${item.image_url ? "pt-4" : ""}`}
          style={{ overscrollBehavior: "contain", WebkitOverflowScrolling: "touch" }}
        >
          <div className="flex items-start gap-2 mt-1 md:mt-5">
            <h2 className="text-[22px] font-bold leading-tight tracking-tight text-ink-900">{item.name}</h2>
            {item.show_new_badge && <NewBadge className="mt-1.5" />}
          </div>
          {item.description && (
            <p className="mt-1.5 text-[15px] leading-relaxed text-ink-500">{item.description}</p>
          )}
          {(() => {
            const baseKobo = isSizedItem ? minSizePrice : item.price_kobo;
            const onSale = !!sale && !sale.conditional && baseKobo > 0;
            const prefix = isSizedItem ? "From " : "";
            return (
              <p className="mt-2 text-[17px] font-semibold text-ink-900 tabular-nums flex items-baseline gap-2">
                <span>
                  {prefix}
                  {formatKobo(onSale ? applyPercent(baseKobo, sale!.percentOff) : baseKobo)}
                </span>
                {onSale && (
                  <>
                    <span className="text-sm font-medium text-ink-400 line-through">
                      {formatKobo(baseKobo)}
                    </span>
                    <span className="text-[11px] font-bold uppercase tracking-wide text-primary">
                      {sale!.percentOff}% off
                    </span>
                  </>
                )}
              </p>
            );
          })()}

          {/* Made to Order — prominent, on-brand callout. A small badge on the
              grid card isn't enough on its own (easy to miss), so this
              repeats the notice right where the customer is about to commit
              to the item, in the restaurant's own brand colour. */}
          {madeToOrderLeadHours && (
            <div className="mt-4 flex items-start gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-3.5">
              <div className="w-9 h-9 rounded-xl bg-primary/15 flex items-center justify-center flex-shrink-0">
                <CalendarClock size={17} className="text-primary" />
              </div>
              <div>
                <p className="text-sm font-bold text-primary">Made to order</p>
                <p className="text-[13px] text-ink-600 mt-0.5 leading-relaxed">
                  Needs {noticeText(madeToOrderLeadHours)}. You&rsquo;ll choose a time for your
                  whole order at checkout.
                </p>
              </div>
            </div>
          )}

          {/* Options */}
          {item.options?.map((opt) => {
            // Radio when max_selections === 1 (single pick), regardless of required/optional
            const isSingleSelect = opt.max_selections === 1;
            const isSizeGroup = isSizedItem && opt.is_required && isSingleSelect;
            const count = totalSelected(opt.id);

            return (
              <div key={opt.id} id={`opt-${opt.id}`} className="mt-6 scroll-mt-4">
                <div className="flex items-baseline justify-between gap-3 mb-2">
                  <h3 className="font-semibold text-ink-900 text-[16px]">{opt.name}</h3>
                  <span
                    className={cn(
                      "flex-shrink-0 text-[13px]",
                      errors[opt.id]
                        ? "font-semibold text-pepper-600"
                        : opt.min_selections > 0
                          ? "font-medium text-ink-700"
                          : "text-ink-400"
                    )}
                  >
                    {requirementLabel(opt.min_selections, opt.max_selections)}
                  </span>
                </div>
                {errors[opt.id] && (
                  <p role="alert" className="text-[13px] text-pepper-600 mb-2">{errors[opt.id]}</p>
                )}

                <div className="space-y-2">
                  {opt.choices.map((choice) => {
                    const qty = choiceQtys[opt.id]?.[choice.id] ?? 0;
                    const isSelected = qty > 0;

                    if (isSingleSelect) {
                      // ── Radio-style row ──
                      return (
                        <label
                          key={choice.id}
                          className={cn(
                            "flex min-h-[52px] items-center justify-between px-3.5 py-3 rounded-xl border cursor-pointer transition-colors",
                            isSelected
                              ? "border-primary bg-primary/5"
                              : "border-ink-100 hover:border-ink-200"
                          )}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={cn(
                                "size-5 rounded-full transition-colors flex-shrink-0",
                                isSelected
                                  ? "border-[6px] border-primary bg-surface"
                                  : "border-2 border-ink-300"
                              )}
                            />
                            <span className="text-[15px] text-ink-900">{choice.name}</span>
                          </div>
                          {(choice.price_modifier_kobo ?? 0) !== 0 && (
                            <span className="text-[14px] text-ink-500 ml-2 tabular-nums">
                              {isSizeGroup
                                ? formatKobo(choice.price_modifier_kobo ?? 0)
                                : `+${formatKobo(choice.price_modifier_kobo ?? 0)}`}
                            </span>
                          )}
                          <input
                            type="radio"
                            className="sr-only"
                            checked={isSelected}
                            onChange={() => handleSingleSelect(opt.id, choice.id)}
                          />
                        </label>
                      );
                    }

                    // ── Multi-select: quantity stepper row ──
                    const atMax =
                      opt.max_selections != null && count >= opt.max_selections && !isSelected;

                    return (
                      <div
                        key={choice.id}
                        className={cn(
                          "flex min-h-[52px] items-center justify-between px-3.5 py-2 rounded-xl border transition-colors",
                          isSelected
                            ? "border-primary bg-primary/5"
                            : "border-ink-100"
                        )}
                      >
                        <div className="flex-1 min-w-0">
                          <span className="text-[15px] text-ink-900">{choice.name}</span>
                          {(choice.price_modifier_kobo ?? 0) !== 0 && (
                            <span className="text-[14px] text-ink-500 ml-2 tabular-nums">
                              {qty > 1
                                ? `+${formatKobo((choice.price_modifier_kobo ?? 0) * qty)}`
                                : `+${formatKobo(choice.price_modifier_kobo ?? 0)} each`}
                            </span>
                          )}
                        </div>

                        {/* Stepper */}
                        <div className="flex items-center gap-2 flex-shrink-0 ml-3">
                          {isSelected ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleChoiceQty(opt.id, choice.id, -1)}
                                aria-label={`One less ${choice.name}`}
                                className="size-9 rounded-full border border-ink-200 flex items-center justify-center text-ink-700 hover:border-ink-400 transition-colors"
                              >
                                <Minus size={16} strokeWidth={2.5} />
                              </button>
                              <span className="w-6 text-center text-[15px] font-semibold text-ink-900 tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleChoiceQty(opt.id, choice.id, 1)}
                                disabled={atMax || qty >= MAX_CHOICE_QTY}
                                aria-label={`One more ${choice.name}`}
                                className="size-9 rounded-full bg-primary flex items-center justify-center text-white hover:bg-primary/90 disabled:opacity-40 transition-colors"
                              >
                                <Plus size={16} strokeWidth={2.5} />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={atMax}
                              onClick={() => handleChoiceQty(opt.id, choice.id, 1)}
                              aria-label={`Add ${choice.name}`}
                              className="size-9 rounded-full bg-primary flex items-center justify-center text-white hover:bg-primary/90 disabled:opacity-40 transition-colors"
                            >
                              <Plus size={16} strokeWidth={2.5} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Special requests */}
          <div className="mt-5 pt-5 border-t border-ink-100">
            <h3 className="font-semibold text-ink-900 text-[16px] mb-0.5">
              Special requests
            </h3>
            <p className="text-[13px] text-ink-500 mb-3">
              The kitchen will see this. Changes that affect the price can&rsquo;t be made.
            </p>
            <textarea
              value={specialRequest}
              onChange={(e) => setSpecialRequest(e.target.value)}
              placeholder="e.g. No onions, extra pepper"
              aria-label="Special requests"
              rows={2}
              maxLength={300}
              className="w-full px-3 py-2.5 rounded-xl border border-ink-200 text-base text-ink-900 placeholder:text-ink-400 focus:outline-none focus:border-primary resize-none"
            />
          </div>

          {/* Related items */}
          {related.length > 0 && onSelect && (
            <div className="mt-5 pt-5 border-t border-ink-100 pb-2">
              <h3 className="font-semibold text-ink-900 text-[16px] mb-3">
                More like this
              </h3>
              <div className="flex gap-3 overflow-x-auto scrollbar-hide -mx-4 px-4">
                {related.map((relatedItem) => (
                  <FeaturedCard
                    key={relatedItem.id}
                    item={relatedItem}
                    onSelect={(i) => { onSelect(i); }}
                    sale={sale}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer: quantity + add. Thumb-reachable, 48px tall. */}
        <div
          className="flex-shrink-0 px-4 pt-3 border-t border-ink-100 bg-surface"
          style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
        >
          {hardClosed ? (
            <p className="flex h-12 items-center justify-center rounded-2xl bg-ink-100 text-[15px] font-semibold text-ink-500">
              {restaurant.name} isn&rsquo;t taking orders right now
            </p>
          ) : (
            <div className="flex items-center gap-3">
              <div className="flex h-12 items-center rounded-2xl bg-ink-100">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                  aria-label="One less"
                  className="flex size-12 items-center justify-center text-ink-700 disabled:text-ink-300"
                >
                  <Minus size={18} strokeWidth={2.5} />
                </button>
                <span className="w-6 text-center text-[16px] font-semibold tabular-nums text-ink-900" aria-live="polite">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  aria-label="One more"
                  className="flex size-12 items-center justify-center text-ink-900"
                >
                  <Plus size={18} strokeWidth={2.5} />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAddToCart}
                disabled={added}
                className="flex h-12 flex-1 items-center justify-between rounded-2xl bg-primary px-5 text-[16px] font-semibold text-white transition-[filter] hover:brightness-110 active:brightness-95 disabled:opacity-100"
              >
                <span className="flex items-center gap-1.5">
                  {added && <Check size={18} strokeWidth={3} />}
                  {added ? "Added" : "Add to order"}
                </span>
                <span className="tabular-nums">{formatKobo(totalPrice)}</span>
              </button>
            </div>
          )}
        </div>
      </div>
      </div>
    </>
  );
}

/** "Choose 1", "Choose up to 3", "Optional" — what a choice group asks for. */
function requirementLabel(min: number, max: number | null): string {
  if (min > 0) {
    if (max === min) return `Choose ${min}`;
    if (max) return `Choose ${min}–${max}`;
    return `Choose at least ${min}`;
  }
  if (max === 1) return "Optional · choose 1";
  if (max) return `Optional · up to ${max}`;
  return "Optional";
}

function Lightbox({
  src,
  alt,
  brandColor,
  onClose,
}: {
  src: string;
  alt: string;
  brandColor: string;
  onClose: () => void;
}) {
  // Close on Escape (desktop)
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[200] bg-black animate-fade-in flex items-center justify-center"
      onClick={onClose}
      style={{ touchAction: "none" }}
    >
      <Image
        src={src}
        alt={alt}
        fill
        unoptimized
        className="object-contain"
        sizes="100vw"
      />
      <button
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        className="absolute top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center text-white shadow-lg"
        style={{ backgroundColor: brandColor }}
        aria-label="Close image"
      >
        <X size={18} strokeWidth={2.5} />
      </button>
    </div>
  );
}

/** Like buildOptionsKey but includes quantities so 2× Extra Cheese ≠ 1× Extra Cheese. */
function buildOptionsKeyWithQty(snapshot: SelectedOptionSnapshot[]): string {
  const parts = snapshot.flatMap((opt) =>
    opt.choices.map(
      (c) => `${opt.optionId}:${c.choiceId}:${c.quantity ?? 1}`
    )
  );
  return parts.sort().join("|") || "no-options";
}
