"use client";

// So diem bai tap tren API that: GET/PUT/DELETE /teacher/assignments/{id}.
import * as React from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowLeft, Ban, Copy, Download, Eye, Loader2, Lock, LockOpen, Pencil, RotateCcw, ShieldAlert, ShieldCheck } from "lucide-react";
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
import {
  CompletionResultBadge,
  effectiveAcademicScore,
  evaluateCompletionResult,
  isGradedAssignmentType,
} from "@/components/saas/student-assignment-card";
import { ROUTES } from "@/constants/routes";
import { apiErrorMessage, apiErrorStatus } from "@/features/saas/hooks-api";
import {
  useAssignmentGradebook,
  useCancelAssignment,
  useInvalidateSubmission,
  useRestoreSubmission,
  useSubmissionAntiCheatLogs,
  useUpdateAssignment,
} from "@/features/saas/hooks-assignment-api";
import type { AntiCheatEventType, AssignmentGradebook, SubmissionItem, SubmissionStatus, UpdateAssignmentPayload } from "@/services/assignment.service";
import { cn } from "@/lib/utils/cn";
import { DateTimeInput, todayIso } from "@/components/ui/date-input";
import {
  QUIZ_TIME_LIMIT_DEFAULT_SECONDS,
  QuizTimeLimitInput,
} from "@/components/quiz/quiz-time-limit-input";
import { BattleMapCompareView } from "@/components/historical-map/BattleMapCompareView";
import { isGradableMap } from "@/components/historical-map/battle-map-scoring";
import { isBattleMap, type BattleMap } from "@/components/historical-map/battle-map.types";
import { useEventDetail } from "@/features/events/hooks";
import { useTeacherLocalContent } from "@/features/saas/hooks-local-content";

const PAGE_SIZES = [10, 20, 50];

type SubmissionFilterTab = "ALL" | "UNSUBMITTED" | "LATE_SUBMITTED" | "SUBMITTED" | "VIOLATION" | "INVALIDATED" | "LOW_SCORE" | "MISSED";
type ScoreBandFilter = "ALL" | "HIGH" | "GOOD" | "PASS" | "LOW";
type SortMode = "SUBMITTED_DESC" | "VIOLATION_DESC" | "SCORE_DESC" | "SCORE_ASC" | "LATE_DESC" | "NAME_ASC";

const SORT_OPTIONS: { value: SortMode; label: string }[] = [
  { value: "SUBMITTED_DESC", label: "Nộp mới nhất" },
  { value: "VIOLATION_DESC", label: "Vi phạm nhiều nhất" },
  { value: "SCORE_DESC", label: "Điểm cao → thấp" },
  { value: "SCORE_ASC", label: "Điểm thấp → cao" },
  { value: "LATE_DESC", label: "Nộp muộn nhất" },
  { value: "NAME_ASC", label: "Tên A → Z" },
];

const ANTI_CHEAT_EVENT_LABEL: Record<AntiCheatEventType, string> = {
  TAB_SWITCH: "Chuyển tab khác",
  WINDOW_BLUR: "Rời cửa sổ trình duyệt",
  PAGE_LEAVE: "Đóng/rời trang khi đang làm",
};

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

function getSubScore(assignment: Pick<AssignmentGradebook, "assignmentType">, s: SubmissionItem): number | null {
  return effectiveAcademicScore({
    assignmentType: assignment.assignmentType,
    score: s.score,
    examScore: s.examScore,
    status: s.status,
  });
}

function getSubOutcome(assignment: Pick<AssignmentGradebook, "assignmentType" | "minRequirement">, s: SubmissionItem) {
  return evaluateCompletionResult({
    assignmentType: assignment.assignmentType,
    status: s.status,
    minRequirement: assignment.minRequirement,
    readingDurationSeconds: s.readingDurationSeconds,
    mapAccuracyPercent: s.mapAccuracyPercent,
    vnCompletedNodesCount: s.vnCompletedNodesCount,
    vnEndNodeId: s.vnEndNodeId,
    score: s.score,
  });
}

