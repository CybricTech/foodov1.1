"use client";

import { useRef, useState } from "react";
import { cn } from "@foodo/ui";
import { responsiveSrcSet, transformImage } from "@/lib/images";
import type { Point } from "@/lib/settings-form";

const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)));

/**
 * The top of the storefront as customers will see it, updating as you type.
 * The crops are the storefront's own (220px tall on a 390px phone, 320px on a
 * 1092px page: see components/storefront/store-page.tsx), so dragging the
 * photo here lands it in the same place there.
 */
export function StorePreview({
  name, description, color, logo, photo, phone, computer, onPhone, onComputer,
}: {
  name: string;
  description: string;
  color: string;
  logo: string | null;
  photo: string | null;
  phone: Point;
  computer: Point;
  onPhone: (p: Point) => void;
  onComputer: (p: Point) => void;
}) {
  const [on, setOn] = useState<"phone" | "computer">("phone");
  const img = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number; from: Point } | null>(null);
  const point = on === "phone" ? phone : computer;
  const move = on === "phone" ? onPhone : onComputer;

  function onPointerMove(e: React.PointerEvent) {
    const el = img.current;
    if (!drag.current || !el || !el.naturalWidth) return;
    // How much of the photo is hidden each way at this size: dragging moves
    // through exactly that, so the photo follows the finger.
    const box = el.getBoundingClientRect();
    const scale = Math.max(box.width / el.naturalWidth, box.height / el.naturalHeight);
    const spareX = el.naturalWidth * scale - box.width;
    const spareY = el.naturalHeight * scale - box.height;
    const { x, y, from } = drag.current;
    move({
      x: spareX > 1 ? clamp(from.x - ((e.clientX - x) / spareX) * 100) : from.x,
      y: spareY > 1 ? clamp(from.y - ((e.clientY - y) / spareY) * 100) : from.y,
    });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const step: Record<string, [number, number]> = { ArrowLeft: [-5, 0], ArrowRight: [5, 0], ArrowUp: [0, -5], ArrowDown: [0, 5] };
    const by = step[e.key];
    if (!by) return;
    e.preventDefault();
    move({ x: clamp(point.x + by[0]), y: clamp(point.y + by[1]) });
  }

  return (
    <div>
      <div className="mb-3 flex justify-center">
        <div role="radiogroup" aria-label="Preview on" className="inline-flex rounded-full bg-ink-50 p-1">
          {(["phone", "computer"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={on === k}
              onClick={() => setOn(k)}
              className={cn(
                "h-9 rounded-full px-4 text-[14px] font-semibold transition-colors cursor-pointer",
                on === k ? "bg-surface text-ink-900 shadow-card" : "text-ink-500 hover:text-ink-900",
              )}
            >
              {k === "phone" ? "Phone" : "Computer"}
            </button>
          ))}
        </div>
      </div>

      <div
        className={cn(
          "mx-auto overflow-hidden bg-surface ring-1 ring-ink-200",
          on === "phone" ? "max-w-[320px] rounded-[28px]" : "max-w-full rounded-2xl",
        )}
      >
        <div
          className={cn("relative w-full overflow-hidden", photo && "cursor-grab touch-pan-y active:cursor-grabbing")}
          style={{ aspectRatio: on === "phone" ? "390 / 220" : "1092 / 320", backgroundColor: color }}
          {...(photo && {
            role: "group",
            tabIndex: 0,
            "aria-label": "Cover photo. Drag it, or use the arrow keys, to choose what shows.",
            onKeyDown,
            onPointerDown: (e: React.PointerEvent) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, from: point };
            },
            onPointerMove,
            onPointerUp: () => (drag.current = null),
            onPointerCancel: () => (drag.current = null),
          })}
        >
          {photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={img}
              {...responsiveSrcSet(photo)}
              sizes="700px"
              alt=""
              draggable={false}
              className="pointer-events-none absolute inset-0 size-full select-none object-cover"
              style={{ objectPosition: `${point.x}% ${point.y}%` }}
            />
          )}
        </div>
        <div className={cn("relative px-4 pb-4", on === "computer" && "px-6")}>
          <div className="-mt-7 size-14 overflow-hidden rounded-2xl bg-surface shadow-md ring-4 ring-surface">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={transformImage(logo, { width: 88, height: 88 })} alt="" className="size-full object-cover" />
            ) : (
              <span className="flex size-full items-center justify-center text-[22px] font-bold text-white" style={{ backgroundColor: color }}>
                {name.trim().charAt(0).toUpperCase() || "?"}
              </span>
            )}
          </div>
          <p className="mt-2.5 truncate text-[20px] font-extrabold leading-6 tracking-tight text-ink-900">{name.trim() || "Your restaurant"}</p>
          {description.trim() && <p className="mt-0.5 line-clamp-2 text-[13px] leading-[18px] text-ink-500">{description}</p>}
          <div
            aria-hidden
            className={cn("mt-3 flex h-10 items-center justify-center rounded-full text-[14px] font-semibold text-white", on === "computer" && "max-w-[220px]")}
            style={{ backgroundColor: color }}
          >
            View order
          </div>
        </div>
      </div>
      {photo && <p className="mt-2 text-center text-[13px] text-ink-500">Drag the photo to choose what shows.</p>}
    </div>
  );
}
