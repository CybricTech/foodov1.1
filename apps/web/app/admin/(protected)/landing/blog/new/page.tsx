import { LandingBlogEditorClient } from "@/components/admin/landing-blog-editor-client";
import { requireAdminPage } from "@/lib/admin-access";

export default async function NewBlogPostPage() {
  await requireAdminPage();
  return <LandingBlogEditorClient mode="create" />;
}
