"use client";

// So diem bai tap tren API that: GET/PUT/DELETE /teacher/assignments/{id}.
import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowLeft, Ban, Copy, Download, Lock, LockOpen, Pencil } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TablePagination } from "@/components/saas/accounts-table";
import { StaffDataTable } from "@/components/staff/staff-data-table";
import { StaffFormInput, StaffFormSelect, StaffFormTextarea } from "@/components/staff/staff-form";
import { DIALOG_CLASS, DIALOG_TITLE_CLASS, Field, Panel, SaasShell, SearchInput, SectionHeading, normalizeText } from "@/components/saas/saas-ui";
import { KpiTile, SegmentedFilter } from "@/components/saas/teaching-ui";
import { ClassroomLoadError } from "@/components/saas/api-classroom-ui";
import {
  ASSIGNMENT_STATUS_META,
  ASSIGNMENT_TYPE_META,
  ApiAssignmentTypeBadge,
  ApiSubmissionStatusBadge,
  AssignmentStatusBadge,
  DeadlineBadge,
  SUBMISSION_STATUS_META,
  formatDuration,
  formatLocalDateTime,
  fromDateTimeInput,
  isPastDeadline,
  parseLocalDateTime,
  requirementText,
  toDateTimeInput,
} from "@/components/saas/teacher-class-assignments";
import { ROUTES } from "@/constants/routes";
import { apiErrorMessage, apiErrorStatus } from "@/features/saas/hooks-api";
import { useAssignmentGradebook, useCancelAssignment, useUpdateAssignment } from "@/features/saas/hooks-assignment-api";
import type { AssignmentGradebook, SubmissionItem, SubmissionStatus, UpdateAssignmentPayload } from "@/services/assignment.service";
import { cn } from "@/lib/utils/cn";
import { DateTimeInput, todayIso } from "@/components/ui/date-input";

const PAGE_SIZES = [10, 20, 50];

type SubmissionFilterTab = "ALL" | "UNSUBMITTED" | "LATE_SUBMITTED" | "SUBMITTED" | "LOW_SCORE" | "MISSED";
type ScoreBandFilter = "ALL" | "HIGH" | "GOOD" | "PASS" | "LOW";
type SortMode = "SUBMITTED_DESC" | "SCORE_DESC" | "SCORE_ASC" | "LATE_DESC" | "NAME_ASC";

const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: "SUBMITTED_DESC", label: "Nộp mới nhất" },
  { value: "SCORE_DESC", label: "Điểm cao → thấp" },
  { value: "SCORE_ASC", label: "Điểm thấp → cao" },
  { value: "LATE_DESC", label: "Nộp muộn nhất" },
  { value: "NAME_ASC", label: "Tên A → Z" },
];

const SCORE_BAND_DEFS: { key: Exclude<ScoreBandFilter, "ALL">; label: string; rangeLabel: string; barClass: string; textClass: string; test: (s: number) => boolean }[] = [
  { key: "HIGH", label: "Giỏi", rangeLabel: "≥ 8.0", barClass: "fill-[var(--status-success)]", textClass: "text-[var(--status-success)]", test: (s) => s >= 8 },
  { key: "GOOD", label: "Khá", rangeLabel: "6.5 – 7.9", barClass: "fill-[var(--jade)]", textClass: "text-[var(--jade)]", test: (s) => s >= 6.5 && s < 8 },
  { key: "PASS", label: "Trung bình", rangeLabel: "5.0 – 6.4", barClass: "fill-[var(--status-warning)]", textClass: "text-[var(--status-warning)]", test: (s) => s >= 5 && s < 6.5 },
  { key: "LOW", label: "Yếu", rangeLabel: "< 5.0", barClass: "fill-[var(--accent-danger)]", textClass: "text-[var(--accent-danger)]", test: (s) => s < 5 },
];

export default function AssignmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <SaasShell variant="app" title="Chi tiết bài tập" description="Theo dõi bài nộp, điểm số, học sinh nộp muộn hoặc chưa làm và xuất danh sách.">
      <AssignmentDetail id={id} />
    </SaasShell>
  );
}

const back = (
  <Link href={ROUTES.TEACHING.ASSIGNMENTS} className="archive-link">
    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Bài tập đã giao
  </Link>
);

function scoreClass(score: number) {
  if (score >= 8) return "text-[var(--status-success)]";
  if (score >= 5) return "text-[var(--status-warning)]";
  return "text-[var(--accent-danger)]";
}

