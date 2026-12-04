"use client";

import * as React from "react";
import { Users } from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";
import { SaasShell } from "@/components/saas/saas-ui";
import { StudentWorkspace } from "@/components/saas/student-workspace";
import { ApiClassroomCard, ClassroomCardsSkeleton, ClassroomLoadError } from "@/components/saas/api-classroom-ui";
import { SegmentedFilter } from "@/components/saas/teaching-ui";
import { useRole } from "@/features/auth/usePermission";
import { apiErrorMessage, useMyApiClassrooms } from "@/features/saas/hooks-api";

type TeacherClassFilter = "ACTIVE" | "ARCHIVED" | "ALL";

/**
 * "Không gian lớp học". School students land here (ROLE_HOME): their classes and workspace.
 * Teachers see the classes they are assigned to. Classes come from the classroom API.
 */
export default function MyClassesPage() {
  const role = useRole();
  const isStudent = role === "SCHOOL_STUDENT";
  return (
    <SaasShell
      variant="app"
      title={isStudent ? "Lớp học của bạn" : "Lớp học"}
      // Students get the greeting as the page heading instead (StudentWorkspace).
      hideHeading={isStudent}
      description={isStudent ? undefined : "Các lớp bạn được phân công dạy."}
    >
      <MyClasses role={role} />
    </SaasShell>
  );
}

function MyClasses({ role }: { role: string | null }) {
  const [statusFilter, setStatusFilter] = React.useState<TeacherClassFilter>("ACTIVE");
  const { classes, truncated, isLoading, isError, error, refetch } = useMyApiClassrooms(role);

  if (role !== "TEACHER" && role !== "SCHOOL_STUDENT") {
    return <EmptyState title="Không có lớp học" description="Mục này dành cho tài khoản giáo viên và học sinh của trường." />;
  }
  if (isLoading) return <ClassroomCardsSkeleton count={role === "SCHOOL_STUDENT" ? 1 : 3} />;
  if (isError) {
    return <ClassroomLoadError message={apiErrorMessage(error, "Vui lòng kiểm tra kết nối rồi thử lại.")} onRetry={() => void refetch()} />;
  }
  if (classes.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title={role === "TEACHER" ? "Bạn chưa được phân công lớp nào" : "Bạn chưa thuộc lớp nào"}
        description={role === "TEACHER" ? "Quản trị trường sẽ phân công lớp cho bạn." : "Liên hệ giáo viên hoặc quản trị trường."}
      />
    );
  }
  if (role === "SCHOOL_STUDENT") return <StudentWorkspace classes={classes} />;

  const activeCount = classes.filter((c) => c.status === "ACTIVE").length;
  const archivedCount = classes.filter((c) => c.status === "ARCHIVED").length;
  const shownClasses =
    statusFilter === "ALL"
      ? classes
      : classes.filter((c) => c.status === statusFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedFilter
          variant="pills"
          label="Trạng thái lớp học"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "ACTIVE", label: "Đang hoạt động", count: activeCount },
            { value: "ARCHIVED", label: "Đã lưu trữ", count: archivedCount },
            { value: "ALL", label: "Tất cả", count: classes.length },
          ]}
        />
      </div>

      {shownClasses.length === 0 ? (
        <div className="rounded-sm border border-dashed border-[var(--border-strong)] p-6 text-center">
          <p className="text-sm font-semibold text-content-heading">
            {statusFilter === "ACTIVE" ? "Bạn hiện không có lớp nào đang hoạt động." : "Không có lớp nào ở trạng thái đã lưu trữ."}
          </p>
          {statusFilter === "ACTIVE" && archivedCount > 0 && (
            <button type="button" className="archive-link mt-2" onClick={() => setStatusFilter("ARCHIVED")}>
              Xem {archivedCount} lớp đã lưu trữ
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shownClasses.map((c) => (
            <ApiClassroomCard key={c.id} classroom={c} role="TEACHER" />
          ))}
        </div>
      )}
      {truncated && <p className="text-xs text-content-muted">Đang hiển thị 100 lớp đầu tiên.</p>}
    </div>
  );
}
