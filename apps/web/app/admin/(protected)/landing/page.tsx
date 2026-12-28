import Link from "next/link";
import { createServiceClient } from "@/lib/supabase/server";
import { FileText, Inbox, Globe } from "lucide-react";
import { requireAdminPage } from "@/lib/admin-access";

export const dynamic = "force-dynamic";

export default async function AdminLandingOverviewPage() {
  await requireAdminPage();
  const supabase = createServiceClient();

  const [{ count: publishedCount }, { count: draftCount }, { count: totalRequestCount }, { count: newRequestCount }] =
    await Promise.all([
      supabase
        .from("blog_posts")
        .select("id", { count: "exact", head: true })
        .eq("is_published", true),
      supabase
        .from("blog_posts")
        .select("id", { count: "exact", head: true })
        .eq("is_published", false),
      supabase
        .from("demo_requests")
        .select("id", { count: "exact", head: true }),
      supabase
        .from("demo_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "new"),
    ]);

  return (
    <div className="p-6 max-w-5xl">
      <div className="flex items-center gap-3 mb-1">
        <Globe size={20} className="text-leaf-500" />
        <h1 className="text-2xl font-bold text-ink-900">Landing Page</h1>
      </div>
      <p className="text-ink-500 text-sm mb-8">
        Manage the public Foodo landing page: blog posts and demo requests.
      </p>

      <div className="grid md:grid-cols-2 gap-4">
        <Link
          href="/admin/landing/blog"
          className="bg-surface rounded-2xl border border-ink-200 p-6 hover:border-leaf-500 transition-colors"
        >
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-leaf-100 flex items-center justify-center">
              <FileText size={20} className="text-leaf-500" />
            </div>
            <div>
              <h2 className="font-semibold text-ink-900">Blog</h2>
              <p className="text-xs text-ink-500">Posts and articles</p>
            </div>
          </div>
          <div className="flex items-center gap-6 text-sm">
            <div>
              <p className="text-2xl font-bold text-ink-900">
                {publishedCount ?? 0}
              </p>
              <p className="text-xs text-ink-500">Published</p>
            </div>
            <div>
              <p className="text-2xl font-bold text-ink-500">{draftCount ?? 0}</p>
              <p className="text-xs text-ink-500">Drafts</p>
            </div>
          </div>
        </Link>

        <Link
          href="/admin/landing/demo-requests"
          className="bg-surface rounded-2xl border border-ink-200 p-6 hover:border-leaf-500 transition-colors"
        >
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-leaf-100 flex items-center justify-center">
              <Inbox size={20} className="text-leaf-500" />
            </div>
            <div>
              <h2 className="font-semibold text-ink-900">Demo Requests</h2>
              <p className="text-xs text-ink-500">Leads from the landing page</p>
            </div>
          </div>
          <div className="flex items-center gap-6 text-sm">
            <div>
              <p className="text-2xl font-bold text-ink-900">
                {totalRequestCount ?? 0}
              </p>
              <p className="text-xs text-ink-500">Total</p>
            </div>
            {(newRequestCount ?? 0) > 0 && (
              <div>
                <p className="text-2xl font-bold text-leaf-600">
                  {newRequestCount}
                </p>
                <p className="text-xs text-ink-500">New</p>
              </div>
            )}
          </div>
        </Link>
      </div>
    </div>
  );
}
