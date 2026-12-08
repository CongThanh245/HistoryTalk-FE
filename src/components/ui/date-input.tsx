"use client";

import * as React from "react";
import { CalendarDays, Clock } from "lucide-react";
import { CalendarPopover, TimePopover, partOfDay } from "./calendar-popover";
import { cn } from "@/lib/utils/cn";

/**
 * Date inputs that always show Vietnamese order (dd/mm/yyyy), regardless of the browser locale.
 * Native <input type="date"> follows the browser language (mm/dd/yyyy on English browsers), so we
 * render a masked text field instead, with the app's own Vietnamese calendar (calendar-popover) to pick from.
 * Values in/out stay ISO ("yyyy-MM-dd" / "yyyy-MM-ddTHH:mm"), so callers and the BE are unchanged.
 */

const pad = (n: number | string) => String(n).padStart(2, "0");

/** Today as "yyyy-MM-dd" in the device's time (Vietnam for our users): the earliest day for a deadline. */
export function todayIso(): string {
  const t = new Date();
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}

/** "yyyy-MM-dd" (or longer ISO) → "dd/mm/yyyy"; "" when not a date. */
export function isoToVnDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** "dd/mm/yyyy" → "yyyy-MM-dd"; "" when incomplete or not a real calendar day. */
export function vnDateToIso(text: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!m) return "";
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1000 || mo < 1 || mo > 12 || d < 1) return "";
  const last = new Date(y, mo, 0).getDate();
  if (d > last) return "";
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/**
 * Digits with slashes inserted: "13022005" → "13/02/2005". A day or month typed with one digit and closed by a
 * slash (or "." / "-") is padded: "1/11/2026" → "01/11/2026" (it used to shift into "11/12/026").
 */
function maskDate(raw: string): string {
  if (!/[/.-]/.test(raw)) {
    const digits = raw.replace(/\D/g, "").slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
    return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
  }
  const parts = raw.split(/[/.-]/).map((p) => p.replace(/\D/g, ""));
  const out: string[] = [];
  parts.forEach((part, i) => {
    if (out.length >= 3) return;
    const closed = i < parts.length - 1; // a separator was typed after it
    let rest = part;
    // Too many digits for a day or month spill into the next part.
    while (out.length < 2 && rest.length > 2) {
      out.push(rest.slice(0, 2));
      rest = rest.slice(2);
    }
    if (out.length < 2) {
      if (closed) {
        if (rest) out.push(rest.padStart(2, "0"));
      } else out.push(rest);
    } else out.push(rest.slice(0, 4));
  });
  const text = out.join("/");
  // Keep the slash just typed after a full day or month, so the next digits start the next part.
  return /[/.-]$/.test(raw) && out.length < 3 && out[out.length - 1]?.length === 2 ? `${text}/` : text;
}

/** "26" → "2026" when the date is otherwise complete ("01/11/26"). */
function expandShortYear(text: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{2})$/.exec(text);
  return m ? `${m[1]}/${m[2]}/20${m[3]}` : text;
}

