"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, Clock, XCircle } from "lucide-react";
import { useRestaurant } from "@/components/storefront/restaurant-context";

function PendingOrderContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { restaurant } = useRestaurant();
  const ref = searchParams.get("ref");
  const provider = searchParams.get("provider") === "paystack" ? "paystack" : "monnify";

  const [, setAttempts] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const [paymentFailed, setPaymentFailed] = useState(false);

  useEffect(() => {
    if (!ref) return;

    let timeout: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const res = await fetch(
          `/api/checkout/status?ref=${encodeURIComponent(ref!)}&provider=${provider}`
        );
        // res.json() can throw when the server returns a non-JSON body (e.g. a
        // 502 HTML error page), so parse inside the try block as well.
        let json: Record<string, unknown>;
        try {
          json = await res.json();
        } catch {
          // JSON parse failure — treat as a transient error and keep polling.
          setAttempts((a) => {
            const next = a + 1;
            if (next >= 90) {
              setTimedOut(true);
              return next;
            }
            timeout = setTimeout(poll, 2000);
            return next;
          });
          return;
        }

        if (json.orderId) {
          try {
            localStorage.setItem(
              `kitchyn:lastOrder:${restaurant.slug}`,
              JSON.stringify({ orderId: json.orderId, savedAt: Date.now() })
            );
          } catch {}
          router.replace(`/${restaurant.slug}/orders/${json.orderId}?placed=1`);
          return;
        }

        if (json.status === "rejected") {
          setPaymentFailed(true);
          return;
        }

        setAttempts((a) => {
          const next = a + 1;
          if (next >= 90) {
            setTimedOut(true);
            return next;
          }
          timeout = setTimeout(poll, 2000);
          return next;
        });
      } catch {
        // Network error (fetch threw) — increment the attempt counter so the
        // loop eventually times out, but keep retrying in case it is a brief
        // connectivity blip.
        setAttempts((a) => {
          const next = a + 1;
          if (next >= 90) {
            setTimedOut(true);
            return next;
          }
          timeout = setTimeout(poll, 2000);
          return next;
        });
      }
    }

    timeout = setTimeout(poll, 2000);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);

  // Looks like the top of the order page it hands over to, so paying feels
  // like one screen, not three (4 Dec 2026).
  if (paymentFailed) {
    return (
      <Shell>
        <span className="flex size-16 items-center justify-center rounded-full bg-pepper-50">
          <XCircle size={32} className="text-pepper-500" strokeWidth={1.75} />
        </span>
        <h1 className="mt-5 text-[24px] font-bold tracking-tight text-ink-900">Payment didn&rsquo;t go through</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-500">
          You haven&rsquo;t been charged. Please place your order again.
        </p>
        <button
          type="button"
          onClick={() => router.replace(`/${restaurant.slug}`)}
          className="mt-8 flex h-12 w-full items-center justify-center rounded-2xl bg-primary text-[16px] font-semibold text-white"
        >
          Back to {restaurant.name}
        </button>
      </Shell>
    );
  }

  return (
    <Shell>
      <span className="flex size-16 items-center justify-center rounded-full bg-primary/10">
        {timedOut ? (
          <Clock size={30} className="text-primary" strokeWidth={1.75} />
        ) : (
          <Loader2 size={30} className="animate-spin text-primary" strokeWidth={2} />
        )}
      </span>
      <h1 className="mt-5 text-[24px] font-bold tracking-tight text-ink-900">
        {timedOut ? "Still confirming your payment" : "Confirming your payment"}
      </h1>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-500" aria-live="polite">
        {timedOut
          ? "This is taking longer than usual. You’ll get a text as soon as it’s confirmed. There’s no need to pay again."
          : "This usually takes a few seconds. Please keep this page open."}
      </p>
      {timedOut && (
        <button
          type="button"
          onClick={() => router.replace(`/${restaurant.slug}`)}
          className="mt-8 flex h-12 w-full items-center justify-center rounded-2xl bg-ink-100 text-[16px] font-semibold text-ink-900"
        >
          Back to {restaurant.name}
        </button>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-canvas px-6">
      <div className="flex w-full max-w-sm flex-col items-center text-center">{children}</div>
    </div>
  );
}

export default function PendingOrderPage() {
  return (
    <Suspense>
      <PendingOrderContent />
    </Suspense>
  );
}
