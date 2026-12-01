"use client";

import * as React from "react";
import { cn } from "@/lib/utils/cn";

/**
 * A panel width the user drags from one edge, remembered per key in localStorage.
 * `edge` is the side the handle sits on: "right" for a left sidebar, "left" for a right-hand panel.
 * Double-click the handle to go back to the default width.
 */
export function useResizableWidth({
  storageKey,
  defaultWidth,
  min,
  max,
  edge,
}: {
  storageKey: string;
  defaultWidth: number;
  min: number;
  max: number;
  edge: "left" | "right";
}) {
  const [width, setWidth] = React.useState(defaultWidth);
  const [dragging, setDragging] = React.useState(false);
  const clamp = React.useCallback(
    // Never more than 45% of the window, so the page in the middle stays usable.
    (w: number) => Math.round(Math.min(Math.max(w, min), Math.max(min, Math.min(max, window.innerWidth * 0.45)))),
    [min, max],
  );

  React.useEffect(() => {
    const id = window.setTimeout(() => {
      const saved = Number(localStorage.getItem(storageKey));
      if (saved) setWidth(clamp(saved));
    }, 0);
    return () => window.clearTimeout(id);
  }, [storageKey, clamp]);

  const save = (w: number) => {
    try {
      localStorage.setItem(storageKey, String(w));
    } catch {}
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    let last = startWidth;
    setDragging(true);
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      last = clamp(edge === "right" ? startWidth + dx : startWidth - dx);
      setWidth(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
      setDragging(false);
      save(last);
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 40 : 10;
    const grow = edge === "right" ? "ArrowRight" : "ArrowLeft";
    const shrink = edge === "right" ? "ArrowLeft" : "ArrowRight";
    if (e.key !== grow && e.key !== shrink) return;
    e.preventDefault();
    const next = clamp(width + (e.key === grow ? step : -step));
    setWidth(next);
    save(next);
  };

  const reset = () => {
    setWidth(clamp(defaultWidth));
    save(defaultWidth);
  };

  const handle = (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Kéo để đổi độ rộng (nhấp đúp để về mặc định)"
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title="Kéo để đổi độ rộng · nhấp đúp để về mặc định"
      onPointerDown={onPointerDown}
      onDoubleClick={reset}
      onKeyDown={onKeyDown}
      className={cn(
        "group absolute inset-y-0 z-50 w-2 cursor-col-resize outline-none",
        edge === "right" ? "-right-1" : "-left-1",
      )}
    >
      <span
        className={cn(
          "absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-colors",
          dragging ? "bg-[var(--accent-gold)]" : "group-hover:bg-[var(--accent-gold)] group-focus-visible:bg-[var(--accent-gold)]",
        )}
      />
    </div>
  );

  return { width, dragging, handle };
}