/** Digits with a colon inserted: "0930" → "09:30"; "9:30" → "09:30". */
function maskTime(raw: string): string {
  const colon = raw.indexOf(":");
  if (colon >= 0) {
    const h = raw.slice(0, colon).replace(/\D/g, "").slice(-2);
    const m = raw.slice(colon + 1).replace(/\D/g, "").slice(0, 2);
    return h ? `${h.padStart(2, "0")}:${m}` : m;
  }
  let digits = raw.replace(/\D/g, "").slice(0, 4);
  // An hour that can only be one digit ("9", or "2" then "5") gets its 0: "930" → "09:30", not "93:0".
  if (/^[3-9]/.test(digits) || /^2[4-9]/.test(digits)) digits = `0${digits}`.slice(0, 4);
  return digits.length <= 2 ? digits : `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

/**
 * A time typed short, finished when the field is left: "11" → "11:00", "930" → "09:30", "23:5" → "23:05",
 * "7:" → "07:00". Null when it is not a time.
 */
function completeTime(text: string): string | null {
  let m = /^(\d{1,2}):?$/.exec(text);
  if (m) return Number(m[1]) < 24 ? `${pad(m[1])}:00` : null;
  m = /^(\d)(\d{2})$/.exec(text) ?? /^(\d{1,2}):(\d{1,2})$/.exec(text);
  if (m && Number(m[1]) < 24 && Number(m[2]) < 60) return `${pad(m[1])}:${pad(m[2])}`;
  return null;
}

function validTime(text: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(text);
  return !!m && Number(m[1]) < 24 && Number(m[2]) < 60;
}

type FieldComponent = "input" | React.ComponentType<React.ComponentPropsWithRef<"input">>;

type InputLikeProps =Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "min" | "max">;

export interface DateInputProps extends InputLikeProps {
  /** ISO "yyyy-MM-dd" or "". */
  value: string;
  /** Called with ISO "yyyy-MM-dd" when a full valid date is entered/picked, "" when cleared. */
  onValueChange: (iso: string) => void;
  /** ISO bounds, used by the picker. */
  min?: string;
  max?: string;
  /** Element used for the visible field (e.g. `Input`, `StaffFormInput`). Defaults to a plain <input>. */
  component?: FieldComponent;
  wrapperClassName?: string;
}

export const DateInput = React.forwardRef<HTMLInputElement, DateInputProps>(function DateInput(
  { value, onValueChange, min, max, component: Field = "input", className, wrapperClassName, disabled, placeholder, onBlur, ...rest },
  ref,
) {
  const [text, setText] = React.useState(() => isoToVnDate(value));

  // Sync from outside (form reset, picker, async load) unless the typed text already means the same day.
  React.useEffect(() => {
    setText((current) => (vnDateToIso(current) === (value ?? "").slice(0, 10) && value ? current : isoToVnDate(value)));
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = maskDate(e.target.value);
    setText(next);
    if (!next) {
      onValueChange("");
      return;
    }
    const iso = vnDateToIso(next);
    if (iso) onValueChange(iso);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const full = expandShortYear(text);
    if (full !== text && vnDateToIso(full)) {
      setText(full);
      onValueChange(vnDateToIso(full));
    } else if (text && !vnDateToIso(text)) {
      // Drop half-typed text so the field never shows something different from the real value.
      setText(isoToVnDate(value));
    }
    onBlur?.(e);
  };

  return (
    <div className={cn("relative", wrapperClassName)}>
      <Field
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={10}
        placeholder={placeholder || "dd/mm/yyyy"}
        value={text}
        onChange={handleChange}
        onBlur={handleBlur}
        disabled={disabled}
        className={cn("pr-9 tabular-nums", className)}
        {...rest}
      />
      <CalendarPopover
        value={(value ?? "").slice(0, 10)}
        min={min}
        max={max}
        disabled={disabled}
        onSelect={(iso) => {
          setText(isoToVnDate(iso));
          onValueChange(iso);
        }}
      >
        <button
          type="button"
          aria-label="Chọn ngày trên lịch"
          disabled={disabled}
          className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-50"
        >
          <CalendarDays className="h-4 w-4" aria-hidden="true" />
        </button>
      </CalendarPopover>
    </div>
  );
});

export interface DateTimeInputProps extends Omit<DateInputProps, "placeholder"> {
  /** "yyyy-MM-ddTHH:mm" or "" (same shape as <input type="datetime-local">). */
  value: string;
  /** Called with "yyyy-MM-ddTHH:mm" once both parts are valid, "" when the date is cleared. */
  onValueChange: (value: string) => void;
}

/** Date (dd/mm/yyyy) + 24h time (HH:mm), emitting the datetime-local string format. */
export function DateTimeInput({ value, onValueChange, component, className, wrapperClassName, disabled, id, min, max, ...rest }: DateTimeInputProps) {
  const datePart = (value ?? "").slice(0, 10);
  const timePart = (value ?? "").slice(11, 16);
  const [date, setDate] = React.useState(datePart);
  const [time, setTime] = React.useState(timePart);

  React.useEffect(() => {
    setDate(datePart);
    setTime(timePart);
  }, [datePart, timePart]);

  const emit = (d: string, t: string) => {
    if (!d) onValueChange("");
    else if (validTime(t)) onValueChange(`${d}T${t}`);
  };

  const Field = component ?? "input";
  return (
    // items-start: the "Buổi …" caption makes the time column taller; stretched, the date field's box grew too and
    // its calendar icon (centred in that box) dropped below the input.
    <div className={cn("grid grid-cols-[minmax(0,1fr)_8.5rem] items-start gap-2", wrapperClassName)}>
      <DateInput
        id={id}
        value={date}
        min={min}
        max={max}
        component={component}
        className={className}
        disabled={disabled}
        onValueChange={(d) => {
          setDate(d);
          emit(d, time || "23:59");
          if (d && !time) setTime("23:59");
        }}
        {...rest}
      />
      <div>
       <div className="relative">
        <Field
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          placeholder="hh:mm"
          aria-label="Giờ (24h)"
          value={time}
          disabled={disabled}
          className={cn("pr-9 tabular-nums", className)}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
            const t = maskTime(e.target.value);
            setTime(t);
            if (validTime(t)) emit(date, t);
          }}
          onBlur={() => {
            if (!time || validTime(time)) return;
            const full = completeTime(time);
            if (full) {
              setTime(full);
              emit(date, full);
            } else setTime(timePart);
          }}
        />
        <TimePopover
          value={validTime(time) ? time : ""}
          disabled={disabled}
          onSelect={(t) => {
            setTime(t);
            emit(date, t);
          }}
        >
          <button
            type="button"
            aria-label="Chọn giờ"
            disabled={disabled}
            className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-50"
          >
            <Clock className="h-4 w-4" aria-hidden="true" />
          </button>
        </TimePopover>
       </div>
        {/* Plain caption under the field (not inside it, where it looked like a switch between "trưa" and "tối"). */}
        {validTime(time) && (
          <p className="mt-1 px-1 text-[12px] text-[var(--text-muted)]">Buổi {partOfDay(Number(time.slice(0, 2)))}</p>
        )}
      </div>
    </div>
  );
}
