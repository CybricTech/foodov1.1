import type { Metadata, Viewport } from "next";
import { getCachedRestaurant } from "@/lib/supabase/storefront-cache";
import { getStorefrontShareMetadata } from "@/lib/storefront-metadata";
import { buildStorefrontDescription, buildStorefrontTitle } from "@/lib/seo/metadata";
import { StorePage, storeHeroEdgeColor } from "@/components/storefront/store-page";

export const revalidate = 60;

interface StorefrontPageProps {
  params: { restaurant_slug: string };
}

export async function generateViewport({ params }: StorefrontPageProps): Promise<Viewport> {
  const restaurant = await getCachedRestaurant(params.restaurant_slug);
  const themeColor = restaurant ? await storeHeroEdgeColor(restaurant) : null;
  return themeColor ? { themeColor } : {};
}

export async function generateMetadata({ params }: StorefrontPageProps): Promise<Metadata> {
  const restaurant = await getCachedRestaurant(params.restaurant_slug);
  if (!restaurant) return {};

  const title = buildStorefrontTitle(restaurant);
  const description = buildStorefrontDescription(restaurant);

  return {
    // `absolute` bypasses the merchant title template from the layout.
    title: { absolute: title },
    description,
    ...getStorefrontShareMetadata(restaurant, { title, description, path: "/" }),
  };
}

/** The store page: opens straight onto the menu. */
export default function StorefrontPage({ params }: StorefrontPageProps) {
  return <StorePage slug={params.restaurant_slug} />;
}
