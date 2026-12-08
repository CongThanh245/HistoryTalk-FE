/**
 * The test page's shape while its questions load (header, two question cards, the side panel with the timer and
 * question grid), so the page does not jump from a one-line "Đang chuẩn bị câu hỏi…" to the full layout.
 */
export function QuizSessionSkeleton() {
  const bar = "rounded-full bg-[var(--bg-deep)]";
  const card = "rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]";
  return (
    <div
      className="grid animate-pulse gap-6 motion-reduce:animate-none lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start"
      aria-busy="true"
      aria-label="Đang chuẩn bị câu hỏi"
    >
      <div className="min-w-0 space-y-5">
        <div className={`${card} space-y-3 px-6 py-5`}>
          <span className={`${bar} block h-3 w-40`} />
          <span className={`${bar} block h-6 w-2/3`} />
          <span className={`${bar} block h-3 w-1/2`} />
        </div>
        {[0, 1].map((q) => (
          <div key={q} className={`${card} space-y-4 p-6`}>
            <div className="flex items-center gap-3">
              <span className="h-8 w-8 rounded-full bg-[var(--bg-deep)]" />
              <span className={`${bar} h-4 w-3/5`} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((o) => (
                <span key={o} className="h-12 rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)]" />
              ))}
            </div>
          </div>
        ))}
      </div>
      <aside className={`${card} hidden space-y-4 p-5 lg:block`}>
        <div className="flex items-center justify-between">
          <span className={`${bar} h-3 w-24`} />
          <span className={`${bar} h-6 w-16`} />
        </div>
        <div className="flex items-center gap-3">
          <span className="h-16 w-16 rounded-full bg-[var(--bg-deep)]" />
          <span className={`${bar} h-3 w-28`} />
        </div>
        <div className="grid grid-cols-5 gap-2">
          {Array.from({ length: 10 }, (_, i) => (
            <span key={i} className="h-9 rounded-md bg-[var(--bg-deep)]" />
          ))}
        </div>
        <span className="block h-11 rounded-md bg-[var(--bg-deep)]" />
      </aside>
    </div>
  );
}
