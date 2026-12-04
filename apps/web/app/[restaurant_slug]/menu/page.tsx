import { StorePage } from "@/components/storefront/store-page";

/**
 * Old menu links (QR codes, Instagram bios, search results) keep working: the
 * menu now lives on the store page itself, so this renders the same page and
 * declares `/` canonical (via the shared metadata) so search engines fold the
 * two URLs into one. Rendering rather than redirecting saves a round trip.
 */
export { generateMetadata, generateViewport } from "../page";

export const revalidate = 60;

export default function MenuPage({ params }: { params: { restaurant_slug: string } }) {
  return <StorePage slug={params.restaurant_slug} />;
}
