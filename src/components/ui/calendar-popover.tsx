"use client";

import * as React from "react";
import { Popover } from "radix-ui";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils/cn";

/**
 * The app's own date picker (Vietnamese, Monday first, in the app's colours) instead of the browser's, which
 * follows the browser language ("December 2026", "Su Mo Tu…"). Values are ISO "yyyy-MM-dd".
 */

const pad = (n: number) => String(n).padStart(2, "0");
const toIso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const MONTHS = Array.from({ length: 12 }, (_, i) => `Tháng ${i + 1}`);

function todayIso() {
  const t = new Date();
  return toIso(t.getFullYear(), t.getMonth(), t.getDate());
}

function parseIso(iso: string | undefined): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) } : null;
}

export interface CalendarPopoverProps {
  value: string;
  onSelect: (iso: string) => void;
  min?: string;
  max?: string;
  disabled?: boolean;
  /** The trigger (an icon button beside the field). */
  children: React.ReactNode;
}

export function CalendarPopover({ value, onSelect, min, max, disabled, children }: CalendarPopoverProps) {
  const [open, setOpen] = React.useState(false);
  const selected = parseIso(value);
  const start = selected ?? parseIso(todayIso())!;
  const [view, setView] = React.useState({ y: start.y, m: start.m });

  // Each opening shows the chosen month (or this month).
  const onOpenChange = (next: boolean) => {
    if (next) {
      const s = parseIso(value) ?? parseIso(todayIso())!;
      setView({ y: s.y, m: s.m });
    }
    setOpen(next);
  };

  const minY = parseIso(min)?.y ?? 1900;
  const maxY = parseIso(max)?.y ?? new Date().getFullYear() + 10;
  const years = Array.from({ length: Math.max(1, maxY - minY + 1) }, (_, i) => maxY - i);
  const outOfRange = (iso: string) => (!!min && iso < min) || (!!max && iso > max);

  const first = new Date(view.y, view.m, 1);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);

  const shift = (delta: number) => {
    const d = new Date(view.y, view.m + delta, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };
  const pick = (iso: string) => {
    onSelect(iso);
    setOpen(false);
  };
  const today = todayIso();
  const selectCls =
    "h-8 cursor-pointer rounded-sm border border-[var(--border-default)] bg-[var(--bg-elevated)] px-1.5 text-[13px] font-semibold text-[var(--text-primary)] outline-none focus:border-[var(--text-primary)]";

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild disabled={disabled}>
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-[200] w-[288px] rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3 text-[var(--text-primary)] shadow-[var(--shadow-strong)]"
        >
          <div className="mb-2 flex items-center gap-1">
            <button type="button" aria-label="Tháng trước" onClick={() => shift(-1)} className="grid size-8 cursor-pointer place-items-center rounded-sm hover:bg-[var(--bg-deep)]">
              <ChevronLeft className="size-4" />
            </button>
            <select aria-label="Tháng" value={view.m} onChange={(e) => setView((v) => ({ ...v, m: Number(e.target.value) }))} className={cn(selectCls, "flex-1")}>
              {MONTHS.map((label, i) => (
                <option key={label} value={i}>{label}</option>
              ))}
            </select>
            <select aria-label="Năm" value={view.y} onChange={(e) => setView((v) => ({ ...v, y: Number(e.target.value) }))} className={selectCls}>
              {!years.includes(view.y) && <option value={view.y}>{view.y}</option>}
              {years.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <button type="button" aria-label="Tháng sau" onClick={() => shift(1)} className="grid size-8 cursor-pointer place-items-center rounded-sm hover:bg-[var(--bg-deep)]">
              <ChevronRight className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {WEEKDAYS.map((w) => (
              <span key={w} className={cn("py-1 text-[11px] font-semibold text-[var(--text-muted)]", w === "CN" && "text-[var(--accent-danger)]")}>{w}</span>
            ))}
            {cells.map((d, i) => {
              if (!d) return <span key={`e${i}`} />;
              const iso = toIso(view.y, view.m, d);
              const isSel = value?.slice(0, 10) === iso;
              const off = outOfRange(iso);
              return (
                <button
                  key={iso}
                  type="button"
                  disabled={off}
                  onClick={() => pick(iso)}
                  aria-label={`${d}/${view.m + 1}/${view.y}`}
                  aria-pressed={isSel}
                  className={cn(
                    "h-9 cursor-pointer rounded-sm text-[13px] tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-30",
                    isSel
                      ? "bg-[var(--text-primary)] font-bold text-[var(--text-inverse)]"
                      : iso === today
                        ? "font-bold text-[var(--accent-gold)] ring-1 ring-inset ring-[var(--accent-gold)] hover:bg-[var(--bg-deep)]"
                        : "hover:bg-[var(--bg-deep)]",
                  )}
                >
                  {d}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between border-t border-[var(--border-default)] pt-2 text-[12.5px] font-semibold">
            <button type="button" onClick={() => pick("")} className="cursor-pointer rounded-sm px-2 py-1 text-[var(--text-muted)] hover:bg-[var(--bg-deep)] hover:text-[var(--text-primary)]">
              Xoá
            </button>
            <button
              type="button"
              disabled={outOfRange(today)}
              onClick={() => pick(today)}
              className="cursor-pointer rounded-sm px-2 py-1 text-[var(--accent-gold)] hover:bg-[var(--bg-deep)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Hôm nay
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => pad(i));

/** Part of the day for a 24h hour, so "11" and "23" are never mixed up (Vietnamese way instead of AM/PM). */
export function partOfDay(hour: number): string {
  if (hour < 5) return "đêm";
  if (hour < 11) return "sáng";
  if (hour < 13) return "trưa";
  if (hour < 18) return "chiều";
  return "tối";
}
// Every minute (00–59): a deadline like 21:56 is picked, not only typed.
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

/** Hour and minute columns for a 24h "HH:mm" time; any minute can still be typed in the field. */
export function TimePopover({
  value,
  onSelect,
  disabled,
  children,
}: {
  value: string;
  onSelect: (time: string) => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const [h, m] = /^\d{2}:\d{2}$/.test(value) ? value.split(":") : ["", ""];
  const listCls = "flex max-h-56 flex-col gap-0.5 overflow-y-auto pr-1";
  const item = (active: boolean) =>
    cn(
      "h-8 shrink-0 cursor-pointer rounded-sm px-3 text-[13px] tabular-nums",
      active ? "bg-[var(--text-primary)] font-bold text-[var(--text-inverse)]" : "hover:bg-[var(--bg-deep)]",
    );
  // The chosen hour/minute scrolls into view on opening.
  const scrollIn = (el: HTMLButtonElement | null) => el?.scrollIntoView({ block: "center" });
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild disabled={disabled}>
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-[200] rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2 text-[var(--text-primary)] shadow-[var(--shadow-strong)]"
        >
          <div className="mb-1 grid grid-cols-2 gap-2 px-1 text-[11px] font-semibold text-[var(--text-muted)]">
            <span>Giờ</span>
            <span>Phút</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className={listCls}>
              {HOURS.map((x) => (
                <button key={x} ref={x === h ? scrollIn : undefined} type="button" className={cn(item(x === h), "flex items-center justify-between gap-2")} onClick={() => onSelect(`${x}:${m || "00"}`)}>
                  {x}
                  <span className={cn("text-[11px]", x === h ? "opacity-80" : "text-[var(--text-muted)]")}>{partOfDay(Number(x))}</span>
                </button>
              ))}
            </div>
            <div className={listCls}>
              {MINUTES.map((x) => (
                <button
                  key={x}
                  ref={x === m ? scrollIn : undefined}
                  type="button"
                  className={item(x === m)}
                  onClick={() => {
                    onSelect(`${h || "23"}:${x}`);
                    setOpen(false);
                  }}
                >
                  {x}
                </button>
              ))}
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
