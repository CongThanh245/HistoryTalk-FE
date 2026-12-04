"use client";

import * as React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";

import { Gift } from "lucide-react";

import { ROUTES } from "@/constants/routes";
import { GrantTokensDialog } from "@/components/saas/token-boost-ui";
import { StaffDataTable } from "@/components/staff/staff-data-table";
import { formatNumber } from "@/components/saas/saas-ui";
import { KpiTile } from "@/components/saas/teaching-ui";
import { ClassroomLoadError, NoDataYet } from "@/components/saas/api-classroom-ui";
import { useTeacherClassroomDashboard } from "@/features/dashboard/hooks";
import { useClassroomAssignments } from "@/features/saas/hooks-assignment-api";
import { apiErrorMessage, apiErrorStatus } from "@/features/saas/hooks-api";
import type { TeacherClassroomStudent } from "@/services/analytics-dashboard.service";

/**
 * Thong ke lop cho giao vien tu GET /teacher/dashboard/classrooms/{classId}.
 */

const num = (v: number) => <span className="tabular-nums">{formatNumber(v)}</span>;

function scoreClass(pct: number) {
  if (pct >= 80) return "text-[var(--status-success)]";
  if (pct >= 50) return "text-[var(--status-warning)]";
  return "text-accent-danger";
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

function StudentTable({ students, classId, canGrant }: { students: TeacherClassroomStudent[]; classId: string; canGrant: boolean }) {
  const [granting, setGranting] = React.useState<{ uid: string; name: string; classId: string } | null>(null);
  const columns = React.useMemo<ColumnDef<TeacherClassroomStudent, unknown>[]>(() => {
    const base: ColumnDef<TeacherClassroomStudent, unknown>[] = [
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
    ];
    return [
      ...base,
      { accessorKey: "quizzesAttempted", header: "Quiz đã làm", cell: ({ row }) => num(row.original.quizzesAttempted) },
      {
        accessorKey: "averageScorePercentage",
        header: "Điểm TB quiz",
        cell: ({ row }) =>
          row.original.quizzesAttempted === 0 ? (
            <span className="text-content-muted">—</span>
          ) : (
            <span className={`font-semibold tabular-nums ${scoreClass(row.original.averageScorePercentage)}`}>
              {row.original.averageScorePercentage.toFixed(1)}%
            </span>
          ),
      },
      { accessorKey: "aiMessagesCount", header: "Tin nhắn AI", cell: ({ row }) => num(row.original.aiMessagesCount) },
      {
        // Gop "da dung / han muc" va "con lai" vao mot cot cho bang gon.
        accessorKey: "currentTokens",
        header: "Token hôm nay",
        cell: ({ row }) => {
          const s = row.original;
          // Older builds only send currentTokens.
          if (s.dailyTokenLimit == null) return num(s.currentTokens);
          const limit = s.dailyTokenLimit + (s.dailyBonusTokens ?? 0);
          const rawUsed = Math.max(s.dailyTokensUsed ?? 0, 0);
          const used = limit > 0 ? Math.min(rawUsed, limit) : rawUsed;
          return (
            <span className="tabular-nums">
              {formatNumber(used)} / {formatNumber(limit)}
              {(s.dailyBonusTokens ?? 0) > 0 && <span className="text-xs text-[var(--status-success)]"> (+{formatNumber(s.dailyBonusTokens ?? 0)})</span>}
              <span className="block text-xs text-content-muted">còn {formatNumber(s.currentTokens)}</span>
            </span>
          );
        },
      },
      ...(canGrant
        ? [
            {
              id: "actions",
              header: "",
              cell: ({ row }) => (
                <button
                  type="button"
                  className="archive-link whitespace-nowrap"
                  onClick={() => setGranting({ uid: row.original.studentId, name: row.original.fullName, classId })}
                >
                  <Gift className="h-3.5 w-3.5" aria-hidden="true" /> Cấp token
                </button>
              ),
            } satisfies ColumnDef<TeacherClassroomStudent, unknown>,
          ]
        : []),
    ];
  }, [canGrant, classId]);

  return (
    <>
      <StaffDataTable columns={columns} data={students} emptyMessage="Lớp chưa có học sinh." />
      <GrantTokensDialog student={granting} onOpenChange={(o) => !o && setGranting(null)} />
    </>
  );
}

/** Tab "Thong ke": KPI lop + bang ket qua tung hoc sinh. */
type DashboardData = NonNullable<ReturnType<typeof useTeacherClassroomDashboard>["data"]>;

function KpiGrid({ data, classId }: { data: DashboardData; classId: string }) {
  // BE chua tinh assignmentRates (luon 0): cong tu so bai nop cua cac bai dang giao trong lop.
  const assignments = useClassroomAssignments(classId, { size: 100 });
  const live = (assignments.data?.items ?? []).filter((a) => a.status !== "CANCELLED");
  const onTime = live.reduce((sum, a) => sum + a.submittedCount, 0);
  const late = live.reduce((sum, a) => sum + a.lateSubmittedCount, 0);
  const notDone = live.reduce((sum, a) => sum + a.inProgressCount + a.notStartedCount, 0);
  const expected = onTime + late + notDone;
  const attempted = data.students.filter((s) => s.quizzesAttempted > 0);
  const avgScore = attempted.length ? attempted.reduce((sum, s) => sum + s.averageScorePercentage, 0) / attempted.length : null;
  const totalQuizzes = data.students.reduce((sum, s) => sum + s.quizzesAttempted, 0);
  const pending = data.pendingTokenBoostRequests ?? 0;
  // Chi giu chi so can hanh dong; si so da co o tieu de lop, han muc token la cau hinh nen dat canh bang hoc sinh.
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiTile
          label="Điểm TB quiz"
          value={avgScore == null ? "—" : `${avgScore.toFixed(1)}%`}
          hint={`${attempted.length}/${data.students.length} học sinh đã làm · ${formatNumber(totalQuizzes)} lượt`}
          accent="text-[var(--men-lam)]"
        />
        <KpiTile
          label="Bài đã nộp"
          value={assignments.isPending ? "…" : expected ? `${formatNumber(onTime + late)}/${formatNumber(expected)}` : "—"}
          hint={
            assignments.isPending
              ? undefined
              : expected
                ? `${onTime} đúng hạn · ${late} muộn · ${notDone} chưa nộp`
                : "Lớp chưa có bài tập đang giao"
          }
          accent={notDone ? "text-[var(--status-warning)]" : "text-[var(--status-success)]"}
        />
        <KpiTile
          label="Tin nhắn AI"
          value={formatNumber(data.totalAiMessages)}
          hint={`TB ${data.avgAiMessagesPerStudent.toFixed(1)} tin nhắn / học sinh`}
          accent="text-[var(--gold-leaf)]"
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
    </div>
  );
}

