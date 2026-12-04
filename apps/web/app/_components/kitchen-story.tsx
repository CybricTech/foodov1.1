"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  MapPin,
  PackageCheck,
  Store,
  Utensils,
  Bike,
} from "lucide-react";
import { DemoModal } from "./demo-modal";
import { FlightScene } from "./flight-scene";
import { paintKitchenWorld, deliveryStatus } from "./kitchen-world";

const chapters = [
  { label: "Confirmed", caption: "Order confirmed" },
  { label: "Preparing", caption: "Preparing order" },
  { label: "Ready", caption: "Ready for pickup" },
  { label: "Delivery", caption: "Delivery" },
];
const chapterStops = [0, 0.2, 0.4, 0.6];
const deliveryStart = chapterStops[3];
const actions = [
  "Start preparing",
  "Mark as ready",
  "Call the rider",
  "Replay order",
];

const icons = [Store, Utensils, PackageCheck, Bike];

export function KitchenStory() {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLCanvasElement>(null);
  const [chapter, setChapter] = useState(0);
  const [delivery, setDelivery] = useState("Rider arriving");
  const status = chapter === 3 ? delivery : chapters[chapter].caption;
  const Icon = status === "Delivered" ? Check : icons[chapter];
  const cover = useRef<HTMLDivElement>(null);
  const sceneBody = useRef<HTMLDivElement>(null);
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
    function draw() {
      frame = 0;
      if (!root || !screen || !canvas) return;
      const trackBounds = root.getBoundingClientRect();
      const range = root.offsetHeight - screen.offsetHeight;
      const progress = Math.max(
        0,
        Math.min(1, -trackBounds.top / Math.max(1, range)),
      );
      // Reserve the opening scroll for the HTML page to pass the camera.
      const flight = Math.min(1, progress / 0.16);
      const story = Math.max(0, (progress - 0.16) / 0.84);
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
      const reduced = media.matches && !root.closest("[data-touring]");
      if (cover.current && sceneBody.current) {
        const gone = flight >= 1;
        cover.current.inert = gone;
        sceneBody.current.inert = !gone;
        cover.current.style.visibility = gone ? "hidden" : "visible";
        const eased = flight * flight * (3 - 2 * flight);
        cover.current.style.transform = reduced
          ? "none"
          : `perspective(1200px) translate3d(0,${-105 * eased}%,${-580 * eased}px) rotateX(${62 * eased}deg)`;
        cover.current.style.opacity = String(
          1 - (reduced ? flight : Math.pow(flight, 3)),
        );
      }
      const phase = deliveryStatus(deliveryProgress);
      if (index === 3) setDelivery(phase);
      const visible =
        trackBounds.bottom > 0 &&
        trackBounds.top < innerHeight &&
        !document.hidden;
      if (
        visible &&
        ((index === 0 && seconds < 0.8 && !reduced) ||
          (index === 1 && !reduced))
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
        reduced
          ? Number(index >= 2)
          : Math.min(1, Math.max(0, (story - 0.3) / 0.18)),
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
        Math.ceil((0.16 + 0.84 * fraction) * distance),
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
        <style>{`.kitchen-track{height:auto;min-height:0}.kitchen-stage{position:relative}.chapter-rail,.order-console,.story-copy .hero-actions{display:none}`}</style>
      </noscript>
      <div className="kitchen-stage" ref={stage} data-order-status={status}>
        <div className="fly-cover" ref={cover}>
          <FlightScene stationary>
            <div className="fly-intro">
              <div className="fly-copy">
                <p className="kicker">
                  Online ordering for Nigerian restaurants
                </p>
                <h1>
                  Your restaurant.
                  <br />
                  <em>Your customers.</em>
                </h1>
                <p>
                  Take orders, confirm payments and manage delivery from your
                  own storefront.
                </p>
                <div className="hero-actions">
                  <DemoModal />
                  <button className="tour-trigger" onClick={() => go(0)}>
                    Follow an order <ArrowDown size={16} />
                  </button>
                </div>
              </div>
              <div className="fly-ticket">
                <div className="fly-ticket-head">
                  <Store size={21} /> Nkechi’s Kitchen
                </div>
                <small>Kitchen ticket · #1042</small>
                <h2>Order confirmed</h2>
                <div className="fly-item">
                  <span>2 × Jollof &amp; chicken</span>
                  <b>₦ 13,000</b>
                </div>
                <div className="fly-item">
                  <span>1 × Chilled zobo</span>
                  <b>₦ 1,200</b>
                </div>
                <div className="fly-total">
                  <span>
                    <Check size={15} /> Paid
                  </span>
                  <strong>₦ 14,200</strong>
                </div>
              </div>
            </div>
          </FlightScene>
        </div>
        <div className="story-content" ref={sceneBody}>
          <div className="story-copy">
            <div className="chapter-label">Order #1042</div>
            <h2 key={status}>{status}</h2>
          </div>
          <div className="street">
            <div className="street-top">
              <span>
                <MapPin size={14} /> Wuse 2, Abuja
              </span>
              <span className="map-symbol" aria-hidden="true">
                ⌖
              </span>
            </div>
            <canvas
              ref={art}
              role="img"
              aria-label={`Nkechi’s Kitchen. ${status}.`}
            />
            <div className="order-console">
              <div className="order-note">
                <div className="order-status" aria-live="polite">
                  <span className="state-icon">
                    <Icon size={18} />
                  </span>
                  <div>
                    <small>Demo #1042 · Jollof &amp; chicken</small>
                    <strong>Nkechi’s Kitchen</strong>
                  </div>
                </div>
                <button onClick={advance} className="order-action">
                  {chapter === 3 && status !== "Delivered"
                    ? delivery === "Rider arriving"
                      ? "Pick up package"
                      : delivery === "Loading the bike"
                        ? "Ride away"
                        : "Finish delivery"
                    : actions[chapter]}{" "}
                  <ArrowRight size={15} />
                </button>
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
              aria-label="Previous chapter"
              disabled={chapter === 0}
              onClick={() => go(chapter - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <button
              aria-label="Next chapter"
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
