/**
 * Customer-facing wording for the storefront (redesign agreed 4 Dec 2026).
 * Pure, so it's unit-tested and every screen says the same thing.
 */

/** "1 hour’s notice", "6 hours’ notice", "1 day’s notice", "2 days’ notice". */
export function noticeText(hours: number): string {
  if (hours >= 24 && hours % 24 === 0) {
    const days = hours / 24;
    return days === 1 ? "1 day’s notice" : `${days} days’ notice`;
  }
  return hours === 1 ? "1 hour’s notice" : `${hours} hours’ notice`;
}

export type CustomerOrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready_for_pickup"
  | "assigned_to_rider"
  | "in_transit"
  | "delivered"
  | "cancelled";

/**
 * The big sentence at the top of the order page, plus one line under it.
 * `assigned_to_rider` is an internal dispatch state; customers see it as
 * "On the way", same as in_transit.
 */
export function orderHeadline(
  status: string,
  fulfillment: "delivery" | "pickup",
  storeName: string
): { title: string; detail: string } {
  const pickup = fulfillment === "pickup";
  switch (status) {
    case "pending":
      return { title: "Order placed", detail: `Waiting for ${storeName} to confirm it.` };
    case "confirmed":
      return { title: "Confirmed", detail: `${storeName} will start on it shortly.` };
    case "preparing":
      return { title: "Being prepared", detail: `${storeName} is making your order.` };
    case "ready_for_pickup":
      return pickup
        ? { title: "Ready for pickup", detail: `Your order is waiting for you at ${storeName}.` }
        : { title: "Ready", detail: "Your order is packed and waiting for a rider." };
    case "assigned_to_rider":
    case "in_transit":
      return { title: "On the way", detail: "Your rider is bringing your order." };
    case "delivered":
      return pickup
        ? { title: "Picked up", detail: "Enjoy your meal." }
        : { title: "Delivered", detail: "Enjoy your meal." };
    case "cancelled":
      return { title: "Cancelled", detail: "" };
    default:
      return { title: "Order placed", detail: "" };
  }
}

/** Short labels for the progress steps. */
export function stepLabel(status: string, fulfillment: "delivery" | "pickup"): string {
  const pickup = fulfillment === "pickup";
  const labels: Record<string, string> = {
    pending: "Placed",
    confirmed: "Confirmed",
    preparing: "Being prepared",
    ready_for_pickup: pickup ? "Ready for pickup" : "Ready",
    in_transit: "On the way",
    delivered: pickup ? "Picked up" : "Delivered",
  };
  return labels[status] ?? status;
}

/** "1 item", "3 items". */
export function itemCountLabel(n: number): string {
  return `${n} ${n === 1 ? "item" : "items"}`;
}
