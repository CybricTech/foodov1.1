"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@foodo/ui";

export type TocItem = { id: string; label: string };

/** The section being read: the last one whose heading has passed the top. */
function useCurrent(items: TocItem[]): number {
  const [current, setCurrent] = useState(-1);
  useEffect(() => {
    let frame = 0;
    const read = () => {
      frame = 0;
      let at = -1;
      items.forEach((item, i) => {
        const top = document.getElementById(item.id)?.getBoundingClientRect().top;
        if (top !== undefined && top < 120) at = i;
      });
      // The last sections can be too short to ever reach the top.
      const root = document.documentElement;
      if (window.scrollY > 0 && window.innerHeight + window.scrollY >= root.scrollHeight - 2) at = items.length - 1;
      setCurrent(at);
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [items]);
  return current;
}

function Links({ items, current, onPick }: { items: TocItem[]; current: number; onPick?: () => void }) {
  return (
    <ol>
      {items.map((item, i) => (
        <li key={item.id}>
          <a
            href={`#${item.id}`}
            onClick={onPick}
            aria-current={i === current ? "location" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-[15px] leading-5 lg:min-h-9 lg:py-1.5 lg:text-[14px]",
              i === current ? "bg-leaf-50 font-semibold text-leaf-700" : "text-ink-600 hover:bg-ink-50 hover:text-ink-900",
            )}
          >
            <span className="w-5 shrink-0 text-right tabular-nums text-ink-400">{i + 1}</span>
            {item.label}
          </a>
        </li>
      ))}
    </ol>
  );
}

/** Phones and tablets: a bar that stays at the top and opens the full list. */
export function ContentsBar({ items }: { items: TocItem[] }) {
  const current = useCurrent(items);
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (!bar.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <nav ref={bar} aria-label="Contents" className="sticky top-0 z-30 border-b border-ink-200/70 bg-surface lg:hidden">
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="mx-auto flex h-[52px] w-full max-w-3xl items-center justify-between gap-3 px-4 text-left text-[15px] sm:px-6 cursor-pointer"
      >
        <span className="min-w-0 truncate font-semibold text-ink-900">
          {current < 0 ? "Contents" : `${current + 1}. ${items[current].label}`}
        </span>
        <ChevronDown size={20} aria-hidden className={cn("shrink-0 text-ink-500 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full max-h-[min(70vh,560px)] overflow-y-auto overscroll-contain border-b border-ink-200/70 bg-elevated p-2 shadow-overlay">
          <Links items={items} current={current} onPick={() => setOpen(false)} />
        </div>
      )}
    </nav>
  );
}

/** Computers: the list stays beside the text. */
export function ContentsList({ items }: { items: TocItem[] }) {
  const current = useCurrent(items);
  return (
    <nav aria-label="Contents" className="hidden lg:block">
      <div className="sticky top-0 max-h-screen overflow-y-auto py-12">
        <Links items={items} current={current} />
      </div>
    </nav>
  );
}
