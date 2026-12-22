"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, BookOpenText, CalendarClock, ClipboardCheck, Map as MapIcon, MessagesSquare, Plus, Sparkles } from "lucide-react";

import { TablePagination } from "@/components/saas/accounts-table";
import { SearchInput, SectionHeading, normalizeText } from "@/components/saas/saas-ui";
import { StaffFormSelect } from "@/components/staff/staff-form";
import { ClassroomLoadError, NoDataYet } from "@/components/saas/api-classroom-ui";
import { ROUTES } from "@/constants/routes";
import { apiErrorMessage, apiErrorStatus } from "@/features/saas/hooks-api";
import { useClassroomAssignments } from "@/features/saas/hooks-assignment-api";
import type { AssignmentStatus, AssignmentType, SubmissionStatus, TeacherAssignment } from "@/services/assignment.service";
import { cn } from "@/lib/utils/cn";
import {
  formatVietnamDateTime,
  parseUtcDate,
  utcToVietnamInput,
  vietnamInputToUtc,
} from "@/lib/utils/datetime";

/**
 * Bai tap cua giao vien tren API that (GET /teacher/assignments/classroom/{id}).
 * File nay cung chua nhan / badge / helper dung chung cho cac man /teaching/assignments.
 */

/* ───────────────────────── Labels & badges ───────────────────────── */

const PILL = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[12px] font-semibold";
const SUCCESS = "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]";
const WARNING = "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]";
const DANGER = "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--accent-danger)]";
const NEUTRAL = "border-[var(--border-strong)] bg-[var(--status-neutral-bg)] text-[var(--text-secondary)]";
const INK = "border-border-card bg-transparent text-[var(--text-primary)]";

export const ASSIGNMENT_TYPES: AssignmentType[] = [
  "CONTEXT_READING",
  "AI_CHAT_ROLEPLAY",
  "QUIZ_TEST",
  "BATTLE_MAP_MEMORY",
  "VISUAL_NOVEL_READING",
];

export const ASSIGNMENT_TYPE_META: Record<
  AssignmentType,
  { label: string; hint: string; target: string; icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  CONTEXT_READING: {
    label: "Đọc sự kiện lịch sử",
    hint: "Học sinh đọc một sự kiện lịch sử trong thời gian tối thiểu.",
    target: "Sự kiện lịch sử",
    icon: BookOpenText,
    color: "text-[var(--accent-gold)]",
  },
  AI_CHAT_ROLEPLAY: {
    label: "Trò chuyện & Vấn đáp nhân vật",
    hint: "2 bước: Bước 1 trò chuyện (30%) rồi Bước 2 vấn đáp với nhân vật (70%).",
    target: "Nhân vật lịch sử",
    icon: MessagesSquare,
    color: "text-[var(--jade)]",
  },
  QUIZ_TEST: {
    label: "Bài kiểm tra",
    hint: "Học sinh làm một bộ đề (trắc nghiệm, điền chỗ trống, nối cặp); hệ thống tự chấm theo thang 10.",
    target: "Bộ đề",
    icon: ClipboardCheck,
    color: "text-[var(--men-lam)]",
  },
  BATTLE_MAP_MEMORY: {
    label: "Thử thách trí nhớ bản đồ",
    hint: "Học sinh ghi nhớ và vẽ lại lược đồ trận đánh; hệ thống tự chấm độ chính xác.",
    target: "Lược đồ trận đánh",
    icon: MapIcon,
    color: "text-[var(--accent-danger)]",
  },
  VISUAL_NOVEL_READING: {
    label: "Đọc Visual Novel",
    hint: "Học sinh đọc kịch bản kể chuyện tương tác đến kết thúc và trả lời câu hỏi.",
    target: "Kịch bản kể chuyện",
    icon: Sparkles,
    color: "text-[var(--gold-leaf)]",
  },
};

