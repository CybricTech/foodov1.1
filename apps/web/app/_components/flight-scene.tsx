"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

type DrawableContext = CanvasRenderingContext2D & {
  drawElementImage(
    element: HTMLElement,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void;
};
type DrawableCanvas = HTMLCanvasElement & { requestPaint(): void };

export function FlightScene({
  children,
  stationary = false,
}: {
  children: ReactNode;
  stationary?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<DrawableCanvas>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [native, setNative] = useState(false);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      const node = document.createElement("canvas");
      node.setAttribute("content", "drawable");
      setNative(
        (!motion.matches ||
          Boolean(track.current?.closest("[data-touring]"))) &&
          "content" in node &&
          node.content === "drawable" &&
          typeof CanvasRenderingContext2D !== "undefined" &&
          "drawElementImage" in CanvasRenderingContext2D.prototype &&
          "requestPaint" in node,
      );
    };
    update();
    motion.addEventListener("change", update);
    window.addEventListener("foodo-tour", update);
    return () => {
      motion.removeEventListener("change", update);
      window.removeEventListener("foodo-tour", update);
    };
  }, []);

  useLayoutEffect(() => {
    const node = canvas.current;
    const content = sheet.current;
    if (!native || !node || !content) return;
    const ctx = node.getContext("2d") as DrawableContext | null;
    if (!ctx) {
      setNative(false);
      return;
    }
    const resize = () => {
      const width = surface.current!.clientWidth;
      content.style.width = width + "px";
      const height = content.offsetHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      node.style.height = height + "px";
      node.width = Math.round(width * ratio);
      node.height = Math.round(height * ratio);
      node.requestPaint();
    };
    const paint = () => {
      try {
        ctx.clearRect(0, 0, node.width, node.height);
        ctx.drawElementImage(content, 0, 0, node.width, node.height);
      } catch {
        setNative(false);
      }
    };
    node.addEventListener("paint", paint);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(content);
    window.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
      node.removeEventListener("paint", paint);
    };
  }, [native]);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (stationary) return;
    let frame = 0;
    const render = () => {
      frame = 0;
      if (!track.current || !surface.current) return;
      const bounds = track.current.getBoundingClientRect();
      const distance = Math.min(innerHeight * 0.55, 440);
      // Tall mobile scenes scroll naturally until the last viewport is in view.
      const start = Math.max(0, surface.current.offsetHeight - innerHeight);
      const t = Math.max(0, Math.min(1, (-bounds.top - start) / distance));
      surface.current.style.transform =
        (motion.matches && !track.current.closest("[data-touring]")) || t === 0
          ? ""
          : `perspective(1400px) translateY(${distance * t * 0.58}px) translateZ(${-420 * t}px) rotateX(${29 * t}deg) rotateZ(${-2 * t}deg)`;
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(render);
    };
    render();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("foodo-tour", schedule);
    motion.addEventListener("change", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      motion.removeEventListener("change", schedule);
      window.removeEventListener("foodo-tour", schedule);
    };
  }, [stationary]);
  return (
    <div className="flight-track" ref={track}>
      <div className="flight-plane" ref={surface}>
        {native ? (
          <canvas ref={canvas} content="drawable">
            <div ref={sheet} {...{ drawable: "" }}>
              {children}
            </div>
          </canvas>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
