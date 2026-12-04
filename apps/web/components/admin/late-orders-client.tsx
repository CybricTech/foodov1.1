"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@foodo/ui";
import { formatKobo } from "@foodo/utils";
import { CheckCircle, AlertTriangle, Clock, Phone } from "lucide-react";

type LateOrder = {
  id: string;
  order_number: string;
  status: string;
  fulfillment_type: string;
  customer_name: string | null;
  customer_phone: string | null;
  created_at: string;
  estimated_delivery_at: string | null;
  late_at: string | null;
  total_kobo: number;
  restaurants: {
    id: string;
    name: string;
    slug: string;
  } | null;
};

interface LateOrdersClientProps {
  orders: LateOrder[];
}

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  preparing: "Preparing",
  ready_for_pickup: "Ready",
  assigned_to_rider: "Assigned",
  in_transit: "In Transit",
};

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-saffron-100 text-saffron-600",
  confirmed: "bg-leaf-100 text-leaf-600",
  preparing: "bg-saffron-100 text-saffron-700",
  ready_for_pickup: "bg-success-100 text-success-600",
  assigned_to_rider: "bg-info-100 text-info-600",
  in_transit: "bg-info-100 text-info-700",
};

function minutesOverdue(lateAt: string | null, now: Date): number {
  if (!lateAt) return 0;
  return Math.max(0, Math.floor((now.getTime() - new Date(lateAt).getTime()) / 60_000));
}

export function LateOrdersClient({ orders }: LateOrdersClientProps) {
  const router = useRouter();
  const [now, setNow] = useState(() => new Date());

  // Auto-refresh page data every 60s
  useEffect(() => {
    const id = setInterval(() => {
      router.refresh();
    }, 60_000);
    return () => clearInterval(id);
  }, [router]);

  // Live overdue counter — ticks every minute
  useEffect(() => {
    const id = setInterval(() => {
      setNow(new Date());
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-ink-900">Late Orders</h1>
            {orders.length > 0 && (
              <span className="flex items-center gap-1 bg-danger text-white text-xs font-semibold px-2 py-0.5 rounded-full">
                <AlertTriangle size={11} />
                {orders.length}
              </span>
            )}
          </div>
          <p className="text-sm text-ink-500 mt-0.5">
            Orders past their estimated delivery time
          </p>
        </div>
      </div>

      {/* Empty state */}
      {orders.length === 0 && (
        <div className="bg-surface rounded-2xl border border-ink-200 py-16 flex flex-col items-center justify-center gap-3">
          <div className="w-12 h-12 rounded-full bg-success-100 flex items-center justify-center">
            <CheckCircle size={24} className="text-success-500" />
          </div>
          <p className="text-sm font-medium text-ink-900">No late orders right now</p>
          <p className="text-xs text-ink-400">All active orders are within their delivery window</p>
        </div>
      )}

      {/* Desktop table */}
      {orders.length > 0 && (
        <>
          <div className="hidden md:block bg-surface rounded-2xl border border-ink-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink-200 bg-ink-50">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-ink-500 uppercase tracking-wide">
                    #
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-ink-500 uppercase tracking-wide">
                    Restaurant
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-ink-500 uppercase tracking-wide">
                    Order
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-ink-500 uppercase tracking-wide">
                    Customer
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-ink-500 uppercase tracking-wide">
                    Status
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-ink-500 uppercase tracking-wide">
                    ETA
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-ink-500 uppercase tracking-wide">
                    Overdue
                  </th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-ink-500 uppercase tracking-wide">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order, idx) => {
                  const overdue = minutesOverdue(order.late_at, now);
                  return (
                    <tr
                      key={order.id}
                      className="border-b border-ink-200 last:border-0 hover:bg-ink-50 transition-colors"
                    >
                      <td className="px-4 py-3 text-ink-400 text-xs">{idx + 1}</td>
                      <td className="px-4 py-3">
                        {order.restaurants ? (
                          <Link
                            href={`/admin/merchants/${order.restaurants.id}`}
                            className="font-medium text-ink-900 hover:text-leaf-500 transition-colors"
                          >
                            {order.restaurants.name}
                          </Link>
                        ) : (
                          <span className="text-ink-900">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-mono text-ink-900 text-xs">
                          #{order.order_number}
                        </p>
                        <p className="text-xs text-ink-400 mt-0.5 capitalize">
                          {order.fulfillment_type?.replace(/_/g, " ")}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-ink-900">{order.customer_name ?? "—"}</p>
                        {order.customer_phone && (
                          <p className="text-xs text-ink-400 mt-0.5 flex items-center gap-1">
                            <Phone size={10} />
                            {order.customer_phone}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "text-xs px-2 py-0.5 rounded-full font-medium",
                            STATUS_STYLES[order.status] ?? "bg-ink-100 text-ink-500"
                          )}
                        >
                          {STATUS_LABELS[order.status] ?? order.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {order.estimated_delivery_at ? (
                          <p className="text-xs text-ink-500 flex items-center gap-1">
                            <Clock size={11} />
                            {new Date(order.estimated_delivery_at).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </p>
                        ) : (
                          <span className="text-xs text-ink-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "text-xs font-semibold px-2 py-0.5 rounded-full",
                            overdue >= 30
                              ? "bg-pepper-100 text-pepper-600"
                              : overdue >= 15
                              ? "bg-saffron-100 text-saffron-700"
                              : "bg-saffron-100 text-saffron-700"
                          )}
                        >
                          {overdue}m overdue
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-ink-900">
                        {formatKobo(order.total_kobo)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile card stack */}
          <div className="md:hidden space-y-3">
            {orders.map((order) => {
              const overdue = minutesOverdue(order.late_at, now);
              return (
                <div
                  key={order.id}
                  className="bg-surface rounded-2xl border border-ink-200 px-4 py-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      {order.restaurants ? (
                        <Link
                          href={`/admin/merchants/${order.restaurants.id}`}
                          className="font-semibold text-ink-900 hover:text-leaf-500 transition-colors text-sm"
                        >
                          {order.restaurants.name}
                        </Link>
                      ) : (
                        <span className="font-semibold text-ink-900 text-sm">—</span>
                      )}
                      <p className="font-mono text-xs text-ink-400 mt-0.5">
                        #{order.order_number}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "text-xs font-semibold px-2 py-0.5 rounded-full flex-shrink-0",
                        overdue >= 30
                          ? "bg-pepper-100 text-pepper-600"
                          : overdue >= 15
                          ? "bg-saffron-100 text-saffron-700"
                          : "bg-saffron-100 text-saffron-700"
                      )}
                    >
                      {overdue}m overdue
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={cn(
                        "text-xs px-2 py-0.5 rounded-full font-medium",
                        STATUS_STYLES[order.status] ?? "bg-ink-100 text-ink-500"
                      )}
                    >
                      {STATUS_LABELS[order.status] ?? order.status}
                    </span>
                    <span className="text-xs text-ink-400 capitalize">
                      {order.fulfillment_type?.replace(/_/g, " ")}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-sm">
                    <div>
                      <p className="text-ink-900 text-sm">{order.customer_name ?? "—"}</p>
                      {order.customer_phone && (
                        <p className="text-xs text-ink-400 flex items-center gap-1 mt-0.5">
                          <Phone size={10} />
                          {order.customer_phone}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-ink-900">{formatKobo(order.total_kobo)}</p>
                      {order.estimated_delivery_at && (
                        <p className="text-xs text-ink-400 flex items-center gap-1 mt-0.5 justify-end">
                          <Clock size={10} />
                          ETA{" "}
                          {new Date(order.estimated_delivery_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
