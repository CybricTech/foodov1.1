import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createServerClient, createServiceClient } from "@/lib/supabase/server";
import { assuranceLevel } from "@/lib/assurance-level";

export type AdminAccess =
  | { status: "ok"; user: User; fullName: string | null }
  | { status: "signed-out" | "not-admin" | "needs-code" };

/**
 * The one answer to "may this request use the admin?": a super admin who has
 * entered their authenticator code in this session. A password alone is not
 * enough, whether or not they have set an authenticator up yet.
 *
 * The level is read from the very token the auth server has just validated, so
 * it can't be forged by editing the cookie.
 */
export const adminAccess = cache(async (): Promise<AdminAccess> => {
  const supabase = await createServerClient();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { status: "signed-out" };
  const { data: { user } } = await supabase.auth.getUser(session.access_token);
  if (!user) return { status: "signed-out" };

  const { data: profile } = await createServiceClient()
    .from("user_profiles")
    .select("role, full_name")
    .eq("id", user.id)
    .single();
  if (profile?.role !== "super_admin") return { status: "not-admin" };
  if (assuranceLevel(session.access_token) !== "aal2") return { status: "needs-code" };
  return { status: "ok", user, fullName: profile.full_name };
});

/**
 * First line of EVERY page under app/admin/(protected). The layout can't do this
 * for them: Next renders a page alongside its layout, and can be asked for the
 * page on its own, so data would be sent before, or without, the layout's check.
 * tests/admin-guard.test.ts fails if a page forgets.
 */
export async function requireAdminPage() {
  const access = await adminAccess();
  if (access.status !== "ok") redirect("/admin/login");
  return access;
}
