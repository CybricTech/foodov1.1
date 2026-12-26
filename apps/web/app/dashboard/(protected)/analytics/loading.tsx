/** Mirrors the Analytics layout: title, period, the sales card, then two columns. */
export default function AnalyticsLoading() {
  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12" aria-busy="true" aria-label="Loading analytics">
      <div className="mx-auto max-w-5xl animate-pulse px-4 md:px-8">
        <div className="pt-5 pb-4 md:pt-8">
          <div className="h-8 w-40 rounded-lg bg-ink-100" />
        </div>
        <div className="flex gap-2">
          {[78, 84, 85, 80].map((w) => (
            <div key={w} className="h-9 rounded-full bg-ink-100" style={{ width: w }} />
          ))}
        </div>
        <div className="mt-4 rounded-3xl border border-ink-200/70 bg-surface p-5">
          <div className="h-4 w-32 rounded bg-ink-100" />
          <div className="mt-3 h-10 w-52 rounded-lg bg-ink-100" />
          <div className="mt-8 h-40 rounded-xl bg-ink-50" />
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="h-56 rounded-3xl border border-ink-200/70 bg-surface" />
          <div className="h-56 rounded-3xl border border-ink-200/70 bg-surface" />
        </div>
      </div>
    </div>
  );
}
