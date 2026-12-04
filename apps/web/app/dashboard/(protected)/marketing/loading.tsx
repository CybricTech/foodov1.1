/** Mirrors the Marketing layout: title, tabs, then offer rows. */
export default function MarketingLoading() {
  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12" aria-busy="true" aria-label="Loading marketing">
      <div className="mx-auto max-w-3xl animate-pulse px-4 md:px-8">
        <div className="flex items-end justify-between pt-5 pb-4 md:pt-8">
          <div>
            <div className="h-8 w-40 rounded-lg bg-ink-100" />
            <div className="mt-2 h-4 w-64 rounded-lg bg-ink-100" />
          </div>
          <div className="h-10 w-28 rounded-full bg-ink-100" />
        </div>
        <div className="flex gap-2">
          {[72, 104].map((w) => (
            <div key={w} className="h-9 rounded-full bg-ink-100" style={{ width: w }} />
          ))}
        </div>
        <div className="mt-5 h-4 w-12 rounded bg-ink-100" />
        <div className="mt-2 overflow-hidden rounded-3xl border border-ink-200/70 bg-surface divide-y divide-ink-100">
          {[1, 2, 3].map((i) => (
            <div key={i} className="flex gap-3 px-4 py-4">
              <div className="size-10 rounded-2xl bg-ink-100" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-40 rounded bg-ink-100" />
                <div className="h-3 w-56 rounded bg-ink-100" />
                <div className="h-3 w-48 rounded bg-ink-100" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
