"use client";

import { useEffect, useRef, useState } from "react";
import { Square } from "lucide-react";

export function FlightTour() {
  const [playing, setPlaying] = useState(false);
  const trigger = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const start = (event: MouseEvent) => {
      if ((event.target as Element).closest("[data-start-tour]"))
        setPlaying(true);
    };
    document.addEventListener("click", start);
    return () => document.removeEventListener("click", start);
  }, []);
  useEffect(() => {
    if (!playing) return;
    const home = trigger.current?.closest<HTMLElement>(".foodo-home");
    if (!home) return;
    home.dataset.touring = "true";
    window.dispatchEvent(new Event("foodo-tour"));
    const start = window.scrollY;
    const destination =
      home.getBoundingClientRect().bottom + start - innerHeight;
    const duration = Math.max(4500, (destination - start) * 5);
    let frame = 0;
    const stop = () => setPlaying(false);
    const started = performance.now();
    const advance = (now: number) => {
      const t = Math.min(1, (now - started) / duration);
      window.scrollTo({
        top: start + (destination - start) * t * t * (3 - 2 * t),
        behavior: "instant",
      });
      if (t < 1) frame = requestAnimationFrame(advance);
      else stop();
    };
    frame = requestAnimationFrame(advance);
    for (const event of ["wheel", "touchstart", "keydown", "pointerdown"])
      window.addEventListener(event, stop, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      delete home.dataset.touring;
      window.dispatchEvent(new Event("foodo-tour"));
      for (const event of ["wheel", "touchstart", "keydown", "pointerdown"])
        window.removeEventListener(event, stop);
    };
  }, [playing]);
  return (
    <div ref={trigger}>
      {playing && (
        <button
          className="tour-stop"
          type="button"
          onClick={() => setPlaying(false)}
        >
          <Square size={14} /> Stop flythrough
        </button>
      )}
    </div>
  );
}
