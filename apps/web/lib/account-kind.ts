import type { createBrowserClient } from "@/lib/supabase/client";

/** What a signed-in account can open. "unknown" means we couldn't check. */
export type AccountKind = "merchant" | "admin" | "none" | "unknown";

export async function accountKind(supabase: ReturnType<typeof createBrowserClient>, userId: string): Promise<AccountKind> {
  const { data, error } = await supabase
    .from("user_profiles")
    .select("role, restaurant_id")
    .eq("id", userId)
    .maybeSingle();
  if (error) return "unknown";
  if (data?.role === "super_admin") return "admin";
  return data?.restaurant_id && ["merchant_owner", "merchant_staff"].includes(data.role) ? "merchant" : "none";
}
