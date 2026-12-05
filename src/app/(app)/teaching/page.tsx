"use client";

// Tong quan giang day tren API that: lop (GET /teacher/classrooms), thong ke lop
// (GET /teacher/dashboard/classrooms/{id}) va bai tap (GET /teacher/assignments/classroom/{id}).
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Users } from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";
import { SaasShell, SectionHeading, formatNumber } from "@/components/saas/saas-ui";
import { StaffFormSelect } from "@/components/staff/staff-form";
import { academicYearLabel, currentAcademicYear } from "@/components/saas/class-form-dialog";
import { ClassCodeCopy, ClassroomCardsSkeleton, ClassroomLoadError, ClassroomStatusPill, classroomMeta } from "@/components/saas/api-classroom-ui";
import { TeacherClassKpis, TeacherClassStudents, type StudentQuickFilter } from "@/components/saas/teacher-classroom-analytics";
import { TeacherClassAssignments, type AssignmentFilterStatus } from "@/components/saas/teacher-class-assignments";
import { TeacherLatestAssignments } from "@/components/saas/teacher-latest-assignments";
import { ClassStudentsTokenDialog } from "@/app/school/_components/token-usage";
import { useTeacherClassesOverview } from "@/features/dashboard/hooks";
import { ROUTES } from "@/constants/routes";
import { useRole } from "@/features/auth/usePermission";
import { apiErrorMessage, useMyApiClassrooms } from "@/features/saas/hooks-api";
import { cn } from "@/lib/utils/cn";

/** Toi da bao nhieu lop thi chon bang nut; nhieu hon thi dung dropdown. */
const MAX_CLASS_TABS = 6;
const ALL = "ALL";

type StatusFilter = "ACTIVE" | "ARCHIVED" | "ALL";

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "ACTIVE", label: "Đang dạy" },
  { value: "ARCHIVED", label: "Đã lưu trữ" },
  { value: "ALL", label: "Tất cả trạng thái" },
];

/** Teacher dashboard: assignments and AI interaction of the classes they teach (Role Matrix row 24). */
export default function TeachingDashboardPage() {
  return (
    <SaasShell
      variant="app"
      title="Tổng quan giảng dạy"
      description="Theo dõi tiến độ nộp bài, kết quả học tập, học sinh cần hỗ trợ và lịch sử lớp bạn phụ trách."
    >
      <React.Suspense fallback={null}>
        <Dashboard />
      </React.Suspense>
    </SaasShell>
  );
}

