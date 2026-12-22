"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, BookOpen, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { StaffFormSelect } from "@/components/staff/staff-form";
import { Skeleton } from "@/components/ui/skeleton";
import { NoResults, TableEmpty, TablePagination } from "@/components/saas/accounts-table";
import { ClassFormDialog, CLASS_GRADES, academicYearLabel, currentAcademicYear } from "@/components/saas/class-form-dialog";
import { PromoteClassroomDialog } from "@/components/saas/promote-classroom-dialog";
import { BulkPromoteDialog } from "@/components/saas/bulk-promote-dialog";
import { IconAction, SearchInput, formatNumber } from "@/components/saas/saas-ui";
import { ROUTES } from "@/constants/routes";
import { apiErrorMessage, useApiSchoolClassrooms, useDeleteApiClassroom } from "@/features/saas/hooks-api";
import type { ApiClassroom, ClassroomListParams, ClassroomStatus } from "@/services/school.service";
import type { AcademicYearRolloverResult } from "@/services/school-token.service";
import { cn } from "@/lib/utils/cn";
import { ClassStatusBadge } from "../_components/classroom";
import { AcademicRolloverButton } from "../_components/token-policy";
import { CopyTag, ErrorBlock, SchoolShell, useDebouncedValue } from "../_components/shared";
import { LIST_SEARCH_CLASS, ListHeader } from "@/components/commons/list-header";
import { FetchingBadge, FetchingBar } from "@/components/commons/fetching-indicator";

const ALL = "ALL";
const PAGE_SIZES = [12, 24, 48];
const SORTS = [
  { value: "className,asc", label: "Tên lớp A → Z" },
  { value: "className,desc", label: "Tên lớp Z → A" },
  { value: "gradeLevel,asc", label: "Khối tăng dần" },
  { value: "createdAt,desc", label: "Mới tạo trước" },
];
const STATUS_OPTIONS = [
  { value: ALL, label: "Mọi trạng thái" },
  { value: "ACTIVE", label: "Đang hoạt động" },
  { value: "ARCHIVED", label: "Đã lưu trữ" },
];

/** School Admin: classrooms of the school (GET /school-admin/classrooms + classroom CRUD). */
export default function SchoolClassesPage() {
  return (
    <SchoolShell
      title="Lớp học"
      description="Lớp theo năm học và giáo viên phụ trách."
    >
      <ClassesContent />
    </SchoolShell>
  );
}

