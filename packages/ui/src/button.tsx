import * as React from "react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "destructive" | "promo";
export type ButtonSize = "sm" | "md" | "lg";

const VARIANTS: Record<ButtonVariant, string> = {
  /** Leaf. The one main action on a screen. */
  primary: "bg-brand text-on-brand hover:bg-brand-hover active:bg-brand-active",
  /** Leaf outline (brand book: "View details", "Decline"). */
  secondary:
    "bg-surface text-leaf-700 ring-1 ring-inset ring-leaf-700/80 hover:bg-leaf-50 active:bg-leaf-100",
  /** Leaf text only (brand book: "Skip"). */
  ghost: "text-leaf-700 hover:bg-leaf-50 active:bg-leaf-100",
  /** Pepper. Cancelling, deleting, refunding. */
  destructive: "bg-danger text-on-danger hover:bg-danger-hover",
  /** Saffron with Ink text. Marketing calls to action only. */
  promo: "bg-accent text-on-accent hover:bg-accent-hover",
};

const SIZES: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-sm gap-1.5 rounded-[10px]",
  /** 44px: the brand book's minimum touch target. */
  md: "h-11 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-5 text-base gap-2 rounded-xl",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and blocks clicks; keeps the label so width doesn't jump. */
  loading?: boolean;
}

export function buttonClasses({
  variant = "primary",
  size = "md",
  className,
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return cn(
    "relative inline-flex select-none items-center justify-center whitespace-nowrap font-semibold",
    "transition-[background-color,box-shadow,color,transform] duration-150 ease-out active:scale-[0.98]",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface",
    // Disabled reads as Line, not as a faded version of itself (brand book).
    "disabled:pointer-events-none disabled:bg-ink-100 disabled:text-ink-400 disabled:ring-transparent disabled:shadow-none",
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading = false, disabled, className, children, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, className: cn(loading && "pointer-events-none", className) })}
      {...rest}
    >
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center" aria-hidden>
          <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
        </span>
      )}
      <span className={cn("inline-flex items-center gap-[inherit]", loading && "invisible")}>{children}</span>
    </button>
  );
});