function Dashboard() {
  const role = useRole();
  const router = useRouter();
  const params = useSearchParams();
  const thisYear = currentAcademicYear();
  const { classes, truncated, isLoading, isError, error, refetch } = useMyApiClassrooms(role);
  // Token cac lop GV phu trach (dung cho dialog xem token tung hoc sinh tren header lop).
  const overview = useTeacherClassesOverview(role === "TEACHER");
  const tokensOf = (id: string) => overview.data?.classrooms.find((c) => c.classroomId === id);
  const [tokenDialog, setTokenDialog] = React.useState(false);

  const [yearFilter, setYearFilter] = React.useState<string>(String(thisYear));
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("ACTIVE");
  const [studentFilterSignal, setStudentFilterSignal] = React.useState<{ value: StudentQuickFilter; tick: number } | undefined>();
  const [assignmentFilterSignal, setAssignmentFilterSignal] = React.useState<{ value: AssignmentFilterStatus; tick: number } | undefined>();

  const yearOptions = React.useMemo(() => {
    const years = new Set<number>([thisYear]);
    for (const c of classes) years.add(c.academicYear);
    return [
      { value: ALL, label: "Mọi năm học" },
      ...[...years].sort((a, b) => b - a).map((y) => ({ value: String(y), label: `Năm học ${academicYearLabel(y)}` })),
    ];
  }, [classes, thisYear]);

  const visibleClasses = React.useMemo(
    () =>
      classes.filter(
        (c) =>
          (yearFilter === ALL || c.academicYear === Number(yearFilter)) &&
          (statusFilter === "ALL" || c.status === statusFilter),
      ),
    [classes, yearFilter, statusFilter],
  );

  // Upcoming cards only consider ACTIVE classes in the chosen year scope.
  const upcomingClassIds = React.useMemo(
    () =>
      classes
        .filter((c) => c.status === "ACTIVE" && (yearFilter === ALL || c.academicYear === Number(yearFilter)))
        .map((c) => c.id),
    [classes, yearFilter],
  );

  if (role !== "TEACHER") {
    return <EmptyState icon={Users} title="Dành cho giáo viên" description="Mục này dành cho tài khoản giáo viên của trường." />;
  }
  if (isLoading) return <ClassroomCardsSkeleton count={3} />;
  if (isError) {
    return <ClassroomLoadError message={apiErrorMessage(error, "Vui lòng kiểm tra kết nối rồi thử lại.")} onRetry={() => void refetch()} />;
  }
  if (classes.length === 0) {
    return <EmptyState icon={Users} title="Chưa có lớp giảng dạy" description="Quản trị trường sẽ phân công lớp cho bạn. Khi đó số liệu sẽ hiện ở đây." />;
  }

  const requested = params.get("classId");
  const current =
    visibleClasses.find((c) => c.id === requested) ??
    visibleClasses.find((c) => c.studentCount > 0) ??
    visibleClasses[0] ??
    null;
  const setClass = (v: string) => router.replace(`${ROUTES.TEACHING.HOME}?classId=${encodeURIComponent(v)}`, { scroll: false });

  const jumpToStudentFilter = (value: StudentQuickFilter) => {
    setStudentFilterSignal((prev) => ({ value, tick: (prev?.tick ?? 0) + 1 }));
    document.getElementById("class-students")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const jumpToAssignmentFilter = (value: AssignmentFilterStatus) => {
    setAssignmentFilterSignal((prev) => ({ value, tick: (prev?.tick ?? 0) + 1 }));
    document.getElementById("class-assignments")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-10">
      <TeacherLatestAssignments classIds={upcomingClassIds} />

      <section aria-label="Lớp của tôi" className="rounded-sm border border-border-card bg-[var(--bg-surface)]">
        <div className="flex flex-col gap-3 border-b border-[var(--border-default)] px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-medium text-content-muted">Lớp của tôi</span>
            {visibleClasses.length > 0 &&
              (visibleClasses.length <= MAX_CLASS_TABS ? (
                <div role="tablist" aria-label="Chọn lớp" className="inline-flex flex-wrap gap-0.5 rounded-lg bg-[var(--status-neutral-bg)] p-0.5">
                  {visibleClasses.map((c) => {
                    const active = current?.id === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setClass(c.id)}
                        className={cn(
                          "h-8 rounded-md px-3 text-sm transition-colors",
                          active
                            ? "bg-[var(--bg-elevated)] font-semibold text-content-heading shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
                            : "font-medium text-[var(--text-tertiary)] hover:text-content-heading",
                        )}
                      >
                        {c.className}
                        {statusFilter === "ALL" && c.status === "ARCHIVED" && (
                          <span className="ml-1.5 text-[11px] font-normal text-content-subtle">(lưu trữ)</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <StaffFormSelect
                  value={current?.id ?? ""}
                  onValueChange={setClass}
                  options={visibleClasses.map((c) => ({
                    value: c.id,
                    label: `Lớp ${c.className} · ${academicYearLabel(c.academicYear)}`,
                  }))}
                  className="w-full sm:w-[260px]"
                />
              ))}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <StaffFormSelect
              value={yearFilter}
              onValueChange={setYearFilter}
              options={yearOptions}
              searchable={false}
              className="w-full sm:w-[210px]"
            />
            <StaffFormSelect
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as StatusFilter)}
              options={STATUS_OPTIONS}
              searchable={false}
              className="w-full sm:w-[175px]"
            />
          </div>
        </div>

        {current ? (
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="archive-title is-plain text-2xl">Lớp {current.className}</h2>
                <ClassroomStatusPill status={current.status} />
              </div>
              <p className="mt-0.5 text-xs text-content-muted">
                {classroomMeta(current)} · {current.studentCount} học sinh
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {tokensOf(current.id) && (
                <button type="button" className="archive-link text-xs" onClick={() => setTokenDialog(true)}>
                  {formatNumber(tokensOf(current.id)!.tokensUsedTotal)} token đã dùng · xem từng học sinh
                </button>
              )}
              <ClassCodeCopy code={current.classCode} />
              <Link href={ROUTES.CLASS_DETAIL(current.id)} className="btn-line">
                Mở lớp <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ) : (
          <div className="p-6 text-center">
            <p className="text-sm font-semibold text-content-heading">
              Không có lớp nào khớp bộ lọc ({yearFilter === ALL ? "mọi năm học" : `năm học ${academicYearLabel(Number(yearFilter))}`} ·{" "}
              {STATUS_OPTIONS.find((o) => o.value === statusFilter)?.label}).
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-3">
              {statusFilter !== "ARCHIVED" && (
                <button type="button" className="archive-link text-xs" onClick={() => setStatusFilter("ARCHIVED")}>
                  Xem lớp đã lưu trữ
                </button>
              )}
              {(yearFilter !== ALL || statusFilter !== "ALL") && (
                <button
                  type="button"
                  className="archive-link text-xs"
                  onClick={() => {
                    setYearFilter(ALL);
                    setStatusFilter("ALL");
                  }}
                >
                  Hiển thị mọi năm học &amp; trạng thái
                </button>
              )}
            </div>
          </div>
        )}
      </section>
      {truncated && <p className="text-xs text-content-muted">Chỉ tải 100 lớp đầu tiên.</p>}
      <ClassStudentsTokenDialog
        classroom={current && tokenDialog && tokensOf(current.id) ? tokensOf(current.id)! : null}
        onOpenChange={(o) => !o && setTokenDialog(false)}
      />

      {current && (
        <>
          <TeacherClassKpis
            classId={current.id}
            onSelectStudentFilter={jumpToStudentFilter}
            onSelectAssignmentFilter={jumpToAssignmentFilter}
          />

          <div id="class-assignments" className="scroll-mt-6">
            <TeacherClassAssignments
              classId={current.id}
              className={current.className}
              externalStatusFilter={assignmentFilterSignal}
            />
          </div>

          <div id="class-students" className="scroll-mt-6 space-y-4">
            <SectionHeading
              title={`Học sinh lớp ${current.className}`}
              description="Tiến độ làm bài tập, điểm trung bình (thang 10) và mức độ tương tác của từng học sinh."
            />
            <TeacherClassStudents classId={current.id} externalFilter={studentFilterSignal} />
          </div>
        </>
      )}
    </div>
  );
}
