import type { Metadata } from "next";
import { NotFoundMessage } from "./_components/not-found-message";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: false } };

export default function NotFound() {
  return <NotFoundMessage />;
}
