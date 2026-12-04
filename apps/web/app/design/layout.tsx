import type { Metadata } from "next";
import { ThemeRoot } from "@/components/theme/theme-provider";

export const metadata: Metadata = {
  title: "Design system",
  robots: { index: false, follow: false },
};

export default function DesignLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ThemeRoot />
      {children}
    </>
  );
}