export function ApiAssignmentTypeBadge({ type, className }: { type: AssignmentType; className?: string }) {
  const meta = ASSIGNMENT_TYPE_META[type];
  if (!meta) return <span className={cn(PILL, NEUTRAL, className)}>{type}</span>;
  const Icon = meta.icon;
  return (
    <span className={cn(PILL, INK, className)}>
      <Icon className={cn("h-3 w-3", meta.color)} aria-hidden="true" />
      {meta.label}
    </span>
  );
}

export const ASSIGNMENT_STATUS_META: Record<AssignmentStatus, { label: string; className: string }> = {
  ACTIVE: { label: "Đang giao", className: SUCCESS },
  ARCHIVED: { label: "Đã đóng", className: NEUTRAL },
  CANCELLED: { label: "Đã hủy", className: DANGER },
};

export function AssignmentStatusBadge({ status }: { status: AssignmentStatus }) {
  const meta = ASSIGNMENT_STATUS_META[status] ?? { label: status, className: NEUTRAL };
  return <span className={cn(PILL, meta.className)}>{meta.label}</span>;
}

export const SUBMISSION_STATUS_META: Record<SubmissionStatus, { label: string; className: string }> = {
  NOT_STARTED: { label: "Chưa bắt đầu", className: NEUTRAL },
  IN_PROGRESS: { label: "Đang làm", className: WARNING },
  SUBMITTED: { label: "Đã nộp", className: SUCCESS },
  LATE_SUBMITTED: { label: "Nộp muộn", className: WARNING },
  MISSED: { label: "Bỏ lỡ", className: DANGER },
  EXEMPTED: { label: "Được miễn", className: NEUTRAL },
  INVALIDATED: { label: "Bị hủy (Gian lận)", className: DANGER },
};

export function ApiSubmissionStatusBadge({ status }: { status: SubmissionStatus }) {
  const meta = SUBMISSION_STATUS_META[status] ?? { label: status, className: NEUTRAL };
  return <span className={cn(PILL, meta.className)}>{meta.label}</span>;
}

/** Badge "Đã hết hạn" tinh tu deadline cua BE (BE khong tra co nay cho giao vien). */
export function DeadlineBadge({ deadline }: { deadline: string }) {
  const past = isPastDeadline(deadline);
  return (
    <span className={cn(PILL, past ? NEUTRAL : SUCCESS)}>
      <CalendarClock className="h-3 w-3" aria-hidden="true" />
      {past ? "Đã hết hạn" : "Còn hạn"}
    </span>
  );
}

/* ───────────────────────── Helpers ───────────────────────── */

/** UTC timestamp cua BE -> Date. */
export const parseLocalDateTime = parseUtcDate;

export function formatLocalDateTime(value: string | null | undefined): string {
  const formatted = formatVietnamDateTime(value, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }, "");
  return formatted || (value ? value : "—");
}

export function isPastDeadline(deadline: string | null | undefined): boolean {
  const d = parseLocalDateTime(deadline);
  return d ? d.getTime() < Date.now() : false;
}

/** UTC timestamp -> gia tri gio VN cho <input type="datetime-local">. */
export const toDateTimeInput = utcToVietnamInput;

