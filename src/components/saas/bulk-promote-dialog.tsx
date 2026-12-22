"use client";

import * as React from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StaffFormInput, StaffFormSelect } from "@/components/staff/staff-form";
import { academicYearLabel, currentAcademicYear } from "@/components/saas/class-form-dialog";
import { suggestPromotedClassName } from "@/components/saas/promote-classroom-dialog";
import { DIALOG_CLASS, DIALOG_TITLE_CLASS, formatNumber } from "@/components/saas/saas-ui";
import { apiErrorMessage, useApiSchoolClassrooms } from "@/features/saas/hooks-api";
import { rosterKeys } from "@/features/saas/hooks-assignment-api";
import { classroomStudentService, type PromotionCandidatesResponse } from "@/services/assignment.service";
import { schoolService, type ApiClassroom } from "@/services/school.service";
import { cn } from "@/lib/utils/cn";

type RowState =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "done"; className: string; added: number }
  | { kind: "skipped"; reason: string }
  | { kind: "error"; message: string };

/** Every student of the old class already sits in another running class: it was promoted already. */
function alreadyPromoted(c: PromotionCandidatesResponse | undefined) {
  return !!c && c.totalStudents > 0 && c.eligibleCount === 0;
}

/** "Đã lên lớp: học sinh đang học ở 11A2." from the classes the students sit in now. */
function promotedNote(c: PromotionCandidatesResponse) {
  const names = [...new Set(c.candidates.map((s) => s.currentActiveClassroomName).filter(Boolean))];
  return names.length > 0 ? `Đã lên lớp: học sinh đang học ở ${names.slice(0, 3).join(", ")}.` : "Đã lên lớp: học sinh đang học ở lớp khác.";
}

/**
 * Promotes every archived class of one school year in one go: each row is the old class and the name of the class it
 * becomes (grade + 1, year + 1). Runs the same promote API as the one-class dialog, class after class, and reports the
 * outcome per row. Grade 12 is left out (no next grade); classes whose students already moved on start unchecked.
 */
