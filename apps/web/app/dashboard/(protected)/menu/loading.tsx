/** Mirrors MenuBoard's layout so nothing jumps when the menu arrives. */
export default function MenuLoading() {
  return (
    <div className="min-h-screen bg-canvas pb-28 md:pb-12" aria-busy="true" aria-label="Loading menu">
      <div className="max-w-6xl animate-pulse px-4 md:px-8">
        <div className="flex items-end justify-between pt-7 pb-5">
          <div>
            <div className="h-9 w-28 rounded-lg bg-ink-100" />
            <div className="mt-2 h-4 w-36 rounded bg-ink-100" />
          </div>
          <div className="flex gap-2">
            <div className="hidden h-11 w-64 rounded-xl bg-ink-100 md:block" />
            <div className="size-11 rounded-xl bg-ink-100" />
            <div className="h-11 w-28 rounded-xl bg-ink-100" />
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl border border-ink-200/70 bg-surface md:flex">
          <div className="hidden w-60 flex-shrink-0 space-y-2 border-r border-ink-100 p-2 md:block">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-11 rounded-xl bg-ink-50" />
            ))}
          </div>
          <div className="flex-1">
            <div className="border-b border-ink-100 px-5 py-4">
              <div className="h-6 w-40 rounded bg-ink-100" />
              <div className="mt-2 h-4 w-24 rounded bg-ink-100" />
            </div>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 border-b border-ink-100 px-5 py-3 last:border-0">
                <div className="size-14 rounded-xl bg-ink-100" />
                <div className="h-4 flex-1 rounded bg-ink-100" />
                <div className="h-[30px] w-[50px] rounded-full bg-ink-100" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
