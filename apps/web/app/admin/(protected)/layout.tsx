import type { Metadata } from "next";
import { requireAdminPage } from "@/lib/admin-access";
import { AdminNav } from "@/components/admin/nav";
import { ConnectionProvider } from "@/lib/connection-context";
import { ConnectionBanner } from "@/components/dashboard/connection-banner";
import { RouterAutoRefresh } from "@/components/shared/router-auto-refresh";

export const metadata: Metadata = { title: "Foodo Admin" };

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, fullName } = await requireAdminPage();

  return (
    <ConnectionProvider>
      <ConnectionBanner />
      <RouterAutoRefresh intervalMs={20_000} />
      <div className="min-h-screen bg-canvas">
        <AdminNav userName={fullName ?? user.email ?? ""} />
        <main className="md:ml-60 min-h-screen pb-20 md:pb-0 text-ink-900">{children}</main>
      </div>
    </ConnectionProvider>
  );
}