/** Chi so tong quan cua lop (dau trang giang day). */
export function TeacherClassKpis({ classId }: { classId: string }) {
  const query = useTeacherClassroomDashboard(classId);
  return <AnalyticsState query={query}>{(data) => <KpiGrid data={data} classId={classId} />}</AnalyticsState>;
}

/** Bang ket qua tung hoc sinh cua lop. Dung chung query voi TeacherClassKpis (React Query khu trung). */
export function TeacherClassStudents({ classId }: { classId: string }) {
  const query = useTeacherClassroomDashboard(classId);
  return (
    <AnalyticsState query={query}>
      {(data) => <StudentTable students={data.students} classId={classId} canGrant={data.status !== "ARCHIVED"} />}
    </AnalyticsState>
  );
}

/** Chi so + bang hoc sinh (tab Thong ke trong chi tiet lop). */
export function TeacherClassStats({ classId }: { classId: string }) {
  const query = useTeacherClassroomDashboard(classId);
  return (
    <AnalyticsState query={query}>
      {(data) => (
        <div className="space-y-6">
          <KpiGrid data={data} classId={classId} />
          {data.dailyTokenLimit != null && (
            <p className="text-xs text-content-muted">
              Hạn mức <span className="font-semibold tabular-nums text-content-heading">{formatNumber(data.dailyTokenLimit)}</span> token / học sinh / ngày, do quản trị trường đặt · làm mới lúc 00:00.
            </p>
          )}
          <StudentTable students={data.students} classId={classId} canGrant={data.status !== "ARCHIVED"} />
        </div>
      )}
    </AnalyticsState>
  );
}