function formatLateBy(submittedAt: string | null | undefined, deadline: string | null | undefined): string | null {
  const subMs = parseLocalDateTime(submittedAt)?.getTime();
  const dueMs = parseLocalDateTime(deadline)?.getTime();
  if (subMs == null || dueMs == null) return null;
  const diffMs = subMs - dueMs;
  if (diffMs <= 0) return null;
  const totalMinutes = Math.max(1, Math.round(diffMs / 60_000));
  if (totalMinutes < 60) return `Muộn ${totalMinutes} phút`;
  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    return remMinutes > 0 ? `Muộn ${totalHours} giờ ${remMinutes} phút` : `Muộn ${totalHours} giờ`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `Muộn ${days} ngày ${remHours} giờ` : `Muộn ${days} ngày`;
}

function lateDiffMs(submittedAt: string | null | undefined, deadline: string | null | undefined): number {
  const subMs = parseLocalDateTime(submittedAt)?.getTime();
  const dueMs = parseLocalDateTime(deadline)?.getTime();
  if (subMs == null || dueMs == null) return -1;
  return subMs - dueMs;
}

function csvCell(value: unknown): string {
  const raw = value == null ? "" : String(value);
  const escaped = raw.replaceAll('"', '""');
  return `"${escaped}"`;
}

