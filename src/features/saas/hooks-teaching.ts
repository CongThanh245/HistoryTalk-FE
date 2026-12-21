import { ERA_CONFIG } from "@/constants/eras";
import type { AssignmentType, LocalContentKind, LocalContentStatus, SubmissionStatus } from "./types";

/** Nhan, mau va ham dinh dang dung chung cho cac man giao vien / truong (du lieu lay tu API). */


// ── Labels ───────────────────────────────────────────────────────────────────

export const ASSIGNMENT_TYPE_LABELS: Record<AssignmentType, string> = {
  EVENT: "Sự kiện",
  CHAT: "Trò chuyện với nhân vật",
  TEST: "Bài kiểm tra",
};

export const SUBMISSION_STATUS_LABELS: Record<SubmissionStatus, string> = {
  NOT_STARTED: "Chưa làm",
  IN_PROGRESS: "Đang làm",
  SUBMITTED: "Đã nộp",
  LATE: "Nộp muộn",
  MISSING: "Thiếu bài",
};

export const LOCAL_STATUS_LABELS: Record<LocalContentStatus, string> = {
  DRAFT: "Nháp",
  PENDING: "Chờ duyệt",
  PUBLISHED: "Đã xuất bản",
  INACTIVE: "Ngừng hiển thị",
  TRASH: "Thùng rác",
};

export const LOCAL_KIND_LABELS: Record<LocalContentKind, string> = {
  CONTEXT: "Sự kiện lịch sử",
  CHARACTER: "Nhân vật",
  QUIZ: "Câu đố",
};

export const LOCAL_ERA_OPTIONS: { value: "ANCIENT" | "MEDIEVAL" | "MODERN" | "CONTEMPORARY"; label: string }[] = [
  { value: "ANCIENT", label: ERA_CONFIG.ancient.label },
  { value: "MEDIEVAL", label: ERA_CONFIG.medieval.label },
  { value: "MODERN", label: ERA_CONFIG.modern.label },
  { value: "CONTEMPORARY", label: ERA_CONFIG.contemporary.label },
];

// ── Assignment state ─────────────────────────────────────────────────────────

export type AssignmentState = "UPCOMING" | "OPEN" | "DUE_SOON" | "CLOSED";

export const ASSIGNMENT_STATE_LABELS: Record<AssignmentState, string> = {
  UPCOMING: "Chưa mở",
  OPEN: "Đang mở",
  DUE_SOON: "Sắp đến hạn",
  CLOSED: "Đã hết hạn",
};

export type ScoreBand = "EXCELLENT" | "GOOD" | "PASS" | "FAIL";
export const SCORE_BAND_LABELS: Record<ScoreBand, string> = { EXCELLENT: "Giỏi ≥ 8", GOOD: "Khá 6,5–8", PASS: "Trung bình 5–6,5", FAIL: "Dưới 5" };
export const SCORE_BAND_CLASS: Record<ScoreBand, string> = {
  EXCELLENT: "text-[var(--jade)]",
  GOOD: "text-[var(--men-lam)]",
  PASS: "text-[var(--status-warning)]",
  FAIL: "text-[var(--accent-danger)]",
};
export const SCORE_BAND_FILL: Record<ScoreBand, string> = {
  EXCELLENT: "bg-[var(--jade)]",
  GOOD: "bg-[var(--men-lam)]",
  PASS: "bg-[var(--status-warning)]",
  FAIL: "bg-[var(--accent-danger)]",
};
export function scoreBand(v: number): ScoreBand {
  if (v >= 8) return "EXCELLENT";
  if (v >= 6.5) return "GOOD";
  if (v >= 5) return "PASS";
  return "FAIL";
}

export const formatScore = (v: number | null | undefined, digits = 1) =>
  v == null || Number.isNaN(v) ? "—" : v.toLocaleString("vi-VN", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
