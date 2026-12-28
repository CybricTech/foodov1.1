"use client";

import { useId, useState, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@foodo/ui";
import { cleanCode } from "@foodo/utils";

// 16px text: anything smaller makes iPhones zoom the page when a field is tapped.
const fieldCls =
  "h-12 w-full rounded-xl bg-surface px-3.5 text-[16px] text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-leaf-500";
export const authBtn =
  "flex h-12 w-full items-center justify-center rounded-full bg-brand px-5 text-[16px] font-semibold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60 cursor-pointer disabled:cursor-default";
export const authQuietBtn =
  "flex h-12 w-full items-center justify-center rounded-full px-5 text-[16px] font-semibold text-ink-900 ring-1 ring-inset ring-ink-200 transition-colors hover:bg-ink-50 disabled:opacity-60 cursor-pointer disabled:cursor-default";

type FieldProps = { value: string; onChange: (value: string) => void; invalid?: boolean; autoFocus?: boolean };

export function EmailField({ value, onChange, invalid, autoFocus }: FieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[14px] font-medium text-ink-700">Email</label>
      <input
        id={id}
        name="email"
        type="email"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        required
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid || undefined}
        className={fieldCls}
        placeholder="you@restaurant.com"
      />
    </div>
  );
}

export function PasswordInput({ label, hint, aside, value, onChange, invalid, autoFocus, isNew = false }: FieldProps & {
  label: string;
  hint?: string;
  aside?: ReactNode;
  isNew?: boolean;
}) {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[14px] font-medium text-ink-700">{label}</label>
        {aside}
      </div>
      <div className="relative">
        <input
          id={id}
          name="password"
          type={show ? "text" : "password"}
          autoComplete={isNew ? "new-password" : "current-password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={invalid || undefined}
          aria-describedby={hint ? `${id}-h` : undefined}
          className={cn(fieldCls, "!pr-12")}
        />
        <button
          type="button"
          onClick={() => setShow(!show)}
          aria-label={show ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-xl text-ink-500 hover:text-ink-900 cursor-pointer"
        >
          {show ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      </div>
      {hint && <p id={`${id}-h`} className="mt-1.5 text-[13px] leading-5 text-ink-500">{hint}</p>}
    </div>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-pepper-100 px-3.5 py-2.5 text-[14px] leading-5 text-pepper-700">
      {children}
    </p>
  );
}

/** The six digits from an authenticator app. */
export function CodeField({ value, onChange, invalid, autoFocus }: FieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[14px] font-medium text-ink-700">6-digit code</label>
      <input
        id={id}
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(cleanCode(e.target.value))}
        aria-invalid={invalid || undefined}
        className={cn(fieldCls, "tabular text-center !text-[22px] font-semibold tracking-[0.3em]")}
      />
    </div>
  );
}
