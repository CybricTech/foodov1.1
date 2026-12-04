import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Star } from "lucide-react";
import {
  getCachedRestaurant,
  getCachedReviews,
  getCachedRatingSummary,
  getCachedMenuItems,
  getCachedMenuCategories,
  getCachedMenuAvailability,
  withFallback,
} from "@/lib/supabase/storefront-cache";
import { responsiveSrcSet, transformImage } from "@/lib/images";
import { getActiveMenuSale } from "@/lib/discounts";
import { JsonLd } from "@/components/seo/json-ld";
import { menuJsonLd, restaurantJsonLd } from "@/lib/seo/json-ld";
import { storefrontOrigin } from "@/lib/site";
import { getHeroEdgeColor } from "@/lib/storefront/hero-edge-color";
import { formatKobo } from "@foodo/utils";
import { StatusBarTint } from "./status-bar-tint";
import { StoreStatusLine } from "./store-status";
import { MenuSections } from "./menu-sections";
import { CartPanel } from "./cart-bar";
import { ReviewsSection } from "./reviews-section";
import { LocationSection } from "./location-section";

/** Clamp a stored focal-point value (0-100) to a safe CSS percentage. */
function clampPct(value: number | null | undefined): number {
  if (value == null || Number.isNaN(value)) return 50;
  return Math.min(100, Math.max(0, value));
}

/**
 * Top-edge colour of the hero as a phone shows it (the photo cover-cropped to
 * ~390×220 at the merchant's mobile focal point, under the top scrim), so the
 * browser bar blends into the photo.
 */
export function storeHeroEdgeColor(restaurant: {
  banner_url: string | null;
  banner_focal_x_mobile: number | null;
  banner_focal_y_mobile: number | null;
}) {
  return getHeroEdgeColor(
    restaurant.banner_url,
    [
      {
        aspect: 390 / 220,
        x: clampPct(restaurant.banner_focal_x_mobile),
        y: clampPct(restaurant.banner_focal_y_mobile),
      },
    ],
    // Matches the black top scrim (from-black/35) drawn over the photo.
    { color: "#000000", alpha: 0.35 }
  );
}

/**
 * The storefront: one page that opens straight onto the menu (redesign
 * agreed 4 Dec 2026). Served at `/` and, for old links, at `/menu` — both
 * declare `/` canonical.
 *
 * Mobile-first: a short photo, the store's name and facts, then the sticky
 * category bar and the dishes. On large screens the same column is centred
 * and the order sits in a panel beside it.
 */
