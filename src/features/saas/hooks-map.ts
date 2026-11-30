import type { Assignment, ClassMapPin } from "./types";

/** Cac lop tren ban do (du lieu lop / ghi chu lay tu API map pin). */
export type MapLayerKey = "global" | "class" | "personal" | "local";

/** Today as yyyy-mm-dd in local time (date input `min`). */
export function todayIso(date: Date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatDueDate(value: string | undefined) {
  if (!value) return "";
  const [y, m, d] = value.slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : value;
}

/** yyyy-mm-dd of an ISO timestamp in local time. */
export const isoToLocalDate = (iso: string) => todayIso(new Date(iso));

// ── Due state of assignment pins ─────────────────────────────────────────────

export type PinDueState = "OPEN" | "DUE_SOON" | "OVERDUE" | "DONE";

export interface PinDue {
  state: PinDueState;
  /** Short chip text: "Đã nộp", "Quá hạn", "Sắp hạn", "Còn hạn". */
  label: string;
  /** "Còn 2 ngày 4 giờ" / "Quá hạn 1 ngày". */
  relative: string;
  /** Text inside the marker badge (none while there is plenty of time). */
  badge?: string;
}

export interface ClassPinView {
  pin: ClassMapPin;
  /** Assignment of the same class the pin points at. */
  assignment?: Assignment;
  /** Effective deadline (ISO): the assignment's `dueAt`, else the end of the pin's `dueDate`. */
  dueAt?: string;
  due?: PinDue;
}
