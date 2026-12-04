"use client";

import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { cn } from "@foodo/ui";
import type { ThemePreference } from "@/lib/theme";
import { useTheme } from "./theme-provider";

const OPTIONS: { value: ThemePreference; label: string; icon: LucideIcon }[] = [
  { value: "system", label: "Auto", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

/**
 * Three-way appearance switch. `compact` is icon-only (sidebar footer);
 * the default shows labels (settings page).
 */
export function ThemeToggle({
  compact = false,
  onChrome = false,
  className,
}: {
  compact?: boolean;
  /** Sitting on the Leaf sidebar: white-on-Leaf instead of Ink-on-Cream. */
  onChrome?: boolean;
  className?: string;
}) {
  const { preference, setPreference } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label="Appearance"
      className={cn(
        "relative grid grid-cols-3 gap-0.5 rounded-xl p-0.5",
        onChrome ? "bg-black/15 ring-1 ring-inset ring-white/10" : "bg-ink-50 ring-1 ring-inset ring-ink-100",
        className,
      )}
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={value === "system" ? "Match device" : label}
            title={value === "system" ? "Match device" : label}
            onClick={() => setPreference(value)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-[10px] text-xs font-medium transition-all duration-200 ease-out",
              compact ? "h-8" : "h-9 px-3",
              onChrome
                ? active
                  ? "bg-white/15 text-white"
                  : "text-white/60 hover:text-white"
                : active
                  ? "bg-surface text-ink-900 shadow-card ring-1 ring-ink-100"
                  : "text-ink-500 hover:text-ink-900",
            )}
          >
            <Icon size={14} strokeWidth={2} aria-hidden />
            {!compact && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
}
