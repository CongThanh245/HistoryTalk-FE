"use client";

// Bai tap da giao: chay tren API that (GET /teacher/assignments/classroom/{id}).
// BE khong co API liet ke bai tap cua giao vien tren moi lop -> tai rieng tung lop roi gop lai.
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueries } from "@tanstack/react-query";
import { ArrowRight, ClipboardList, Plus } from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";
import { StaffFormSelect } from "@/components/staff/staff-form";
import { SaasShell, SearchInput, normalizeText } from "@/components/saas/saas-ui";
import { ALL, TD, TH, TR, TableShell } from "@/components/saas/teaching-ui";
import { LIST_SEARCH_CLASS, ListHeader } from "@/components/commons/list-header";
import { ClassroomCardsSkeleton, ClassroomLoadError } from "@/components/saas/api-classroom-ui";
import { relativeTime } from "@/components/saas/student-assignment-card";
import {
  ASSIGNMENT_STATUS_META,
  ASSIGNMENT_TYPES,
  ASSIGNMENT_TYPE_META,
  ApiAssignmentTypeBadge,
  AssignmentCounts,
  AssignmentStatusBadge,
  newAssignmentHref,
  parseLocalDateTime,
  requirementText,
} from "@/components/saas/teacher-class-assignments";
import { ROUTES } from "@/constants/routes";
import { useRole } from "@/features/auth/usePermission";
import { apiErrorMessage, useMyApiClassrooms } from "@/features/saas/hooks-api";
import { assignmentKeys } from "@/features/saas/hooks-assignment-api";
import { assignmentService, type AssignmentStatus, type AssignmentType, type TeacherAssignmentListParams } from "@/services/assignment.service";
import { cn } from "@/lib/utils/cn";
import { formatVietnamDate, formatVietnamTime } from "@/lib/utils/datetime";

/** So bai toi da tai cho moi lop (BE phan trang, mac dinh 20). */
const PER_CLASS = 100;

const STATUS_FILTERS: { value: AssignmentStatus | typeof ALL; label: string }[] = [
  { value: "ACTIVE", label: ASSIGNMENT_STATUS_META.ACTIVE.label },
  { value: ALL, label: "Tất cả" },
  { value: "ARCHIVED", label: ASSIGNMENT_STATUS_META.ARCHIVED.label },
  { value: "CANCELLED", label: ASSIGNMENT_STATUS_META.CANCELLED.label },
];

/** Under this much time left an open assignment's deadline turns warning-coloured. */
const SOON_MS = 48 * 60 * 60 * 1000;

/** Date first (what people scan for), then time and how long is left for open assignments. */
function DeadlineCell({ deadline, active }: { deadline: string; active: boolean }) {
  const d = parseLocalDateTime(deadline);
  if (!d) return <span className="text-content-subtle">—</span>;
  const left = d.getTime() - Date.now();
  return (
    <div className="tabular-nums">
      <p className="font-medium text-content-heading">
        {formatVietnamDate(deadline)}
        <span className="ml-1.5 text-xs font-normal text-content-muted">{formatVietnamTime(deadline)}</span>
      </p>
      {active && (
        <p className={cn("text-xs", left < 0 ? "text-content-muted" : left <= SOON_MS ? "font-semibold text-[var(--status-warning)]" : "text-[var(--text-secondary)]")}>
          {relativeTime(deadline)}
        </p>
      )}
    </div>
  );
}

/** Assignments the teacher gave to their classes (Role Matrix row 16). */
export default function TeachingAssignmentsPage() {
  return (
    <SaasShell variant="app" title="Bài tập đã giao" description="Bài đọc sự kiện lịch sử, trò chuyện với nhân vật và bài kiểm tra kèm hạn nộp cho các lớp của bạn.">
      <React.Suspense fallback={null}>
        <AssignmentList />
      </React.Suspense>
    </SaasShell>
  );
}