/** Gia tri <input type="datetime-local"> (gio VN) -> ISO-8601 UTC cho BE. */
export const fromDateTimeInput = vietnamInputToUtc;

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s} giây`;
  return s === 0 ? `${m} phút` : `${m} phút ${s} giây`;
}

/** Y nghia minRequirement theo loai bai (QUIZ: hien thi gioi han thoi gian neu co). */
export function requirementText(
  type: AssignmentType,
  min: number | null | undefined,
  examQuestionCount?: number | null,
  timeLimitSeconds?: number | null,
): string {
  if (type === "QUIZ_TEST") {
    return timeLimitSeconds && timeLimitSeconds > 0
      ? `Giới hạn ${formatDuration(timeLimitSeconds)}`
      : "Làm bài kiểm tra (không giới hạn giờ)";
  }
  if (type === "AI_CHAT_ROLEPLAY") {
    const chatPart = min != null ? `B1: ${min} lượt chat` : "B1: 5 lượt chat";
    const examPart = `B2: ${examQuestionCount ?? 5} câu vấn đáp`;
    return `${chatPart} · ${examPart}`;
  }
  if (type === "BATTLE_MAP_MEMORY") {
    return `Đạt ${min ?? 100}% độ chính xác bản đồ`;
  }
  if (type === "VISUAL_NOVEL_READING") {
    // Graded on finishing the story; the backend ignores the reading time.
    return "Đọc hết kịch bản Visual Novel";
  }
  if (min == null) return "—";
  return `Đọc tối thiểu ${formatDuration(min)}`;
}

/** So bai da nop (dung han + muon) tren tong hoc sinh duoc giao. */
/** `compact`: mot dong ngan cho bang nhieu cot (chi so muon / chua nop). */
export function AssignmentCounts({ assignment, className, compact }: { assignment: TeacherAssignment; className?: string; compact?: boolean }) {
  const a = assignment;
  const done = a.submittedCount + a.lateSubmittedCount;
  const pct = a.totalStudents > 0 ? Math.round((done / a.totalStudents) * 100) : 0;
  return (
    <div className={cn(compact ? "min-w-[120px] space-y-1" : "min-w-[180px] space-y-1", className)}>
      <div className="flex items-center gap-2">
        <div
          // Bang min-w-max: svg khong co kich thuoc se mac dinh rong 300px, nen co dinh be ngang khi gon.
          className={cn(
            "h-2 overflow-hidden rounded-sm bg-[var(--status-neutral-bg)] ring-1 ring-inset ring-[var(--border-default)]",
            compact ? "w-20" : "flex-1",
          )}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-label={`${done}/${a.totalStudents} đã nộp`}
        >
          <svg className="block h-full w-full" aria-hidden="true">
            <rect width={`${pct}%`} height="100%" className="fill-[var(--jade)]" />
          </svg>
        </div>
        <span className="shrink-0 text-xs tabular-nums text-content-muted">
          {done}/{a.totalStudents}
        </span>
      </div>
      {compact ? (
        <p className="text-[12px] tabular-nums text-content-muted">
          {a.lateSubmittedCount > 0 && <span className="text-[var(--status-warning)]">{a.lateSubmittedCount} muộn · </span>}
          {a.inProgressCount + a.notStartedCount} chưa nộp
        </p>
      ) : (
        <p className="text-[12px] tabular-nums text-content-muted">
          <span className="text-[var(--status-success)]">{a.submittedCount} đúng hạn</span> ·{" "}
          <span className="text-[var(--status-warning)]">{a.lateSubmittedCount} muộn</span> · {a.inProgressCount} đang làm ·{" "}
          {a.notStartedCount} chưa bắt đầu
        </p>
      )}
    </div>
  );
}

export const newAssignmentHref = (classId?: string | null) =>
  classId ? `${ROUTES.TEACHING.ASSIGNMENT_NEW}?classId=${encodeURIComponent(classId)}` : ROUTES.TEACHING.ASSIGNMENT_NEW;

/* ───────────────────────── Class tab ───────────────────────── */

const FETCH_SIZE = 100;
const ASSIGNMENT_PAGE_SIZES = [5, 10, 20];

export type AssignmentFilterStatus = "ACTIVE" | "ALL" | "OPEN" | "OVERDUE" | "ARCHIVED" | "CANCELLED";

const STATUS_SELECT_OPTIONS: { value: AssignmentFilterStatus; label: string }[] = [
  { value: "ACTIVE", label: "Đang giao" },
  { value: "ALL", label: "Mọi trạng thái" },
  { value: "OPEN", label: "Đang mở · còn hạn" },
  { value: "OVERDUE", label: "Đang mở · quá hạn" },
  { value: "ARCHIVED", label: "Đã đóng" },
  { value: "CANCELLED", label: "Đã hủy" },
];

/** Danh sach bai tap cua mot lop (tab bai tap trong chi tiet lop, trang chu giang day). */
/** `className`: ghi ten lop len tieu de (GV day nhieu lop can biet dang xem lop nao). */
export function TeacherClassAssignments({
  classId,
  className,
  externalStatusFilter,
}: {
  classId: string;
  className?: string;
  externalStatusFilter?: { value: AssignmentFilterStatus; tick: number };
}) {
  const [now] = React.useState(() => Date.now());
  const query = useClassroomAssignments(classId, { page: 0, size: FETCH_SIZE });
  const items = React.useMemo(() => query.data?.items ?? [], [query.data]);
  const total = query.data?.totalElements ?? 0;

  const [typeFilter, setTypeFilter] = React.useState<AssignmentType | "ALL">("ALL");
  const [statusFilter, setStatusFilter] = React.useState<AssignmentFilterStatus>("ACTIVE");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(0);
  const [size, setSize] = React.useState(ASSIGNMENT_PAGE_SIZES[0]);

  const extTick = externalStatusFilter?.tick ?? 0;
  const [lastExtTick, setLastExtTick] = React.useState(0);
  if (extTick !== lastExtTick) {
    setLastExtTick(extTick);
    if (externalStatusFilter) {
      setStatusFilter(externalStatusFilter.value);
      setPage(0);
    }
  }

  const resetKey = `${classId}|${typeFilter}|${statusFilter}|${search}`;
  const [lastResetKey, setLastResetKey] = React.useState(resetKey);
  if (resetKey !== lastResetKey) {
    setLastResetKey(resetKey);
    setPage(0);
  }

  const matchesStatusAndSearch = items.filter((a) => {
    const dueMs = parseLocalDateTime(a.deadline)?.getTime();
    if (statusFilter === "ACTIVE" && a.status !== "ACTIVE") return false;
    if (statusFilter === "OPEN" && !(a.status === "ACTIVE" && (dueMs == null || dueMs >= now))) return false;
    if (statusFilter === "OVERDUE" && !(a.status === "ACTIVE" && dueMs != null && dueMs < now)) return false;
    if (statusFilter === "ARCHIVED" && a.status !== "ARCHIVED") return false;
    if (statusFilter === "CANCELLED" && a.status !== "CANCELLED") return false;
    const q = normalizeText(search);
    if (!q) return true;
    return normalizeText(`${a.title} ${a.targetTitle ?? ""}`).includes(q);
  });

  const filtered = matchesStatusAndSearch.filter((a) => typeFilter === "ALL" || a.assignmentType === typeFilter);
  const totalPages = Math.max(1, Math.ceil(filtered.length / size));
  const safePage = Math.min(page, totalPages - 1);
  if (safePage !== page) setPage(safePage);

  const paged = filtered.slice(safePage * size, safePage * size + size);

  // Lop chua co bai: nut giao bai nam trong empty state, khong lap lai o header.
  const isEmpty = query.isSuccess && items.length === 0;
  const newButton = (
    <Link href={newAssignmentHref(classId)} className="btn-crimson">
      <Plus className="h-4 w-4" aria-hidden="true" /> Giao bài mới
    </Link>
  );

  return (
    <div className="space-y-4">
      <SectionHeading
        title={className ? `Bài tập lớp ${className}` : "Bài tập của lớp"}
        description="Bài mới giao hiện trên cùng."
        actions={
          isEmpty ? undefined : (
            <>
              {newButton}
              {total > 0 && (
                <Link href={`${ROUTES.TEACHING.ASSIGNMENTS}?classId=${encodeURIComponent(classId)}`} className="btn-line">
                  Tất cả bài tập
                </Link>
              )}
            </>
          )
        }
      />

      {query.isPending ? (
        <div className="h-[132px] animate-pulse rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] motion-reduce:animate-none" aria-busy="true" />
      ) : query.isError ? (
        apiErrorStatus(query.error) === 403 || apiErrorStatus(query.error) === 404 ? (
          <NoDataYet title="Không xem được bài tập của lớp này" description={apiErrorMessage(query.error, "Lớp không tồn tại hoặc bạn không phụ trách lớp này.")} />
        ) : (
          <ClassroomLoadError message={apiErrorMessage(query.error, "Không tải được bài tập của lớp.")} onRetry={() => void query.refetch()} />
        )
      ) : items.length === 0 ? (
        <NoDataYet
          title="Lớp chưa có bài tập nào"
          description="Giao bài đọc sự kiện lịch sử, trò chuyện với nhân vật AI hoặc bài kiểm tra để bắt đầu theo dõi tiến độ của lớp."
          action={newButton}
        />
      ) : (
        <>
          {/* Search and drop-down filters, like every other list: six type tabs overflowed the row. */}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <SearchInput value={search} onChange={setSearch} placeholder="Tìm tên bài tập..." className="sm:w-auto sm:min-w-[240px] sm:flex-1" />
            <StaffFormSelect
              value={typeFilter}
              onValueChange={(v) => setTypeFilter(v as typeof typeFilter)}
              options={[
                { value: "ALL", label: `Mọi dạng bài (${matchesStatusAndSearch.length})` },
                ...ASSIGNMENT_TYPES.map((t) => ({
                  value: t,
                  label: `${ASSIGNMENT_TYPE_META[t].label} (${matchesStatusAndSearch.filter((a) => a.assignmentType === t).length})`,
                })),
              ]}
              searchable={false}
              className="w-full sm:w-[240px]"
            />
            <StaffFormSelect
              value={statusFilter}
              onValueChange={setStatusFilter}
              options={STATUS_SELECT_OPTIONS}
              searchable={false}
              className="w-full sm:w-[190px]"
            />
          </div>

          {paged.length === 0 ? (
            <div className="rounded-sm border border-dashed border-[var(--border-strong)] p-6 text-center">
              <p className="text-sm font-semibold text-content-heading">Không có bài tập phù hợp với bộ lọc.</p>
              <button
                type="button"
                className="archive-link mt-2"
                onClick={() => {
                  setTypeFilter("ALL");
                  setStatusFilter("ALL");
                  setSearch("");
                }}
              >
                Đặt lại bộ lọc
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border-default)] border-y border-[var(--border-default)]">
              {paged.map((a) => (
                <li key={a.assignmentId} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <ApiAssignmentTypeBadge type={a.assignmentType} />
                      <AssignmentStatusBadge status={a.status} />
                      {a.status === "ACTIVE" && <DeadlineBadge deadline={a.deadline} />}
                    </div>
                    <Link
                      href={ROUTES.TEACHING.ASSIGNMENT_DETAIL(a.assignmentId)}
                      className="block text-sm font-semibold text-content-heading hover:text-[var(--accent-gold)]"
                    >
                      {a.title}
                    </Link>
                    <p className="text-xs text-content-muted">
                      {a.targetTitle || "—"} · Hạn {formatLocalDateTime(a.deadline)} · {requirementText(a.assignmentType, a.minRequirement, a.examQuestionCount, a.timeLimitSeconds)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-4">
                    <AssignmentCounts assignment={a} />
                    <Link href={ROUTES.TEACHING.ASSIGNMENT_DETAIL(a.assignmentId)} className="archive-link" aria-label={`Chi tiết ${a.title}`}>
                      Chi tiết <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {filtered.length > 0 && (
            <TablePagination
              pageIndex={safePage}
              pageSize={size}
              total={filtered.length}
              pageSizeOptions={ASSIGNMENT_PAGE_SIZES}
              onPageChange={setPage}
              onPageSizeChange={(n) => {
                setSize(n);
                setPage(0);
              }}
            />
          )}

          {total > items.length && (
            <p className="text-xs text-content-muted">
              Đang tải {items.length}/{total} bài mới nhất.{" "}
              <Link href={`${ROUTES.TEACHING.ASSIGNMENTS}?classId=${encodeURIComponent(classId)}`} className="archive-link">
                Xem tất cả
              </Link>
            </p>
          )}
        </>
      )}
    </div>
  );
}
