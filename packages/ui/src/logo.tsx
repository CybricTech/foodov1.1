import * as React from "react";
import { brand, logoGeometry } from "@foodo/tokens";
import { cn } from "./cn";

type Tone =
  /** Leaf wordmark in light mode, Cream in dark. Saffron ping. The default. */
  | "auto"
  /** White wordmark, Saffron ping: on Leaf or photos. */
  | "reversed"
  /** One colour (the current text colour), ping included. */
  | "mono";

interface LogoProps extends Omit<React.SVGProps<SVGSVGElement>, "children"> {
  tone?: Tone;
  title?: string;
}

/**
 * The Foodo wordmark from the master SVG. Size it with a height class
 * (`h-7`); width follows. Brand book: 80px minimum width on screen, below
 * that use <LogoSymbol>.
 */
export function Logo({ tone = "auto", title = "Foodo", className, ...rest }: LogoProps) {
  const g = logoGeometry.wordmark;
  return (
    <svg
      viewBox={g.viewBox}
      role="img"
      aria-label={title}
      className={cn(
        "h-7 w-auto shrink-0",
        tone === "auto" && "text-leaf-700 dark:text-ink-900",
        tone === "reversed" && "text-white",
        className,
      )}
      {...rest}
    >
      <path fill="currentColor" d={g.d} />
      <circle
        cx={g.ping.cx}
        cy={g.ping.cy}
        r={g.ping.r}
        fill={tone === "mono" ? "currentColor" : brand.saffron}
      />
    </svg>
  );
}

interface LogoSymbolProps extends Omit<React.SVGProps<SVGSVGElement>, "children"> {
  /** Leaf tile (app, avatar, favicon) or Saffron tile (social, campaigns). */
  variant?: "leaf" | "saffron";
  title?: string;
}

/** The "f" with its ping on a rounded tile. 24px minimum. */
export function LogoSymbol({ variant = "leaf", title = "Foodo", className, ...rest }: LogoSymbolProps) {
  const g = logoGeometry.symbol;
  const tile = variant === "leaf" ? brand.leaf700 : brand.saffron;
  const mark = variant === "leaf" ? "#FFFFFF" : brand.leaf700;
  const ping = variant === "leaf" ? brand.saffron : brand.leaf700;
  return (
    <svg
      viewBox={g.viewBox}
      role="img"
      aria-label={title}
      className={cn("size-8 shrink-0", className)}
      {...rest}
    >
      <rect width="1024" height="1024" rx={g.radius} fill={tile} />
      <path fill={mark} transform={g.f.transform} d={g.f.d} />
      <circle cx={g.halo.cx} cy={g.halo.cy} r={g.halo.r} fill={ping} opacity={g.halo.opacity} />
      <circle cx={g.ping.cx} cy={g.ping.cy} r={g.ping.r} fill={ping} />
    </svg>
  );
}