function ClassesContent() {
  const thisYear = currentAcademicYear();
  const [search, setSearch] = React.useState("");
  const debounced = useDebouncedValue(search.trim(), 300);
  const [grade, setGrade] = React.useState(ALL);
  const [year, setYear] = React.useState(String(thisYear));
  const [status, setStatus] = React.useState<string>("ACTIVE");
  const [sort, setSort] = React.useState(SORTS[0].value);
  const [page, setPage] = React.useState(0);
  const [size, setSize] = React.useState(PAGE_SIZES[0]);

  const filterKey = `${debounced}|${grade}|${year}|${status}|${sort}`;
  const [lastKey, setLastKey] = React.useState(filterKey);
  if (filterKey !== lastKey) {
    setLastKey(filterKey);
    setPage(0);
  }

  const params: ClassroomListParams = {
    search: debounced || undefined,
    gradeLevel: grade === ALL ? undefined : Number(grade),
    academicYear: year === ALL ? undefined : Number(year),
    status: status === ALL ? undefined : (status as ClassroomStatus),
    page,
    size,
    sort,
  };
  const classes = useApiSchoolClassrooms(params);
  const remove = useDeleteApiClassroom();

  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ApiClassroom | null>(null);
  const [deleting, setDeleting] = React.useState<ApiClassroom | null>(null);
  const [promoteOpen, setPromoteOpen] = React.useState(false);
  const [promoteSource, setPromoteSource] = React.useState<ApiClassroom | null>(null);
  const [rolledOver, setRolledOver] = React.useState<AcademicYearRolloverResult | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const bulkYear = rolledOver?.completedAcademicYear ?? (year === ALL ? undefined : Number(year));
  const openPromote = (source: ApiClassroom | null) => {
    setPromoteSource(source);
    setPromoteOpen(true);
  };

  const rows = classes.data?.items ?? [];
  const total = classes.data?.totalElements ?? 0;
  const filtered = !!debounced || grade !== ALL || year !== String(thisYear) || status !== "ACTIVE";
  const resetFilters = () => {
    setSearch("");
    setGrade(ALL);
    setYear(String(thisYear));
    setStatus("ACTIVE");
  };

  const yearOptions = [
    { value: ALL, label: "Mọi năm học" },
    ...[thisYear + 1, thisYear, thisYear - 1, thisYear - 2, thisYear - 3].map((y) => ({ value: String(y), label: `Năm học ${academicYearLabel(y)}` })),
  ];

  return (
    <section className="space-y-4 rounded-sm border border-border-card bg-[var(--bg-surface)] p-4 sm:p-6">
      <ListHeader
        title="Danh sách lớp"
        total={classes.isPending ? null : total}
        status={<FetchingBadge active={classes.isFetching} />}
        actions={
          <>
            <AcademicRolloverButton
              onDone={(r) => {
                // Show the classes just archived: they are where "Lên lớp" starts.
                setRolledOver(r);
                setYear(String(r.completedAcademicYear));
                setStatus("ARCHIVED");
              }}
            />
            {status === "ARCHIVED" ? (
              <button type="button" className="btn-line w-full sm:w-auto" onClick={() => setBulkOpen(true)}>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" /> Lên lớp hàng loạt
              </button>
            ) : (
              <button type="button" className="btn-line w-full sm:w-auto" onClick={() => openPromote(null)}>
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" /> Lên lớp
              </button>
            )}
            <button
              type="button"
              className="btn-crimson w-full sm:w-auto"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Tạo lớp
            </button>
          </>
        }
      >
        <SearchInput value={search} onChange={setSearch} placeholder="Tìm tên lớp, mã lớp..." className={LIST_SEARCH_CLASS} />
        <StaffFormSelect
          value={grade}
          onValueChange={setGrade}
          options={[{ value: ALL, label: "Tất cả khối" }, ...CLASS_GRADES.map((g) => ({ value: String(g), label: `Khối ${g}` }))]}
          className="w-full sm:w-36"
        />
        <StaffFormSelect value={year} onValueChange={setYear} options={yearOptions} className="w-full sm:w-52" />
        <StaffFormSelect value={status} onValueChange={setStatus} options={STATUS_OPTIONS} searchable={false} className="w-full sm:w-44" />
        <StaffFormSelect value={sort} onValueChange={setSort} options={SORTS} className="w-full sm:w-44" />
      </ListHeader>

      {rolledOver && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-sm border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-4 text-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="min-w-0 space-y-1">
            <p className="font-semibold text-content-heading">
              Đã kết thúc năm học {academicYearLabel(rolledOver.completedAcademicYear)}: {formatNumber(rolledOver.archivedClassroomsCount)} lớp đã lưu trữ.
            </p>
            <p className="text-content-muted">
              Bước tiếp theo: tạo lớp cho năm học {academicYearLabel(rolledOver.completedAcademicYear + 1)} từ các lớp này.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" className="btn-line" onClick={() => setRolledOver(null)}>
              Để sau
            </button>
            <button type="button" className="btn-crimson" onClick={() => setBulkOpen(true)}>
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" /> Lên lớp hàng loạt
            </button>
          </div>
        </div>
      )}

      {classes.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-label="Đang tải danh sách lớp">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-52 w-full" />
          ))}
        </div>
      ) : classes.isError ? (
        <ErrorBlock error={classes.error} fallback="Không tải được danh sách lớp." onRetry={() => void classes.refetch()} />
      ) : (
        <>
          {rows.length === 0 ? (
            <div className="rounded-sm border border-dashed border-[var(--border-strong)]">
              {filtered ? (
                <NoResults onReset={resetFilters} message="Không có lớp phù hợp với bộ lọc." />
              ) : (
                <TableEmpty
                  icon={BookOpen}
                  title="Chưa có lớp nào"
                  description="Tạo lớp cho năm học hiện tại rồi phân công giáo viên phụ trách."
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <button type="button" className="btn-line" onClick={() => openPromote(null)}>
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" /> Lên lớp
                      </button>
                      <button
                        type="button"
                        className="btn-crimson"
                        onClick={() => {
                          setEditing(null);
                          setFormOpen(true);
                        }}
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" /> Tạo lớp
                      </button>
                    </div>
                  }
                />
              )}
            </div>
          ) : (
            <div className={cn("relative grid gap-4 sm:grid-cols-2 xl:grid-cols-3", classes.isFetching && "opacity-70")}>
              <FetchingBar active={classes.isFetching} />
              {rows.map((c) => (
                <article key={c.id} className="flex flex-col rounded-sm border border-border-card bg-[var(--bg-surface)]">
                  <div className="flex items-start justify-between gap-3 border-b border-[var(--border-strong)] p-4">
                    <div className="min-w-0 space-y-1.5">
                      <h3 className="archive-title is-plain text-2xl">Lớp {c.className}</h3>
                      <p className="text-xs text-content-muted">
                        Khối {c.gradeLevel ?? "—"} · Năm học {academicYearLabel(c.academicYear)}
                      </p>
                      <CopyTag value={c.classCode} label="mã lớp" />
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <IconAction
                        label={`Sửa lớp ${c.className}`}
                        onClick={() => {
                          setEditing(c);
                          setFormOpen(true);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </IconAction>
                      <IconAction label={`Xóa lớp ${c.className}`} tone="danger" onClick={() => setDeleting(c)}>
                        <Trash2 className="h-4 w-4" />
                      </IconAction>
                    </div>
                  </div>
                  <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-4 gap-y-2 p-4 text-sm">
                    <dt className="text-content-muted">Giáo viên</dt>
                    <dd className="min-w-0 truncate font-medium text-content-heading">
                      {c.teacher ? c.teacher.fullName : <span className="text-[var(--status-warning)]">Chưa phân công</span>}
                    </dd>
                    <dt className="text-content-muted">Sĩ số</dt>
                    <dd className="font-semibold tabular-nums">{formatNumber(c.studentCount ?? 0)} học sinh</dd>
                    {c.dailyTokenQuota ? (
                      <>
                        <dt className="text-content-muted">Token AI</dt>
                        <dd className="tabular-nums text-content-text">{formatNumber(c.dailyTokenQuota)} / học sinh / ngày</dd>
                      </>
                    ) : null}
                    {c.description && (
                      <>
                        <dt className="text-content-muted">Mô tả</dt>
                        <dd className="line-clamp-2 min-w-0 text-content-text">{c.description}</dd>
                      </>
                    )}
                  </dl>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-default)] px-4 py-3">
                    <ClassStatusBadge status={c.status} />
                    <div className="flex items-center gap-3">
                      {/* A running class can be promoted too: the dialog archives it first. Grade 12 has no next grade. */}
                      {(c.status === "ARCHIVED" || (c.status === "ACTIVE" && c.gradeLevel !== 12)) && (
                        <button type="button" className="archive-link text-xs" onClick={() => openPromote(c)}>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" /> Lên lớp
                        </button>
                      )}
                      <Link href={ROUTES.SCHOOL.CLASS_DETAIL(c.id)} className="archive-link">
                        Xem lớp <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {total > 0 && (
            <TablePagination
              pageIndex={page}
              pageSize={size}
              total={total}
              pageSizeOptions={PAGE_SIZES}
              onPageChange={setPage}
              onPageSizeChange={(n) => {
                setSize(n);
                setPage(0);
              }}
            />
          )}
        </>
      )}

      <ClassFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editing={editing}
        onSaved={(room) => toast.success(editing ? `Đã cập nhật lớp ${room.className}` : `Đã tạo lớp ${room.className} · mã ${room.classCode}`)}
      />

      <PromoteClassroomDialog
        sourceClassroom={promoteSource}
        open={promoteOpen}
        onOpenChange={setPromoteOpen}
        onPromoted={(res) => {
          setStatus("ACTIVE");
          setYear(String(res.classroom.academicYear));
        }}
      />

      <BulkPromoteDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        defaultYear={bulkYear}
        onDone={(newYear) => {
          setRolledOver(null);
          setStatus("ACTIVE");
          setYear(String(newYear));
        }}
      />

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && !remove.isPending && setDeleting(null)}
        title={`Xóa lớp ${deleting?.className ?? ""}?`}
        description={
          deleting?.status === "ARCHIVED"
            ? `Lớp này đã lưu trữ và đang giữ điểm, bài nộp của năm học ${academicYearLabel(deleting.academicYear)}. Xóa lớp thì giáo viên và học sinh không xem lại được nữa. Tài khoản học sinh và giáo viên không bị xóa.`
            : `Lớp và các bài tập đang giao trong lớp sẽ bị xóa${deleting?.studentCount ? ` (đang có ${deleting.studentCount} học sinh)` : ""}. Tài khoản học sinh và giáo viên không bị xóa.`
        }
        confirmLabel="Xóa lớp"
        variant="danger"
        isPending={remove.isPending}
        onConfirm={() => {
          if (!deleting) return;
          const target = deleting;
          remove.mutate(target.id, {
            onSuccess: () => {
              toast.success(`Đã xóa lớp ${target.className}`);
              setDeleting(null);
            },
            onError: (error) => toast.error(apiErrorMessage(error, "Không xóa được lớp. Vui lòng thử lại.")),
          });
        }}
      />
    </section>
  );
}
