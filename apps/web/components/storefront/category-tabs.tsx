"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@foodo/ui";

export interface CategoryTab {
  id: string;
  name: string;
  /** Everything in it is sold out today — shown muted, still tappable. */
  soldOut?: boolean;
}

/** Height of this bar, so a jump lands the section title just below it. */
const BAR_OFFSET = 64;

/**
 * The sticky category bar. Follows the scroll (the section under the bar is
 * the active one) and jumps to a section on tap.
 */
export function CategoryTabs({ tabs }: { tabs: CategoryTab[] }) {
  const [activeId, setActiveId] = useState<string>(tabs[0]?.id ?? "");
  const barRef = useRef<HTMLDivElement>(null);
  // While a tap-triggered smooth scroll runs, ignore the observer so the
  // highlight doesn't flicker through every section on the way.
  const jumping = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const sections = tabs
      .map((t) => document.getElementById(`cat-${t.id}`))
      .filter((el): el is HTMLElement => !!el);
    const observer = new IntersectionObserver(
      (entries) => {
        if (jumping.current) return;
        const visible = entries.filter((e) => e.isIntersecting);
        if (visible.length === 0) return;
        const top = visible.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        setActiveId(top.target.id.replace(/^cat-/, ""));
      },
      { rootMargin: `-${BAR_OFFSET + 1}px 0px -60% 0px` }
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [tabs]);

  // Keep the active chip in view as the page scrolls.
  useEffect(() => {
    const chip = barRef.current?.querySelector<HTMLElement>(`[data-id="${activeId}"]`);
    const bar = barRef.current;
    if (!chip || !bar) return;
    const left = chip.offsetLeft - bar.clientWidth / 2 + chip.clientWidth / 2;
    bar.scrollTo({ left, behavior: "smooth" });
  }, [activeId]);

  function jumpTo(id: string) {
    const section = document.getElementById(`cat-${id}`);
    if (!section) return;
    setActiveId(id);
    if (jumping.current) clearTimeout(jumping.current);
    jumping.current = setTimeout(() => (jumping.current = null), 700);
    const top = section.getBoundingClientRect().top + window.scrollY - BAR_OFFSET;
    window.scrollTo({ top, behavior: "smooth" });
  }

  if (tabs.length < 2) return null;

  return (
    <nav
      aria-label="Menu categories"
      className="sticky top-0 z-20 border-b border-ink-100 bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85"
    >
      <div ref={barRef} className="scrollbar-hide flex gap-2 overflow-x-auto px-4 py-2.5 md:px-0">
        {tabs.map((tab) => {
          const active = activeId === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-id={tab.id}
              onClick={() => jumpTo(tab.id)}
              aria-current={active ? "true" : undefined}
              className={cn(
                "inline-flex min-h-[40px] flex-shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full px-4 text-[14px] font-semibold transition-colors",
                active
                  ? "bg-ink-900 text-white"
                  : tab.soldOut
                    ? "bg-ink-50 text-ink-400"
                    : "bg-ink-100 text-ink-700 hover:bg-ink-200"
              )}
            >
              {tab.name}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
