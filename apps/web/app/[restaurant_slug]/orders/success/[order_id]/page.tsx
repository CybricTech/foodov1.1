import { redirect } from "next/navigation";

/**
 * The separate "Payment successful" page is gone (4 Dec 2026): after paying,
 * customers land on the order page, which confirms the order and then tracks
 * it. Old links (texts, emails, history) forward there.
 */
export default function OrderSuccessPage({
  params,
}: {
  params: { restaurant_slug: string; order_id: string };
}) {
  redirect(`/${params.restaurant_slug}/orders/${params.order_id}?placed=1`);
}
