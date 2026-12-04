import type { Metadata } from "next";
import { ThemeRoot } from "@/components/theme/theme-provider";

/**
 * Keeps the super-admin console out of search results, login page included.
 * See app/dashboard/layout.tsx for the reasoning.
 */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Light / dark / device. Storefronts and marketing never mount this, so
  // they stay light. See lib/theme.ts.
  return (
    <>
      <ThemeRoot />
      {children}
    </>
  );
}
