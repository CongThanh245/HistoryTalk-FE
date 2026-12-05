import * as React from "react";

/**
 * Header of every list panel (Content Admin lists set the standard): title and count on the left, the list's
 * actions on the right, then search and filters on their own row so nothing gets squeezed or wraps letter by letter.
 */
export function ListHeader({
  title,
  count,
  actions,
  children,
}: {
  title: React.ReactNode;
  /** "12 học sinh", or any short status line under the title. */
  count?: React.ReactNode;
  actions?: React.ReactNode;
  /** Search box and filters. */
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="text-base font-semibold text-content-heading">{title}</h2>
          {count != null && (
            <p className="text-sm text-content-muted" aria-live="polite">
              {count}
            </p>
          )}
        </div>
        {actions && <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">{actions}</div>}
      </div>
      {children && <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">{children}</div>}
    </div>
  );
}

/** Class for the search box inside a ListHeader row: it takes the room the filters leave. */
export const LIST_SEARCH_CLASS = "sm:w-auto sm:min-w-[260px] sm:flex-1";
