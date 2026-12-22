"use client";

import { normalizeText } from "@/lib/utils/normalize-text";
import * as React from "react";
import Link from "next/link";
import { AlertCircle, ArrowRight, ArrowUpRight, Loader2, Plus, Users } from "lucide-react";
import { toast } from "sonner";

import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StaffFormInput, StaffFormSelect, StaffFormTextarea } from "@/components/staff/staff-form";
import { CLASS_GRADES, academicYearLabel, currentAcademicYear } from "@/components/saas/class-form-dialog";
import { DIALOG_CLASS, DIALOG_TITLE_CLASS, Field, NeutralBadge, SearchInput, formatNumber } from "@/components/saas/saas-ui";
import { ROUTES } from "@/constants/routes";
import {
  apiErrorMessage,
  apiErrorStatus,
  useApiSchoolClassrooms,
  useApiTeachers,
  usePromoteApiClassroom,
  useUpdateApiClassroom,
} from "@/features/saas/hooks-api";
import { useClassroomStudents, usePromotionCandidates } from "@/features/saas/hooks-assignment-api";
import type { PromotionCandidate, PromotionCandidateStatus, PromotionCandidatesResponse } from "@/services/assignment.service";
import type { ApiClassroom, PromoteClassroomResult } from "@/services/school.service";
import { cn } from "@/lib/utils/cn";

const NO_TEACHER = "__none__";

interface FormState {
  className: string;
  gradeLevel: string;
  academicYear: string;
  teacherId: string;
  description: string;
  dailyTokenQuota: string;
}

type Errors = Partial<Record<"className" | "academicYear" | "description" | "teacherId" | "dailyTokenQuota", string>>;

const gradeInName = (name: string) => {
  const m = name.trim().match(/^(?:(?:lớp|lop|class|khối|khoi)\s*)?(1[0-2]|[1-9])(?!\d)/i);
  return m ? Number(m[1]) : null;
};

export function suggestPromotedClassName(sourceName: string, sourceGrade: number | null | undefined, nextGrade: number): string {
  if (sourceGrade === 12) return "";
  const trimmed = sourceName.trim();
  const match = trimmed.match(/^((?:(?:lớp|lop|class|khối|khoi)\s*)?)(1[0-2]|[1-9])(?!\d)(.*)$/i);
  if (match && (!sourceGrade || Number(match[2]) === sourceGrade)) {
    return `${match[1]}${nextGrade}${match[3]}`;
  }
  return trimmed;
}

function buildInitialForm(source: ApiClassroom | null): FormState {
  if (!source) {
    return {
      className: "",
      gradeLevel: "11",
      academicYear: String(currentAcademicYear()),
      teacherId: NO_TEACHER,
      description: "",
      dailyTokenQuota: "",
    };
  }
  const sourceGrade = source.gradeLevel ?? 10;
  const nextGrade = sourceGrade < 12 ? sourceGrade + 1 : 12;
  return {
    className: suggestPromotedClassName(source.className, source.gradeLevel, nextGrade),
    gradeLevel: String(nextGrade),
    academicYear: String(source.academicYear + 1),
    // Same as the bulk promote: the teacher of last year stays unless changed (reset below if no longer active).
    teacherId: source.teacher?.uid ?? NO_TEACHER,
    description: source.description ?? "",
    dailyTokenQuota: source.dailyTokenQuota ? String(source.dailyTokenQuota) : "",
  };
}

function CandidateStatusBadge({ status, note }: { status: PromotionCandidateStatus; note: string | null }) {
  if (status === "ELIGIBLE") return null;
  if (status === "DEACTIVATED") {
    return <NeutralBadge>{note || "Đã khóa"}</NeutralBadge>;
  }
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2 py-0.5 text-[12px] font-semibold text-[var(--status-warning)]">
      {note || "Đã có lớp"}
    </span>
  );
}