function exportSubmissionsCsv(assignment: AssignmentGradebook, rows: SubmissionItem[]) {
  const headers = [
    "Mã HS",
    "Họ và tên",
    "Email",
    "Trạng thái",
    "Điểm (thang 10)",
    "Thời gian trễ",
    ...(assignment.assignmentType === "AI_CHAT_ROLEPLAY" ? ["Số tin nhắn"] : []),
    ...(assignment.assignmentType === "CONTEXT_READING" ? ["Thời gian đọc"] : []),
    "Bắt đầu",
    "Nộp lúc",
  ];
  const lines = [
    headers.map(csvCell).join(","),
    ...rows.map((r) => {
      const statusLabel = SUBMISSION_STATUS_META[r.status]?.label ?? r.status;
      const lateText = r.status === "LATE_SUBMITTED" ? (formatLateBy(r.submittedAt, assignment.deadline) ?? "") : "";
      const rowValues: unknown[] = [
        r.studentCode ?? "",
        r.fullName,
        r.email ?? "",
        statusLabel,
        r.score != null ? r.score.toFixed(2) : "",
        lateText,
        ...(assignment.assignmentType === "AI_CHAT_ROLEPLAY" ? [r.messageCount ?? ""] : []),
        ...(assignment.assignmentType === "CONTEXT_READING" ? [formatDuration(r.readingDurationSeconds)] : []),
        formatLocalDateTime(r.startedAt),
        formatLocalDateTime(r.submittedAt),
      ];
      return rowValues.map(csvCell).join(",");
    }),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeName = `${assignment.className}-${assignment.title}`
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u1EF9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  a.download = `bai-nop-${safeName || "lop"}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function previewNames(items: { fullName: string }[], limit = 2): string {
  if (items.length === 0) return "—";
  const head = items.slice(0, limit).map((i) => i.fullName).join(", ");
  return items.length > limit ? `${head} và ${items.length - limit} HS khác` : head;
}

function AssignmentDetail({ id }: { id: string }) {
  const router = useRouter();
  const query = useAssignmentGradebook(id);
  const cancel = useCancelAssignment();
  const update = useUpdateAssignment();
  const [editOpen, setEditOpen] = React.useState(false);
  const [cancelOpen, setCancelOpen] = React.useState(false);
  const [closeOpen, setCloseOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<SubmissionFilterTab>("ALL");
  const [scoreBand, setScoreBand] = React.useState<ScoreBandFilter>("ALL");
  const [sortBy, setSortBy] = React.useState<SortMode>("SUBMITTED_DESC");
  const [page, setPage] = React.useState(0);
  const [size, setSize] = React.useState(PAGE_SIZES[0]);

  const resetKey = `${id}|${search}|${statusFilter}|${scoreBand}|${sortBy}`;
  const [lastResetKey, setLastResetKey] = React.useState(resetKey);
  if (resetKey !== lastResetKey) {
    setLastResetKey(resetKey);
    setPage(0);
  }

  if (query.isPending) {
    return (
      <div className="space-y-6">
        {back}
        <div className="h-48 animate-pulse rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] motion-reduce:animate-none" aria-busy="true" />
      </div>
    );
  }
  if (query.isError || !query.data) {
    const status = apiErrorStatus(query.error);
    if (status === 404 || status === 403) {
      return (
        <EmptyState
          title="Không tìm thấy bài tập"
          description={apiErrorMessage(query.error, "Bài tập đã bị hủy/xóa hoặc không thuộc lớp bạn phụ trách.")}
          action={back}
        />
      );
    }
    return (
      <div className="space-y-6">
        {back}
        <ClassroomLoadError message={apiErrorMessage(query.error, "Không tải được bài tập.")} onRetry={() => void query.refetch()} />
      </div>
    );
  }

  const a = query.data;
  const subs = a.submissions;
  const count = (s: SubmissionStatus) => subs.filter((x) => x.status === s).length;
  const scored = subs.filter((x) => x.score != null);
  const avgScore = scored.length ? scored.reduce((sum, x) => sum + (x.score ?? 0), 0) / scored.length : null;
  const lateSubs = subs.filter((x) => x.status === "LATE_SUBMITTED");
  const unsubmittedSubs = subs.filter((x) => x.status === "NOT_STARTED" || x.status === "IN_PROGRESS" || x.status === "MISSED");
  const lowScoredSubs = scored.filter((x) => (x.score ?? 0) < 5);

  const maxScore = scored.length > 0 ? Math.max(...scored.map((x) => x.score ?? 0)) : null;
  const topStudents = maxScore != null ? scored.filter((x) => x.score === maxScore) : [];
  const minScore = scored.length > 0 ? Math.min(...scored.map((x) => x.score ?? 0)) : null;
  const lowestStudents = minScore != null ? scored.filter((x) => x.score === minScore) : [];

  const earliestFinisher = subs
    .filter((x) => (x.status === "SUBMITTED" || x.status === "LATE_SUBMITTED") && x.submittedAt)
    .sort((x, y) => (x.submittedAt ?? "").localeCompare(y.submittedAt ?? ""))[0];

  const q = normalizeText(search);
  const shown = subs
    .filter((r) => {
      if (statusFilter === "UNSUBMITTED" && !(r.status === "NOT_STARTED" || r.status === "IN_PROGRESS" || r.status === "MISSED")) {
        return false;
      }
      if (statusFilter === "LATE_SUBMITTED" && r.status !== "LATE_SUBMITTED") return false;
      if (statusFilter === "SUBMITTED" && r.status !== "SUBMITTED") return false;
      if (statusFilter === "MISSED" && r.status !== "MISSED") return false;
      if (statusFilter === "LOW_SCORE" && (r.score == null || r.score >= 5)) return false;

      if (scoreBand !== "ALL") {
        const bandDef = SCORE_BAND_DEFS.find((b) => b.key === scoreBand);
        if (bandDef && (r.score == null || !bandDef.test(r.score))) return false;
      }

      if (!q) return true;
      return normalizeText(`${r.fullName} ${r.studentCode ?? ""} ${r.email ?? ""}`).includes(q);
    })
    .sort((x, y) => {
      if (sortBy === "SCORE_DESC") {
        return (y.score ?? -1) - (x.score ?? -1) || x.fullName.localeCompare(y.fullName, "vi");
      }
      if (sortBy === "SCORE_ASC") {
        return (x.score ?? 999) - (y.score ?? 999) || x.fullName.localeCompare(y.fullName, "vi");
      }
      if (sortBy === "LATE_DESC") {
        const lx = x.status === "LATE_SUBMITTED" ? lateDiffMs(x.submittedAt, a.deadline) : -1;
        const ly = y.status === "LATE_SUBMITTED" ? lateDiffMs(y.submittedAt, a.deadline) : -1;
        return ly - lx || (y.submittedAt ?? "").localeCompare(x.submittedAt ?? "");
      }
      if (sortBy === "NAME_ASC") {
        return x.fullName.localeCompare(y.fullName, "vi");
      }
      return (y.submittedAt ?? "").localeCompare(x.submittedAt ?? "") || x.fullName.localeCompare(y.fullName, "vi");
    });

  const totalPages = Math.max(1, Math.ceil(shown.length / size));
  const safePage = Math.min(page, totalPages - 1);
  if (safePage !== page) setPage(safePage);
  const paged = shown.slice(safePage * size, safePage * size + size);

  const cancelled = a.status === "CANCELLED";
  // "Đóng bài" = ARCHIVED o BE: hoc sinh khong lam / nop duoc nua, ket qua van giu.
  const closed = a.status === "ARCHIVED";
  const setOpenState = (open: boolean) =>
    update.mutate(
      { id: a.assignmentId, payload: { status: open ? "ACTIVE" : "ARCHIVED" } },
      {
        onSuccess: () => {
          setCloseOpen(false);
          toast.success(open ? "Đã mở lại bài, học sinh làm tiếp được" : "Đã đóng bài, học sinh không nộp được nữa");
        },
        onError: (err) => toast.error(apiErrorMessage(err, "Không cập nhật được bài tập.")),
      },
    );

  const copyUnsubmittedList = () => {
    if (unsubmittedSubs.length === 0) return;
    if (!navigator.clipboard) {
      toast.error("Trình duyệt không hỗ trợ sao chép");
      return;
    }
    const header = `Nhắc nộp bài: ${a.title} (Lớp ${a.className} · Hạn ${formatLocalDateTime(a.deadline)})`;
    const rowsText = unsubmittedSubs.map(
      (s, idx) => `${idx + 1}. ${s.studentCode ? `${s.studentCode} - ` : ""}${s.fullName} (${SUBMISSION_STATUS_META[s.status]?.label ?? s.status})`,
    );
    navigator.clipboard
      .writeText([header, `Chưa nộp (${unsubmittedSubs.length} học sinh):`, ...rowsText].join("\n"))
      .then(() => toast.success(`Đã sao chép danh sách ${unsubmittedSubs.length} học sinh chưa nộp`))
      .catch(() => toast.error("Không sao chép được danh sách"));
  };

  const jumpToSubmissions = (tab: SubmissionFilterTab, sort?: SortMode) => {
    setScoreBand("ALL");
    setStatusFilter(tab);
    if (sort) setSortBy(sort);
    document.getElementById("submission-list")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const filterTabs: { value: SubmissionFilterTab; label: string; count: number }[] = [
    { value: "ALL", label: "Tất cả", count: subs.length },
    { value: "UNSUBMITTED", label: "Chưa nộp", count: unsubmittedSubs.length },
    { value: "LATE_SUBMITTED", label: "Nộp muộn", count: lateSubs.length },
    { value: "SUBMITTED", label: "Đúng hạn", count: count("SUBMITTED") },
    ...(scored.length > 0 ? [{ value: "LOW_SCORE" as const, label: "Điểm < 5.0", count: lowScoredSubs.length }] : []),
    ...(count("MISSED") > 0 ? [{ value: "MISSED" as const, label: "Bỏ lỡ", count: count("MISSED") }] : []),
  ];

  return (
    <div className="space-y-8">
      {back}

      <Panel>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <ApiAssignmentTypeBadge type={a.assignmentType} />
              <AssignmentStatusBadge status={a.status} />
              {a.status === "ACTIVE" && <DeadlineBadge deadline={a.deadline} />}
            </div>
            <h2 className="archive-title is-plain text-3xl">{a.title}</h2>
            <p className="text-sm text-content-muted">
              <Link href={ROUTES.CLASS_DETAIL(a.classroomId)} className="font-semibold text-content-heading hover:text-[var(--accent-gold)]">
                Lớp {a.className}
              </Link>{" "}
              · {ASSIGNMENT_TYPE_META[a.assignmentType]?.target ?? "Nội dung"}: {a.targetTitle || "—"}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <button type="button" className="btn-line" onClick={() => setEditOpen(true)} disabled={cancelled}>
              <Pencil className="h-4 w-4" aria-hidden="true" /> Sửa / gia hạn
            </button>
            {closed ? (
              <button type="button" className="btn-ink disabled:opacity-60" onClick={() => setOpenState(true)} disabled={update.isPending}>
                <LockOpen className="h-4 w-4" aria-hidden="true" /> Mở lại bài
              </button>
            ) : (
              <button type="button" className="btn-ink disabled:opacity-60" onClick={() => setCloseOpen(true)} disabled={cancelled || update.isPending}>
                <Lock className="h-4 w-4" aria-hidden="true" /> Đóng bài
              </button>
            )}
            <button type="button" className="btn-line text-[var(--accent-danger)]" onClick={() => setCancelOpen(true)} disabled={cancelled}>
              <Ban className="h-4 w-4" aria-hidden="true" /> Hủy bài
            </button>
          </div>
        </div>
        {a.description && <p className="whitespace-pre-line text-sm text-[var(--text-secondary)]">{a.description}</p>}
        <dl className="grid gap-x-6 gap-y-2 border-t border-[var(--border-default)] pt-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-content-muted">Hạn nộp</dt>
            <dd className="font-semibold tabular-nums">{formatLocalDateTime(a.deadline)}</dd>
          </div>
          <div>
            <dt className="text-xs text-content-muted">Yêu cầu</dt>
            <dd>{requirementText(a.assignmentType, a.minRequirement)}</dd>
          </div>
          <div>
            <dt className="text-xs text-content-muted">Trạng thái bài</dt>
            <dd>{ASSIGNMENT_STATUS_META[a.status]?.label ?? a.status}</dd>
          </div>
        </dl>
      </Panel>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile label="Được giao" value={a.totalAssignedStudents} hint="Học sinh đang học trong lớp lúc giao bài" />
        <KpiTile
          label="Đã nộp"
          value={`${a.totalSubmittedStudents}/${a.totalAssignedStudents}`}
          accent="text-[var(--jade)]"
          hint={`Gồm ${count("LATE_SUBMITTED")} bài nộp muộn`}
        />
        <KpiTile
          label="Chưa nộp"
          value={unsubmittedSubs.length}
          hint={`${count("IN_PROGRESS")} đang làm · ${count("NOT_STARTED")} chưa bắt đầu${count("MISSED") ? ` · ${count("MISSED")} bỏ lỡ` : ""}`}
          accent={unsubmittedSubs.length > 0 ? "text-[var(--status-warning)]" : "text-[var(--status-success)]"}
        />
        <KpiTile
          label="Điểm TB (tự chấm)"
          value={avgScore == null ? "—" : avgScore.toFixed(2)}
          accent="text-[var(--men-lam)]"
          hint={`Thang 10 · ${scored.length} bài có điểm`}
        />
      </div>

      {/* Diem nhan cua lop trong bai tap nay */}
      <section aria-label="Điểm nhấn của lớp" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {scored.length > 0 && maxScore != null ? (
          <button
            type="button"
            onClick={() => jumpToSubmissions("ALL", "SCORE_DESC")}
            className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-3.5 text-left transition-colors hover:border-[var(--accent-gold)]"
          >
            <p className="text-xs font-semibold text-[var(--text-tertiary)]">Điểm cao nhất</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-[var(--status-success)]">{maxScore.toFixed(2)}</p>
            <p className="mt-1 truncate text-xs text-content-muted" title={topStudents.map((s) => s.fullName).join(", ")}>
              {previewNames(topStudents)}
            </p>
          </button>
        ) : (
          <div className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-3.5">
            <p className="text-xs font-semibold text-[var(--text-tertiary)]">Nộp sớm nhất</p>
            <p className="mt-1 truncate text-base font-bold text-content-heading">
              {earliestFinisher ? earliestFinisher.fullName : "Chưa có bài nộp"}
            </p>
            <p className="mt-1 text-xs tabular-nums text-content-muted">
              {earliestFinisher ? formatLocalDateTime(earliestFinisher.submittedAt) : "—"}
            </p>
          </div>
        )}

        {scored.length > 0 && minScore != null ? (
          <button
            type="button"
            onClick={() => jumpToSubmissions(lowScoredSubs.length > 0 ? "LOW_SCORE" : "ALL", "SCORE_ASC")}
            className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-3.5 text-left transition-colors hover:border-[var(--accent-gold)]"
          >
            <p className="text-xs font-semibold text-[var(--text-tertiary)]">Điểm thấp nhất · Cần hỗ trợ</p>
            <p className={cn("mt-1 text-xl font-bold tabular-nums", minScore < 5 ? "text-[var(--accent-danger)]" : "text-content-heading")}>
              {minScore.toFixed(2)}
              <span className="ml-1.5 text-xs font-normal text-content-muted">({lowScoredSubs.length} HS &lt; 5.0)</span>
            </p>
            <p className="mt-1 truncate text-xs text-content-muted" title={lowestStudents.map((s) => s.fullName).join(", ")}>
              {previewNames(lowestStudents)}
            </p>
          </button>
        ) : (
          <div className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-3.5">
            <p className="text-xs font-semibold text-[var(--text-tertiary)]">Đúng hạn</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-[var(--status-success)]">{count("SUBMITTED")}</p>
            <p className="mt-1 text-xs text-content-muted">Hoàn thành trước hạn nộp</p>
          </div>
        )}

        <button
          type="button"
          onClick={() => jumpToSubmissions("LATE_SUBMITTED", "LATE_DESC")}
          className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-3.5 text-left transition-colors hover:border-[var(--accent-gold)]"
        >
          <p className="text-xs font-semibold text-[var(--text-tertiary)]">Học sinh nộp muộn</p>
          <p className={cn("mt-1 text-xl font-bold tabular-nums", lateSubs.length > 0 ? "text-[var(--status-warning)]" : "text-content-heading")}>
            {lateSubs.length}
          </p>
          <p className="mt-1 truncate text-xs text-content-muted" title={lateSubs.map((s) => s.fullName).join(", ")}>
            {lateSubs.length > 0 ? previewNames(lateSubs) : "Không có học sinh nộp muộn"}
          </p>
        </button>

        <div className="flex flex-col justify-between rounded-sm border border-border-card bg-[var(--bg-surface)] p-3.5">
          <button
            type="button"
            onClick={() => jumpToSubmissions("UNSUBMITTED")}
            className="text-left"
          >
            <p className="text-xs font-semibold text-[var(--text-tertiary)]">Chưa hoàn thành</p>
            <p className={cn("mt-1 text-xl font-bold tabular-nums", unsubmittedSubs.length > 0 ? "text-[var(--accent-danger)]" : "text-[var(--status-success)]")}>
              {unsubmittedSubs.length}
            </p>
          </button>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="truncate text-xs text-content-muted">
              {unsubmittedSubs.length > 0 ? previewNames(unsubmittedSubs, 1) : "Cả lớp đã hoàn thành"}
            </span>
            {unsubmittedSubs.length > 0 && (
              <button type="button" onClick={copyUnsubmittedList} className="archive-link shrink-0 text-xs">
                <Copy className="h-3 w-3" aria-hidden="true" /> Sao chép DS
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Pho diem */}
      {scored.length > 0 && (
        <section aria-label="Phổ điểm" className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-content-heading">Phổ điểm ({scored.length} bài đã chấm)</p>
            {scoreBand !== "ALL" && (
              <button type="button" className="archive-link text-xs" onClick={() => setScoreBand("ALL")}>
                Hiển thị tất cả mức điểm
              </button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SCORE_BAND_DEFS.map((band) => {
              const bandCount = scored.filter((x) => x.score != null && band.test(x.score)).length;
              const pct = scored.length > 0 ? Math.round((bandCount / scored.length) * 100) : 0;
              const active = scoreBand === band.key;
              return (
                <button
                  key={band.key}
                  type="button"
                  onClick={() => setScoreBand(active ? "ALL" : band.key)}
                  className={cn(
                    "rounded-sm border p-3 text-left transition-colors",
                    active
                      ? "border-[var(--accent-gold)] bg-[var(--accent-gold-active-bg)]"
                      : "border-[var(--border-default)] hover:border-[var(--border-strong)]",
                  )}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-content-heading">
                      {band.label} <span className="font-normal text-content-muted">({band.rangeLabel})</span>
                    </span>
                    <span className={cn("text-sm font-bold tabular-nums", band.textClass)}>
                      {bandCount} <span className="text-xs font-normal text-content-muted">({pct}%)</span>
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-[var(--status-neutral-bg)]">
                    <svg className="block h-full w-full" aria-hidden="true">
                      <rect width={`${pct}%`} height="100%" className={band.barClass} />
                    </svg>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div id="submission-list" className="scroll-mt-6 space-y-4">
        <SectionHeading
          title="Bài nộp của học sinh"
          description="Điểm do hệ thống tự chấm theo thang 10 khi học sinh nộp bài."
          actions={
            <button
              type="button"
              className="btn-line"
              disabled={shown.length === 0}
              onClick={() => exportSubmissionsCsv(a, shown)}
            >
              <Download className="h-4 w-4" aria-hidden="true" /> Xuất CSV ({shown.length})
            </button>
          }
        />

        <SegmentedFilter
          variant="pills"
          label="Lọc trạng thái bài nộp"
          value={statusFilter}
          onChange={(v) => {
            setScoreBand("ALL");
            setStatusFilter(v);
          }}
          options={filterTabs}
        />

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <SearchInput value={search} onChange={setSearch} placeholder="Tìm học sinh, mã HS, email..." />
          <div className="flex flex-wrap items-center gap-2">
            <StaffFormSelect
              value={sortBy}
              onValueChange={(v) => setSortBy(v as SortMode)}
              options={SORT_OPTIONS}
              searchable={false}
              className="w-full sm:w-[190px]"
            />
          </div>
        </div>

        <SubmissionTable rows={paged} assignmentType={a.assignmentType} deadline={a.deadline} />

        {shown.length > 0 && (
          <TablePagination
            pageIndex={safePage}
            pageSize={size}
            total={shown.length}
            pageSizeOptions={PAGE_SIZES}
            onPageChange={setPage}
            onPageSizeChange={(n) => {
              setSize(n);
              setPage(0);
            }}
          />
        )}
      </div>

      <EditAssignmentDialog open={editOpen} onOpenChange={setEditOpen} assignment={a} />

      <ConfirmDialog
        open={closeOpen}
        onOpenChange={setCloseOpen}
        variant="warning"
        title="Đóng bài ngay?"
        description={`Học sinh lớp ${a.className} sẽ không làm hay nộp bài này được nữa. Bài đã nộp và điểm vẫn giữ nguyên; bạn có thể mở lại sau.`}
        confirmLabel="Đóng bài"
        cancelLabel="Thôi"
        isPending={update.isPending}
        onConfirm={() => setOpenState(false)}
      />

      <ConfirmDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        variant="danger"
        title="Hủy bài tập?"
        description={`Học sinh lớp ${a.className} sẽ không còn thấy “${a.title}” và không nộp được nữa. Bạn vẫn xem lại được bài này cùng ${a.totalSubmittedStudents} bài đã nộp và điểm trong mục “Đã hủy”. Nếu chỉ muốn ngừng nhận bài mà học sinh vẫn xem được, hãy dùng “Đóng bài”.`}
        confirmLabel="Hủy bài tập"
        cancelLabel="Đóng"
        isPending={cancel.isPending}
        onConfirm={() =>
          cancel.mutate(a.assignmentId, {
            onSuccess: () => {
              toast.success("Đã hủy bài tập. Bạn vẫn xem lại được trong mục “Đã hủy”.");
              setCancelOpen(false);
              router.push(`${ROUTES.TEACHING.ASSIGNMENTS}?classId=${encodeURIComponent(a.classroomId)}`);
            },
            onError: (err) => toast.error(apiErrorMessage(err, "Không hủy được bài tập.")),
          })
        }
      />
    </div>
  );
}

/* ───────────────────────── Submissions ───────────────────────── */
function SubmissionTable({
  rows,
  assignmentType,
  deadline,
}: {
  rows: SubmissionItem[];
  assignmentType: AssignmentGradebook["assignmentType"];
  deadline: string;
}) {
  // Messages only count for a chat assignment and reading time only for a reading one; a test shows neither.
  const columns = React.useMemo<ColumnDef<SubmissionItem, unknown>[]>(
    () => [
      {
        accessorKey: "fullName",
        header: "Học sinh",
        cell: ({ row }) => (
          <div>
            <span className="font-semibold text-content-heading">{row.original.fullName}</span>
            {row.original.email && <span className="block text-xs text-content-muted">{row.original.email}</span>}
          </div>
        ),
      },
      {
        accessorKey: "studentCode",
        header: "Mã HS",
        cell: ({ row }) => <span className="tabular-nums text-content-muted">{row.original.studentCode || "—"}</span>,
      },
      { accessorKey: "status", header: "Trạng thái", cell: ({ row }) => <ApiSubmissionStatusBadge status={row.original.status} /> },
      {
        accessorKey: "score",
        header: "Điểm",
        cell: ({ row }) =>
          row.original.score == null ? (
            <span className="text-content-subtle">—</span>
          ) : (
            <span className={cn("font-bold tabular-nums", scoreClass(row.original.score))}>{row.original.score.toFixed(2)}</span>
          ),
      },
      ...(assignmentType === "AI_CHAT_ROLEPLAY"
        ? [
            {
              accessorKey: "messageCount",
              header: "Tin nhắn",
              cell: ({ row }) => <span className="tabular-nums">{row.original.messageCount ?? "—"}</span>,
            } satisfies ColumnDef<SubmissionItem, unknown>,
          ]
        : []),
      ...(assignmentType === "CONTEXT_READING"
        ? [
            {
              accessorKey: "readingDurationSeconds",
              header: "Thời gian đọc",
              cell: ({ row }) => <span className="tabular-nums">{formatDuration(row.original.readingDurationSeconds)}</span>,
            } satisfies ColumnDef<SubmissionItem, unknown>,
          ]
        : []),
      {
        accessorKey: "startedAt",
        header: "Bắt đầu",
        cell: ({ row }) => <span className="tabular-nums text-content-muted">{formatLocalDateTime(row.original.startedAt)}</span>,
      },
      {
        accessorKey: "submittedAt",
        header: "Nộp lúc",
        cell: ({ row }) => {
          const lateText =
            row.original.status === "LATE_SUBMITTED"
              ? formatLateBy(row.original.submittedAt, deadline)
              : null;
          return (
            <div className="tabular-nums">
              <span className="text-content-muted">{formatLocalDateTime(row.original.submittedAt)}</span>
              {lateText && <span className="block text-xs font-medium text-[var(--status-warning)]">{lateText}</span>}
            </div>
          );
        },
      },
    ],
    [assignmentType, deadline],
  );
  return <StaffDataTable columns={columns} data={rows} emptyMessage="Không có học sinh phù hợp." />;
}

/* ───────────────────────── Edit / extend ───────────────────────── */

function EditAssignmentDialog({
  open,
  onOpenChange,
  assignment,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  assignment: AssignmentGradebook;
}) {
  const update = useUpdateAssignment();
  const a = assignment;
  const initial = React.useMemo(
    () => ({
      title: a.title,
      description: a.description ?? "",
      deadline: toDateTimeInput(a.deadline),
      minRequirement: a.minRequirement != null ? String(a.minRequirement) : "",
    }),
    [a],
  );
  const [form, setForm] = React.useState(initial);
  const [lastOpen, setLastOpen] = React.useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) setForm(initial);
  }

  const isQuiz = a.assignmentType === "QUIZ_TEST";
  const deadlineChanged = form.deadline !== initial.deadline;
  const min = form.minRequirement.trim() === "" ? null : Number(form.minRequirement);
  const errors = {
    title: form.title.trim().length < 3 || form.title.trim().length > 255 ? "Tên bài từ 3 đến 255 ký tự" : null,
    deadline: !deadlineChanged
      ? null
      : !form.deadline
        ? "Chọn hạn nộp"
        : isPastDeadline(fromDateTimeInput(form.deadline))
          ? "Hạn nộp mới phải ở tương lai"
          : null,
    minRequirement: !isQuiz && min !== null && !(Number.isInteger(min) && min > 0) ? "Nhập số nguyên lớn hơn 0" : null,
  };
  const hasError = Object.values(errors).some(Boolean);

  const save = () => {
    if (hasError) return;
    // Chi gui truong da doi: BE tu choi deadline o qua khu ke ca khi khong doi.
    const payload: UpdateAssignmentPayload = {};
    if (form.title.trim() !== initial.title) payload.title = form.title.trim();
    if (form.description !== initial.description) payload.description = form.description;
    if (deadlineChanged) payload.deadline = fromDateTimeInput(form.deadline);
    if (!isQuiz && min !== null && form.minRequirement !== initial.minRequirement) payload.minRequirement = min;
    if (Object.keys(payload).length === 0) {
      onOpenChange(false);
      return;
    }
    update.mutate(
      { id: a.assignmentId, payload },
      {
        onSuccess: () => {
          toast.success(
            payload.deadline && payload.deadline > a.deadline ? `Đã gia hạn đến ${formatLocalDateTime(payload.deadline)}` : "Đã cập nhật bài tập",
          );
          onOpenChange(false);
        },
        onError: (err) => toast.error(apiErrorMessage(err, "Không cập nhật được bài tập.")),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !update.isPending && onOpenChange(v)}>
      <DialogContent className={cn(DIALOG_CLASS, "sm:max-w-lg")}>
        <DialogHeader>
          <DialogTitle className={DIALOG_TITLE_CLASS}>Sửa bài tập</DialogTitle>
          <DialogDescription className="text-content-muted">
            Gia hạn sẽ chuyển các bài “nộp muộn” (nộp trước hạn mới) thành “đã nộp”.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Tên bài tập" required error={errors.title}>
            <StaffFormInput value={form.title} maxLength={255} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} />
          </Field>
          <Field label="Mô tả / lời dặn">
            <StaffFormTextarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} className="min-h-[100px]" />
          </Field>
          <Field label="Hạn nộp" required error={errors.deadline} hint={`Hiện tại: ${formatLocalDateTime(a.deadline)}`} htmlFor="edit-due">
            <DateTimeInput component={StaffFormInput} id="edit-due" value={form.deadline} onValueChange={(v) => setForm((f) => ({ ...f, deadline: v }))} min={todayIso()} />
          </Field>
          {!isQuiz && (
            <Field
              label={a.assignmentType === "AI_CHAT_ROLEPLAY" ? "Số tin nhắn tối thiểu" : "Thời gian đọc tối thiểu (giây)"}
              error={errors.minRequirement}
              hint={min && min > 0 && a.assignmentType === "CONTEXT_READING" ? `= ${formatDuration(min)}` : undefined}
              htmlFor="edit-min"
            >
              <StaffFormInput
                id="edit-min"
                type="number"
                min={1}
                step={1}
                value={form.minRequirement}
                onChange={(e) => setForm((f) => ({ ...f, minRequirement: e.target.value }))}
              />
            </Field>
          )}
        </div>
        <DialogFooter className="gap-2">
          <button type="button" className="btn-line" onClick={() => onOpenChange(false)} disabled={update.isPending}>
            Hủy
          </button>
          <button type="button" className="btn-crimson" onClick={save} disabled={update.isPending}>
            {update.isPending ? "Đang lưu..." : "Lưu thay đổi"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
