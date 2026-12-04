"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  Bike,
  Check,
  ChevronLeft,
  ChevronRight,
  MapPin,
  PackageCheck,
  Store,
  Utensils,
} from "lucide-react";
import { DemoModal } from "./demo-modal";
import { paintKitchenWorld, deliveryStatus } from "./kitchen-world";

const chapters = [
  { label: "Confirmed", status: "Order confirmed" },
  { label: "Preparing", status: "Preparing" },
  { label: "Ready", status: "Ready for pickup" },
  { label: "Delivery", status: "Delivery" },
];
const chapterStops = [0, 0.2, 0.49, 0.6];
const deliveryStart = chapterStops[3];
const actions = ["Start preparing", "Mark as ready", "Call the rider", "Watch again"];
const icons = [Store, Utensils, PackageCheck, Bike];

/** One plain line under each status: what Foodo just did for the owner. */
const lines: Record<string, string> = {
  "Order confirmed": "Paid, and sent straight to your kitchen.",
  Preparing: "Everyone cooks from the same ticket.",
  "Ready for pickup": "Packed. Your rider gets the pickup details.",
  "Rider arriving": "The rider comes straight to your door.",
  "Loading the bike": "One handoff. No phone calls.",
  "Out for delivery": "Your customer watches it arrive.",
  Delivered: "Done. And they know where to order next time.",
};

