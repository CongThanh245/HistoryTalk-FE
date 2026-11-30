import * as React from "react";
import { cn } from "@/lib/utils/cn";

/** One block of a long staff form; `data-section` is what the sticky tab bar scrolls to (see useScrollSections). */
export function StaffFormSection({
  id,
  index,
  title,
  hasError,
  className,
  children,
}: {
  id: string;
  index: number;
  title: string;
  hasError?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      data-section={id}
      aria-labelledby={`section-${id}`}
      className={cn("space-y-5 border-t border-[var(--border-default)] pt-6 first:border-t-0 first:pt-0", className)}
    >
      <h2 id={`section-${id}`} className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.1em] text-[var(--content-muted)]">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--text-primary)] text-[11px] text-[var(--text-inverse)] tabular-nums">
          {index}
        </span>
        {title}
        {hasError && <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-danger)]" aria-label="có lỗi cần sửa" />}
      </h2>
      {children}
    </section>
  );
}
