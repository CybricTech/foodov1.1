import { redirect } from "next/navigation";
import { getDashboardUser } from "@/lib/supabase/cached-queries";
import { createServerClient, createServiceClient } from "@/lib/supabase/server";
import { SettingsClient } from "@/components/dashboard/settings/settings-client";
import { getRiderContactStatus } from "@/lib/delivery/rider-contact";
import { bankLabel, getBanks } from "@/lib/banks";
import { feeDefaults, type SettingsRow } from "@/lib/settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const session = await getDashboardUser();
  if (!session) redirect("/dashboard/login");

  const supabase = await createServerClient();
  // Foodo's standard delivery prices, the rider rollout and staff logins aren't
  // readable from a merchant's own session. Each query is scoped to this store.
  const service = createServiceClient();
  const { restaurantId } = session;

  const [{ data: restaurant, error }, { data: agreement }, riderContact, { data: platform }, staff, banks] = await Promise.all([
    supabase.from("restaurants").select("*").eq("id", restaurantId).single(),
    supabase
      .from("merchant_agreements")
      .select("status, final_pdf_path")
      .eq("restaurant_id", restaurantId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    getRiderContactStatus(service, restaurantId),
    service
      .from("platform_settings")
      .select("delivery_base_fee_kobo, delivery_per_km_rate_kobo, delivery_max_radius_km, delivery_max_fee_kobo")
      .single(),
    service
      .from("user_profiles")
      .select("id, email, full_name")
      .eq("restaurant_id", restaurantId)
      .eq("role", "merchant_staff")
      .limit(1),
    getBanks(),
  ]);
  if (error || !restaurant) throw new Error(`Settings: store not loaded: ${error?.message}`);

  const row = restaurant as unknown as SettingsRow;
  const bankName = bankLabel(banks, row.bank_code);

  return (
    <SettingsClient
      restaurant={row}
      agreement={agreement ?? null}
      riderContact={riderContact}
      staff={staff.error ? undefined : ((staff.data?.[0] as { id: string; email: string; full_name: string } | undefined) ?? null)}
      defaults={feeDefaults(platform)}
      banks={banks}
      bankNames={{
        ...Object.fromEntries(banks.map((b) => [b.code, bankLabel(banks, b.code) ?? b.name])),
        ...(row.bank_code && bankName ? { [row.bank_code]: bankName } : {}),
      }}
    />
  );
}