export function BulkPromoteDialog({
  open,
  onOpenChange,
  defaultYear,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The school year that just ended. */
  defaultYear?: number;
  onDone?: (newYear: number) => void;
}) {
  const qc = useQueryClient();
  const thisYear = currentAcademicYear();
  const [year, setYear] = React.useState(String(defaultYear ?? thisYear - 1));
  const [keepTeacher, setKeepTeacher] = React.useState(true);
  const [names, setNames] = React.useState<Record<string, string>>({});
  const [checked, setChecked] = React.useState<Set<string>>(() => new Set());
  const [states, setStates] = React.useState<Record<string, RowState>>({});
  const [running, setRunning] = React.useState(false);
  const [finished, setFinished] = React.useState(false);

  const [lastOpen, setLastOpen] = React.useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setYear(String(defaultYear ?? thisYear - 1));
      setStates({});
      setFinished(false);
    }
  }

  const sourceYear = Number(year);
  const classes = useApiSchoolClassrooms(
    { status: "ARCHIVED", academicYear: sourceYear, page: 0, size: 100, sort: "className,asc" },
    open,
  );
  const rows = React.useMemo(
    () => (classes.data?.items ?? []).filter((c) => c.gradeLevel !== 12),
    [classes.data],
  );
  const grade12Count = (classes.data?.items ?? []).length - rows.length;

  const candidateQueries = useQueries({
    queries: rows.map((c) => ({
      queryKey: rosterKeys.promotionCandidates(c.id),
      queryFn: () => classroomStudentService.listPromotionCandidates(c.id),
      enabled: open,
      staleTime: 30_000,
    })),
  });
  const candidatesOf = (id: string) => candidateQueries[rows.findIndex((r) => r.id === id)]?.data;

  // A row is checked when it first shows, with a suggested name. When its candidates first load and show it was
  // promoted already, it is unchecked once; later refetches (after a run) leave the person's choices alone.
  const rowsKey = `${year}|${rows.map((r) => r.id).join(",")}`;
  const [lastRowsKey, setLastRowsKey] = React.useState("");
  const [decided, setDecided] = React.useState<Set<string>>(() => new Set());
  if (open && rowsKey !== lastRowsKey) {
    setLastRowsKey(rowsKey);
    setNames((prev) => {
      const next: Record<string, string> = {};
      for (const c of rows) {
        next[c.id] = prev[c.id] ?? suggestPromotedClassName(c.className, c.gradeLevel, (c.gradeLevel ?? 0) + 1);
      }
      return next;
    });
    setChecked(new Set(rows.map((c) => c.id)));
    setDecided(new Set());
  }
  const newlyLoaded = rows.filter((c, i) => !decided.has(c.id) && candidateQueries[i]?.data);
  if (open && newlyLoaded.length > 0) {
    setDecided((prev) => new Set([...prev, ...newlyLoaded.map((c) => c.id)]));
    const promoted = newlyLoaded.filter((c) => alreadyPromoted(candidatesOf(c.id))).map((c) => c.id);
    if (promoted.length > 0) {
      setChecked((prev) => new Set([...prev].filter((id) => !promoted.includes(id))));
    }
  }

  const selected = rows.filter((c) => checked.has(c.id));
  const toRun = selected.filter((c) => states[c.id]?.kind !== "done");
  const nameError = (c: ApiClassroom) => {
    const n = (names[c.id] ?? "").trim();
    if (!n) return "Nhập tên lớp";
    if (n.length > 100) return "Tối đa 100 ký tự";
    const dup = selected.some((o) => o.id !== c.id && (names[o.id] ?? "").trim().toLowerCase() === n.toLowerCase());
    return dup ? "Trùng tên lớp khác" : null;
  };
  const hasErrors = toRun.some((c) => nameError(c));
  const doneCount = Object.values(states).filter((s) => s.kind === "done").length;

  async function run() {
    if (running || toRun.length === 0 || hasErrors) return;
    setRunning(true);
    for (const c of toRun) {
      setStates((s) => ({ ...s, [c.id]: { kind: "running" } }));
      try {
        const list = await classroomStudentService.listPromotionCandidates(c.id);
        if (alreadyPromoted(list)) {
          setStates((s) => ({ ...s, [c.id]: { kind: "skipped", reason: promotedNote(list) } }));
          continue;
        }
        const res = await schoolService.promoteClassroom(c.id, {
          className: names[c.id].trim(),
          gradeLevel: Math.min((c.gradeLevel ?? 0) + 1, 12),
          academicYear: sourceYear + 1,
          teacherId: keepTeacher ? c.teacher?.uid : undefined,
          description: c.description ?? undefined,
          dailyTokenQuota: c.dailyTokenQuota ?? undefined,
          studentIds: list.candidates.filter((s) => s.eligibilityStatus === "ELIGIBLE").map((s) => s.studentId),
        });
        setStates((s) => ({
          ...s,
          [c.id]: { kind: "done", className: res.classroom.className, added: res.enrollmentResult.successCount },
        }));
      } catch (error) {
        setStates((s) => ({ ...s, [c.id]: { kind: "error", message: apiErrorMessage(error, "Không lên lớp được") } }));
      }
    }
    setRunning(false);
    setFinished(true);
    void qc.invalidateQueries({ queryKey: ["saas", "classrooms"] });
    void qc.invalidateQueries({ queryKey: ["classroom-students"] });
    void qc.invalidateQueries({ queryKey: ["dashboard"] });
  }

  // Counted after the loop has finished, from the final row states.
  const failed = rows.filter((c) => states[c.id]?.kind === "error").length;
  React.useEffect(() => {
    if (!finished) return;
    if (doneCount > 0) toast.success(`Đã tạo ${doneCount} lớp cho năm học ${academicYearLabel(sourceYear + 1)}`);
    if (failed > 0) toast.error(`${failed} lớp chưa lên lớp được, xem lý do ở từng dòng.`);
    // Only when a run ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const yearOptions = [thisYear - 2, thisYear - 1, thisYear].map((y) => ({ value: String(y), label: `Năm học ${academicYearLabel(y)}` }));

  return (
    <Dialog open={open} onOpenChange={(o) => !running && onOpenChange(o)}>
      <DialogContent className={cn(DIALOG_CLASS, "flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl")}>
        <DialogHeader className="shrink-0 px-6 pt-6 pb-4">
          <DialogTitle className={DIALOG_TITLE_CLASS}>Lên lớp hàng loạt</DialogTitle>
          <DialogDescription className="text-content-muted">
            Tạo lớp năm học mới cho mọi lớp đã lưu trữ của một năm học. Mỗi lớp giữ học sinh còn học; sửa tên lớp mới nếu cần.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-sm">
              <StaffFormSelect
                value={year}
                onValueChange={setYear}
                options={yearOptions}
                searchable={false}
                disabled={running || finished}
                className="w-52"
              />
              <ArrowRight className="h-4 w-4 text-content-muted" aria-hidden="true" />
              <span className="font-semibold text-content-heading">Năm học {academicYearLabel(sourceYear + 1)}</span>
            </div>
            <label htmlFor="bulk-keep-teacher" className="flex cursor-pointer items-center gap-2 text-sm text-content-text">
              <Checkbox
                id="bulk-keep-teacher"
                checked={keepTeacher}
                disabled={running || finished}
                onCheckedChange={(v) => setKeepTeacher(v === true)}
              />
              Giữ giáo viên năm trước
            </label>
          </div>

          {classes.isPending ? (
            <p className="text-sm text-content-muted">Đang tải lớp đã lưu trữ…</p>
          ) : classes.isError ? (
            <p role="alert" className="text-sm text-[var(--accent-danger)]">
              {apiErrorMessage(classes.error, "Không tải được danh sách lớp.")}
            </p>
          ) : rows.length === 0 ? (
            <p className="rounded-sm border border-dashed border-[var(--border-strong)] p-4 text-sm text-content-muted">
              Năm học {academicYearLabel(sourceYear)} chưa có lớp nào đã lưu trữ (trừ khối 12). Bấm “Kết thúc năm học” trước để lưu trữ các lớp.
            </p>
          ) : (
            <div className="overflow-hidden rounded-sm border border-[var(--border-strong)]">
              <div className="flex items-center gap-3 border-b border-[var(--border-default)] bg-[var(--status-neutral-bg)] px-3 py-2 text-[13px] font-semibold text-[var(--text-tertiary)]">
                <Checkbox
                  aria-label="Chọn tất cả lớp"
                  checked={selected.length === rows.length ? true : selected.length > 0 ? "indeterminate" : false}
                  disabled={running || finished}
                  onCheckedChange={(v) => setChecked(v === true ? new Set(rows.map((r) => r.id)) : new Set())}
                />
                <span className="flex-1">Lớp cũ</span>
                <span className="w-44 sm:w-56">Lớp mới</span>
              </div>
              <ul className="divide-y divide-[var(--border-default)]">
                {rows.map((c) => {
                  const cand = candidatesOf(c.id);
                  const state = states[c.id] ?? { kind: "idle" };
                  const isChecked = checked.has(c.id);
                  const error = isChecked && (state.kind === "idle" || state.kind === "error") ? nameError(c) : null;
                  const locked = running || finished || state.kind === "done";
                  return (
                    <li key={c.id} className={cn("flex items-start gap-3 px-3 py-2.5", !isChecked && "opacity-60")}>
                      <Checkbox
                        className="mt-1"
                        aria-label={`Chọn lớp ${c.className}`}
                        checked={isChecked}
                        disabled={locked}
                        onCheckedChange={(v) =>
                          setChecked((prev) => {
                            const next = new Set(prev);
                            if (v === true) next.add(c.id);
                            else next.delete(c.id);
                            return next;
                          })
                        }
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-content-heading">
                          {c.className} <span className="font-normal text-content-muted">· Khối {c.gradeLevel ?? "—"}</span>
                        </p>
                        <p className="truncate text-xs text-content-muted">
                          {cand && state.kind === "idle"
                            ? `${formatNumber(cand.eligibleCount)}/${formatNumber(cand.totalStudents)} học sinh sẽ chuyển`
                            : `${formatNumber(c.studentCount ?? 0)} học sinh`}
                          {keepTeacher && c.teacher ? ` · GV ${c.teacher.fullName}` : ""}
                        </p>
                        {cand && alreadyPromoted(cand) && state.kind === "idle" && (
                          <p className="text-xs text-[var(--status-warning)]">{promotedNote(cand)}</p>
                        )}
                        <RowStatus state={state} />
                      </div>
                      <div className="w-44 shrink-0 sm:w-56">
                        <StaffFormInput
                          aria-label={`Tên lớp mới cho ${c.className}`}
                          value={names[c.id] ?? ""}
                          disabled={!isChecked || locked}
                          aria-invalid={!!error}
                          onChange={(e) => setNames((n) => ({ ...n, [c.id]: e.target.value }))}
                        />
                        {error && <p className="mt-1 text-xs text-[var(--accent-danger)]">{error}</p>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {grade12Count > 0 && (
            <p className="flex items-start gap-2 text-xs text-content-muted">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {formatNumber(grade12Count)} lớp khối 12 không có trong danh sách vì học sinh đã tốt nghiệp.
            </p>
          )}
        </div>

        <DialogFooter className="shrink-0 gap-2 border-t border-[var(--border-default)] px-6 py-4">
          {finished ? (
            <>
              {failed > 0 && (
                <button type="button" className="btn-line" onClick={() => setFinished(false)}>
                  Sửa và chạy lại lớp lỗi
                </button>
              )}
              <button
                type="button"
                className="btn-crimson"
                onClick={() => {
                  onOpenChange(false);
                  if (doneCount > 0) onDone?.(sourceYear + 1);
                }}
              >
                Xong
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn-line" disabled={running} onClick={() => onOpenChange(false)}>
                Hủy
              </button>
              <button
                type="button"
                className="btn-crimson disabled:opacity-50"
                disabled={running || toRun.length === 0 || hasErrors}
                onClick={() => void run()}
              >
                {running && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                {running ? `Đang lên lớp ${doneCount}/${selected.length}…` : `Lên lớp ${toRun.length} lớp`}
              </button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RowStatus({ state }: { state: RowState }) {
  if (state.kind === "running") {
    return (
      <p className="flex items-center gap-1 text-xs text-content-muted">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> Đang lên lớp…
      </p>
    );
  }
  if (state.kind === "done") {
    return (
      <p className="flex items-center gap-1 text-xs font-semibold text-[var(--status-success)]">
        <Check className="h-3 w-3" aria-hidden="true" /> Đã tạo lớp {state.className} · {formatNumber(state.added)} học sinh
      </p>
    );
  }
  if (state.kind === "skipped") return <p className="text-xs text-[var(--status-warning)]">Bỏ qua. {state.reason}</p>;
  if (state.kind === "error") {
    return (
      <p className="flex items-start gap-1 text-xs text-[var(--accent-danger)]">
        <X className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" /> {state.message}
      </p>
    );
  }
  return null;
}
