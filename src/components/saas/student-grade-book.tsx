"use client";

// Bang diem hoc sinh: tat ca bai duoc giao + diem BE tu cham (GET /student/assignments, API that).
import * as React from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, Clock, Star } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, SectionHeading } from "@/components/saas/saas-ui";
import {
  AssignmentLoadError,
  AssignmentTypeBadge,
  CompletionResultBadge,
  SubmissionStatusBadge,
  effectiveAcademicScore,
  evaluateCompletionResult,
  formatDateTime,
  formatScore,
  isDone,
  isGradedAssignmentType,
  parseLocal,
} from "@/components/saas/student-assignment-card";
import { ALL, KpiTile } from "@/components/saas/teaching-ui";
import { StaffDataTable } from "@/components/staff/staff-data-table";
import { StaffFormSelect } from "@/components/staff/staff-form";
import { ROUTES } from "@/constants/routes";
import { useMyAssignments } from "@/features/saas/hooks-assignment-api";
import { apiErrorMessage, useApiStudentClassrooms } from "@/features/saas/hooks-api";
import type { StudentAssignment } from "@/services/assignment.service";

const columns: ColumnDef<StudentAssignment, unknown>[] = [
  {
    id: "title",
    header: "Bài",
    cell: ({ row }) => (
      <Link
        href={ROUTES.MY_ASSIGNMENT_DETAIL(row.original.assignmentId)}
        className="block max-w-[190px] truncate font-semibold text-content-text hover:text-[var(--accent-gold)] hover:underline"
        title={row.original.title}
      >
        {row.original.title}
      </Link>
    ),
  },
  { id: "class", header: "Lớp", cell: ({ row }) => row.original.className },
  { id: "type", header: "Loại", cell: ({ row }) => <AssignmentTypeBadge type={row.original.assignmentType} /> },
  {
    id: "deadline",
    header: "Hạn",
    cell: ({ row }) => <span className="whitespace-nowrap text-xs text-content-muted">{formatDateTime(row.original.deadline)}</span>,
  },
  { id: "status", header: "Trạng thái", cell: ({ row }) => <SubmissionStatusBadge assignment={row.original} /> },
  {
    id: "score",
    header: "Kết quả / Điểm",
    cell: ({ row }) => {
      const a = row.original;
      if (isGradedAssignmentType(a.assignmentType)) {
        const academicScore = effectiveAcademicScore(a);
        return academicScore === null ? (
          <span className="text-content-muted">—</span>
        ) : (
          <strong className="text-lg font-bold tabular-nums text-[var(--gold-leaf-text)]">{formatScore(academicScore)}</strong>
        );
      }
      return <CompletionResultBadge result={evaluateCompletionResult({ ...a, status: a.submissionStatus })} />;
    },
  },
  {
    id: "submittedAt",
    header: "Nộp lúc",
    meta: { wideOnly: true },
    cell: ({ row }) => <span className="whitespace-nowrap text-xs text-content-muted">{formatDateTime(row.original.submittedAt)}</span>,
  },
];

/** Bảng điểm học sinh theo bài tập được giao (Role Matrix row 25). */
export function StudentGradeBook() {
  const { data: studentClasses = [] } = useApiStudentClassrooms();
  const activeClass = studentClasses.find((c) => c.status === "ACTIVE");
  const { data, isLoading, isError, error, refetch } = useMyAssignments({ page: 0, size: 100 });
  const [selectedClassId, setSelectedClassId] = React.useState<string>("");
  const classId = selectedClassId || (activeClass ? activeClass.id : ALL);

  const all = React.useMemo(() => data?.items ?? [], [data]);
  const classes = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const c of studentClasses) {
      map.set(c.id, c.status === "ARCHIVED" ? `${c.className} (Đã lưu trữ)` : c.className);
    }
    for (const a of all) {
      if (!map.has(a.classroomId)) map.set(a.classroomId, a.className);
    }
    return [...map].map(([id, name]) => ({ id, name }));
  }, [all, studentClasses]);

  const rows = React.useMemo(() => {
    const list = classId === ALL ? all : all.filter((a) => a.classroomId === classId);
    return list.slice().sort((x, y) => (parseLocal(y.deadline)?.getTime() ?? 0) - (parseLocal(x.deadline)?.getTime() ?? 0));
  }, [all, classId]);

  const stats = React.useMemo(() => {
    const gradedScores = rows.map((a) => effectiveAcademicScore(a)).filter((v): v is number => v !== null);
    const counted = rows.filter((a) => a.submissionStatus !== "EXEMPTED");
    const onTime = counted.filter((a) => a.submissionStatus === "SUBMITTED").length;
    const late = counted.filter((a) => a.submissionStatus === "LATE_SUBMITTED").length;
    return {
      average: gradedScores.length ? gradedScores.reduce((s, v) => s + v, 0) / gradedScores.length : null,
      scoredCount: gradedScores.length,
      done: counted.filter((a) => isDone(a.submissionStatus)).length,
      total: counted.length,
      onTime,
      late,
    };
  }, [rows]);

  if (isError) {
    return (
      <AssignmentLoadError title="Không tải được bảng điểm" message={apiErrorMessage(error, "Vui lòng kiểm tra kết nối rồi thử lại.")} onRetry={() => void refetch()} />
    );
  }
  if (!isLoading && all.length === 0) {
    return <EmptyState mascot="idle" title="Chưa có bài tập nào" description="Khi thầy cô giao bài cho lớp của bạn, điểm sẽ hiện ở đây." />;
  }

  return (
    <Panel>
      <SectionHeading
        title="Bảng điểm & chuyên cần"
        description="Điểm học lực (thang 10) tính từ Bài kiểm tra & Vấn đáp nhân vật; bài tự học đánh giá Đạt / Chưa đạt."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <KpiTile
          label="Điểm TB học lực"
          value={stats.average === null ? "—" : formatScore(stats.average)}
          hint={stats.average === null ? "Chưa có bài chấm điểm" : `Từ ${stats.scoredCount} bài Kiểm tra & Vấn đáp nhân vật`}
          icon={<Star className="h-4 w-4 text-[var(--gold-leaf)]" aria-hidden="true" />}
        />
        <KpiTile
          label="Chuyên cần (đã nộp)"
          value={`${stats.done}/${stats.total}`}
          hint="Tính trên cả 5 dạng bài"
          icon={<CheckCircle2 className="h-4 w-4 text-[var(--jade)]" aria-hidden="true" />}
        />
        <KpiTile
          label="Nộp đúng hạn"
          value={`${stats.onTime}/${stats.total}`}
          hint={stats.late > 0 ? `${stats.late} bài nộp muộn` : "Không có bài nộp muộn"}
          icon={<Clock className="h-4 w-4 text-[var(--men-lam)]" aria-hidden="true" />}
        />
      </div>

      {classes.length > 1 && (
        <StaffFormSelect
          value={classId}
          onValueChange={setSelectedClassId}
          options={[{ value: ALL, label: "Tất cả lớp (gồm lớp cũ)" }, ...classes.map((c) => ({ value: c.id, label: `Lớp ${c.name}` }))]}
          className="w-full sm:w-[240px]"
        />
      )}

      <StaffDataTable columns={columns} data={rows} isLoading={isLoading} emptyMessage="Không có bài tập nào." />
      {(data?.totalElements ?? 0) > all.length && (
        <p className="text-[12px] text-content-muted">
          Đang hiện {all.length}/{data?.totalElements} bài gần nhất.
        </p>
      )}
    </Panel>
  );
}
