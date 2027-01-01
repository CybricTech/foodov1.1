import Link from "next/link";
import { Bike, ChefHat, ChevronRight, Package, ReceiptText } from "lucide-react";
import { cn } from "@foodo/ui";

const STAGES = [
  { key: "new", label: "New", Icon: ReceiptText },
  { key: "preparing", label: "Preparing", Icon: ChefHat },
  { key: "ready", label: "Ready", Icon: Package },
  { key: "out", label: "On the way", Icon: Bike },
] as const;

export type Live = Record<(typeof STAGES)[number]["key"], number>;

/** Every live order on one line, moving left to right. A stretch moves while orders are about to cross it. */
export function LiveKitchen({ live }: { live: Live }) {
  const total = live.new + live.preparing + live.ready + live.out;
  return (
    <Link
      href="/dashboard/orders"
      className="group block rounded-3xl border border-ink-200/70 bg-surface p-5 transition-colors hover:bg-ink-25"
    >
      <span className="flex items-center justify-between">
        <h2 className="font-display text-[19px] font-bold text-ink-900">
          {total === 0 ? "Kitchen’s clear" : `${total} ${total === 1 ? "order" : "orders"} in motion`}
        </h2>
        <span className="flex items-center gap-0.5 text-sm font-semibold text-leaf-700 underline-offset-4 group-hover:underline">
          Orders <ChevronRight size={16} />
        </span>
      </span>
      <ol className="mt-5 grid grid-cols-4">
        {STAGES.map(({ key, label, Icon }, i) => {
          const n = live[key];
          return (
            <li key={key} className="relative flex flex-col items-center">
              {i < STAGES.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute left-1/2 top-[26px] h-1 w-full",
                    n > 0
                      ? "animate-flow bg-[length:16px_4px] bg-[linear-gradient(90deg,rgb(var(--c-leaf-500))_60%,transparent_60%)]"
                      : "bg-ink-100",
                  )}
                />
              )}
              <span
                key={n}
                className={cn(
                  "relative flex size-14 items-center justify-center rounded-full font-display text-[24px] font-extrabold tabular-nums",
                  n > 0 && "animate-pop-in",
                  n === 0 ? "bg-ink-100 text-ink-500" : key === "new" ? "bg-accent text-on-accent" : "bg-brand text-on-brand",
                )}
              >
                {n === 0 ? <Icon size={21} strokeWidth={1.9} aria-label="0" /> : n}
              </span>
              <span className={cn("mt-2 text-center text-[13px] leading-tight", n > 0 ? "font-semibold text-ink-900" : "text-ink-500")}>
                {label}
              </span>
            </li>
          );
        })}
      </ol>
    </Link>
  );
}
