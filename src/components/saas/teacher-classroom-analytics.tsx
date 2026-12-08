"use client";

import * as React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { HelpCircle } from "lucide-react";

import { ROUTES } from "@/constants/routes";
import { TablePagination } from "@/components/saas/accounts-table";
import { StaffDataTable } from "@/components/staff/staff-data-table";
import { Panel, SearchInput, SectionHeading, formatNumber, normalizeText } from "@/components/saas/saas-ui";
import { KpiTile, SegmentedFilter } from "@/components/saas/teaching-ui";
import { ClassroomLoadError, NoDataYet } from "@/components/saas/api-classroom-ui";
import { parseLocalDateTime, type AssignmentFilterStatus } from "@/components/saas/teacher-class-assignments";
import { useTeacherClassroomDashboard } from "@/features/dashboard/hooks";
import { useClassroomAssignments } from "@/features/saas/hooks-assignment-api";
import { apiErrorMessage, apiErrorStatus } from "@/features/saas/hooks-api";
import type { TeacherClassroomStudent } from "@/services/analytics-dashboard.service";

/**
 * Thong ke lop cho giao vien tu GET /teacher/dashboard/classrooms/{classId}.
 */

export type StudentQuickFilter = "ALL" | "PENDING" | "LATE" | "LOW_SCORE" | "INACTIVE";

const STUDENT_PAGE_SIZES = [10, 20, 50];
const SOON_MS = 48 * 60 * 60 * 1000;

const num = (v: number) => <span className="tabular-nums">{formatNumber(v)}</span>;

function score10Class(score: number) {
  if (score >= 8) return "text-[var(--status-success)]";
  if (score >= 5) return "text-[var(--status-warning)]";
  return "text-accent-danger";
}

/** Unified 10-point score for a student: prefers classroom graded assignments, falls back to quiz percentage / 10. */
function studentScore10(s: TeacherClassroomStudent): number | null {
  if ((s.scoredAssignmentsCount ?? 0) > 0 && s.avgAssignmentScore != null) {
    return s.avgAssignmentScore;
  }
  if (s.quizzesAttempted > 0) {
    return s.averageScorePercentage / 10;
  }
  return null;
}

function isStudentInactive(s: TeacherClassroomStudent): boolean {
  const doneAssignments = (s.assignmentsSubmitted ?? 0) + (s.assignmentsLate ?? 0);
  return doneAssignments === 0 && s.quizzesAttempted === 0 && s.aiMessagesCount === 0;
}

function AnalyticsState({
  query,
  children,
}: {
  query: ReturnType<typeof useTeacherClassroomDashboard>;
  children: (data: NonNullable<ReturnType<typeof useTeacherClassroomDashboard>["data"]>) => React.ReactNode;
}) {
  if (query.isPending) {
    return (
      <div
        className="h-[132px] animate-pulse rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] motion-reduce:animate-none"
        aria-busy="true"
      />
    );
  }
  if (query.isError || !query.data) {
    const status = apiErrorStatus(query.error);
    if (status === 403 || status === 404) {
      return <NoDataYet title="Không xem được thống kê lớp này" description="Lớp không tồn tại hoặc không thuộc trường của bạn." />;
    }
    return (
      <ClassroomLoadError
        message={apiErrorMessage(query.error, "Không tải được thống kê lớp.")}
        onRetry={() => void query.refetch()}
      />
    );
  }
  return <>{children(query.data)}</>;
}

