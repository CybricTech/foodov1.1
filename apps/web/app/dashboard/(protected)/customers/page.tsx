import { getDashboardUser } from "@/lib/supabase/cached-queries";
import { createServerClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { fetchAllRows } from "@foodo/utils";
import type { Database } from "@foodo/database";
import { CustomersClient } from "@/components/dashboard/customers-client";

type Customer = Database["public"]["Tables"]["customers"]["Row"];

export const dynamic = "force-dynamic";

export default async function CustomersPage({ searchParams }: { searchParams: { group?: string } }) {
  const session = await getDashboardUser();
  if (!session) redirect("/dashboard/login");

  const supabase = await createServerClient();
  const { restaurantId } = session;

  // Every customer: the database hands back 1,000 rows at a time.
  const customers = await fetchAllRows<Customer>((from, to) =>
    supabase
      .from("customers")
      .select("*", { count: "exact" })
      .eq("restaurant_id", restaurantId)
      .order("total_spent_kobo", { ascending: false })
      .order("id")
      .range(from, to),
  );

  return (
    <CustomersClient
      restaurantId={restaurantId}
      initialCustomers={customers}
      now={Date.now()}
      initialGroup={searchParams.group === "lapsed" ? "lapsed" : "all"}
    />
  );
}
