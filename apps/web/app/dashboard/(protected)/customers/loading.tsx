/** Mirrors the Customers layout: title, group chips, search, then rows. */
export default function CustomersLoading() {
  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12" aria-busy="true" aria-label="Loading customers">
      <div className="mx-auto max-w-3xl animate-pulse px-4 md:px-8">
        <div className="pt-5 pb-4 md:pt-8">
          <div className="h-8 w-40 rounded-lg bg-ink-100" />
          <div className="mt-2 h-4 w-56 rounded-lg bg-ink-100" />
        </div>
        <div className="flex gap-2">
          {[64, 92, 64, 150].map((w) => (
            <div key={w} className="h-9 rounded-full bg-ink-100" style={{ width: w }} />
          ))}
        </div>
        <div className="mt-3 h-11 rounded-full bg-ink-100" />
        <div className="mt-4 overflow-hidden rounded-3xl border border-ink-200/70 bg-surface divide-y divide-ink-100">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3.5">
              <div className="size-10 rounded-full bg-ink-100" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-36 rounded bg-ink-100" />
                <div className="h-3 w-48 rounded bg-ink-100" />
              </div>
              <div className="h-4 w-16 rounded bg-ink-100" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