function StudentTable({
  students,
  classId,
  externalFilter,
}: {
  students: TeacherClassroomStudent[];
  classId: string;
  externalFilter?: { value: StudentQuickFilter; tick: number };
}) {
  const [search, setSearch] = React.useState("");
  const [filter, setFilter] = React.useState<StudentQuickFilter>("ALL");
  const [page, setPage] = React.useState(0);
  const [size, setSize] = React.useState(STUDENT_PAGE_SIZES[0]);

  const extTick = externalFilter?.tick ?? 0;
  const [lastExtTick, setLastExtTick] = React.useState(0);
  if (extTick !== lastExtTick) {
    setLastExtTick(extTick);
    if (externalFilter) {
      setFilter(externalFilter.value);
      setPage(0);
    }
  }

  const resetKey = `${classId}|${search}|${filter}`;
  const [lastResetKey, setLastResetKey] = React.useState(resetKey);
  if (resetKey !== lastResetKey) {
    setLastResetKey(resetKey);
    setPage(0);
  }

  const filterCounts = React.useMemo(() => {
    const counts: Record<StudentQuickFilter, number> = {
      ALL: students.length,
      PENDING: 0,
      LATE: 0,
      LOW_SCORE: 0,
      INACTIVE: 0,
    };
    for (const s of students) {
      if ((s.assignmentsPending ?? 0) > 0) counts.PENDING++;
      if ((s.assignmentsLate ?? 0) > 0) counts.LATE++;
      const score = studentScore10(s);
      if (score != null && score < 5) counts.LOW_SCORE++;
      if (isStudentInactive(s)) counts.INACTIVE++;
    }
    return counts;
  }, [students]);

  const filtered = React.useMemo(() => {
    const q = normalizeText(search);
    return students.filter((s) => {
      if (filter === "PENDING" && (s.assignmentsPending ?? 0) <= 0) return false;
      if (filter === "LATE" && (s.assignmentsLate ?? 0) <= 0) return false;
      if (filter === "LOW_SCORE") {
        const score = studentScore10(s);
        if (score == null || score >= 5) return false;
      }
      if (filter === "INACTIVE" && !isStudentInactive(s)) return false;
      if (!q) return true;
      return normalizeText(`${s.fullName} ${s.studentCode ?? ""}`).includes(q);
    });
  }, [students, filter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / size));
  const safePage = Math.min(page, totalPages - 1);
  if (safePage !== page) setPage(safePage);

  const paged = React.useMemo(
    () => filtered.slice(safePage * size, safePage * size + size),
    [filtered, safePage, size],
  );

  const columns = React.useMemo<ColumnDef<TeacherClassroomStudent, unknown>[]>(
    () => [
      {
        accessorKey: "fullName",
        header: "Học sinh",
        cell: ({ row }) => <span className="font-semibold text-content-heading">{row.original.fullName}</span>,
      },
      {
        accessorKey: "studentCode",
        header: "Mã HS",
        cell: ({ row }) => <span className="tabular-nums text-content-muted">{row.original.studentCode || "—"}</span>,
      },
      {
        id: "assignmentsProgress",
        accessorFn: (row) => (row.assignmentsSubmitted ?? 0) + (row.assignmentsLate ?? 0),
        header: "Bài tập đã nộp",
        cell: ({ row }) => {
          const s = row.original;
          const assigned = s.assignmentsAssigned ?? 0;
          if (assigned === 0) return <span className="text-content-muted">—</span>;
          const done = (s.assignmentsSubmitted ?? 0) + (s.assignmentsLate ?? 0);
          const late = s.assignmentsLate ?? 0;
          const overdue = s.assignmentsOverduePending ?? 0;
          return (
            <div className="tabular-nums">
              <span className="font-semibold text-content-heading">
                {done}/{assigned}
              </span>
              {(late > 0 || overdue > 0) && (
                <span className="block text-xs">
                  {late > 0 && <span className="text-[var(--status-warning)]">{late} muộn</span>}
                  {late > 0 && overdue > 0 && " · "}
                  {overdue > 0 && <span className="text-[var(--accent-danger)]">{overdue} quá hạn</span>}
                </span>
              )}
            </div>
          );
        },
      },
      {
        id: "score10",
        accessorFn: (row) => studentScore10(row) ?? -1,
        header: "Điểm TB (thang 10)",
        cell: ({ row }) => {
          const s = row.original;
          const score = studentScore10(s);
          if (score == null) return <span className="text-content-muted">—</span>;
          const isQuizFallback = (s.scoredAssignmentsCount ?? 0) === 0 && s.quizzesAttempted > 0;
          return (
            <span className="inline-flex items-center">
              <span className={`font-semibold tabular-nums ${score10Class(score)}`}>
                {score.toLocaleString("vi-VN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              {isQuizFallback && (
                <span
                  className="ml-1.5 rounded-sm bg-[var(--status-neutral-bg)] px-1.5 py-0.5 text-[10px] font-medium text-content-muted"
                  title="Điểm quy đổi từ Quiz tự luyện (chưa có bài tập được chấm)"
                >
                  Quiz
                </span>
              )}
            </span>
          );
        },
      },
      { accessorKey: "quizzesAttempted", header: "Quiz đã làm", cell: ({ row }) => num(row.original.quizzesAttempted) },
      { accessorKey: "aiMessagesCount", header: "Tin nhắn AI", cell: ({ row }) => num(row.original.aiMessagesCount) },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      {students.length > 0 && (
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <SegmentedFilter
            variant="pills"
            label="Lọc nhanh học sinh"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "ALL", label: "Tất cả", count: filterCounts.ALL },
              { value: "PENDING", label: "Chưa nộp đủ", count: filterCounts.PENDING },
              { value: "LATE", label: "Có nộp muộn", count: filterCounts.LATE },
              { value: "LOW_SCORE", label: "Điểm < 5.0", count: filterCounts.LOW_SCORE },
              { value: "INACTIVE", label: "Chưa hoạt động", count: filterCounts.INACTIVE },
            ]}
          />
          <SearchInput value={search} onChange={setSearch} placeholder="Tìm họ tên, mã HS..." className="sm:w-64" />
        </div>
      )}

      <StaffDataTable
        columns={columns}
        data={paged}
        emptyMessage={students.length === 0 ? "Lớp chưa có học sinh." : "Không có học sinh nào khớp bộ lọc."}
      />

      {filtered.length > 0 && (
        <TablePagination
          pageIndex={safePage}
          pageSize={size}
          total={filtered.length}
          pageSizeOptions={STUDENT_PAGE_SIZES}
          onPageChange={setPage}
          onPageSizeChange={(n) => {
            setSize(n);
            setPage(0);
          }}
        />
      )}
    </div>
  );
}