export async function StorePage({ slug }: { slug: string }) {
  const restaurant = await getCachedRestaurant(slug);
  if (!restaurant) notFound();

  // Categories + items are the page; everything else degrades gracefully on a
  // transient Supabase failure (it did on 2026-06-11 via a Cloudflare 525).
  const [categories, items, availabilityRows, reviews, ratingSummary, sale, edgeColor] =
    await Promise.all([
      getCachedMenuCategories(restaurant.id),
      getCachedMenuItems(restaurant.id),
      withFallback(getCachedMenuAvailability(restaurant.id), [], "storefront:availability"),
      withFallback(getCachedReviews(restaurant.id), [], "storefront:reviews"),
      withFallback(getCachedRatingSummary(restaurant.id), { average: 0, count: 0 }, "storefront:rating"),
      withFallback(getActiveMenuSale(restaurant.id), null, "storefront:sale"),
      storeHeroEdgeColor(restaurant),
    ]);

  // A category whose dishes are all switched off or out of stock today still
  // shows, with a "Sold out today" note, instead of silently vanishing.
  const total = new Map<string, number>();
  const available = new Map<string, number>();
  for (const row of availabilityRows ?? []) {
    if (!row.category_id) continue;
    total.set(row.category_id, (total.get(row.category_id) ?? 0) + 1);
    if (row.is_available) available.set(row.category_id, (available.get(row.category_id) ?? 0) + 1);
  }
  const soldOutCategoryIds = categories
    .filter((c) => (total.get(c.id) ?? 0) > 0 && (available.get(c.id) ?? 0) === 0)
    .map((c) => c.id);

  const allowsDelivery = restaurant.accepts_delivery ?? true;
  const allowsPickup = restaurant.accepts_pickup ?? true;
  const facts: React.ReactNode[] = [];
  if (ratingSummary.count > 0) {
    facts.push(
      <span key="rating" className="inline-flex items-center gap-1">
        <Star size={13} className="fill-saffron-500 text-saffron-500" aria-hidden />
        <span className="font-semibold text-ink-900">{ratingSummary.average.toFixed(1)}</span>
        <span>({ratingSummary.count})</span>
      </span>
    );
  }
  if (restaurant.estimated_delivery_minutes && allowsDelivery) {
    facts.push(<span key="time">{restaurant.estimated_delivery_minutes} min</span>);
  }
  if (restaurant.min_order_amount) {
    facts.push(<span key="min">Min {formatKobo(restaurant.min_order_amount)}</span>);
  }
  if (!allowsDelivery || !allowsPickup) {
    facts.push(<span key="mode">{allowsPickup ? "Pickup only" : "Delivery only"}</span>);
  }

  const origin = storefrontOrigin(slug);
  const visibleCategories = categories.filter(
    (c) => items.some((i) => i.category_id === c.id) || soldOutCategoryIds.includes(c.id)
  );

  return (
    <>
      <JsonLd
        data={[
          restaurantJsonLd({
            restaurant,
            origin,
            items,
            rating: ratingSummary,
            images: {
              banner: restaurant.banner_url
                ? transformImage(restaurant.banner_url, { width: 600, height: 315, quality: 80 })
                : undefined,
              logo: restaurant.logo_url
                ? transformImage(restaurant.logo_url, { width: 200, height: 200, quality: 85 })
                : undefined,
            },
          }),
          menuJsonLd({ restaurant, origin, categories: visibleCategories, items }),
        ]}
      />
      {edgeColor && <StatusBarTint color={edgeColor} />}

      <div className="min-h-screen bg-surface pb-28 lg:pb-12">
        {/* ── Photo ── */}
        <div className="mx-auto max-w-[1140px] md:px-6 md:pt-6">
          <div
            className="relative h-[220px] w-full overflow-hidden bg-primary md:h-[320px] md:rounded-3xl"
            style={
              {
                "--hero-pos-mobile": `${clampPct(restaurant.banner_focal_x_mobile)}% ${clampPct(restaurant.banner_focal_y_mobile)}%`,
                "--hero-pos-desktop": `${clampPct(restaurant.banner_focal_x)}% ${clampPct(restaurant.banner_focal_y)}%`,
              } as CSSProperties
            }
          >
            {restaurant.banner_url ? (
              // Plain <img> with a CDN srcset: the first thing every visitor
              // downloads, found by the preload scanner in the server HTML.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                {...responsiveSrcSet(restaurant.banner_url)}
                alt=""
                sizes="(min-width: 1140px) 1092px, 100vw"
                fetchPriority="high"
                decoding="async"
                className="storefront-hero-img absolute inset-0 h-full w-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-primary to-black/40" />
            )}
            <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/35 to-transparent" />
            <div className="absolute right-4 top-4 md:right-5 md:top-5">
              <Link
                href={`/${slug}/orders/track`}
                className="inline-flex h-9 items-center rounded-full bg-surface/95 px-4 text-[13px] font-semibold text-ink-900 shadow-sm backdrop-blur"
              >
                Track an order
              </Link>
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-[1140px] lg:flex lg:gap-10 lg:px-6">
          <main className="min-w-0 flex-1 md:px-6 lg:px-0">
            {/* ── Store ── */}
            <header className="relative px-4 md:px-0">
              <div className="-mt-9 flex items-end gap-3 md:-mt-11">
                <div className="relative size-[72px] flex-shrink-0 overflow-hidden rounded-2xl bg-surface shadow-md ring-4 ring-surface md:size-[88px]">
                  {restaurant.logo_url ? (
                    <Image
                      src={transformImage(restaurant.logo_url, { width: 176, height: 176 })}
                      alt=""
                      fill
                      className="object-cover"
                      sizes="88px"
                      unoptimized
                      priority
                    />
                  ) : (
                    <span className="flex size-full items-center justify-center bg-primary text-[28px] font-bold text-white">
                      {restaurant.name.charAt(0)}
                    </span>
                  )}
                </div>
              </div>
              <h1 className="mt-3 text-[28px] font-extrabold leading-tight tracking-tight text-ink-900 md:text-[34px]">
                {restaurant.name}
              </h1>
              {restaurant.description && (
                <p className="mt-1 line-clamp-2 text-[15px] leading-snug text-ink-500">
                  {restaurant.description}
                </p>
              )}
              {facts.length > 0 && (
                <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-ink-500">
                  {facts.map((f, i) => (
                    <span key={i} className="inline-flex items-center gap-2">
                      {i > 0 && <span aria-hidden className="text-ink-300">·</span>}
                      {f}
                    </span>
                  ))}
                </p>
              )}
              <StoreStatusLine />
            </header>

            <div className="mt-5">
              <MenuSections
                categories={categories}
                items={items}
                soldOutCategoryIds={soldOutCategoryIds}
                sale={sale}
              />
            </div>
          </main>

          <aside className="hidden w-[360px] flex-shrink-0 pt-6 lg:block" aria-label="Your order">
            <div className="sticky top-4">
              <CartPanel />
            </div>
          </aside>
        </div>

        <div className="mx-auto max-w-[1140px] md:px-6 lg:pr-[424px]">
          <ReviewsSection reviews={reviews} average={ratingSummary.average} count={ratingSummary.count} />
          <LocationSection restaurant={restaurant} restaurantSlug={slug} />
        </div>
      </div>
    </>
  );
}