/** The opening scroll that hands the hero over to the kitchen scene. */
const FLIGHT = 0.16;
/** Size of the hero artwork before it is scaled to fit its column. */
const ART_W = 520;
const ART_H = 540;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const inOut = (v: number) => {
  const t = clamp01(v);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

function TicketBody() {
  return (
    <>
      <div className="ticket-bar" />
      <div className="ticket-head">
        <Store size={17} /> Nkechi’s Kitchen
      </div>
      <small>New order · #1042</small>
      <h2>Order confirmed</h2>
      <div className="ticket-item">
        <span>2 × Jollof &amp; chicken</span>
        <b>₦13,000</b>
      </div>
      <div className="ticket-item">
        <span>1 × Chilled zobo</span>
        <b>₦1,200</b>
      </div>
      <div className="ticket-total">
        <span>
          <Check size={15} strokeWidth={2.6} /> Paid
        </span>
        <strong>₦14,200</strong>
      </div>
    </>
  );
}

/** The order card's contents, shared by the live card and the card in flight. */
function NoteBody({
  Icon,
  label,
  onAction,
}: {
  Icon: typeof Store;
  label: string;
  onAction?: () => void;
}) {
  return (
    <>
      <div className="order-status">
        <span className="state-icon">
          <Icon size={18} />
        </span>
        <div>
          <small>Order #1042 · Jollof &amp; chicken</small>
          <strong>Nkechi’s Kitchen</strong>
        </div>
      </div>
      {onAction ? (
        <button onClick={onAction} className="order-action">
          {label}
          <ArrowRight size={15} />
        </button>
      ) : (
        <span className="order-action">
          {label}
          <ArrowRight size={15} />
        </span>
      )}
    </>
  );
}

/** The customer's side: a phone at checkout, a moment before the ticket prints. */
function CheckoutPhone() {
  return (
    <div className="hero-phone" aria-hidden="true">
      <div className="phone-screen">
        <div className="ps-store">
          <span className="ps-logo">N</span>
          <span>
            <b>Nkechi’s Kitchen</b>
            <small>Wuse 2 · 25 min</small>
          </span>
        </div>
        <p className="ps-title">Your order</p>
        <div className="ps-line">
          <i className="dish dish-jollof" />
          <span>
            Jollof &amp; chicken
            <small>2 plates</small>
          </span>
          <b>₦13,000</b>
        </div>
        <div className="ps-line">
          <i className="dish dish-zobo" />
          <span>
            Chilled zobo
            <small>1 bottle</small>
          </span>
          <b>₦1,200</b>
        </div>
        <div className="ps-address">
          <MapPin size={13} /> 14 Aminu Kano Crescent
        </div>
        <div className="ps-total">
          <span>Total</span>
          <b>₦14,200</b>
        </div>
        <div className="ps-pay">
          <span className="pay-a">Pay ₦14,200</span>
          <span className="pay-b">
            <Check size={15} strokeWidth={2.8} /> Paid
          </span>
        </div>
      </div>
    </div>
  );
}

export function KitchenStory() {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLCanvasElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const visual = useRef<HTMLDivElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const ticket = useRef<HTMLDivElement>(null);
  const morph = useRef<HTMLDivElement>(null);
  const morphInner = useRef<HTMLDivElement>(null);
  const morphNote = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const [chapter, setChapter] = useState(0);
  const [delivery, setDelivery] = useState("Rider arriving");
  const status = chapter === 3 ? delivery : chapters[chapter].status;
  const Icon = status === "Delivered" ? Check : icons[chapter];

  useEffect(() => {
    const root = track.current,
      screen = stage.current,
      canvas = art.current;
    if (!root || !screen || !canvas) return;
    const ctx = canvas.getContext("2d");

    let frame = 0,
      angle = 0;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    let lastChapter = -1,
      entered = 0;

    /** The hero hands over to the scene: copy lifts away, the ticket becomes the order card. */
    function handOver(flight: number, reduced: boolean) {
      const c = cover.current,
        s = scene.current,
        m = morph.current,
        mi = morphInner.current,
        t = ticket.current,
        n = note.current,
        v = visual.current;
      if (!c || !s || !m || !mi || !t || !n || !v || !screen) return;

      if (flight < 1) {
        const fit = Math.min(1, v.clientWidth / ART_W, v.clientHeight / ART_H);
        if (fit > 0) v.style.setProperty("--fit", String(fit));
      }
      const done = flight >= 1;
      c.inert = done;
      s.inert = !done;
      c.style.visibility = done ? "hidden" : "visible";

      if (reduced) {
        c.style.opacity = String(1 - flight);
        s.style.opacity = String(flight);
        s.style.transform = "none";
        n.style.opacity = "1";
        m.style.display = "none";
        t.style.opacity = "1";
        return;
      }

      const e = inOut(flight);
      c.style.opacity = "1";
      c.style.backgroundColor = `rgba(255,255,255,${1 - smooth((flight - 0.1) / 0.6)})`;
      const lift = smooth(flight / 0.42);
      if (copy.current) {
        copy.current.style.opacity = String(1 - lift);
        copy.current.style.transform = `translate3d(0, ${-36 * lift}px, 0)`;
      }
      if (phone.current) {
        phone.current.style.opacity = String(1 - lift);
        phone.current.style.transform = `translate3d(${28 * lift}px, ${-18 * lift}px, 0) scale(${1 - 0.04 * lift})`;
      }
      const shown = smooth((flight - 0.28) / 0.55);
      s.style.opacity = String(shown);
      s.style.transform =
        flight >= 1 ? "none" : `translate3d(0, ${22 * (1 - e)}px, 0) scale(${0.965 + 0.035 * e})`;

      const land = smooth((flight - 0.84) / 0.16);
      n.style.opacity = String(land);

      if (flight <= 0 || done) {
        m.style.display = "none";
        t.style.opacity = "1";
        return;
      }
      // Fly the ticket's card from where it sits in the hero to the order card.
      const home = screen.getBoundingClientRect();
      const a = t.getBoundingClientRect();
      const b = n.getBoundingClientRect();
      const lerp = (x: number, y: number) => x + (y - x) * e;
      m.style.display = "block";
      m.style.opacity = String(1 - land);
      m.style.width = lerp(a.width, b.width) + "px";
      m.style.height = lerp(a.height, b.height) + "px";
      m.style.borderRadius = lerp(16, 14) + "px";
      m.style.transform = `translate3d(${lerp(a.left, b.left) - home.left}px, ${lerp(a.top, b.top) - home.top}px, 0)`;
      const fit = Number(v.style.getPropertyValue("--fit")) || 1;
      mi.style.opacity = String(1 - smooth(flight / 0.36));
      mi.style.transform = `scale(${fit * (1 - 0.12 * e)})`;
      if (morphNote.current)
        morphNote.current.style.opacity = String(smooth((flight - 0.4) / 0.35));
      t.style.opacity = "0";
    }

    function draw() {
      frame = 0;
      if (!root || !screen || !canvas) return;
      const trackBounds = root.getBoundingClientRect();
      const range = root.offsetHeight - screen.offsetHeight;
      const progress = clamp01(-trackBounds.top / Math.max(1, range));
      const flight = Math.min(1, progress / FLIGHT);
      const story = Math.max(0, (progress - FLIGHT) / (1 - FLIGHT));
      const index =
        story >= deliveryStart ? 3 : story >= 0.3 ? 2 : story >= 0.1 ? 1 : 0;
      const deliveryProgress = Math.max(
        0,
        (story - deliveryStart) / (1 - deliveryStart),
      );
      const cameraProgress = Math.min(1, story / deliveryStart);

      const now = performance.now();
      if (index !== lastChapter) {
        entered = now;
        lastChapter = index;
        setChapter(index);
      }
      const seconds = (now - entered) / 1000;
      const reduced = media.matches;
      handOver(flight, reduced);
      screen.style.setProperty("--story", story.toFixed(4));
      if (index === 3) setDelivery(deliveryStatus(deliveryProgress));
      const visible =
        trackBounds.bottom > 0 &&
        trackBounds.top < innerHeight &&
        !document.hidden;
      if (
        visible &&
        flight > 0 &&
        ((index === 0 && seconds < 0.8 && !reduced) || (index === 1 && !reduced))
      )
        schedule();
      if (!ctx) return;
      const w = canvas.clientWidth,
        h = canvas.clientHeight,
        dpr = Math.min(devicePixelRatio || 1, 2);
      if (w <= 0 || h <= 0) return;
      if (
        canvas.width !== Math.round(w * dpr) ||
        canvas.height !== Math.round(h * dpr)
      ) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintKitchenWorld(
        ctx,
        w,
        h,
        reduced ? index / 3 : cameraProgress,
        reduced ? 0 : angle,
        index,
        seconds,
        reduced,
        deliveryProgress,
        reduced ? Number(index >= 2) : clamp01((story - 0.3) / 0.18),
      );
      canvas.dataset.painted = "true";
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && !media.matches) {
        const r = canvas.getBoundingClientRect();
        angle = (e.clientX - r.left) / r.width - 0.5;
        schedule();
      }
    };
    const reset = () => {
      angle = 0;
      schedule();
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(screen);
    observer.observe(canvas);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    media.addEventListener("change", schedule);
    document.addEventListener("visibilitychange", schedule);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", reset);
    let mounted = true;
    document.fonts.ready.then(() => {
      if (mounted) schedule();
    });
    draw();
    return () => {
      mounted = false;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule);
      media.removeEventListener("change", schedule);
      document.removeEventListener("visibilitychange", schedule);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerleave", reset);
    };
  }, []);

  function scrollStory(fraction: number) {
    if (!track.current || !stage.current) return;
    const distance = track.current.offsetHeight - stage.current.offsetHeight;
    window.scrollTo({
      top:
        window.scrollY +
        track.current.getBoundingClientRect().top +
        Math.ceil((FLIGHT + (1 - FLIGHT) * fraction) * distance),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  function go(index: number) {
    scrollStory(chapterStops[index]);
  }
  function advance() {
    if (chapter < 3) {
      go(chapter + 1);
      return;
    }
    if (delivery === "Delivered") {
      go(0);
      return;
    }
    const next =
      delivery === "Rider arriving"
        ? 0.49
        : delivery === "Loading the bike"
          ? 0.73
          : 0.97;
    scrollStory(deliveryStart + (1 - deliveryStart) * next);
  }

  return (
    <div className="kitchen-track" ref={track} id="experience">
      <noscript>
        <style>{`.kitchen-track{height:auto;min-height:0}.kitchen-stage{position:relative;height:auto}.hero-cover{position:relative}.scene,.chapter-rail{display:none}`}</style>
      </noscript>
      <div className="kitchen-stage" ref={stage} data-order-status={status}>
        <div className="hero-cover" ref={cover}>
          <div className="hero">
            <div className="hero-copy" ref={copy}>
              <p className="kicker">
                <span className="status-light" /> Online ordering for
                restaurants in Nigeria
              </p>
              <h1>
                Sell your food online.
                <br />
                <em>Get paid before you cook.</em>
              </h1>
              <p className="hero-sub">
                Foodo gives your restaurant its own ordering page. Customers
                order and pay in a minute. You get the order, the money and the
                customer.
              </p>
              <div className="hero-actions">
                <DemoModal />
                <button className="tour-trigger" onClick={() => go(0)}>
                  See how it works <ArrowDown size={16} />
                </button>
              </div>
            </div>
            <div className="hero-visual" ref={visual}>
              <div className="hero-art">
                <div className="hero-phone-wrap" ref={phone}>
                  <CheckoutPhone />
                </div>
                <div className="hero-ticket-wrap" ref={ticket}>
                  <div className="hero-ticket ticket">
                    <TicketBody />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="morph" ref={morph} aria-hidden="true">
          <div className="morph-inner ticket" ref={morphInner}>
            <TicketBody />
          </div>
          <div className="morph-note" ref={morphNote}>
            <NoteBody Icon={Store} label={actions[0]} />
          </div>
        </div>

        <div className="scene" ref={scene}>
          <div className="scene-copy">
            <p className="scene-label">Order #1042</p>
            <h2 className="scene-status">
              <span key={status}>{status}</span>
            </h2>
            <p className="scene-line" key={lines[status]}>
              {lines[status]}
            </p>
          </div>
          <div className="street">
            <div className="street-top">
              <MapPin size={13} /> Wuse 2, Abuja
            </div>
            <canvas
              ref={art}
              role="img"
              aria-label={`Nkechi’s Kitchen. ${status}.`}
            />
            <div className="order-console">
              <div className="order-note" ref={note} aria-live="polite">
                <NoteBody
                  Icon={Icon}
                  onAction={advance}
                  label={
                    chapter === 3 && status !== "Delivered"
                      ? delivery === "Rider arriving"
                        ? "Hand over the bag"
                        : delivery === "Loading the bike"
                          ? "Send it off"
                          : "Finish delivery"
                      : actions[chapter]
                  }
                />
              </div>
            </div>
          </div>
        </div>

        <div className="chapter-rail">
          <div className="chapter-counter">
            <b>{String(chapter + 1).padStart(2, "0")}</b>
            <span>/ 04</span>
          </div>
          <nav aria-label="Order journey">
            {chapters.map((part, i) => (
              <button
                aria-current={i === chapter ? "step" : undefined}
                onClick={() => go(i)}
                key={part.label}
              >
                <i />
                {part.label}
              </button>
            ))}
          </nav>
          <div className="step-buttons">
            <button
              aria-label="Previous step"
              disabled={chapter === 0}
              onClick={() => go(chapter - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <button
              aria-label="Next step"
              disabled={chapter === 3}
              onClick={() => go(chapter + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