function exportSubmissionsCsv(assignment: AssignmentGradebook, rows: SubmissionItem[]) {
  const isGraded = isGradedAssignmentType(assignment.assignmentType);
  const scoreHeader = isGraded
    ? assignment.assignmentType === "AI_CHAT_ROLEPLAY"
      ? "Điểm vấn đáp (thang 10)"
      : "Điểm (thang 10)"
    : "Kết quả";
  const headers = [
    "Mã HS",
    "Họ và tên",
    "Email",
    "Trạng thái",
    scoreHeader,
    "Thời gian trễ",
    ...(assignment.assignmentType === "AI_CHAT_ROLEPLAY" ? ["Bước 1 (Lượt chat)", "Vấn đáp (Đúng/Một phần/Tổng)"] : []),
    ...(assignment.assignmentType === "CONTEXT_READING" || assignment.assignmentType === "VISUAL_NOVEL_READING" ? ["Thời gian đọc"] : []),
    ...(assignment.assignmentType === "BATTLE_MAP_MEMORY" ? ["Độ chính xác bản đồ (%)", "Số lần so sánh thử"] : []),
    ...(assignment.assignmentType === "VISUAL_NOVEL_READING" ? ["Số bước VN", "Quiz VN (Đúng/Tổng)"] : []),
    "Bắt đầu",
    "Nộp lúc",
    "Số lần rời tab (>2s)",
    "Tổng thời gian rời tab",
    "Lý do hủy bài",
  ];
  const lines = [
    headers.map(csvCell).join(","),
    ...rows.map((r) => {
      const statusLabel = SUBMISSION_STATUS_META[r.status]?.label ?? r.status;
      const lateText = r.status === "LATE_SUBMITTED" ? (formatLateBy(r.submittedAt, assignment.deadline) ?? "") : "";
      const gradedScore = isGraded ? getSubScore(assignment, r) : null;
      const outcome = !isGraded ? getSubOutcome(assignment, r) : null;
      const resultCell = isGraded
        ? gradedScore != null
          ? gradedScore.toFixed(2)
          : ""
        : outcome === "PASS"
          ? "Đạt"
          : outcome === "FAIL"
            ? "Chưa đạt"
            : outcome === "EXEMPTED"
              ? "Được miễn"
              : "";
      const rowValues: unknown[] = [
        r.studentCode ?? "",
        r.fullName,
        r.email ?? "",
        statusLabel,
        resultCell,
        lateText,
        ...(assignment.assignmentType === "AI_CHAT_ROLEPLAY"
          ? [
              r.messageCount ?? "",
              r.examTotalQuestions ? `${r.examCorrectCount ?? 0}/${r.examPartialCount ?? 0}/${r.examTotalQuestions}` : "",
            ]
          : []),
        ...(assignment.assignmentType === "CONTEXT_READING" || assignment.assignmentType === "VISUAL_NOVEL_READING"
          ? [formatDuration(r.readingDurationSeconds)]
          : []),
        ...(assignment.assignmentType === "BATTLE_MAP_MEMORY"
          ? [
              r.mapAccuracyPercent != null ? `${r.mapAccuracyPercent.toFixed(1)}%` : "",
              r.mapCompareCount != null ? `${r.mapCompareCount}/3` : "",
            ]
          : []),
        ...(assignment.assignmentType === "VISUAL_NOVEL_READING"
          ? [
              r.vnCompletedNodesCount ?? "",
              r.vnQuizTotalCount ? `${r.vnQuizCorrectCount ?? 0}/${r.vnQuizTotalCount}` : "",
            ]
          : []),
        formatLocalDateTime(r.startedAt),
        formatLocalDateTime(r.submittedAt),
        r.tabSwitchCount ?? 0,
        (r.totalAwaySeconds ?? 0) > 0 ? formatDuration(r.totalAwaySeconds) : "0 giây",
        r.invalidationReason ?? "",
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
  const [logsTarget, setLogsTarget] = React.useState<SubmissionItem | null>(null);
  const [invalidateTarget, setInvalidateTarget] = React.useState<SubmissionItem | null>(null);
  const [restoreTarget, setRestoreTarget] = React.useState<SubmissionItem | null>(null);
  const [mapReviewTarget, setMapReviewTarget] = React.useState<SubmissionItem | null>(null);
  const restore = useRestoreSubmission();

  const isMapAssignment = query.data?.assignmentType === "BATTLE_MAP_MEMORY";
  const targetId = query.data?.targetId;
  const teacherLocal = useTeacherLocalContent(Boolean(isMapAssignment));
  const localMapContext = React.useMemo(
    () => (isMapAssignment && targetId ? teacherLocal.contexts.find((c) => c.id === targetId) ?? null : null),
    [isMapAssignment, targetId, teacherLocal.contexts],
  );
  const globalMapEvent = useEventDetail(
    isMapAssignment && targetId && !teacherLocal.isLoading && !localMapContext ? targetId : undefined,
  );
  const gradableBattleMap = React.useMemo<BattleMap | null>(() => {
    const bm = localMapContext?.battleMap ?? globalMapEvent.data?.battleMap;
    return isBattleMap(bm) && isGradableMap(bm) ? bm : null;
  }, [localMapContext, globalMapEvent.data]);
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
  const isGraded = isGradedAssignmentType(a.assignmentType);
  const count = (s: SubmissionStatus) => subs.filter((x) => x.status === s).length;
  const scored = isGraded ? subs.filter((x) => getSubScore(a, x) != null) : [];
  const avgScore = scored.length ? scored.reduce((sum, x) => sum + (getSubScore(a, x) ?? 0), 0) / scored.length : null;
  const passSubs = !isGraded ? subs.filter((x) => getSubOutcome(a, x) === "PASS") : [];
  const failSubs = !isGraded ? subs.filter((x) => getSubOutcome(a, x) === "FAIL") : [];
  const lateSubs = subs.filter((x) => x.status === "LATE_SUBMITTED");
  const unsubmittedSubs = subs.filter((x) => x.status === "NOT_STARTED" || x.status === "IN_PROGRESS" || x.status === "MISSED");
  const flaggedSubs = subs.filter((x) => (x.tabSwitchCount ?? 0) > 0 || x.hasViolation);
  const invalidatedSubs = subs.filter((x) => x.status === "INVALIDATED");
  const lowScoredSubs = isGraded ? scored.filter((x) => (getSubScore(a, x) ?? 0) < 5) : [];

  const maxScore = scored.length > 0 ? Math.max(...scored.map((x) => getSubScore(a, x) ?? 0)) : null;
  const topStudents = maxScore != null ? scored.filter((x) => getSubScore(a, x) === maxScore) : [];
  const minScore = scored.length > 0 ? Math.min(...scored.map((x) => getSubScore(a, x) ?? 0)) : null;
  const lowestStudents = minScore != null ? scored.filter((x) => getSubScore(a, x) === minScore) : [];

  const q = normalizeText(search);
  const shown = subs
    .filter((r) => {
      if (statusFilter === "UNSUBMITTED" && !(r.status === "NOT_STARTED" || r.status === "IN_PROGRESS" || r.status === "MISSED")) {
        return false;
      }
      if (statusFilter === "LATE_SUBMITTED" && r.status !== "LATE_SUBMITTED") return false;
      if (statusFilter === "SUBMITTED" && r.status !== "SUBMITTED") return false;
      if (statusFilter === "VIOLATION" && !((r.tabSwitchCount ?? 0) > 0 || r.hasViolation)) return false;
      if (statusFilter === "INVALIDATED" && r.status !== "INVALIDATED") return false;
      if (statusFilter === "MISSED" && r.status !== "MISSED") return false;
      const rScore = isGraded ? getSubScore(a, r) : null;
      if (statusFilter === "LOW_SCORE" && (rScore == null || rScore >= 5)) return false;

      if (isGraded && scoreBand !== "ALL") {
        const bandDef = SCORE_BAND_DEFS.find((b) => b.key === scoreBand);
        if (bandDef && (rScore == null || !bandDef.test(rScore))) return false;
      }

      if (!q) return true;
      return normalizeText(`${r.fullName} ${r.studentCode ?? ""} ${r.email ?? ""}`).includes(q);
    })
    .sort((x, y) => {
      if (sortBy === "VIOLATION_DESC") {
        return (
          (y.tabSwitchCount ?? 0) - (x.tabSwitchCount ?? 0) ||
          (y.totalAwaySeconds ?? 0) - (x.totalAwaySeconds ?? 0) ||
          x.fullName.localeCompare(y.fullName, "vi")
        );
      }
      if (sortBy === "SCORE_DESC" && isGraded) {
        return (getSubScore(a, y) ?? -1) - (getSubScore(a, x) ?? -1) || x.fullName.localeCompare(y.fullName, "vi");
      }
      if (sortBy === "SCORE_ASC" && isGraded) {
        return (getSubScore(a, x) ?? 999) - (getSubScore(a, y) ?? 999) || x.fullName.localeCompare(y.fullName, "vi");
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
    ...(flaggedSubs.length > 0 ? [{ value: "VIOLATION" as const, label: "Nghi vấn gian lận", count: flaggedSubs.length }] : []),
    ...(invalidatedSubs.length > 0 ? [{ value: "INVALIDATED" as const, label: "Đã hủy bài", count: invalidatedSubs.length }] : []),
    ...(isGraded && scored.length > 0 ? [{ value: "LOW_SCORE" as const, label: "Điểm < 5.0", count: lowScoredSubs.length }] : []),
    ...(count("MISSED") > 0 ? [{ value: "MISSED" as const, label: "Bỏ lỡ", count: count("MISSED") }] : []),
  ];
  const sortOptions = isGraded
    ? SORT_OPTIONS
    : SORT_OPTIONS.filter((o) => o.value !== "SCORE_DESC" && o.value !== "SCORE_ASC");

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
        <dl className="grid gap-x-6 gap-y-2 border-t border-[var(--border-default)] pt-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-content-muted">Hạn nộp</dt>
            <dd className="font-semibold tabular-nums">{formatLocalDateTime(a.deadline)}</dd>
          </div>
          <div>
            <dt className="text-xs text-content-muted">Yêu cầu</dt>
            <dd>{requirementText(a.assignmentType, a.minRequirement, a.examQuestionCount, a.timeLimitSeconds)}</dd>
          </div>
          {/* The status is the badge above the title; repeating it here was noise. */}
        </dl>
      </Panel>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile framed label="Được giao" value={a.totalAssignedStudents} hint="Học sinh đang học trong lớp lúc giao bài" />
        <KpiTile
          framed
          label="Đã nộp"
          value={`${a.totalSubmittedStudents}/${a.totalAssignedStudents}`}
          accent="text-[var(--jade)]"
          hint={`Gồm ${count("LATE_SUBMITTED")} bài nộp muộn`}
        />
        <KpiTile
          framed
          label="Chưa nộp"
          value={unsubmittedSubs.length}
          hint={
            <span className="flex flex-wrap items-center gap-x-2">
              <span>{`${count("IN_PROGRESS")} đang làm · ${count("NOT_STARTED")} chưa bắt đầu${count("MISSED") ? ` · ${count("MISSED")} bỏ lỡ` : ""}`}</span>
              {unsubmittedSubs.length > 0 && (
                <button type="button" onClick={copyUnsubmittedList} className="archive-link text-xs">
                  <Copy className="h-3 w-3" aria-hidden="true" /> Sao chép DS
                </button>
              )}
            </span>
          }
          accent={unsubmittedSubs.length > 0 ? "text-[var(--status-warning)]" : "text-[var(--status-success)]"}
        />
        {isGraded ? (
          <KpiTile
            framed
            label={a.assignmentType === "AI_CHAT_ROLEPLAY" ? "Điểm TB vấn đáp" : "Điểm TB (tự chấm)"}
            value={avgScore == null ? "—" : avgScore.toFixed(2)}
            accent="text-[var(--men-lam)]"
            hint={`Thang 10 · ${scored.length} bài có điểm`}
          />
        ) : (
          <KpiTile
            framed
            label="Tỷ lệ Đạt"
            value={`${passSubs.length}/${a.totalAssignedStudents}`}
            accent={
              passSubs.length === a.totalAssignedStudents && a.totalAssignedStudents > 0
                ? "text-[var(--status-success)]"
                : "text-[var(--men-lam)]"
            }
            hint={`${passSubs.length} Đạt · ${failSubs.length} Chưa đạt (mức chặt)`}
          />
        )}
      </div>

      {/* Diem nhan cua lop: only once someone has submitted; before that it just repeated the row above. */}
      {(a.totalSubmittedStudents > 0 || (!isGraded && failSubs.length > 0)) && (
      <section aria-label="Điểm nhấn của lớp" className="grid gap-3 sm:grid-cols-3">
        {isGraded ? (
          scored.length > 0 && maxScore != null ? (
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
              <p className="text-xs font-semibold text-[var(--text-tertiary)]">Đúng hạn</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-[var(--status-success)]">{count("SUBMITTED")}</p>
              <p className="mt-1 text-xs text-content-muted">Hoàn thành trước hạn nộp</p>
            </div>
          )
        ) : (
          <div className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-3.5">
            <p className="text-xs font-semibold text-[var(--text-tertiary)]">Học sinh Đạt</p>
            <p className="mt-1 text-xl font-bold tabular-nums text-[var(--status-success)]">{passSubs.length}</p>
            <p className="mt-1 truncate text-xs text-content-muted" title={passSubs.map((s) => s.fullName).join(", ")}>
              {passSubs.length > 0 ? previewNames(passSubs) : "Chưa có học sinh đạt ngưỡng"}
            </p>
          </div>
        )}

        {isGraded ? (
          scored.length > 0 && minScore != null ? (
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
              <p className="text-xs font-semibold text-[var(--text-tertiary)]">Chưa có điểm</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-content-heading">{unsubmittedSubs.length}</p>
              <p className="mt-1 text-xs text-content-muted">Chờ học sinh hoàn thành</p>
            </div>
          )
        ) : (
          <div className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-3.5">
            <p className="text-xs font-semibold text-[var(--text-tertiary)]">Chưa đạt / Cần nhắc</p>
            <p className={cn("mt-1 text-xl font-bold tabular-nums", failSubs.length > 0 ? "text-[var(--accent-danger)]" : "text-content-heading")}>
              {failSubs.length}
            </p>
            <p className="mt-1 truncate text-xs text-content-muted" title={failSubs.map((s) => s.fullName).join(", ")}>
              {failSubs.length > 0 ? previewNames(failSubs) : "Không có học sinh chưa đạt"}
            </p>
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

      </section>
      )}

      {/* Pho diem (chi hien cho nhom bai danh gia hoc luc) */}
      {isGraded && scored.length > 0 && (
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
          description={
            isGraded
              ? a.assignmentType === "AI_CHAT_ROLEPLAY"
                ? "Điểm thang 10 lấy 100% từ kết quả Vấn đáp Bước 2."
                : "Điểm do hệ thống tự chấm theo thang 10 khi học sinh nộp bài."
              : "Bài chuyên cần đánh giá Đạt / Chưa đạt theo mức chặt (không tính vào điểm TB học lực)."
          }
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
              options={sortOptions}
              searchable={false}
              className="w-full sm:w-[190px]"
            />
          </div>
        </div>

        {flaggedSubs.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-sm">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-danger)]" aria-hidden="true" />
              <div>
                <p className="font-semibold text-[var(--accent-danger)]">
                  Phát hiện {flaggedSubs.length} học sinh rời khỏi màn hình làm bài quá 2 giây
                </p>
                <p className="text-xs text-content-muted">
                  Bấm vào nhãn cảnh báo ở cột “Giám sát” để xem lịch sử từng lần rời tab, sau đó tự cân nhắc bấm “Hủy bài” (đặt điểm về 0.00) nếu xác định gian lận.
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn-line !py-1.5 !text-xs text-[var(--accent-danger)]"
              onClick={() => jumpToSubmissions("VIOLATION", "VIOLATION_DESC")}
            >
              Lọc danh sách nghi vấn ({flaggedSubs.length})
            </button>
          </div>
        )}

        <SubmissionTable
          rows={paged}
          assignmentType={a.assignmentType}
          minRequirement={a.minRequirement}
          deadline={a.deadline}
          canReviewMap={Boolean(gradableBattleMap)}
          onReviewMap={setMapReviewTarget}
          onViewLogs={setLogsTarget}
          onInvalidate={setInvalidateTarget}
          onRestore={setRestoreTarget}
        />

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

      {mapReviewTarget &&
        gradableBattleMap &&
        mapReviewTarget.mapResult &&
        isBattleMap(mapReviewTarget.mapAttempt) &&
        typeof document !== "undefined" &&
        createPortal(
          <BattleMapCompareView
            title={`${a.targetTitle ?? a.title} · ${mapReviewTarget.fullName}`}
            answer={gradableBattleMap}
            attempt={mapReviewTarget.mapAttempt}
            score={mapReviewTarget.mapResult}
            assignmentMeta={{
              compareCount: mapReviewTarget.mapCompareCount ?? 0,
              maxCompareCount: 3,
              penaltyPerCompare: 1,
              finalScore: mapReviewTarget.score,
              reviewMode: true,
            }}
            onContinue={() => setMapReviewTarget(null)}
            onClose={() => setMapReviewTarget(null)}
          />,
          document.body,
        )}

      <EditAssignmentDialog open={editOpen} onOpenChange={setEditOpen} assignment={a} />

      <AntiCheatLogsDialog
        assignmentId={a.assignmentId}
        submission={logsTarget}
        onClose={() => setLogsTarget(null)}
        onRequestInvalidate={(sub) => {
          setLogsTarget(null);
          setInvalidateTarget(sub);
        }}
      />

      <InvalidateSubmissionDialog
        assignmentId={a.assignmentId}
        submission={invalidateTarget}
        onClose={() => setInvalidateTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(restoreTarget)}
        onOpenChange={(open) => !open && setRestoreTarget(null)}
        variant="warning"
        title="Khôi phục bài làm?"
        description={
          restoreTarget
            ? `Bài làm của ${restoreTarget.fullName} sẽ được khôi phục về trạng thái trước đó${restoreTarget.originalScore != null ? ` với điểm gốc ${restoreTarget.originalScore.toFixed(2)}` : ""}.`
            : ""
        }
        confirmLabel="Khôi phục điểm"
        cancelLabel="Đóng"
        isPending={restore.isPending}
        onConfirm={() => {
          if (!restoreTarget) return;
          restore.mutate(
            { assignmentId: a.assignmentId, submissionId: restoreTarget.submissionId },
            {
              onSuccess: () => {
                toast.success(`Đã khôi phục bài làm của ${restoreTarget.fullName}`);
                setRestoreTarget(null);
              },
              onError: (err) => toast.error(apiErrorMessage(err, "Không khôi phục được bài làm.")),
            },
          );
        }}
      />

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
        title="Hủy bài tập này?"
        description={`Học sinh lớp ${a.className} sẽ không còn thấy “${a.title}” và không nộp được nữa. Không hoàn tác được. Nếu chỉ muốn ngừng nhận bài mà học sinh vẫn xem được, hãy dùng “Đóng bài”.`}
        confirmLabel="Hủy bài tập"
        cancelLabel="Giữ lại"
        isPending={cancel.isPending}
        onConfirm={() =>
          cancel.mutate(a.assignmentId, {
            onSuccess: () => {
              toast.success("Đã hủy bài tập.");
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
  minRequirement,
  deadline,
  canReviewMap = false,
  onReviewMap,
  onViewLogs,
  onInvalidate,
  onRestore,
}: {
  rows: SubmissionItem[];
  assignmentType: AssignmentGradebook["assignmentType"];
  minRequirement: number | null;
  deadline: string;
  canReviewMap?: boolean;
  onReviewMap?: (item: SubmissionItem) => void;
  onViewLogs: (item: SubmissionItem) => void;
  onInvalidate: (item: SubmissionItem) => void;
  onRestore: (item: SubmissionItem) => void;
}) {
  const isGraded = isGradedAssignmentType(assignmentType);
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
      ...(isGraded
        ? [
            {
              accessorKey: "score",
              header: assignmentType === "AI_CHAT_ROLEPLAY" ? "Điểm (Vấn đáp)" : "Điểm",
              cell: ({ row }) => {
                const item = row.original;
                const displayScore = getSubScore({ assignmentType }, item);
                if (displayScore == null) {
                  return <span className="text-content-subtle">—</span>;
                }
                return (
                  <div className="tabular-nums">
                    <span className={cn("font-bold", scoreClass(displayScore))}>{displayScore.toFixed(2)}</span>
                    {item.status === "INVALIDATED" && item.originalScore != null && (
                      <span className="block text-[12px] text-content-muted line-through">
                        Gốc: {item.originalScore.toFixed(2)}
                      </span>
                    )}
                  </div>
                );
              },
            } satisfies ColumnDef<SubmissionItem, unknown>,
          ]
        : [
            {
              id: "completionOutcome",
              header: "Kết quả",
              cell: ({ row }) => (
                <CompletionResultBadge
                  result={getSubOutcome({ assignmentType, minRequirement }, row.original)}
                />
              ),
            } satisfies ColumnDef<SubmissionItem, unknown>,
          ]),
      ...(assignmentType === "AI_CHAT_ROLEPLAY"
        ? [
            {
              accessorKey: "messageCount",
              header: "B1 (Chat)",
              cell: ({ row }) => <span className="tabular-nums">{row.original.messageCount ? `${row.original.messageCount} lượt` : "—"}</span>,
            } satisfies ColumnDef<SubmissionItem, unknown>,
            {
              id: "examDetails",
              header: "Chi tiết vấn đáp",
              cell: ({ row }) => {
                const it = row.original;
                if (it.examTotalQuestions == null) return <span className="text-content-subtle">—</span>;
                return (
                  <span className="tabular-nums text-xs text-content-muted">
                    {it.examCorrectCount ?? 0} đúng · {it.examPartialCount ?? 0} một phần / {it.examTotalQuestions} câu
                  </span>
                );
              },
            } satisfies ColumnDef<SubmissionItem, unknown>,
          ]
        : []),
      ...(assignmentType === "CONTEXT_READING" || assignmentType === "VISUAL_NOVEL_READING"
        ? [
            {
              accessorKey: "readingDurationSeconds",
              header: "Thời gian đọc",
              cell: ({ row }) => <span className="tabular-nums">{formatDuration(row.original.readingDurationSeconds)}</span>,
            } satisfies ColumnDef<SubmissionItem, unknown>,
          ]
        : []),
      ...(assignmentType === "BATTLE_MAP_MEMORY"
        ? [
            {
              accessorKey: "mapAccuracyPercent",
              header: "Bản đồ trí nhớ",
              cell: ({ row }) => {
                const it = row.original;
                const canOpen = Boolean(canReviewMap && onReviewMap && it.mapResult && isBattleMap(it.mapAttempt));
                return (
                  <div className="space-y-1 text-xs tabular-nums">
                    <span className="font-semibold">
                      {it.mapAccuracyPercent != null ? `${it.mapAccuracyPercent.toFixed(1)}%` : "—"}
                    </span>
                    <span className="block text-[12px] text-content-muted">
                      So sánh thử: {it.mapCompareCount ?? 0}/3
                    </span>
                    {canOpen && (
                      <button
                        type="button"
                        onClick={() => onReviewMap?.(it)}
                        className="inline-flex items-center gap-1 rounded-sm border border-[var(--border-strong)] px-2 py-0.5 text-[12px] font-semibold text-content-heading transition-colors hover:bg-[var(--bg-elevated)]"
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" /> Xem bài vẽ
                      </button>
                    )}
                  </div>
                );
              },
            } satisfies ColumnDef<SubmissionItem, unknown>,
          ]
        : []),
      ...(assignmentType === "VISUAL_NOVEL_READING"
        ? [
            {
              accessorKey: "vnCompletedNodesCount",
              header: "Visual Novel",
              cell: ({ row }) => {
                const it = row.original;
                if (!it.vnCompletedNodesCount) return <span className="text-content-subtle">—</span>;
                return (
                  <div className="tabular-nums text-xs">
                    <span>{it.vnCompletedNodesCount} bước</span>
                    {it.vnQuizTotalCount ? (
                      <span className="block text-[12px] text-content-muted">
                        Quiz: {it.vnQuizCorrectCount ?? 0}/{it.vnQuizTotalCount}
                      </span>
                    ) : null}
                  </div>
                );
              },
            } satisfies ColumnDef<SubmissionItem, unknown>,
          ]
        : []),
      {
        accessorKey: "tabSwitchCount",
        header: "Giám sát",
        cell: ({ row }) => {
          const item = row.original;
          const countVal = item.tabSwitchCount ?? 0;
          const awaySec = item.totalAwaySeconds ?? 0;
          if (countVal <= 0) {
            return (
              <span className="inline-flex items-center gap-1 text-xs text-content-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--status-success)]" aria-hidden="true" />
                Bình thường
              </span>
            );
          }
          return (
            <button
              type="button"
              onClick={() => onViewLogs(item)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--accent-danger)] transition-opacity hover:opacity-85"
              title="Bấm để xem chi tiết từng lần rời tab"
            >
              <ShieldAlert className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
                {countVal} lần · {formatDuration(awaySec)}
              </span>
              <Eye className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
            </button>
          );
        },
      },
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
      {
        id: "antiCheatActions",
        header: "Xử lý",
        cell: ({ row }) => {
          const item = row.original;
          const hasFlag = (item.tabSwitchCount ?? 0) > 0 || Boolean(item.hasViolation);
          const canInvalidate =
            hasFlag &&
            item.status !== "INVALIDATED" &&
            item.status !== "NOT_STARTED" &&
            item.status !== "EXEMPTED";

          if (item.status === "INVALIDATED") {
            return (
              <button
                type="button"
                onClick={() => onRestore(item)}
                className="inline-flex items-center gap-1 rounded-sm border border-[var(--border-strong)] px-2.5 py-1 text-xs font-semibold text-content-heading transition-colors hover:bg-[var(--bg-elevated)]"
                title="Khôi phục lại điểm gốc trước khi hủy"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Khôi phục
              </button>
            );
          }

          if (!canInvalidate) {
            return <span className="text-content-subtle">—</span>;
          }

          return (
            <button
              type="button"
              onClick={() => onInvalidate(item)}
              className="inline-flex items-center gap-1 rounded-sm border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-danger)] transition-colors hover:bg-[var(--accent-danger)] hover:text-white"
              title="Hủy bài làm do phát hiện gian lận và đặt điểm về 0"
            >
              <Ban className="h-3.5 w-3.5" aria-hidden="true" />
              Hủy bài
            </button>
          );
        },
      },
    ],
    [assignmentType, minRequirement, isGraded, deadline, canReviewMap, onReviewMap, onInvalidate, onRestore, onViewLogs],
  );
  return <StaffDataTable columns={columns} data={rows} emptyMessage="Không có học sinh phù hợp." />;
}

/* ───────────────────────── Anti-cheat logs & manual invalidation ───────────────────────── */

function AntiCheatLogsDialog({
  assignmentId,
  submission,
  onClose,
  onRequestInvalidate,
}: {
  assignmentId: string;
  submission: SubmissionItem | null;
  onClose: () => void;
  onRequestInvalidate: (sub: SubmissionItem) => void;
}) {
  const logsQuery = useSubmissionAntiCheatLogs(assignmentId, submission?.submissionId, Boolean(submission));
  const canInvalidate =
    Boolean(submission) &&
    ((submission?.tabSwitchCount ?? 0) > 0 || Boolean(submission?.hasViolation)) &&
    submission?.status !== "INVALIDATED" &&
    submission?.status !== "NOT_STARTED" &&
    submission?.status !== "EXEMPTED";

  return (
    <Dialog open={Boolean(submission)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={cn(DIALOG_CLASS, "sm:max-w-xl")}>
        <DialogHeader>
          <DialogTitle className={DIALOG_TITLE_CLASS}>Lịch sử rời màn hình làm bài</DialogTitle>
          <DialogDescription className="text-content-muted">
            {submission
              ? `${submission.fullName}${submission.studentCode ? ` (${submission.studentCode})` : ""} · ${submission.tabSwitchCount ?? 0} lần vi phạm (> 2 giây), tổng thời gian ${formatDuration(submission.totalAwaySeconds ?? 0)}.`
              : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
          {logsQuery.isPending ? (
            <p className="flex items-center gap-2 py-6 text-sm text-content-muted">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Đang tải lịch sử giám sát...
            </p>
          ) : logsQuery.isError ? (
            <p className="py-4 text-sm text-[var(--accent-danger)]">
              {apiErrorMessage(logsQuery.error, "Không tải được lịch sử giám sát.")}
            </p>
          ) : (logsQuery.data?.length ?? 0) === 0 ? (
            <p className="py-4 text-sm text-content-muted">Chưa có bản ghi log chi tiết.</p>
          ) : (
            logsQuery.data!.map((log, idx) => (
              <div
                key={log.logId}
                className="flex items-center justify-between gap-3 rounded-sm border border-[var(--border-default)] bg-[var(--bg-elevated)]/50 px-3 py-2 text-xs"
              >
                <div className="space-y-0.5">
                  <p className="font-semibold text-content-heading">
                    Lần #{logsQuery.data!.length - idx} · {ANTI_CHEAT_EVENT_LABEL[log.eventType] ?? log.eventType}
                  </p>
                  <p className="tabular-nums text-content-muted">
                    Rời lúc {formatLocalDateTime(log.leftAt)}
                    {log.returnedAt ? ` → Quay lại ${formatLocalDateTime(log.returnedAt)}` : " → Rời trang"}
                  </p>
                </div>
                <span className="shrink-0 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-0.5 font-bold tabular-nums text-[var(--accent-danger)]">
                  {formatDuration(log.awayDurationSeconds)}
                </span>
              </div>
            ))
          )}
        </div>

        <DialogFooter className="gap-2">
          <button type="button" className="btn-line" onClick={onClose}>
            Đóng
          </button>
          {canInvalidate && submission && (
            <button
              type="button"
              className="btn-crimson"
              onClick={() => onRequestInvalidate(submission)}
            >
              <Ban className="h-4 w-4" aria-hidden="true" /> Hủy bài (đặt 0 điểm)
            </button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function InvalidateSubmissionDialog({
  assignmentId,
  submission,
  onClose,
}: {
  assignmentId: string;
  submission: SubmissionItem | null;
  onClose: () => void;
}) {
  const invalidate = useInvalidateSubmission();
  const [reason, setReason] = React.useState("");
  const [lastSubId, setLastSubId] = React.useState<string | null>(null);
  const currentSubId = submission?.submissionId ?? null;
  if (currentSubId !== lastSubId) {
    setLastSubId(currentSubId);
    if (submission) {
      setReason(
        `Phát hiện rời màn hình làm bài ${submission.tabSwitchCount ?? 0} lần (tổng ${formatDuration(submission.totalAwaySeconds ?? 0)})`,
      );
    }
  }

  const handleConfirm = () => {
    if (!submission) return;
    invalidate.mutate(
      { assignmentId, submissionId: submission.submissionId, reason },
      {
        onSuccess: () => {
          toast.success(`Đã hủy bài của ${submission.fullName} và đặt điểm về 0.00`);
          onClose();
        },
        onError: (err) => toast.error(apiErrorMessage(err, "Không hủy được bài làm.")),
      },
    );
  };

  return (
    <Dialog open={Boolean(submission)} onOpenChange={(open) => !invalidate.isPending && !open && onClose()}>
      <DialogContent className={cn(DIALOG_CLASS, "sm:max-w-lg")}>
        <DialogHeader>
          <DialogTitle className={DIALOG_TITLE_CLASS}>Hủy bài làm do gian lận?</DialogTitle>
          <DialogDescription className="text-content-muted">
            {submission
              ? `Học sinh ${submission.fullName} đã rời khỏi màn hình ${submission.tabSwitchCount ?? 0} lần (tổng ${formatDuration(submission.totalAwaySeconds ?? 0)}). Điểm hiện tại (${submission.score != null ? submission.score.toFixed(2) : "chưa chấm"}) sẽ bị đặt về 0.00.`
              : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Field label="Lý do hủy bài (hiển thị cho học sinh)">
            <StaffFormTextarea
              value={reason}
              maxLength={500}
              onChange={(e) => setReason(e.target.value)}
              className="min-h-[90px]"
              placeholder="Nhập ghi chú lý do hủy bài..."
            />
          </Field>
        </div>

        <DialogFooter className="gap-2">
          <button type="button" className="btn-line" onClick={onClose} disabled={invalidate.isPending}>
            Để giáo viên xem thêm
          </button>
          <button type="button" className="btn-crimson" onClick={handleConfirm} disabled={invalidate.isPending}>
            {invalidate.isPending ? "Đang hủy..." : "Xác nhận hủy bài (0.00đ)"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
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
      examQuestionCount: a.examQuestionCount != null ? String(a.examQuestionCount) : "",
      timeLimitSeconds:
        a.assignmentType === "QUIZ_TEST"
          ? (a.timeLimitSeconds && a.timeLimitSeconds >= 60 ? a.timeLimitSeconds : QUIZ_TIME_LIMIT_DEFAULT_SECONDS)
          : null,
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
  const hasAnyStarted = a.submissions.some(
    (s) => s.status !== "NOT_STARTED" && s.status !== "EXEMPTED",
  );
  const deadlineChanged = form.deadline !== initial.deadline;
  const timeLimitChanged = isQuiz && form.timeLimitSeconds !== (a.timeLimitSeconds ?? null);
  const min = form.minRequirement.trim() === "" ? null : Number(form.minRequirement);
  const examQ = form.examQuestionCount.trim() === "" ? null : Number(form.examQuestionCount);
  const errors = {
    title: form.title.trim().length < 3 || form.title.trim().length > 255 ? "Tên bài từ 3 đến 255 ký tự" : null,
    deadline: !deadlineChanged
      ? null
      : !form.deadline
        ? "Chọn hạn nộp"
        : isPastDeadline(fromDateTimeInput(form.deadline))
          ? "Hạn nộp mới phải ở tương lai"
          : null,
    timeLimitSeconds:
      isQuiz && form.timeLimitSeconds == null
        ? "Chọn thời gian làm bài hợp lệ (1–180 phút)"
        : null,
    minRequirement:
      !isQuiz && min !== null && !(Number.isInteger(min) && min > 0)
        ? "Nhập số nguyên lớn hơn 0"
        : a.assignmentType === "BATTLE_MAP_MEMORY" && min !== null && min > 100
          ? "Ngưỡng độ chính xác tối đa là 100%"
          : a.assignmentType === "AI_CHAT_ROLEPLAY" && min !== null && min > 200
            ? "Tối đa 200 lượt"
            : min !== null && min > 14400
              ? "Tối đa 14.400 giây (4 giờ)"
              : null,
    examQuestionCount:
      a.assignmentType === "AI_CHAT_ROLEPLAY" && examQ !== null && !(Number.isInteger(examQ) && examQ >= 3 && examQ <= 10)
        ? "Số câu vấn đáp từ 3 đến 10"
        : null,
  };
  const hasError = Object.values(errors).some(Boolean);

  const save = () => {
    if (hasError) return;
    // Chi gui truong da doi: BE tu choi deadline o qua khu ke ca khi khong doi.
    const payload: UpdateAssignmentPayload = {};
    if (form.title.trim() !== initial.title) payload.title = form.title.trim();
    if (form.description !== initial.description) payload.description = form.description;
    if (deadlineChanged) payload.deadline = fromDateTimeInput(form.deadline);
    if (isQuiz && !hasAnyStarted && timeLimitChanged && form.timeLimitSeconds != null) {
      payload.timeLimitSeconds = form.timeLimitSeconds;
    }
    if (!isQuiz && min !== null && form.minRequirement !== initial.minRequirement) payload.minRequirement = min;
    if (a.assignmentType === "AI_CHAT_ROLEPLAY" && examQ !== null && form.examQuestionCount !== initial.examQuestionCount) {
      payload.examQuestionCount = examQ;
    }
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
          {isQuiz && (
            <Field label="Thời gian làm bài" required error={errors.timeLimitSeconds} htmlFor="edit-time-limit">
              <QuizTimeLimitInput
                id="edit-time-limit"
                valueSeconds={form.timeLimitSeconds}
                onChangeSeconds={(secs) => setForm((f) => ({ ...f, timeLimitSeconds: secs }))}
                disabled={hasAnyStarted}
                disabledReason="Không thể thay đổi thời gian làm bài khi đã có học sinh bắt đầu làm bài."
              />
            </Field>
          )}
          {!isQuiz && (
            <Field
              label={
                a.assignmentType === "AI_CHAT_ROLEPLAY"
                  ? "Bước 1: Số lượt chat tối thiểu (30%)"
                  : a.assignmentType === "BATTLE_MAP_MEMORY"
                    ? "Ngưỡng độ chính xác đạt 10đ (%)"
                    : "Thời gian đọc tối thiểu (giây)"
              }
              error={errors.minRequirement}
              hint={
                min && min > 0 && (a.assignmentType === "CONTEXT_READING" || a.assignmentType === "VISUAL_NOVEL_READING")
                  ? `= ${formatDuration(min)}`
                  : undefined
              }
              htmlFor="edit-min"
            >
              <StaffFormInput
                id="edit-min"
                type="number"
                min={1}
                max={a.assignmentType === "BATTLE_MAP_MEMORY" ? 100 : undefined}
                step={1}
                value={form.minRequirement}
                onChange={(e) => setForm((f) => ({ ...f, minRequirement: e.target.value }))}
              />
            </Field>
          )}
          {a.assignmentType === "AI_CHAT_ROLEPLAY" && (
            <Field label="Bước 2: Số câu hỏi vấn đáp (3–10, 70%)" error={errors.examQuestionCount} htmlFor="edit-exam-q">
              <StaffFormInput
                id="edit-exam-q"
                type="number"
                min={3}
                max={10}
                step={1}
                value={form.examQuestionCount}
                onChange={(e) => setForm((f) => ({ ...f, examQuestionCount: e.target.value }))}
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
