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
  RotateCcw,
  Store,
  Utensils,
  Bike,
} from "lucide-react";
import { DemoModal } from "./demo-modal";
import { FlightScene } from "./flight-scene";
import { paintKitchenWorld, deliveryStatus } from "./kitchen-world";

const chapters = [
  {
    label: "Incoming",
    title: "Take orders direct.",
    emphasis: "Keep your regulars.",
    copy: "Give customers a link to your menu. Foodo verifies their payment, sends the ticket to your kitchen and keeps their order history in your hands.",
  },
  {
    label: "Preparing",
    title: "Payment confirmed.",
    emphasis: "Send it to the pass.",
    copy: "The kitchen sees two portions of jollof and chicken, one chilled zobo and a paid ticket. Everyone prepares from the same order.",
  },
  {
    label: "Ready",
    title: "Packed and sealed.",
    emphasis: "Ready for pickup.",
    copy: "Mark the order ready when the bag reaches the counter. The rider gets the pickup details while the kitchen moves on to the next ticket.",
  },
  {
    label: "Delivery",
    title: "One handoff.",
    emphasis: "Delivery tracked.",
    copy: "Follow the rider from pickup to delivery. Once the bag leaves the kitchen, the order stays on your records for the customer’s next visit.",
  },
];
const chapterStops = [0, 0.2, 0.4, 0.6];
const deliveryStart = chapterStops[3];
const actions = [
  "Start preparing",
  "Mark as ready",
  "Call the rider",
  "Replay order",
];
const states = ["Order received", "Preparing lunch", "Ready for pickup"];
const icons = [Store, Utensils, PackageCheck, Bike];

export function KitchenStory() {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const art = useRef<HTMLCanvasElement>(null);
  const [chapter, setChapter] = useState(0);
  const [delivery, setDelivery] = useState("Rider arriving");
  const status = chapter === 3 ? delivery : states[chapter];
  const Icon = status === "Delivered" ? Check : icons[chapter];
  const scene = chapters[chapter];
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
      const index =
        progress >= deliveryStart
          ? 3
          : progress >= 0.3
            ? 2
            : progress >= 0.1
              ? 1
              : 0;
      const deliveryProgress = Math.max(
        0,
        (progress - deliveryStart) / (1 - deliveryStart),
      );
      const cameraProgress = Math.min(1, progress / deliveryStart);

      const now = performance.now();
      if (index !== lastChapter) {
        entered = now;
        lastChapter = index;
        setChapter(index);
      }
      const seconds = (now - entered) / 1000;
      const reduced = media.matches && !root.closest("[data-touring]");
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
      );
      canvas.dataset.painted = "true";

      const bank = reduced ? 0 : Math.sin(cameraProgress * 3 * Math.PI * 2);
      screen.style.setProperty("--bank", bank * 7 + "deg");
      screen.style.setProperty("--recede", -Math.abs(bank) * 46 + "px");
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
        Math.ceil(fraction * distance),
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
        <div className="story-content">
          <div className="story-copy">
            <div className="chapter-label">
              <span className="live-dot" />
              {chapter === 0
                ? "Online ordering for Nigerian restaurants"
                : scene.label + " · Order #1042"}
            </div>
            {chapter === 0 ? (
              <h1>
                {scene.title}
                <br />
                <em>{scene.emphasis}</em>
              </h1>
            ) : (
              <h2 key={chapter}>
                {scene.title}
                <br />
                <em>{scene.emphasis}</em>
              </h2>
            )}
            <p>{scene.copy}</p>
            <div className="hero-actions">
              <DemoModal />
              {chapter === 0 ? (
                <button data-start-tour className="tour-trigger">
                  Follow an order <ArrowDown size={16} />
                </button>
              ) : (
                <button className="tour-trigger" onClick={() => go(0)}>
                  <RotateCcw size={15} /> Start again
                </button>
              )}
            </div>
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
              <FlightScene stationary>
                <div className="order-note">
                  <div className="order-status" aria-live="polite">
                    <span className="state-icon">
                      <Icon size={18} />
                    </span>
                    <div>
                      <small>Demo #1042 · Jollof &amp; chicken</small>
                      <strong>{status}</strong>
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
              </FlightScene>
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
