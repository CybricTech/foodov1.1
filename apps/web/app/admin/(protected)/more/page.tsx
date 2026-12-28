import { MorePageClient } from "@/components/admin/more-page-client";
import { requireAdminPage } from "@/lib/admin-access";

export const metadata = { title: "More — Foodo Admin" };

export default async function AdminMorePage() {
  await requireAdminPage();
  return <MorePageClient />;
}
