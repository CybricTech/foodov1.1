export default function SettingsLoading() {
  return (
    <div className="mx-auto max-w-5xl animate-pulse px-4 md:px-8" aria-label="Loading settings">
      <div className="flex items-center justify-between pb-4 pt-5 md:pt-8">
        <div className="h-9 w-36 rounded-xl bg-ink-100" />
        <div className="h-9 w-24 rounded-full bg-ink-100" />
      </div>
      <div className="gap-6 lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
        <div className="space-y-5 rounded-3xl border border-ink-200/70 bg-surface p-5">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="flex items-center gap-3.5">
              <div className="size-6 rounded-lg bg-ink-100" />
              <div className="space-y-1.5">
                <div className="h-4 w-20 rounded bg-ink-100" />
                <div className="h-3 w-32 rounded bg-ink-100" />
              </div>
            </div>
          ))}
        </div>
        <div className="hidden h-[520px] rounded-3xl border border-ink-200/70 bg-surface lg:block" />
      </div>
    </div>
  );
}