type CandidateList = Pick<
  PromotionCandidatesResponse,
  "sourceClassroomId" | "candidates" | "totalStudents" | "eligibleCount" | "alreadyInOtherActiveClassCount" | "deactivatedCount"
>;

/**
 * Creates a new ACTIVE classroom for the next school year from an old one, with smart defaults and an opt-out student
 * checklist. The server only promotes from an ARCHIVED class, so a class that is still running is archived first, in
 * the same submit: the person never has to leave the dialog to archive it by hand.
 */
export function PromoteClassroomDialog({
  sourceClassroom,
  open,
  onOpenChange,
  onPromoted,
}: {
  sourceClassroom: ApiClassroom | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPromoted?: (result: PromoteClassroomResult) => void;
}) {
  const promote = usePromoteApiClassroom();
  const archive = useUpdateApiClassroom();
  const teachers = useApiTeachers({ page: 0, size: 100, sortBy: "fullName", sortDirection: "asc" }, open);
  const archivedClasses = useApiSchoolClassrooms(
    { status: "ARCHIVED", page: 0, size: 100, sort: "academicYear,desc" },
    open && !sourceClassroom,
  );
  const runningClasses = useApiSchoolClassrooms(
    { status: "ACTIVE", page: 0, size: 100, sort: "academicYear,asc" },
    open && !sourceClassroom,
  );

  const [pickedSourceId, setPickedSourceId] = React.useState("");
  const archivedList = React.useMemo(() => archivedClasses.data?.items ?? [], [archivedClasses.data]);
  const runningList = React.useMemo(() => runningClasses.data?.items ?? [], [runningClasses.data]);
  const activeSource: ApiClassroom | null = React.useMemo(() => {
    if (sourceClassroom) return sourceClassroom;
    return archivedList.find((c) => c.id === pickedSourceId) ?? runningList.find((c) => c.id === pickedSourceId) ?? null;
  }, [sourceClassroom, archivedList, runningList, pickedSourceId]);

  // Fixed when the source is picked: archiving it on submit refreshes its status to ARCHIVED, and the student list
  // must not switch source (and reset the checkboxes) in the middle of a retry.
  const [rosterMode, setRosterMode] = React.useState(false);
  const [archivedSourceId, setArchivedSourceId] = React.useState<string | null>(null);
  const needsArchive =
    rosterMode && !!activeSource && activeSource.status === "ACTIVE" && archivedSourceId !== activeSource.id;

  const [form, setForm] = React.useState<FormState>(() => buildInitialForm(activeSource));
  const [touched, setTouched] = React.useState(false);
  const [showMore, setShowMore] = React.useState(false);
  const [serverErrors, setServerErrors] = React.useState<Errors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [studentSearch, setStudentSearch] = React.useState("");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());
  const [result, setResult] = React.useState<PromoteClassroomResult | null>(null);

  // Reset modal state on open/close.
  const [lastOpen, setLastOpen] = React.useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setPickedSourceId(sourceClassroom?.id ?? "");
      setArchivedSourceId(null);
      setResult(null);
      setStudentSearch("");
      setTouched(false);
      setServerErrors({});
      setFormError(null);
    }
  }

  // Sync form defaults whenever the active source classroom changes while dialog is open.
  const sourceSyncKey = open ? (activeSource?.id ?? "__none__") : "__closed__";
  const [lastSourceSyncKey, setLastSourceSyncKey] = React.useState("");
  if (sourceSyncKey !== lastSourceSyncKey) {
    setLastSourceSyncKey(sourceSyncKey);
    if (open) {
      setRosterMode(activeSource?.status === "ACTIVE");
      setForm(buildInitialForm(activeSource));
      setShowMore(!!(activeSource?.dailyTokenQuota || activeSource?.description));
      setTouched(false);
      setServerErrors({});
      setFormError(null);
      setStudentSearch("");
      setSelectedIds(new Set());
    }
  }

  // promotion-candidates only answers for an archived class; a running class lists its own roster instead. Students
  // who turn out not to qualify (locked, already in another class) are skipped by the server with a note.
  const candidatesQuery = usePromotionCandidates(
    activeSource?.id,
    undefined,
    open && Boolean(activeSource?.id) && !result && !rosterMode,
  );
  const rosterQuery = useClassroomStudents(
    activeSource?.id,
    { page: 0, size: 200 },
    open && Boolean(activeSource?.id) && !result && rosterMode,
  );
  const listQuery = rosterMode ? rosterQuery : candidatesQuery;
  const rosterPayload: CandidateList | undefined = React.useMemo(() => {
    if (!activeSource || !rosterQuery.data) return undefined;
    const candidates: PromotionCandidate[] = rosterQuery.data.items.map((s) => ({
      studentId: s.studentId,
      studentCode: s.studentCode,
      userName: s.userName,
      fullName: s.fullName,
      email: s.email,
      dob: s.dob,
      gender: s.gender,
      phoneNumber: s.phoneNumber,
      eligibilityStatus: "ELIGIBLE",
      currentActiveClassroomId: null,
      currentActiveClassroomName: null,
      note: null,
    }));
    return {
      sourceClassroomId: activeSource.id,
      candidates,
      totalStudents: candidates.length,
      eligibleCount: candidates.length,
      alreadyInOtherActiveClassCount: 0,
      deactivatedCount: 0,
    };
  }, [activeSource, rosterQuery.data]);

  // Opt-out: auto-check all ELIGIBLE students whenever candidate payload loads for the source class.
  const candidatePayload: CandidateList | undefined = rosterMode ? rosterPayload : candidatesQuery.data;
  // Every student of the old class already sits in another running class: it was most likely promoted already.
  const promotedInto =
    !rosterMode && candidatePayload && candidatePayload.totalStudents > 0 && candidatePayload.eligibleCount === 0
      ? [...new Set(candidatePayload.candidates.map((c) => c.currentActiveClassroomName).filter(Boolean))].slice(0, 3)
      : [];
  const candidateSyncKey =
    open && candidatePayload
      ? `${candidatePayload.sourceClassroomId}|${candidatePayload.candidates.map((c) => `${c.studentId}:${c.eligibilityStatus}`).join(",")}`
      : "";
  const [lastCandidateSyncKey, setLastCandidateSyncKey] = React.useState("");
  if (candidateSyncKey !== lastCandidateSyncKey) {
    setLastCandidateSyncKey(candidateSyncKey);
    if (candidatePayload) {
      setSelectedIds(
        new Set(
          candidatePayload.candidates
            .filter((c) => c.eligibilityStatus === "ELIGIBLE")
            .map((c) => c.studentId),
        ),
      );
    }
  }

  const name = form.className.trim();
  const year = Number(form.academicYear);
  const errors: Errors = {};
  if (!name) errors.className = "Nhập tên lớp mới";
  else if (name.length > 100) errors.className = "Tên lớp tối đa 100 ký tự";
  if (!/^\d{4}$/.test(form.academicYear.trim()) || year < 2020 || year > 2100) {
    errors.academicYear = "Năm bắt đầu năm học, ví dụ 2026";
  }
  if (form.description.length > 500) errors.description = "Mô tả tối đa 500 ký tự";
  const quota = form.dailyTokenQuota.trim() === "" ? null : Number(form.dailyTokenQuota);
  if (quota !== null && (!Number.isInteger(quota) || quota < 100)) {
    errors.dailyTokenQuota = "Tối thiểu 100 token, hoặc để trống";
  }
  const nameGrade = gradeInName(name);
  const gradeMismatch = nameGrade !== null && CLASS_GRADES.includes(nameGrade) && nameGrade !== Number(form.gradeLevel);
  const shown: Errors = touched ? { ...serverErrors, ...errors } : serverErrors;
  const optionalOpen = showMore || !!shown.dailyTokenQuota || !!shown.description;

  const yearOptions = React.useMemo(() => {
    const now = currentAcademicYear();
    const set = new Set<number>([now - 1, now, now + 1]);
    if (activeSource) {
      set.add(activeSource.academicYear);
      set.add(activeSource.academicYear + 1);
    }
    return [...set].sort((a, b) => a - b).map((y) => ({ value: String(y), label: academicYearLabel(y) }));
  }, [activeSource]);

  const teacherOptions = React.useMemo(() => {
    const list = (teachers.data?.items ?? [])
      .filter((t) => t.active)
      .map((t) => ({ value: t.uid, label: `${t.fullName} · ${t.email}` }));
    return [{ value: NO_TEACHER, label: "Chưa phân công" }, ...list];
  }, [teachers.data]);

  // The prefilled teacher left the school or was locked: fall back to "not assigned" instead of sending them.
  if (teachers.data && form.teacherId !== NO_TEACHER && !teacherOptions.some((o) => o.value === form.teacherId)) {
    setForm((f) => ({ ...f, teacherId: NO_TEACHER }));
  }

  const previousTeacherAvailable =
    activeSource?.teacher && teacherOptions.some((o) => o.value === activeSource.teacher?.uid)
      ? activeSource.teacher
      : null;

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setServerErrors((s) => ({ ...s, [key]: undefined }));
  };

  const candidates = React.useMemo(() => candidatePayload?.candidates ?? [], [candidatePayload]);
  const eligibleCandidates = React.useMemo(
    () => candidates.filter((c) => c.eligibilityStatus === "ELIGIBLE"),
    [candidates],
  );
  const filteredCandidates = React.useMemo(() => {
    const q = normalizeText(studentSearch);
    if (!q) return candidates;
    return candidates.filter((c) =>
      [c.fullName, c.studentCode, c.email, c.userName].some((v) => normalizeText(v ?? "").includes(q)),
    );
  }, [candidates, studentSearch]);

  const visibleEligible = filteredCandidates.filter((c) => c.eligibilityStatus === "ELIGIBLE");
  const allVisibleEligibleSelected =
    visibleEligible.length > 0 && visibleEligible.every((c) => selectedIds.has(c.studentId));
  const someVisibleEligibleSelected = visibleEligible.some((c) => selectedIds.has(c.studentId));
  const selectAllState: boolean | "indeterminate" = allVisibleEligibleSelected
    ? true
    : someVisibleEligibleSelected
      ? "indeterminate"
      : false;

  const toggleStudent = (studentId: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(studentId);
      else next.delete(studentId);
      return next;
    });
  };

  const toggleVisibleEligible = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const c of visibleEligible) {
        if (checked) next.add(c.studentId);
        else next.delete(c.studentId);
      }
      return next;
    });
  };

  function onError(error: unknown) {
    if (apiErrorStatus(error) === 409) {
      setServerErrors({ className: apiErrorMessage(error, "Tên lớp đã tồn tại trong năm học này") });
      return;
    }
    const fields = (error as { response?: { data?: { errors?: Record<string, string> } } })?.response?.data?.errors;
    if (fields && Object.keys(fields).length) {
      setServerErrors({
        className: fields.className,
        academicYear: fields.academicYear,
        description: fields.description,
        teacherId: fields.teacherId,
        dailyTokenQuota: fields.dailyTokenQuota,
      });
      return;
    }
    setFormError(apiErrorMessage(error, "Không tạo được lớp mới từ lớp cũ. Vui lòng thử lại."));
  }

  const pending = promote.isPending || archive.isPending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTouched(true);
    setFormError(null);
    if (!activeSource || pending || Object.keys(errors).length) return;

    if (needsArchive) {
      try {
        await archive.mutateAsync({ id: activeSource.id, payload: { status: "ARCHIVED" } });
        setArchivedSourceId(activeSource.id);
      } catch (error) {
        setFormError(apiErrorMessage(error, `Không lưu trữ được lớp ${activeSource.className}. Vui lòng thử lại.`));
        return;
      }
    }

    const teacherId = form.teacherId === NO_TEACHER ? undefined : form.teacherId;
    promote.mutate(
      {
        sourceClassId: activeSource.id,
        payload: {
          className: name,
          gradeLevel: Number(form.gradeLevel),
          academicYear: year,
          teacherId,
          description: form.description.trim() || undefined,
          dailyTokenQuota: quota ?? undefined,
          studentIds: [...selectedIds],
        },
      },
      {
        onSuccess: (res) => {
          setResult(res);
          onPromoted?.(res);
          toast.success(
            `Đã tạo lớp ${res.classroom.className} với ${res.enrollmentResult.successCount} học sinh từ lớp ${res.sourceClassName}`,
          );
        },
        onError,
      },
    );
  }

  const sourceLabel = (c: ApiClassroom) =>
    `${c.className} · Khối ${c.gradeLevel ?? "—"} · ${academicYearLabel(c.academicYear)} (${c.studentCount} HS)`;
  const sourceOptions = [
    ...archivedList.map((c) => ({ value: c.id, label: `${sourceLabel(c)} · đã lưu trữ` })),
    ...runningList.map((c) => ({ value: c.id, label: `${sourceLabel(c)} · đang hoạt động` })),
  ];
  const sourcesPending = archivedClasses.isPending || runningClasses.isPending;
  const sourcesError = archivedClasses.isError ? archivedClasses.error : runningClasses.isError ? runningClasses.error : null;
  const sourceArchivedHere = !!activeSource && archivedSourceId === activeSource.id;

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className={cn(DIALOG_CLASS, "flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl")}>
        {result ? (
          <>
            <DialogHeader className="shrink-0 px-6 pt-6 pb-4">
              <DialogTitle className={DIALOG_TITLE_CLASS}>Đã tạo lớp {result.classroom.className}</DialogTitle>
              <DialogDescription className="text-content-muted">
                Lên lớp từ {result.sourceClassName} · Mã lớp mới:{" "}
                <code className="font-mono font-semibold text-content-heading">{result.classroom.classCode}</code>
              </DialogDescription>
            </DialogHeader>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-5">
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ["Đã chọn", result.enrollmentResult.totalRequested],
                  ["Đã thêm", result.enrollmentResult.successCount],
                  ["Bỏ qua", result.enrollmentResult.alreadyEnrolledCount],
                  [`Sĩ số ${result.classroom.className}`, result.enrollmentResult.currentStudentCount],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-sm border border-[var(--border-strong)] p-3">
                    <dt className="text-[13px] font-semibold text-[var(--text-tertiary)]">{label}</dt>
                    <dd className="text-xl font-bold tabular-nums text-content-heading">{formatNumber(Number(value))}</dd>
                  </div>
                ))}
              </dl>
              {result.enrollmentResult.notes.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-content-muted">Ghi chú từ máy chủ</p>
                  <ul className="max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-sm text-[var(--status-warning)]">
                    {result.enrollmentResult.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-xs text-content-muted">
                Danh sách học sinh và dữ liệu của lớp cũ {result.sourceClassName} được giữ nguyên để tra cứu lịch sử.
              </p>
            </div>
            <DialogFooter className="shrink-0 gap-2 border-t border-[var(--border-default)] px-6 py-4">
              <button type="button" className="btn-line" onClick={() => onOpenChange(false)}>
                Đóng
              </button>
              <Link
                href={ROUTES.SCHOOL.CLASS_DETAIL(result.classroom.id)}
                className="btn-crimson"
                onClick={() => onOpenChange(false)}
              >
                Mở lớp mới <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
            <DialogHeader className="shrink-0 px-6 pt-6 pb-4">
              <DialogTitle className={DIALOG_TITLE_CLASS}>
                {sourceClassroom ? `Lên lớp từ ${sourceClassroom.className}` : "Lên lớp"}
              </DialogTitle>
              <DialogDescription className="text-content-muted">
                Tạo lớp cho năm học tiếp theo và chuyển học sinh từ lớp cũ sang (bỏ chọn những em chuyển đi hoặc nghỉ học).
              </DialogDescription>
            </DialogHeader>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 pb-5">
              {!sourceClassroom && (
                <Field label="Lớp cũ" required>
                  {sourcesPending ? (
                    <p className="text-sm text-content-muted">Đang tải danh sách lớp…</p>
                  ) : sourcesError ? (
                    <p className="text-sm text-[var(--accent-danger)]">
                      {apiErrorMessage(sourcesError, "Không tải được danh sách lớp.")}
                    </p>
                  ) : sourceOptions.length === 0 ? (
                    <p className="rounded-sm border border-dashed border-[var(--border-strong)] p-3 text-sm text-content-muted">
                      Trường chưa có lớp nào để lên lớp.
                    </p>
                  ) : (
                    <StaffFormSelect
                      value={pickedSourceId}
                      onValueChange={setPickedSourceId}
                      placeholder="Chọn lớp cũ…"
                      options={sourceOptions}
                      className="w-full"
                    />
                  )}
                </Field>
              )}

              {activeSource && (
                <>
                  {needsArchive && (
                    <div
                      role="note"
                      className="flex items-start gap-2 rounded-sm border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning)]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        Lớp <b>{activeSource.className}</b> đang hoạt động và sẽ được <b>lưu trữ</b> khi lên lớp: bài tập đang mở sẽ đóng,
                        bài chưa nộp tính 0 điểm. Lớp cũ vẫn giữ điểm và bài nộp để xem lại.
                      </span>
                    </div>
                  )}
                  {sourceArchivedHere && (
                    <p role="status" className="rounded-sm border border-[var(--border-strong)] bg-[var(--status-neutral-bg)] p-3 text-xs text-content-muted">
                      Đã lưu trữ lớp <b className="text-content-heading">{activeSource.className}</b>. Sửa thông tin bên dưới nếu cần rồi bấm “Lên lớp” lại.
                    </p>
                  )}
                  {promotedInto.length > 0 && (
                    <div
                      role="note"
                      className="flex items-start gap-2 rounded-sm border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning)]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        Có vẻ lớp này đã được lên lớp: học sinh đều đang học ở lớp <b>{promotedInto.join(", ")}</b>.
                      </span>
                    </div>
                  )}
                  {activeSource.gradeLevel === 12 && (
                    <div
                      role="note"
                      className="flex items-start gap-2 rounded-sm border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs text-[var(--status-warning)]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>
                        Lớp cũ <b>{activeSource.className}</b> thuộc Khối 12 (học sinh có thể đã tốt nghiệp và bị khóa tài khoản). Hãy nhập tên lớp mới và chọn khối phù hợp nếu cần tạo lớp mới từ danh sách này.
                      </span>
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-[1.3fr_1fr_1.2fr]">
                    <Field
                      label="Tên lớp mới"
                      required
                      error={shown.className}
                      hint={
                        gradeMismatch && !shown.className
                          ? `Tên lớp gợi ý khối ${nameGrade}, đang chọn khối ${form.gradeLevel}`
                          : undefined
                      }
                      htmlFor="promote-class-name"
                    >
                      <StaffFormInput
                        id="promote-class-name"
                        value={form.className}
                        placeholder="VD: 11A1"
                        aria-invalid={!!shown.className}
                        onChange={(e) => set("className", e.target.value)}
                      />
                    </Field>
                    <Field label="Khối mới" required>
                      <StaffFormSelect
                        value={form.gradeLevel}
                        onValueChange={(v) => set("gradeLevel", v)}
                        options={CLASS_GRADES.map((g) => ({ value: String(g), label: `Khối ${g}` }))}
                        searchable={false}
                        className="w-full"
                      />
                    </Field>
                    <Field label="Năm học mới" required error={shown.academicYear}>
                      <StaffFormSelect
                        value={form.academicYear}
                        onValueChange={(v) => set("academicYear", v)}
                        options={yearOptions}
                        searchable={false}
                        className="w-full"
                      />
                    </Field>
                  </div>

                  <Field
                    label="Giáo viên phụ trách mới"
                    error={shown.teacherId}
                    hint={
                      activeSource.teacher ? (
                        <span>
                          GV năm trước: <b>{activeSource.teacher.fullName}</b>.{" "}
                          {previousTeacherAvailable && form.teacherId !== previousTeacherAvailable.uid && (
                            <button
                              type="button"
                              className="font-semibold text-[var(--accent-gold)] hover:underline"
                              onClick={() => set("teacherId", previousTeacherAvailable.uid)}
                            >
                              Chọn lại GV này
                            </button>
                          )}
                        </span>
                      ) : (
                        "Chọn giáo viên đảm nhiệm lớp mới (hoặc để Chưa phân công)."
                      )
                    }
                  >
                    <StaffFormSelect
                      value={form.teacherId}
                      onValueChange={(v) => set("teacherId", v)}
                      options={teachers.isPending ? [{ value: form.teacherId, label: "Đang tải giáo viên…" }] : teacherOptions}
                      disabled={teachers.isPending}
                      className="w-full"
                    />
                  </Field>

                  {!optionalOpen ? (
                    <button
                      type="button"
                      onClick={() => setShowMore(true)}
                      className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--accent-gold)] hover:underline"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" /> Hạn mức token riêng, mô tả
                    </button>
                  ) : (
                    <div className="space-y-4 border-t border-[var(--border-default)] pt-4">
                      <Field
                        label="Hạn mức token AI / học sinh / ngày"
                        error={shown.dailyTokenQuota}
                        hint="Kế thừa từ lớp cũ; xóa trống để dùng mặc định của trường."
                        htmlFor="promote-class-quota"
                      >
                        <StaffFormInput
                          id="promote-class-quota"
                          inputMode="numeric"
                          value={form.dailyTokenQuota}
                          placeholder="Mặc định của trường"
                          aria-invalid={!!shown.dailyTokenQuota}
                          onChange={(e) => set("dailyTokenQuota", e.target.value.replace(/\D/g, "").slice(0, 7))}
                        />
                      </Field>

                      <Field
                        label="Mô tả"
                        error={shown.description}
                        hint={`${form.description.length}/500`}
                        htmlFor="promote-class-description"
                      >
                        <StaffFormTextarea
                          id="promote-class-description"
                          rows={2}
                          value={form.description}
                          placeholder="Ghi chú cho lớp (không bắt buộc)"
                          className="min-h-[72px]"
                          onChange={(e) => set("description", e.target.value)}
                        />
                      </Field>
                    </div>
                  )}

                  {/* Opt-out roster section */}
                  <div className="space-y-2.5 border-t border-[var(--border-default)] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-content-heading">
                          Học sinh từ lớp {activeSource.className}
                        </p>
                        {candidatePayload && (
                          <p className="text-xs text-content-muted">
                            Đã chọn <b className="text-content-heading">{selectedIds.size}</b>/{candidatePayload.eligibleCount} học sinh khả dụng
                            {candidatePayload.alreadyInOtherActiveClassCount > 0 &&
                              ` · ${candidatePayload.alreadyInOtherActiveClassCount} đang ở lớp khác`}
                            {candidatePayload.deactivatedCount > 0 && ` · ${candidatePayload.deactivatedCount} đã khóa`}
                          </p>
                        )}
                      </div>
                      <SearchInput
                        value={studentSearch}
                        onChange={setStudentSearch}
                        placeholder="Tìm mã HS, họ tên..."
                        className="sm:w-56"
                      />
                    </div>

                    {needsArchive && candidates.length > 0 && (
                      <p className="text-xs text-content-muted">Em nào đã khóa tài khoản hoặc đang ở lớp khác sẽ được bỏ qua tự động.</p>
                    )}
                    {listQuery.isPending ? (
                      <p className="rounded-sm border border-[var(--border-strong)] p-4 text-sm text-content-muted">
                        Đang tải danh sách học sinh lớp cũ…
                      </p>
                    ) : listQuery.isError ? (
                      <div role="alert" className="rounded-sm border border-[var(--accent-danger)] p-3 text-sm text-[var(--accent-danger)]">
                        {apiErrorMessage(listQuery.error, "Không tải được danh sách học sinh từ lớp cũ.")}
                      </div>
                    ) : candidates.length === 0 ? (
                      <div className="flex items-center gap-2 rounded-sm border border-dashed border-[var(--border-strong)] p-4 text-sm text-content-muted">
                        <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
                        Lớp cũ chưa có học sinh nào. Lớp mới vẫn có thể được tạo trống để thêm học sinh sau.
                      </div>
                    ) : (
                      <div className="max-h-60 overflow-y-auto rounded-sm border border-[var(--border-strong)]">
                        {visibleEligible.length > 0 && (
                          <div className="flex items-center gap-3 border-b border-[var(--border-default)] bg-[var(--status-neutral-bg)] px-3 py-2">
                            <Checkbox
                              id="promote-select-all"
                              checked={selectAllState}
                              onCheckedChange={(v) => toggleVisibleEligible(v === true)}
                            />
                            <label
                              htmlFor="promote-select-all"
                              className="cursor-pointer text-[13px] font-semibold text-[var(--text-tertiary)]"
                            >
                              Chọn tất cả học sinh khả dụng ({visibleEligible.length}/{eligibleCandidates.length})
                            </label>
                          </div>
                        )}
                        {filteredCandidates.length === 0 ? (
                          <p className="p-4 text-center text-sm text-content-muted">Không có học sinh phù hợp.</p>
                        ) : (
                          <ul className="divide-y divide-[var(--border-default)]">
                            {filteredCandidates.map((c: PromotionCandidate) => {
                              const eligible = c.eligibilityStatus === "ELIGIBLE";
                              const checked = eligible && selectedIds.has(c.studentId);
                              return (
                                <li key={c.studentId}>
                                  <label
                                    className={cn(
                                      "flex items-center gap-3 px-3 py-2",
                                      eligible ? "cursor-pointer hover:bg-[var(--status-neutral-bg)]" : "cursor-not-allowed opacity-65",
                                    )}
                                  >
                                    <Checkbox
                                      checked={checked}
                                      disabled={!eligible}
                                      onCheckedChange={(v) => toggleStudent(c.studentId, v === true)}
                                    />
                                    <span className="min-w-0 flex-1">
                                      <span className="block truncate text-sm font-semibold text-content-heading">
                                        {c.fullName}
                                      </span>
                                      <span className="block truncate text-xs text-content-muted">
                                        {[c.studentCode, c.email].filter(Boolean).join(" · ") || "—"}
                                      </span>
                                    </span>
                                    <CandidateStatusBadge status={c.eligibilityStatus} note={c.note} />
                                  </label>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}

              {formError && (
                <p role="alert" className="text-sm text-[var(--accent-danger)]">
                  {formError}
                </p>
              )}
            </div>

            <DialogFooter className="shrink-0 gap-2 border-t border-[var(--border-default)] px-6 py-4">
              <button type="button" className="btn-line" disabled={pending} onClick={() => onOpenChange(false)}>
                Hủy
              </button>
              <button
                type="submit"
                className="btn-crimson disabled:opacity-50"
                disabled={!activeSource || pending}
              >
                {pending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                )}
                {archive.isPending
                  ? "Đang lưu trữ lớp cũ…"
                  : promote.isPending
                    ? "Đang tạo lớp…"
                    : `Lên lớp (${selectedIds.size} học sinh)`}
              </button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
