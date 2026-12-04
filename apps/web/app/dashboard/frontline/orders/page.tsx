import { redirect } from "next/navigation";
import { getDashboardUser } from "@/lib/supabase/cached-queries";
import { loadOrderBoard } from "@/lib/orders/load-board";
import { OrderBoard } from "@/components/dashboard/orders/order-board";

export const dynamic = "force-dynamic";

/** The kitchen display: the shared order board, with printing. */
export default async function FrontlineOrdersPage() {
  const session = await getDashboardUser();
  // Carry the destination through login: merchants reach this page from the
  // "View order" button in the WhatsApp new-order alert, usually on a phone
  // with no session. safeRedirect on the login page only allows same-origin paths.
  if (!session) redirect("/dashboard/login?redirect=/dashboard/frontline/orders");

  const data = await loadOrderBoard(session.restaurantId, "frontline/orders");
  return <OrderBoard mode="kitchen" restaurantId={session.restaurantId} {...data} />;
}
