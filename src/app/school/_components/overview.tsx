"use client";

import { BookOpen, GraduationCap, Users } from "lucide-react";

import { StaffStatCard, StaffStatsGrid } from "@/components/staff/staff-stat-card";
import { SectionHeading, formatNumber } from "@/components/saas/saas-ui";
import { Skeleton } from "@/components/ui/skeleton";
import { academicYearLabel, currentAcademicYear } from "@/components/saas/class-form-dialog";
import { useApiSchoolClassrooms, useApiTeachers, useApiTokenQuota } from "@/features/saas/hooks-api";
import { useSchoolAdminDashboard } from "@/features/dashboard/hooks";
import { TokenHero } from "./quota";
import { StudentRecognitionPanel } from "./student-recognition";
import { ClassTokenUsagePanel } from "./token-usage";
import { SchoolAnalyticsSection } from "./analytics";
import { ErrorBlock } from "./shared";

/** Ti le tu BE theo thang 0–100. */
function formatRate(q: { isPending: boolean; isError: boolean }, value: number | undefined) {
  if (q.isPending) return "…";
  if (q.isError || value === undefined) return "—";
  return `${value.toFixed(1)}%`;
}

/** School Admin dashboard widgets backed by the API: school + token pool from the API, counts of classes / teachers. */
export function OverviewWidgets() {
  const quota = useApiTokenQuota();
  const yearClasses = useApiSchoolClassrooms({ page: 0, size: 1, academicYear: currentAcademicYear() });
  const teachers = useApiTeachers({ page: 0, size: 1 });
  // GET /school-admin/dashboard — so hoc sinh, token hoc sinh da dung, thong ke nop bai.
  const analytics = useSchoolAdminDashboard();
  const analyticsStat = (value: number | undefined) =>
    analytics.isPending ? "…" : analytics.isError || value === undefined ? "—" : formatNumber(value);

  const stat = (q: { isPending: boolean; isError: boolean; data?: { totalElements: number } }) =>
    q.isPending ? "…" : q.isError ? "—" : formatNumber(q.data?.totalElements ?? 0);

  return (
    <div className="space-y-8">
      {quota.isPending ? (
        <Skeleton className="h-72 w-full" />
      ) : quota.isError ? (
        <ErrorBlock error={quota.error} fallback="Không tải được thông tin trường." onRetry={() => void quota.refetch()} />
      ) : (
        <TokenHero quota={quota.data} dash={analytics.data} />
      )}

      <StaffStatsGrid className="sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-3">
        <StaffStatCard
          label={`Lớp năm học ${academicYearLabel(currentAcademicYear())}`}
          value={stat(yearClasses)}
          icon={<BookOpen className="h-5 w-5" />}
          tone="blue"
        />
        <StaffStatCard label="Giáo viên" value={stat(teachers)} icon={<GraduationCap className="h-5 w-5" />} tone="green" />
        <StaffStatCard label="Học sinh" value={analyticsStat(analytics.data?.totalStudents)} icon={<Users className="h-5 w-5" />} tone="gold" />
      </StaffStatsGrid>

      {/* Cards straight under the heading, like the row above: no card-in-card frame. */}
      <section className="space-y-4">
        <SectionHeading title="Tình hình nộp bài" description="Mỗi học sinh được giao một bài tính là một lượt." />
        <StaffStatsGrid className="sm:grid-cols-2 lg:grid-cols-4">
          <StaffStatCard label="Lượt bài được giao" value={analyticsStat(analytics.data?.assignmentStats?.totalSubmissions)} tone="muted" />
          <StaffStatCard label="Hoàn thành" value={formatRate(analytics, analytics.data?.assignmentStats?.completedRate)} tone="green" />
          <StaffStatCard label="Nộp muộn" value={formatRate(analytics, analytics.data?.assignmentStats?.lateSubmittedRate)} tone="amber" />
          <StaffStatCard label="Chưa làm" value={formatRate(analytics, analytics.data?.assignmentStats?.notStartedRate)} tone="red" />
        </StaffStatsGrid>
      </section>

      <ClassTokenUsagePanel />

      <StudentRecognitionPanel
        diligent={analytics.data?.topDiligentStudents ?? []}
        attention={analytics.data?.studentsNeedingAttention ?? []}
        isPending={analytics.isPending}
      />

      <SchoolAnalyticsSection />
    </div>
  );
}
