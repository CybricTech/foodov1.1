import { redirect } from "next/navigation";
import { getDashboardUser } from "@/lib/supabase/cached-queries";
import { loadOrderBoard } from "@/lib/orders/load-board";
import { OrderBoard } from "@/components/dashboard/orders/order-board";

export const dynamic = "force-dynamic";

/** The owner's Orders page: the same board as the kitchen display, plus Cancel. */
export default async function DashboardOrdersPage() {
  const session = await getDashboardUser();
  if (!session) redirect("/dashboard/login");

  const data = await loadOrderBoard(session.restaurantId, "dashboard/orders");
  return <OrderBoard mode="owner" restaurantId={session.restaurantId} {...data} />;
}
