import * as React from "react";

/**
 * Header of every list panel (Content Admin lists set the standard): title and "(count)" on the left, the list's
 * actions on the right, then search and filters on their own row so nothing gets squeezed or wraps letter by letter.
 */
export function ListHeader({
  title,
  total,
  status,
  note,
  actions,
  children,
}: {
  title: React.ReactNode;
  /** Number of items, shown as "(12)" right after the title. Leave it out while unknown. */
  total?: number | string | null;
  /** Small "updating" mark next to the title. */
  status?: React.ReactNode;
  /** What the list is narrowed to, under the title. Only when there is something to say. */
  note?: React.ReactNode;
  actions?: React.ReactNode;
  /** Search box and filters. */
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <h2 className="text-base font-semibold text-content-heading" aria-live="polite">
              {title}
              {total != null && <span className="font-normal tabular-nums text-content-muted"> ({total})</span>}
            </h2>
            {status}
          </div>
          {note && <p className="text-sm text-content-muted">{note}</p>}
        </div>
        {actions && <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">{actions}</div>}
      </div>
      {children && <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">{children}</div>}
    </div>
  );
}

/** Class for the search box inside a ListHeader row: it takes the room the filters leave. */
export const LIST_SEARCH_CLASS = "sm:w-auto sm:min-w-[260px] sm:flex-1";
