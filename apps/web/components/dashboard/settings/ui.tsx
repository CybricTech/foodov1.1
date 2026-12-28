"use client";

import { createContext, useContext, useEffect, useId, useRef } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@foodo/ui";
import type { Field as FieldName, SettingsForm } from "@/lib/settings-form";

/** The form every section reads from and writes to. One save bar covers them all. */
export type FormContext = {
  form: SettingsForm;
  set: <F extends FieldName>(field: F, value: SettingsForm[F]) => void;
  /** The problem to show under a field, once it's worth showing. */
  error: (field: FieldName) => string | null;
};
const Ctx = createContext<FormContext | null>(null);
export const FormProvider = Ctx.Provider;
export function useForm(): FormContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useForm outside Settings");
  return ctx;
}

export const inputCls =
  "h-11 w-full rounded-xl bg-surface px-3 text-[15px] text-ink-900 ring-1 ring-inset ring-ink-200 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-leaf-500 disabled:opacity-60";
export const primaryBtn =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-brand px-5 text-[15px] font-semibold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60 cursor-pointer disabled:cursor-default";
export const quietBtn =
  "inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold text-ink-900 ring-1 ring-inset ring-ink-200 transition-colors hover:bg-ink-50 disabled:opacity-60 cursor-pointer disabled:cursor-default";

export function Card({
  title,
  note,
  id,
  aside,
  children,
}: {
  title: string;
  note?: React.ReactNode;
  id?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-6 rounded-3xl border border-ink-200/70 bg-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[17px] font-semibold text-ink-900">{title}</h2>
        {aside}
      </div>
      {note && <p className="mt-1 text-[14px] leading-5 text-ink-500">{note}</p>}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

export function ErrorNote({ children, id }: { children: React.ReactNode; id?: string }) {
  return (
    <p id={id} role="alert" className="text-[13px] leading-5 text-pepper-600">
      {children}
    </p>
  );
}

export function TextField({
  label,
  hint,
  error,
  value,
  onChange,
  before,
  after,
  multiline = false,
  className,
  ...rest
}: {
  label: string;
  hint?: React.ReactNode;
  error?: string | null;
  value: string;
  onChange: (value: string) => void;
  before?: string;
  after?: string;
  multiline?: boolean;
  className?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "className">) {
  const id = useId();
  const describedBy = error ? `${id}-e` : hint ? `${id}-h` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[14px] font-medium text-ink-700">
        {label}
      </label>
      <div className="relative">
        {before && (
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-[15px] text-ink-500">
            {before}
          </span>
        )}
        {multiline ? (
          <textarea
            id={id}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            rows={3}
            maxLength={rest.maxLength}
            placeholder={rest.placeholder}
            aria-invalid={!!error}
            aria-describedby={describedBy}
            className={cn(inputCls, "!h-auto resize-none py-2.5 leading-6", error && "!ring-pepper-500")}
          />
        ) : (
          <input
            id={id}
            {...rest}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={describedBy}
            className={cn(inputCls, before && "pl-8", after && "pr-16", error && "!ring-pepper-500")}
          />
        )}
        {after && (
          <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-[14px] text-ink-500">
            {after}
          </span>
        )}
      </div>
      {error ? (
        <p id={`${id}-e`} className="mt-1.5 text-[13px] leading-5 text-pepper-600">{error}</p>
      ) : (
        hint && <p id={`${id}-h`} className="mt-1.5 text-[13px] leading-5 text-ink-500">{hint}</p>
      )}
    </div>
  );
}

export function PasswordField({ label, value, onChange, show, onShow }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onShow: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-[14px] font-medium text-ink-700">{label}</label>
      <div className="relative">
        <input
          id={id}
          type={show ? "text" : "password"}
          autoComplete="new-password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={cn(inputCls, "pr-12")}
        />
        <button
          type="button"
          onClick={() => onShow(!show)}
          aria-label={show ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-xl text-ink-500 hover:text-ink-900 cursor-pointer"
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      <p className="mt-1.5 text-[13px] text-ink-500">At least 8 characters.</p>
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      // The track is 28px tall; the padding makes it a full-size target.
      className="-my-2 flex-shrink-0 rounded-full py-2 cursor-pointer"
    >
      <span className={cn("relative block h-7 w-12 rounded-full transition-colors", on ? "bg-brand" : "bg-ink-200")}>
        <span
          className={cn(
            "absolute left-1 top-1 size-5 rounded-full bg-white shadow transition-transform duration-200",
            on && "translate-x-5",
          )}
        />
      </span>
    </button>
  );
}

export function SwitchRow({ title, note, on, onChange }: { title: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[15px] font-medium text-ink-900">{title}</p>
        {note && <p className="mt-0.5 text-[13px] leading-5 text-ink-500">{note}</p>}
      </div>
      <Switch on={on} onChange={onChange} label={title} />
    </div>
  );
}

export function RadioCard({ name, checked, onSelect, title, note, disabled, children }: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  title: string;
  note?: React.ReactNode;
  disabled?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl ring-1 ring-inset transition-colors",
        checked ? "bg-leaf-50 ring-leaf-500" : "ring-ink-200",
        disabled ? "opacity-60" : !checked && "hover:bg-ink-25",
      )}
    >
      <label className={cn("flex items-start gap-3 p-4", !disabled && "cursor-pointer")}>
        <input
          type="radio"
          name={name}
          checked={checked}
          disabled={disabled}
          onChange={onSelect}
          className="mt-0.5 size-5 flex-shrink-0 accent-leaf-600"
        />
        <span className="min-w-0">
          <span className="block text-[15px] font-medium text-ink-900">{title}</span>
          {note && <span className="mt-0.5 block text-[13px] leading-5 text-ink-500">{note}</span>}
        </span>
      </label>
      {children && <div className="px-4 pb-4 pl-12">{children}</div>}
    </div>
  );
}

/** A small question in the middle of the screen. Escape and the backdrop cancel. */
export function Ask({ title, children, onClose, actions }: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  actions: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab" || !ref.current) return;
      const stops = ref.current.querySelectorAll<HTMLElement>("button, a[href], input");
      const [first, last] = [stops[0], stops[stops.length - 1]];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-scrim/40 p-4 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-elevated p-5 shadow-overlay outline-none"
      >
        <h2 className="font-display text-[20px] font-bold leading-6 text-ink-900">{title}</h2>
        <div className="mt-2 text-[15px] leading-6 text-ink-600">{children}</div>
        <div className="mt-5 flex flex-col gap-2">{actions}</div>
      </div>
    </div>
  );
}
