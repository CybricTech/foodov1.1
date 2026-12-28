import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/api/require-admin";

export async function GET(
  _request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const customerId = params.id;

  // Look up the customer to get their phone + restaurant_id,
  // since orders are linked by customer_phone, not customer_id FK.
  const { data: customer, error: customerError } = await auth.serviceClient
    .from("customers")
    .select("phone, restaurant_id")
    .eq("id", customerId)
    .single();

  if (customerError || !customer) {
    return NextResponse.json({ error: "Customer not found" }, { status: 404 });
  }

  const { data, error } = await auth.serviceClient
    .from("orders")
    .select(
      `
      id,
      order_number,
      status,
      fulfillment_type,
      customer_name,
      customer_phone,
      subtotal_kobo,
      vat_kobo,
      delivery_fee_kobo,
      service_fee_kobo,
      total_kobo,
      created_at,
      delivery_address,
      special_instructions,
      payment_status,
      order_items (
        id,
        item_name,
        quantity,
        item_price_kobo,
        line_total_kobo,
        selected_options
      )
    `
    )
    .eq("customer_phone", customer.phone)
    .eq("restaurant_id", customer.restaurant_id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ orders: data ?? [] });
}
