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
const ART_W = 560;
const ART_H = 672;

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

/** iOS-style status bar glyphs, drawn so the mockup needs no image assets. */
function StatusIcons() {
  return (
    <span className="ds-icons">
      <svg width="18" height="11" viewBox="0 0 18 11" aria-hidden="true">
        <rect x="0" y="7" width="3" height="4" rx="1" />
        <rect x="5" y="5" width="3" height="6" rx="1" />
        <rect x="10" y="2.5" width="3" height="8.5" rx="1" />
        <rect x="15" y="0" width="3" height="11" rx="1" />
      </svg>
      <svg width="16" height="11" viewBox="0 0 16 11" aria-hidden="true">
        <path d="M8 2.2c2.2 0 4.2.8 5.7 2.2l1.2-1.2A9.7 9.7 0 0 0 8 .5 9.7 9.7 0 0 0 1.1 3.2l1.2 1.2A8 8 0 0 1 8 2.2Zm0 3.3c1.3 0 2.5.5 3.4 1.3l1.2-1.2A6.6 6.6 0 0 0 8 3.8c-1.8 0-3.4.7-4.6 1.8l1.2 1.2c.9-.8 2.1-1.3 3.4-1.3Zm0 3.2c-.5 0-1 .2-1.3.5L8 10.5l1.3-1.3A1.9 1.9 0 0 0 8 8.7Z" />
      </svg>
      <svg width="27" height="12" viewBox="0 0 27 12" aria-hidden="true">
        <rect x="0.5" y="0.5" width="23" height="11" rx="3.5" fill="none" stroke="currentColor" strokeOpacity="0.4" />
        <rect x="2" y="2" width="18" height="8" rx="2" />
        <path d="M25 4v4a2 2 0 0 0 0-4Z" fillOpacity="0.45" />
      </svg>
    </span>
  );
}

/**
 * The restaurant's side: the real Foodo Home screen on a busy Friday evening,
 * in a Pro Max-style device. Sample data, not a real merchant's sales; shot at
 * 440×860 pt (the area between the status bar and the home bar).
 */
function DashboardPhone() {
  return (
    <div className="device" aria-hidden="true">
      <span className="device-key key-action" />
      <span className="device-key key-up" />
      <span className="device-key key-down" />
      <span className="device-key key-power" />
      <span className="device-key key-camera" />
      <div className="device-frame">
        <div className="device-bezel">
          <div className="device-screen">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/foodo/hero-dashboard.webp"
              alt=""
              width={660}
              height={1290}
              decoding="async"
              fetchPriority="high"
            />
            <div className="device-status">
              <span>7:41</span>
              <StatusIcons />
            </div>
            <div className="device-island" />
            <div className="device-glare" />
          </div>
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
      // Overlapping fades: the card is never blank, and the two never stack at full strength.
      mi.style.opacity = String(1 - smooth((flight - 0.16) / 0.22));
      mi.style.transform = `scale(${fit * (1 - 0.12 * e)})`;
      if (morphNote.current)
        morphNote.current.style.opacity = String(smooth((flight - 0.26) / 0.22));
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
                  <DashboardPhone />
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