/** Tab "Thong ke": KPI lop + bang ket qua tung hoc sinh. */
type DashboardData = NonNullable<ReturnType<typeof useTeacherClassroomDashboard>["data"]>;

function KpiGrid({
  data,
  classId,
  onSelectStudentFilter,
  onSelectAssignmentFilter,
}: {
  data: DashboardData;
  classId: string;
  onSelectStudentFilter?: (filter: StudentQuickFilter) => void;
  onSelectAssignmentFilter?: (filter: AssignmentFilterStatus) => void;
}) {
  const [now] = React.useState(() => Date.now());
  const assignments = useClassroomAssignments(classId, { page: 0, size: 100 });
  const live = React.useMemo(
    () => (assignments.data?.items ?? []).filter((a) => a.status !== "CANCELLED"),
    [assignments.data],
  );

  const onTime = live.reduce((sum, a) => sum + a.submittedCount, 0);
  const late = live.reduce((sum, a) => sum + a.lateSubmittedCount, 0);
  const notDone = live.reduce((sum, a) => sum + a.inProgressCount + a.notStartedCount, 0);
  const expected = onTime + late + notDone;
  const completionPct = expected > 0 ? Math.round(((onTime + late) / expected) * 100) : null;

  let dueSoonCount = 0;
  let overdueIncompleteCount = 0;
  let overdueMissingSubmissions = 0;
  for (const a of live) {
    if (a.status !== "ACTIVE") continue;
    const dueMs = parseLocalDateTime(a.deadline)?.getTime();
    if (dueMs == null) continue;
    const missing = a.inProgressCount + a.notStartedCount;
    if (dueMs < now) {
      if (missing > 0) {
        overdueIncompleteCount++;
        overdueMissingSubmissions += missing;
      }
    } else if (dueMs - now <= SOON_MS) {
      dueSoonCount++;
    }
  }

  const inactiveStudentsCount = data.students.filter(isStudentInactive).length;
  const activeStudentsCount = data.students.length - inactiveStudentsCount;

  const scores10 = data.students.map(studentScore10).filter((v): v is number => v != null);
  const avg10 = scores10.length > 0 ? scores10.reduce((sum, v) => sum + v, 0) / scores10.length : null;
  const highScoreCount = scores10.filter((v) => v >= 8).length;
  const lowScoreCount = scores10.filter((v) => v < 5).length;

  const pending = data.pendingTokenBoostRequests ?? 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile framed
          label="Tiến độ bài tập"
          value={assignments.isPending ? "…" : completionPct == null ? "—" : `${completionPct}%`}
          hint={
            assignments.isPending ? undefined : expected === 0 ? (
              "Lớp chưa có bài tập đang giao"
            ) : (
              <span>
                {onTime} đúng hạn · {late} muộn · {notDone} chưa nộp
                {overdueMissingSubmissions > 0 && (
                  <span className="block font-semibold text-[var(--accent-danger)]">
                    {overdueMissingSubmissions} lượt quá hạn chưa nộp
                  </span>
                )}
              </span>
            )
          }
          accent={
            overdueMissingSubmissions > 0
              ? "text-[var(--accent-danger)]"
              : notDone > 0
                ? "text-[var(--status-warning)]"
                : "text-[var(--status-success)]"
          }
        />

        <KpiTile framed
          label="Bài cần theo dõi"
          value={assignments.isPending ? "…" : formatNumber(dueSoonCount + overdueIncompleteCount)}
          hint={
            assignments.isPending ? undefined : (
              <span>
                {dueSoonCount} sắp hết hạn (48h) · {overdueIncompleteCount} quá hạn còn thiếu
                {overdueIncompleteCount > 0 && onSelectAssignmentFilter && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      className="font-semibold text-[var(--accent-gold)] hover:underline"
                      onClick={() => onSelectAssignmentFilter("OVERDUE")}
                    >
                      Xem bài quá hạn
                    </button>
                  </>
                )}
              </span>
            )
          }
          accent={overdueIncompleteCount > 0 ? "text-[var(--accent-danger)]" : dueSoonCount > 0 ? "text-[var(--status-warning)]" : "text-content-heading"}
        />

        <KpiTile framed
          label="Học sinh tham gia"
          value={`${formatNumber(activeStudentsCount)}/${formatNumber(data.students.length)}`}
          hint={
            <span>
              {inactiveStudentsCount > 0 ? `${inactiveStudentsCount} em chưa có hoạt động` : "100% học sinh đã tham gia"}
              {inactiveStudentsCount > 0 && onSelectStudentFilter && (
                <>
                  {" · "}
                  <button
                    type="button"
                    className="font-semibold text-[var(--accent-gold)] hover:underline"
                    onClick={() => onSelectStudentFilter("INACTIVE")}
                  >
                    Lọc danh sách
                  </button>
                </>
              )}
            </span>
          }
          accent={inactiveStudentsCount > 0 ? "text-[var(--status-warning)]" : "text-[var(--jade)]"}
        />

        <KpiTile framed
          label="Điểm TB lớp (thang 10)"
          value={avg10 == null ? "—" : avg10.toFixed(2)}
          hint={
            scores10.length === 0 ? (
              "Chưa có bài chấm điểm"
            ) : (
              <span>
                {highScoreCount} khá giỏi (≥8) · {lowScoreCount} cần hỗ trợ (&lt;5)
                {lowScoreCount > 0 && onSelectStudentFilter && (
                  <>
                    {" · "}
                    <button
                      type="button"
                      className="font-semibold text-[var(--accent-danger)] hover:underline"
                      onClick={() => onSelectStudentFilter("LOW_SCORE")}
                    >
                      Xem HS &lt; 5.0
                    </button>
                  </>
                )}
              </span>
            )
          }
          accent={avg10 == null ? undefined : score10Class(avg10)}
        />
      </div>

      {pending > 0 && (
        <p className="flex flex-wrap items-center gap-2 rounded-sm border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-4 py-2.5 text-sm text-[var(--status-warning)]">
          <span className="font-semibold">{formatNumber(pending)} yêu cầu xin thêm token đang chờ duyệt.</span>
          <Link href={ROUTES.TEACHING.TOKEN_REQUESTS} className="archive-link">
            Xem và duyệt
          </Link>
        </p>
      )}
      {data.status === "ARCHIVED" && (
        <p className="text-sm text-content-muted">Lớp thuộc năm học đã kết thúc (đã lưu trữ); số liệu chỉ để tham khảo.</p>
      )}
      {(data.topWrongQuestions?.length ?? 0) > 0 && (
        <Panel>
          <SectionHeading
            title="Câu hỏi lớp hay sai nhất"
            description="Những câu trắc nghiệm học sinh trong lớp trả lời sai nhiều nhất để thầy cô ôn tập trọng tâm."
          />
          <div className="grid gap-2.5 md:grid-cols-2">
            {data.topWrongQuestions!.slice(0, 5).map((q) => (
              <div
                key={q.questionId}
                className="flex flex-col justify-between gap-1.5 rounded-sm border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3 text-xs"
              >
                <p className="line-clamp-2 font-medium text-content-heading flex items-start gap-1.5">
                  <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-danger)]" aria-hidden="true" />
                  <span>{q.questionContent || q.questionId}</span>
                </p>
                <p className="flex items-center justify-between gap-2 border-t border-[var(--border-default)] pt-1.5 text-[11px] text-content-muted">
                  <span className="truncate">Quiz: {q.quizTitle}</span>
                  <b className="shrink-0 tabular-nums text-[var(--accent-danger)]">
                    Sai {q.wrongRate.toFixed(1)}% ({q.wrongAnswers}/{q.totalAnswers})
                  </b>
                </p>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}

/** Chi so tong quan cua lop (dau trang giang day). */
export function TeacherClassKpis({
  classId,
  onSelectStudentFilter,
  onSelectAssignmentFilter,
}: {
  classId: string;
  onSelectStudentFilter?: (filter: StudentQuickFilter) => void;
  onSelectAssignmentFilter?: (filter: AssignmentFilterStatus) => void;
}) {
  const query = useTeacherClassroomDashboard(classId);
  return (
    <AnalyticsState query={query}>
      {(data) => (
        <KpiGrid
          data={data}
          classId={classId}
          onSelectStudentFilter={onSelectStudentFilter}
          onSelectAssignmentFilter={onSelectAssignmentFilter}
        />
      )}
    </AnalyticsState>
  );
}

/** Bang ket qua tung hoc sinh cua lop. Dung chung query voi TeacherClassKpis (React Query khu trung). */
export function TeacherClassStudents({
  classId,
  externalFilter,
}: {
  classId: string;
  externalFilter?: { value: StudentQuickFilter; tick: number };
}) {
  const query = useTeacherClassroomDashboard(classId);
  return (
    <AnalyticsState query={query}>
      {(data) => <StudentTable students={data.students} classId={classId} externalFilter={externalFilter} />}
    </AnalyticsState>
  );
}

/** Chi so + bang hoc sinh (tab Thong ke trong chi tiet lop). */
export function TeacherClassStats({ classId }: { classId: string }) {
  const query = useTeacherClassroomDashboard(classId);
  const [studentFilterSignal, setStudentFilterSignal] = React.useState<{ value: StudentQuickFilter; tick: number } | undefined>();
  return (
    <AnalyticsState query={query}>
      {(data) => (
        <div className="space-y-6">
          <KpiGrid
            data={data}
            classId={classId}
            onSelectStudentFilter={(value) => setStudentFilterSignal((prev) => ({ value, tick: (prev?.tick ?? 0) + 1 }))}
          />
          <StudentTable students={data.students} classId={classId} externalFilter={studentFilterSignal} />
        </div>
      )}
    </AnalyticsState>
  );
}
