"use client";

import * as React from "react";
import { ChevronRight } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Panel, SearchInput, SectionHeading, formatNumber } from "@/components/saas/saas-ui";
import { Skeleton } from "@/components/ui/skeleton";
import { StaffFormSelect } from "@/components/staff/staff-form";
import { FetchingBadge, FetchingBar } from "@/components/commons/fetching-indicator";
import { formatScore } from "@/components/saas/student-assignment-card";
import { useClassroomTokenUsage, useSchoolAdminDashboard, useStudentTokenUsage } from "@/features/dashboard/hooks";
import type { ClassroomTokenUsage } from "@/services/analytics-dashboard.service";
import { cn } from "@/lib/utils/cn";
import { ErrorBlock, useDebouncedValue } from "./shared";

const ALL = "ALL";
type CompetitionSort = "completion" | "score" | "tokens";

/**
 * Thi dua hoc tap & su dung AI giua cac lop (GET /school-admin/analytics/classrooms):
 * xep hang theo ty le hoan thanh bai tap, diem TB lop hoac token AI; bam mot lop de xem tung hoc sinh.
 */
export function ClassTokenUsagePanel() {
  const [grade, setGrade] = React.useState(ALL);
  const [statusFilter, setStatusFilter] = React.useState<"ACTIVE" | typeof ALL>("ACTIVE");
  const [sortBy, setSortBy] = React.useState<CompetitionSort>("completion");
  const [search, setSearch] = React.useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const q = useClassroomTokenUsage({
    page: 0,
    size: 50,
    sort: "tokensUsedTotal,desc",
    ...(grade !== ALL && { gradeLevel: Number(grade) }),
    ...(statusFilter !== ALL && { status: statusFilter }),
    ...(debounced && { search: debounced }),
  });
  const [open, setOpen] = React.useState<ClassroomTokenUsage | null>(null);
  // API danh sach loi thi dung tam top lop trong dashboard (khong loc duoc).
  const dash = useSchoolAdminDashboard();
  const fallback = q.isError ? (dash.data?.topClassroomsByTokenUsage ?? []) : [];
  const rawRows = q.isError ? fallback : (q.data?.items ?? []);
  const rows = React.useMemo(() => {
    const list = rawRows.slice();
    list.sort((a, b) => {
      if (sortBy === "completion") {
        return (
          (b.assignmentCompletionRate ?? 0) - (a.assignmentCompletionRate ?? 0) ||
          (b.avgAssignmentScore ?? -1) - (a.avgAssignmentScore ?? -1) ||
          b.tokensUsedTotal - a.tokensUsedTotal
        );
      }
      if (sortBy === "score") {
        return (
          (b.avgAssignmentScore ?? -1) - (a.avgAssignmentScore ?? -1) ||
          (b.assignmentCompletionRate ?? 0) - (a.assignmentCompletionRate ?? 0) ||
          b.tokensUsedTotal - a.tokensUsedTotal
        );
      }
      return b.tokensUsedTotal - a.tokensUsedTotal || (b.assignmentCompletionRate ?? 0) - (a.assignmentCompletionRate ?? 0);
    });
    return list;
  }, [rawRows, sortBy]);

  return (
    <Panel>
      <SectionHeading
        title="Thi đua học tập & sử dụng AI giữa các lớp"
        description="So sánh tỷ lệ hoàn thành bài tập, điểm trung bình và mức độ dùng AI giữa các lớp. Bấm vào một lớp để xem từng học sinh."
        actions={
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <StaffFormSelect
              value={sortBy}
              onValueChange={(v) => setSortBy(v as CompetitionSort)}
              className="w-full sm:w-48"
              searchable={false}
              options={[
                { value: "completion", label: "Xếp: Hoàn thành bài tập" },
                { value: "score", label: "Xếp: Điểm TB lớp" },
                { value: "tokens", label: "Xếp: Dùng AI nhiều nhất" },
              ]}
            />
            <StaffFormSelect
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as "ACTIVE" | typeof ALL)}
              className="w-full sm:w-40"
              searchable={false}
              options={[
                { value: "ACTIVE", label: "Lớp đang hoạt động" },
                { value: ALL, label: "Tất cả trạng thái" },
              ]}
            />
            <StaffFormSelect
              value={grade}
              onValueChange={setGrade}
              className="w-full sm:w-32"
              options={[{ value: ALL, label: "Mọi khối" }, ...[10, 11, 12].map((g) => ({ value: String(g), label: `Khối ${g}` }))]}
            />
            <SearchInput value={search} onChange={setSearch} placeholder="Tìm lớp, giáo viên..." />
          </div>
        }
      />

      {q.isPending ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      ) : q.isError && rows.length === 0 ? (
        <ErrorBlock error={null} fallback="Chưa tải được bảng thi đua các lớp. Vui lòng thử lại sau." onRetry={() => void q.refetch()} />
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-content-muted">Không có lớp phù hợp.</p>
      ) : (
        <div className="relative">
          <FetchingBar active={q.isFetching} />
          {q.isError && <p className="mb-2 text-xs text-content-muted">Đang hiện {rows.length} lớp tiêu biểu.</p>}
          <ul className="divide-y divide-[var(--border-default)] border-y border-[var(--border-default)]">
            {rows.map((r, idx) => {
              const rate = r.assignmentCompletionRate ?? 0;
              const assignments = r.totalAssignments ?? 0;
              return (
                <li key={r.classroomId}>
                  <button
                    type="button"
                    onClick={() => setOpen(r)}
                    className="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 px-2 py-3 text-left hover:bg-[var(--status-neutral-bg)] sm:grid-cols-[28px_190px_minmax(0,1fr)_90px_115px_16px]"
                  >
                    <span
                      className="grid h-6 w-6 shrink-0 place-items-center rounded-sm text-[11px] font-extrabold text-white"
                      style={{
                        background:
                          idx === 0
                            ? "var(--accent-gold)"
                            : idx === 1
                              ? "var(--text-tertiary)"
                              : idx === 2
                                ? "var(--accent-bronze)"
                                : "var(--content-muted)",
                      }}
                    >
                      {idx + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 font-semibold text-content-heading group-hover:text-[var(--accent-gold)]">
                        <span className="truncate">Lớp {r.className}</span>
                        {r.status !== "ACTIVE" && (
                          <span className="shrink-0 rounded-sm border border-[var(--border-strong)] px-1.5 py-0 text-[10px] font-normal text-content-muted">
                            {r.status === "ARCHIVED" ? "Lưu trữ" : r.status}
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-xs text-content-muted">
                        {r.teacherName ?? "Chưa phân công"} · {r.studentCount} HS
                      </span>
                    </span>
                    <span className="col-span-3 flex flex-col gap-1 sm:col-span-1">
                      <span className="flex items-center gap-2">
                        <span className="h-2 flex-1 overflow-hidden rounded-sm bg-[var(--border-default)]">
                          <span
                            className="block h-full bg-[var(--jade)] transition-all duration-500"
                            style={{ width: `${Math.min(100, rate)}%` }}
                          />
                        </span>
                        <span className="w-12 text-right text-xs font-bold tabular-nums text-content-heading">{rate.toFixed(1)}%</span>
                      </span>
                      <span className="text-[11px] text-content-muted tabular-nums">
                        {assignments > 0
                          ? `${formatNumber(r.completedSubmissions ?? 0)}/${formatNumber(r.totalSubmissions ?? 0)} lượt · ${formatNumber(assignments)} bài giao`
                          : "Chưa có bài giao"}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block text-sm font-bold tabular-nums text-content-heading">
                        {r.avgAssignmentScore != null ? `${formatScore(r.avgAssignmentScore)}/10` : "—"}
                      </span>
                      <span className="block text-[10px] text-content-muted">điểm TB</span>
                    </span>
                    <span className="hidden text-right sm:block">
                      <span className="block text-sm font-bold tabular-nums text-[var(--accent-gold)]">{formatNumber(r.tokensUsedTotal)}</span>
                      <span className="block text-[10px] text-content-muted tabular-nums">
                        hôm nay {formatNumber(r.tokensUsedToday)}
                      </span>
                    </span>
                    <ChevronRight className="hidden h-4 w-4 text-content-muted sm:block" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <ClassStudentsTokenDialog classroom={open} onOpenChange={(o) => !o && setOpen(null)} />
    </Panel>
  );
}

/** Chi tiet token tung hoc sinh cua mot lop (GET .../analytics/classrooms/{id}/students). */
export function ClassStudentsTokenDialog({
  classroom,
  onOpenChange,
}: {
  classroom: Pick<ClassroomTokenUsage, "classroomId" | "className" | "tokensUsedTotal" | "tokensUsedToday"> | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [search, setSearch] = React.useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const q = useStudentTokenUsage(classroom?.classroomId, { page: 0, size: 100, ...(debounced && { search: debounced }) });
  const rows = q.data?.items ?? [];

  return (
    <Dialog open={!!classroom} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-hidden sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Token lớp {classroom?.className}</DialogTitle>
          <DialogDescription>
            Tổng {formatNumber(classroom?.tokensUsedTotal ?? 0)} token · hôm nay {formatNumber(classroom?.tokensUsedToday ?? 0)}. Học sinh dùng nhiều
            nhất ở trên cùng.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <SearchInput value={search} onChange={setSearch} placeholder="Tìm học sinh, mã HS..." />
          <FetchingBadge active={q.isFetching && !q.isPending} />
        </div>
        <div className="-mx-6 max-h-[55vh] overflow-y-auto px-6">
          {q.isPending ? (
            <Skeleton className="h-40 w-full" />
          ) : q.isError ? (
            <ErrorBlock error={null} fallback="Chưa xem được chi tiết token của lớp này. Vui lòng thử lại sau." onRetry={() => void q.refetch()} />
          ) : rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-content-muted">Không có học sinh phù hợp.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-[var(--bg-surface)]">
                <tr className="border-b border-[var(--border-strong)] text-left text-[13px] text-[var(--text-tertiary)]">
                  <th className="py-2 font-semibold">Học sinh</th>
                  <th className="py-2 text-right font-semibold">Tổng</th>
                  <th className="py-2 text-right font-semibold">Hôm nay</th>
                  <th className="hidden py-2 text-right font-semibold sm:table-cell">Tin nhắn</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const limit = s.dailyTokenLimit + s.dailyBonusTokens;
                  const out = limit > 0 && s.effectiveRemainingToday <= 0;
                  return (
                    <tr key={s.studentId} className="border-b border-[var(--border-default)] last:border-b-0">
                      <td className="py-2">
                        <span className="block font-semibold text-content-heading">{s.fullName}</span>
                        <span className="block font-mono text-[11px] text-content-muted">{s.studentCode ?? s.userName}</span>
                      </td>
                      <td className="py-2 text-right font-semibold tabular-nums">{formatNumber(s.tokensUsedTotal)}</td>
                      <td className={cn("py-2 text-right tabular-nums", out ? "font-semibold text-[var(--accent-danger)]" : "text-content-text")}>
                        {formatNumber(s.tokensUsedToday)}
                        <span className="text-[11px] text-content-muted"> / {formatNumber(limit)}</span>
                      </td>
                      <td className="hidden py-2 text-right tabular-nums text-content-muted sm:table-cell">{formatNumber(s.messageCount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