function AssignmentList() {
  const role = useRole();
  const router = useRouter();
  const params = useSearchParams();
  const { classes, truncated, isLoading, isError, error, refetch } = useMyApiClassrooms(role);

  const requested = params.get("classId");
  const classId = requested && classes.some((c) => c.id === requested) ? requested : ALL;
  const [status, setStatus] = React.useState<AssignmentStatus | typeof ALL>("ACTIVE");
  const [type, setType] = React.useState<AssignmentType | typeof ALL>(ALL);
  const [search, setSearch] = React.useState("");

  const setClass = (v: string) =>
    router.replace(v === ALL ? ROUTES.TEACHING.ASSIGNMENTS : `${ROUTES.TEACHING.ASSIGNMENTS}?classId=${encodeURIComponent(v)}`, { scroll: false });

  const targetClasses = classId === ALL ? classes : classes.filter((c) => c.id === classId);
  // Moi trang thai tai chung 1 lan, loc o FE: tab trang thai hien duoc so bai cua tung trang thai.
  const listParams: TeacherAssignmentListParams = { page: 0, size: PER_CLASS };
  const results = useQueries({
    queries: targetClasses.map((c) => ({
      queryKey: assignmentKeys.byClassroom(c.id, listParams),
      queryFn: () => assignmentService.listByClassroom(c.id, listParams),
      // The app turns refetch-on-mount off globally: a list marked stale elsewhere (cancelled, closed or edited on
      // the detail page) would come back from the cache unchanged, so a cancelled assignment showed as "Đang giao".
      refetchOnMount: true,
    })),
  });

  if (role !== "TEACHER") {
    return <EmptyState icon={ClipboardList} title="Dành cho giáo viên" description="Mục này dành cho tài khoản giáo viên của trường." />;
  }
  if (isLoading) return <ClassroomCardsSkeleton count={3} />;
  if (isError) {
    return <ClassroomLoadError message={apiErrorMessage(error, "Vui lòng kiểm tra kết nối rồi thử lại.")} onRetry={() => void refetch()} />;
  }
  if (classes.length === 0) {
    return <EmptyState icon={ClipboardList} title="Chưa có lớp giảng dạy" description="Bạn cần được phân công lớp trước khi giao bài." />;
  }

  const loading = results.some((r) => r.isPending);
  const failed = results.filter((r) => r.isError);
  const all = results.flatMap((r) => r.data?.items ?? []);
  const clipped = results.some((r) => (r.data?.totalElements ?? 0) > (r.data?.items.length ?? 0));
  const q = normalizeText(search);
  const matching = all.filter((a) => (type === ALL || a.assignmentType === type) && (!q || normalizeText(`${a.title} ${a.targetTitle ?? ""}`).includes(q)));
  const statusTabs = STATUS_FILTERS.map((f) => ({
    ...f,
    count: loading ? undefined : f.value === ALL ? matching.length : matching.filter((a) => a.status === f.value).length,
  }));
  const rows = matching
    .filter((a) => status === ALL || a.status === status)
    // Gop nhieu lop: bai moi tao truoc (giong thu tu mac dinh cua BE).
    .sort((x, y) => (y.createdAt ?? "").localeCompare(x.createdAt ?? ""));

  const newHref = newAssignmentHref(classId === ALL ? null : classId);

  return (
    <section className="space-y-4 rounded-sm border border-border-card bg-[var(--bg-surface)] p-4 sm:p-6">
      <ListHeader
        title="Danh sách bài tập"
        total={loading ? null : rows.length}
        actions={
          <Link href={newHref} className="btn-crimson w-full sm:w-auto">
            <Plus className="h-4 w-4" aria-hidden="true" /> Giao bài tập
          </Link>
        }
      >
        <SearchInput value={search} onChange={setSearch} placeholder="Tìm theo tên bài, nội dung..." className={LIST_SEARCH_CLASS} />
        <StaffFormSelect
          value={status}
          onValueChange={(v) => setStatus(v as typeof status)}
          options={statusTabs.map((t) => ({ value: t.value, label: t.count == null ? t.label : `${t.label} (${t.count})` }))}
          className="w-full sm:w-[170px]"
        />
        <StaffFormSelect
          value={classId}
          onValueChange={setClass}
          options={[{ value: ALL, label: "Tất cả lớp" }, ...classes.map((c) => ({ value: c.id, label: `Lớp ${c.className}` }))]}
          className="w-full sm:w-[170px]"
        />
        <StaffFormSelect
          value={type}
          onValueChange={setType}
          options={[{ value: ALL, label: "Mọi loại bài" }, ...ASSIGNMENT_TYPES.map((t) => ({ value: t, label: ASSIGNMENT_TYPE_META[t].label }))]}
          className="w-full sm:w-[180px]"
        />
      </ListHeader>

      {failed.length > 0 && (
        <ClassroomLoadError
          message={`${failed.length} lớp không tải được bài tập: ${apiErrorMessage(failed[0].error, "lỗi không xác định")}`}
          onRetry={() => failed.forEach((r) => void r.refetch())}
        />
      )}

      {loading && rows.length === 0 ? (
        <div className="h-40 animate-pulse rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] motion-reduce:animate-none" aria-busy="true" />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Không có bài tập phù hợp"
          description="Thử đổi bộ lọc hoặc giao bài mới cho lớp."
          action={
            <Link href={newHref} className="btn-ink">
              Giao bài tập
            </Link>
          }
        />
      ) : (
        <TableShell>
          <thead>
            <tr className="border-b border-[var(--border-strong)]">
              <th className={TH}>Bài tập</th>
              <th className={TH}>Lớp</th>
              <th className={TH}>Hạn nộp</th>
              <th className={TH}>Nộp bài</th>
              <th className={TH}>Trạng thái</th>
              <th className={cn(TH, "text-right")}>
                <span className="sr-only">Chi tiết</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.assignmentId} className={TR}>
                <td className={cn(TD, "max-w-[300px]")}>
                  <Link
                    href={ROUTES.TEACHING.ASSIGNMENT_DETAIL(a.assignmentId)}
                    className="block truncate font-semibold text-content-heading hover:text-[var(--accent-gold)] hover:underline"
                    title={a.title}
                  >
                    {a.title}
                  </Link>
                  <div className="mt-1 flex min-w-0 items-center gap-2">
                    <ApiAssignmentTypeBadge type={a.assignmentType} />
                    <span className="truncate text-xs text-content-muted" title={a.targetTitle ?? undefined}>
                      {a.targetTitle || "—"} · {requirementText(a.assignmentType, a.minRequirement, a.examQuestionCount, a.timeLimitSeconds)}
                    </span>
                  </div>
                </td>
                <td className={cn(TD, "font-medium")}>
                  <Link href={ROUTES.CLASS_DETAIL(a.classroomId)} className="hover:text-[var(--accent-gold)]">
                    {a.className}
                  </Link>
                </td>
                <td className={TD}>
                  <DeadlineCell deadline={a.deadline} active={a.status === "ACTIVE"} />
                </td>
                <td className={TD}>
                  <AssignmentCounts assignment={a} compact />
                </td>
                <td className={TD}>
                  <AssignmentStatusBadge status={a.status} />
                </td>
                <td className={cn(TD, "text-right")}>
                  <Link
                    href={ROUTES.TEACHING.ASSIGNMENT_DETAIL(a.assignmentId)}
                    className="inline-grid h-8 w-8 place-items-center rounded-sm text-content-muted hover:bg-[var(--bg-elevated)] hover:text-[var(--accent-gold)]"
                    aria-label={`Chi tiết ${a.title}`}
                    title="Chi tiết"
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </TableShell>
      )}

      {(clipped || truncated) && (
        <p className="text-xs text-content-muted">
          {clipped && `Mỗi lớp chỉ hiển thị ${PER_CLASS} bài mới nhất. `}
          {truncated && "Chỉ tải 100 lớp đầu tiên."}
        </p>
      )}
    </section>
  );
}
