"use client";

import { RotateCcw } from "lucide-react";

export default function AnalyticsError({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center bg-canvas px-6">
      <div className="max-w-sm text-center">
        <h1 className="font-display text-[22px] font-bold text-ink-900">We couldn’t load your numbers</h1>
        <p className="mt-1 text-[15px] text-ink-500">
          We’d rather show you nothing than a wrong total. Check your connection and try again.
        </p>
        <button
          onClick={reset}
          className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-[15px] font-semibold text-on-brand hover:bg-brand-hover"
        >
          <RotateCcw size={16} /> Try again
        </button>
      </div>
    </div>
  );
}
