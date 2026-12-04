import type { Metadata, Viewport } from "next";
import * as Sentry from "@sentry/nextjs";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import { Providers } from "@/components/providers";
import { apexOrigin } from "@/lib/site";

export const viewport: Viewport = {
  viewportFit: "cover",
};

const TITLE = "Foodo — Online Ordering for Restaurants in Nigeria";
const DESCRIPTION =
  "Your own branded storefront for direct online orders. Built for independent restaurants in Nigeria — verified payments, delivery and a customer list of your own.";

export function generateMetadata(): Metadata {
  return {
    /**
     * Required for `alternates.canonical` and relative OG image URLs to resolve
     * to anything at all — without it Next emits them relative to localhost.
     *
     * This is the APEX base. Storefront routes override it per merchant in
     * app/[restaurant_slug]/layout.tsx so their canonical URLs land on the
     * merchant's own subdomain. That override is the whole mechanism by which
     * foodo.ng/<slug> and <slug>.foodo.ng/<slug> consolidate onto
     * <slug>.foodo.ng — see lib/site.ts.
     */
    metadataBase: new URL(apexOrigin()),
    title: {
      default: TITLE,
      // Storefront routes replace this template with the merchant's own.
      template: "%s | Foodo",
    },
    description: DESCRIPTION,
    applicationName: "Foodo",
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      siteName: "Foodo",
      locale: "en_NG",
      url: "/",
      title: TITLE,
      description: DESCRIPTION,
    },
    twitter: {
      card: "summary_large_image",
      title: TITLE,
      description: DESCRIPTION,
    },
    other: {
      ...Sentry.getTraceData(),
    },
  };
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-NG" suppressHydrationWarning>

      <body>
        <Providers>{children}</Providers>
        {/* Vercel Web Analytics — page views and visitors, server-side sampled
            and cookieless. Sits alongside PostHog (product analytics, in
            Providers) rather than replacing it: this one survives the ad
            blockers that eat posthog.com requests, so it is the honest
            denominator for traffic. */}
        <Analytics />
      </body>
    </html>
  );
}
