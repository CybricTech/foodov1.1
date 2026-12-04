"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createBrowserClient } from "@/lib/supabase/client";
import { useConnection } from "@/lib/connection-context";
import { isPendingScheduledOrder } from "@foodo/utils";
import { DASHBOARD_ORDER_SELECT } from "@/lib/orders/dashboard-order-select";
import { groupBoard, type BoardOrder } from "@/lib/orders/board-logic";

const SOUND_KEY = "foodo-order-sound";
/** How long a just-arrived card stays highlighted. */
const HIGHLIGHT_MS = 8_000;
/** The chime repeats this often while a new order waits to be accepted. */
const ALERT_REPEAT_MS = 3_000;

type Patch = Partial<BoardOrder>;

/**
 * The order board's live data and every action on it. Shared by the owner's
 * Orders page and the kitchen display.
 *
 * Realtime is built to never miss an order: a channel that errors is rebuilt
 * with backoff, a rejoin backfills what was missed, and if the channel has
 * been unhealthy for a minute the list is re-pulled every 30 s anyway.
 */
export function useOrderBoard(restaurantId: string, initialOrders: BoardOrder[]) {
  const supabase = useMemo(() => createBrowserClient(), []);
  const { reportRealtimeStatus, onReconnect } = useConnection();

  const [orders, setOrders] = useState<BoardOrder[]>(initialOrders);
  const ordersRef = useRef(orders);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [highlighted, setHighlighted] = useState<Set<string>>(new Set());
  const [alertActive, setAlertActive] = useState(false);

  // Clocks on the cards move without a full re-fetch.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);

  // ── Sound ────────────────────────────────────────────────────────────────
  const [soundOn, setSoundOn] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem(SOUND_KEY) === "off") setSoundOn(false);
    } catch {
      // Storage blocked: keep the default (on).
    }
  }, []);
  const toggleSound = useCallback(() => {
    setSoundOn((on) => {
      try {
        localStorage.setItem(SOUND_KEY, on ? "off" : "on");
      } catch {
        // Not persisted; still applies now.
      }
      return !on;
    });
  }, []);
  const soundOnRef = useRef(soundOn);
  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  const audioRef = useRef<AudioContext | null>(null);
  const chime = useCallback(() => {
    if (!soundOnRef.current) return;
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = audioRef.current ?? new Ctx();
      audioRef.current = ctx;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1100, ctx.currentTime + 0.1);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.5);
    } catch {
      // Browser blocked audio until the first tap; the visual ping still shows.
    }
  }, []);

  const announce = useCallback(
    (id: string) => {
      setHighlighted((prev) => new Set(prev).add(id));
      setAlertActive(true);
      chime();
      setTimeout(() => {
        setHighlighted((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }, HIGHLIGHT_MS);
    },
    [chime],
  );

  // ── Catch-up: re-pull the board after a gap ───────────────────────────────
  const catchUp = useCallback(async () => {
    const [recent, scheduled, unaccepted] = await Promise.all([
      supabase
        .from("orders")
        .select(DASHBOARD_ORDER_SELECT)
        .eq("restaurant_id", restaurantId)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("orders")
        .select(DASHBOARD_ORDER_SELECT)
        .eq("restaurant_id", restaurantId)
        .not("scheduled_for", "is", null)
        .is("activated_at", null)
        .in("status", ["pending", "confirmed"]),
      supabase
        .from("orders")
        .select(DASHBOARD_ORDER_SELECT)
        .eq("restaurant_id", restaurantId)
        .in("status", ["pending", "confirmed"])
        .limit(200),
    ]);
    if (recent.error) {
      console.error("[orders] catch-up failed:", recent.error.message);
      return;
    }
    const seen = new Set<string>();
    const merged = [...(recent.data ?? []), ...(scheduled.data ?? []), ...(unaccepted.data ?? [])].filter(
      (o) => {
        const id = (o as { id: string }).id;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      },
    );
    setOrders(merged as unknown as BoardOrder[]);
  }, [restaurantId, supabase]);

  useEffect(() => onReconnect(catchUp), [onReconnect, catchUp]);

  // ── Realtime ─────────────────────────────────────────────────────────────
  const [generation, setGeneration] = useState(0);
  const retryAttempt = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHealthy = useRef(Date.now());

  const scheduleRetry = useCallback(() => {
    if (retryTimer.current) return;
    retryAttempt.current += 1;
    const delay = Math.min(1000 * 2 ** (retryAttempt.current - 1), 30_000);
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null;
      setGeneration((g) => g + 1);
    }, delay);
  }, []);
  useEffect(
    () => () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
    },
    [],
  );

  // Degraded safety net: unhealthy for a minute → re-pull every 30 s.
  useEffect(() => {
    const t = setInterval(() => {
      if (Date.now() - lastHealthy.current > 60_000) void catchUp();
    }, 30_000);
    return () => clearInterval(t);
  }, [catchUp]);

  useEffect(() => {
    let intentional = false;
    const channel = supabase
      .channel(`order-board-${restaurantId}-${generation}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${restaurantId}` },
        async (payload) => {
          if (payload.eventType === "INSERT") {
            const { data } = await supabase
              .from("orders")
              .select(DASHBOARD_ORDER_SELECT)
              .eq("id", (payload.new as { id: string }).id)
              .single();
            if (!data) return;
            const incoming = data as unknown as BoardOrder;
            setOrders((prev) => (prev.some((o) => o.id === incoming.id) ? prev : [incoming, ...prev]));
            // A pre-order booked for later gets a single chime, not the siren.
            if (isPendingScheduledOrder(incoming)) chime();
            else announce(incoming.id);
          } else if (payload.eventType === "UPDATE") {
            const updated = payload.new as Patch & { id: string };
            const before = ordersRef.current.find((o) => o.id === updated.id);
            // A scheduled order going live must feel like a new order arriving.
            if (before && isPendingScheduledOrder(before) && !isPendingScheduledOrder({ ...before, ...updated })) {
              announce(updated.id);
            }
            setOrders((prev) => prev.map((o) => (o.id === updated.id ? { ...o, ...updated } : o)));
          }
        },
      )
      .subscribe((status) => {
        if (intentional) return;
        if (status === "SUBSCRIBED") {
          retryAttempt.current = 0;
          lastHealthy.current = Date.now();
          reportRealtimeStatus(true);
          void catchUp();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          reportRealtimeStatus(false);
          scheduleRetry();
        }
      });
    return () => {
      intentional = true;
      reportRealtimeStatus(true);
      channel.unsubscribe();
    };
    // generation is the retry driver: each bump rebuilds the channel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restaurantId, generation]);

  // ── Lanes ────────────────────────────────────────────────────────────────
  const groups = useMemo(() => groupBoard(orders, now), [orders, now]);

  // The chime repeats until every live new order is accepted (Missed never rings).
  const liveNewCount = groups.new.length;
  useEffect(() => {
    if (liveNewCount === 0) setAlertActive(false);
  }, [liveNewCount]);
  useEffect(() => {
    if (!alertActive || !soundOn) return;
    const t = setInterval(chime, ALERT_REPEAT_MS);
    return () => clearInterval(t);
  }, [alertActive, soundOn, chime]);

  // ── Actions ──────────────────────────────────────────────────────────────
  const patch = useCallback((id: string, p: Patch) => {
    setOrders((prev) => prev.map((o) => (o.id === id ? { ...o, ...p } : o)));
  }, []);

  const run = useCallback(
    async (id: string, optimistic: Patch, request: () => Promise<Response>, fallbackError: string) => {
      const before = ordersRef.current.find((o) => o.id === id);
      const rollback: Patch = {};
      if (before) for (const k of Object.keys(optimistic) as (keyof BoardOrder)[]) {
        (rollback as Record<string, unknown>)[k] = before[k];
      }
      setActionLoading(id);
      setActionError(null);
      patch(id, optimistic);
      try {
        const res = await request();
        const data = (await res.json().catch(() => ({}))) as { error?: string; dispatch?: Patch };
        if (!res.ok) throw new Error(data.error || fallbackError);
        // Server truth (e.g. the rider track Mark as ready just started) wins.
        if (data.dispatch) patch(id, data.dispatch);
        return true;
      } catch (err) {
        patch(id, rollback);
        setActionError(err instanceof Error && err.message ? err.message : fallbackError);
        return false;
      } finally {
        setActionLoading(null);
      }
    },
    [patch],
  );

  const post = (url: string, body: unknown) => () =>
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  const setStatus = useCallback(
    (id: string, status: string, extra: Patch = {}, estimatedReadyMinutes?: number) =>
      run(
        id,
        { status: status as BoardOrder["status"], ...extra },
        post("/api/dashboard/orders/update-status", {
          orderId: id,
          status,
          ...(estimatedReadyMinutes != null ? { estimatedReadyMinutes } : {}),
        }),
        "Couldn't update the order. Try again.",
      ),
    [run],
  );

  const accept = useCallback(
    (id: string, minutes: number) =>
      setStatus(
        id,
        "preparing",
        { estimated_delivery_at: new Date(Date.now() + minutes * 60_000).toISOString() },
        minutes,
      ),
    [setStatus],
  );
  const markReady = useCallback((id: string) => setStatus(id, "ready_for_pickup"), [setStatus]);
  const markHandedOver = useCallback((id: string) => setStatus(id, "delivered"), [setStatus]);

  const dispatch = useCallback(
    (id: string, lane: "platform_rider" | "own_rider") =>
      run(
        id,
        lane === "platform_rider"
          ? { dispatch_type: lane, dispatch_state: "requested", rider_requested_at: new Date().toISOString() }
          : { status: "in_transit" as BoardOrder["status"], dispatch_type: lane, dispatch_state: "not_required" },
        post("/api/dashboard/orders/dispatch", { order_id: id, dispatch_type: lane }),
        lane === "platform_rider" ? "Couldn't book a rider. Try again." : "Couldn't hand it over. Try again.",
      ),
    [run],
  );

  const cancel = useCallback(
    async (id: string, reason: string) => {
      const before = ordersRef.current.find((o) => o.id === id)?.status;
      setActionLoading(id);
      setActionError(null);
      patch(id, { status: "cancelled" as BoardOrder["status"] });
      const { error } = await supabase
        .from("orders")
        .update({ status: "cancelled", cancellation_reason: reason })
        .eq("id", id);
      if (error) {
        patch(id, { status: before });
        setActionError("Couldn't cancel the order. Try again.");
      }
      setActionLoading(null);
      return !error;
    },
    [patch, supabase],
  );

  const activateNow = useCallback(
    (id: string) =>
      run(
        id,
        { activated_at: new Date().toISOString() },
        post("/api/dashboard/orders/activate-now", { orderId: id }),
        "Couldn't start the order. Try again.",
      ),
    [run],
  );
  const reschedule = useCallback(
    (id: string, slotIso: string) =>
      run(
        id,
        { scheduled_for: slotIso },
        post("/api/dashboard/orders/reschedule", { orderId: id, scheduledFor: slotIso }),
        "Couldn't reschedule. Try again.",
      ),
    [run],
  );
  const declineScheduled = useCallback(
    (id: string, reason: string) =>
      run(
        id,
        { status: "cancelled" as BoardOrder["status"] },
        post("/api/dashboard/orders/decline-scheduled", { orderId: id, reason }),
        "Couldn't decline the order. Try again.",
      ),
    [run],
  );

  return {
    orders,
    groups,
    now,
    highlighted,
    actionLoading,
    actionError,
    clearError: () => setActionError(null),
    soundOn,
    toggleSound,
    actions: { accept, markReady, markHandedOver, dispatch, cancel, activateNow, reschedule, declineScheduled },
  };
}

export type OrderBoardActions = ReturnType<typeof useOrderBoard>["actions"];
