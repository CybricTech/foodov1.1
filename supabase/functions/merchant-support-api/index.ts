import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
// ── merchant support api ────────────────────────────────────────────────────
// The only thing the merchant-support OpenClaw agent is allowed to touch.
// It never sees a Supabase key or a raw SQL surface — it authenticates with
// MERCHANT_SUPPORT_KEY (a bearer secret scoped to this function only,
// independent of WACLI_RELAY_KEY/CRON_ENGINE_KEY so it can be rotated on its
// own). Every action is scoped server-side to the restaurant that owns
// `whatsapp_number` — the caller passes the *sender's* WhatsApp number, this
// function resolves it to exactly one restaurant, and every subsequent query
// is filtered by that restaurant_id. There is no action that accepts a
// restaurant/order id belonging to someone else's data; a merchant (or a
// prompt-injected agent acting on their behalf) can only ever see or touch
// their own restaurant, full stop — the model never gets to specify *whose*
// data an action reads.
//
// Deliberately excluded from every response: bank_account_number, bank_code,
// paystack_recipient_code, monnify refs, and other restaurants' anything.
// `recent_orders` / `order_status` also omit customer name/phone/email/exact
// address — this is a support chat, not the ops dashboard, so it stays
// narrow on customer PII even though the merchant's own portal shows it.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const MERCHANT_SUPPORT_KEY = Deno.env.get("MERCHANT_SUPPORT_KEY") ?? "";
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for(let i = 0; i < a.length; i++)diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function isAuthorized(req) {
  if (!MERCHANT_SUPPORT_KEY) return false;
  return timingSafeEqual(req.headers.get("authorization") ?? "", `Bearer ${MERCHANT_SUPPORT_KEY}`);
}
// Accepts "whatsapp:+2348012345678", "2348012345678@s.whatsapp.net",
// "+2348012345678", or bare digits, and normalizes to "+<digits>".
function normalizePhone(raw) {
  const digits = raw.replace(/\D/g, "");
  return digits ? `+${digits}` : "";
}
function last9(normalized) {
  return normalized.replace(/\D/g, "").slice(-9);
}
function kobo(n) {
  return typeof n === "number" ? n : 0;
}
function naira(n) {
  return Math.round(kobo(n)) / 100;
}
async function resolveRestaurant(senderPhone) {
  const normalized = normalizePhone(senderPhone);
  if (!normalized) return null;
  const { data: exact } = await supabase.from("restaurants").select("id, name, whatsapp_number").eq("whatsapp_number", normalized).limit(1).maybeSingle();
  if (exact) return exact;
  // Fallback for formatting drift (spaces, missing '+', etc.) — match on the
  // trailing 9 digits, which is enough to disambiguate Nigerian mobile numbers.
  const suffix = last9(normalized);
  if (!suffix) return null;
  const { data: candidates } = await supabase.from("restaurants").select("id, name, whatsapp_number").ilike("whatsapp_number", `%${suffix}`).limit(2);
  if (candidates && candidates.length === 1) return candidates[0];
  return null;
}
async function handleProfile(restaurant) {
  const { data } = await supabase.from("restaurants").select("name, is_active, accepts_orders, accepts_delivery, accepts_pickup, opening_hours, closure_message, min_order_amount, estimated_delivery_minutes, delivery_radius_km").eq("id", restaurant.id).single();
  return {
    restaurant: restaurant.name,
    profile: data
  };
}
async function handleRecentOrders(restaurant, limit) {
  const capped = Math.max(1, Math.min(limit || 10, 25));
  const { data } = await supabase.from("orders").select("order_number, status, delivery_status, payment_status, total_kobo, created_at").eq("restaurant_id", restaurant.id).order("created_at", {
    ascending: false
  }).limit(capped);
  const orders = (data ?? []).map((o)=>({
      order_number: o.order_number,
      status: o.status,
      delivery_status: o.delivery_status,
      payment_status: o.payment_status,
      total_naira: naira(o.total_kobo),
      created_at: o.created_at
    }));
  return {
    restaurant: restaurant.name,
    count: orders.length,
    orders
  };
}
async function handleOrderStatus(restaurant, orderNumber) {
  if (!orderNumber?.trim()) {
    return {
      error: "order_number is required"
    };
  }
  const { data } = await supabase.from("orders").select("order_number, status, delivery_status, payment_status, total_kobo, created_at, estimated_delivery_at, delivered_at, cancellation_reason").eq("restaurant_id", restaurant.id).eq("order_number", orderNumber.trim()).maybeSingle();
  if (!data) {
    return {
      found: false,
      order_number: orderNumber.trim()
    };
  }
  return {
    found: true,
    order: {
      order_number: data.order_number,
      status: data.status,
      delivery_status: data.delivery_status,
      payment_status: data.payment_status,
      total_naira: naira(data.total_kobo),
      created_at: data.created_at,
      estimated_delivery_at: data.estimated_delivery_at,
      delivered_at: data.delivered_at,
      cancellation_reason: data.cancellation_reason
    }
  };
}
async function handleWalletSummary(restaurant) {
  const { data } = await supabase.from("restaurant_wallets").select("pending_balance_kobo, available_balance_kobo, total_earned_kobo, total_withdrawn_kobo").eq("restaurant_id", restaurant.id).maybeSingle();
  if (!data) return {
    restaurant: restaurant.name,
    wallet: null
  };
  return {
    restaurant: restaurant.name,
    wallet: {
      pending_balance_naira: naira(data.pending_balance_kobo),
      available_balance_naira: naira(data.available_balance_kobo),
      total_earned_naira: naira(data.total_earned_kobo),
      total_withdrawn_naira: naira(data.total_withdrawn_kobo)
    }
  };
}
async function handleReportIssue(restaurant, senderPhone, message) {
  const trimmed = (message ?? "").trim();
  if (!trimmed) return {
    error: "message is required"
  };
  const { data, error } = await supabase.from("merchant_support_tickets").insert({
    restaurant_id: restaurant.id,
    whatsapp_number: normalizePhone(senderPhone),
    message: trimmed.slice(0, 2000)
  }).select("id, created_at").single();
  if (error) {
    console.error("[merchant-support-api] report_issue insert failed:", error);
    return {
      error: "Could not file the issue right now."
    };
  }
  return {
    filed: true,
    ticket_id: data.id,
    created_at: data.created_at
  };
}
serve(async (req)=>{
  if (!isAuthorized(req)) {
    return new Response(JSON.stringify({
      error: "Unauthorized"
    }), {
      status: 401,
      headers: {
        "Content-Type": "application/json"
      }
    });
  }
  if (req.method !== "POST") {
    return new Response("Method not allowed", {
      status: 405
    });
  }
  let body;
  try {
    body = await req.json();
  } catch  {
    return new Response(JSON.stringify({
      error: "Invalid JSON"
    }), {
      status: 400,
      headers: {
        "Content-Type": "application/json"
      }
    });
  }
  const senderPhone = typeof body.whatsapp_number === "string" ? body.whatsapp_number : "";
  if (!senderPhone) {
    return new Response(JSON.stringify({
      error: "whatsapp_number is required"
    }), {
      status: 400,
      headers: {
        "Content-Type": "application/json"
      }
    });
  }
  const restaurant = await resolveRestaurant(senderPhone);
  if (!restaurant) {
    return new Response(JSON.stringify({
      error: "no_restaurant_match",
      detail: "This number isn't registered as a merchant."
    }), {
      status: 404,
      headers: {
        "Content-Type": "application/json"
      }
    });
  }
  const action = body.action;
  let result;
  switch(action){
    case "profile":
      result = await handleProfile(restaurant);
      break;
    case "recent_orders":
      result = await handleRecentOrders(restaurant, Number(body.limit) || 10);
      break;
    case "order_status":
      result = await handleOrderStatus(restaurant, String(body.order_number ?? ""));
      break;
    case "wallet_summary":
      result = await handleWalletSummary(restaurant);
      break;
    case "report_issue":
      result = await handleReportIssue(restaurant, senderPhone, String(body.message ?? ""));
      break;
    default:
      return new Response(JSON.stringify({
        error: "Unknown action"
      }), {
        status: 400,
        headers: {
          "Content-Type": "application/json"
        }
      });
  }
  return new Response(JSON.stringify(result), {
    headers: {
      "Content-Type": "application/json"
    }
  });
});
