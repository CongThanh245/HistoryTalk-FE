"use client";

import * as React from "react";
import { useQueries } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Check, Eye, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";

import { StaffFormInput, StaffFormSelect, StaffFormTextarea } from "@/components/staff/staff-form";
import { Field, Panel, SearchInput, normalizeText } from "@/components/saas/saas-ui";
import {
  ASSIGNMENT_TYPES,
  ASSIGNMENT_TYPE_META,
  formatDuration,
  fromDateTimeInput,
  isPastDeadline,
} from "@/components/saas/teacher-class-assignments";
import { isBattleMap } from "@/components/historical-map/battle-map.types";
import { isGradableMap } from "@/components/historical-map/battle-map-scoring";
import { isPlayableScript, isStoryScript } from "@/features/story/story-script";
import { TargetPreviewDrawer, yearText, type PreviewFocus, type PreviewTarget } from "@/components/saas/teaching-target-preview";
import { ROUTES } from "@/constants/routes";
import { useChatScenarios } from "@/features/chat/hooks";
import { useEvents } from "@/features/events/hooks";
import { useQuizSets } from "@/features/quiz/hooks";
import { localKeys, useLocalContentMutations, useTeacherLocalContent } from "@/features/saas/hooks-local-content";
import { localQuizService } from "@/services/local-quiz.service";
import { isHidden, type LocalItem } from "@/services/local-content.service";
import { apiErrorMessage } from "@/features/saas/hooks-api";
import { useCreateAssignment } from "@/features/saas/hooks-assignment-api";
import type { AssignmentType } from "@/services/assignment.service";
import type { ApiClassroom } from "@/services/school.service";
import { useAuthStore } from "@/store/auth.store";
import { cn } from "@/lib/utils/cn";
import { DateTimeInput, todayIso } from "@/components/ui/date-input";
import {
  QUIZ_TIME_LIMIT_DEFAULT_SECONDS,
  QuizTimeLimitInput,
  formatMinutesReadable,
} from "@/components/quiz/quiz-time-limit-input";

/**
 * Form "Giao bài tập" tren API that (POST /teacher/assignments).
 * Moi lan giao = 1 lop + 1 noi dung (boi canh / nhan vat / quiz) + han nop + yeu cau toi thieu.
 */

type Target = PreviewTarget;

/** Mac dinh cua BE khi bo trong minRequirement (TeacherAssignmentServiceImpl). */
const DEFAULT_MIN: Record<AssignmentType, number | null> = {
  AI_CHAT_ROLEPLAY: 5,
  CONTEXT_READING: 180,
  QUIZ_TEST: null,
  BATTLE_MAP_MEMORY: 100,
  VISUAL_NOVEL_READING: 30,
};
const DEFAULT_EXAM_QUESTIONS = 5;


const defaultDeadline = () => {
  const d = new Date();
  d.setDate(d.getDate() + 7);
  d.setHours(23, 59, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function AssignmentWizard({
  classes,
  initialClassId,
  initialType,
  initialSource,
  initialTargetId,
}: {
  classes: ApiClassroom[];
  initialClassId?: string | null;
  initialType?: AssignmentType | null;
  initialSource?: TargetSource | null;
  /** Bo de vua soan xong (quay lai tu trinh soan) se duoc chon san. */
  initialTargetId?: string | null;
}) {
  const router = useRouter();
  const create = useCreateAssignment();

  const [classId, setClassId] = React.useState(
    initialClassId && classes.some((c) => c.id === initialClassId) ? initialClassId : classes.length === 1 ? classes[0].id : "",
  );
  const [type, setType] = React.useState<AssignmentType | null>(initialType ?? null);
  const [source, setSource] = React.useState<TargetSource>(initialSource ?? "mine");
  const [target, setTarget] = React.useState<Target | null>(null);
  const [previewing, setPreviewing] = React.useState(false);
  const chosenClass = classes.find((c) => c.id === classId);
  const forClass = chosenClass ? { id: chosenClass.id, name: chosenClass.className } : null;
  // Trang soan bo de them &targetId= khi quay lai.
  const returnTo = `${ROUTES.TEACHING.ASSIGNMENT_NEW}?${new URLSearchParams({ ...(classId && { classId }), type: "QUIZ_TEST", source: "mine" })}`;
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [deadline, setDeadline] = React.useState(defaultDeadline);
  const [minRequirement, setMinRequirement] = React.useState("");
  const [examQuestionCount, setExamQuestionCount] = React.useState("");
  const [timeLimitSeconds, setTimeLimitSeconds] = React.useState<number | null>(
    QUIZ_TIME_LIMIT_DEFAULT_SECONDS,
  );
  const [quizDefaultTimeLimit, setQuizDefaultTimeLimit] = React.useState<number | null>(null);
  const [customizingTimeLimit, setCustomizingTimeLimit] = React.useState(false);
  const [touched, setTouched] = React.useState(false);

  const chooseTarget = (t: Target) => {
    const prefix =
      type === "CONTEXT_READING"
        ? "Đọc: "
        : type === "AI_CHAT_ROLEPLAY"
          ? "Trò chuyện & Vấn đáp với "
          : type === "BATTLE_MAP_MEMORY"
            ? "Thử thách bản đồ: "
            : type === "VISUAL_NOVEL_READING"
              ? "Visual Novel: "
              : "Kiểm tra: ";
    const autoPrevious = target ? `${prefix}${target.title}` : "";
    if (!title.trim() || title === autoPrevious) setTitle(`${prefix}${t.title}`.slice(0, 255));
    if (type === "QUIZ_TEST") {
      const fromQuiz =
        t.preview?.kind === "localQuiz" || t.preview?.kind === "quiz"
          ? t.preview.quiz.timeLimitSeconds ?? null
          : null;
      setQuizDefaultTimeLimit(fromQuiz && fromQuiz >= 60 ? fromQuiz : null);
      setTimeLimitSeconds(fromQuiz && fromQuiz >= 60 ? fromQuiz : QUIZ_TIME_LIMIT_DEFAULT_SECONDS);
      setCustomizingTimeLimit(false);
    }
    setTarget(t);
  };

  const deadlineValue = fromDateTimeInput(deadline);
  const deadlineMs = deadline ? new Date(deadline).getTime() : NaN;
  const min = minRequirement.trim() === "" ? null : Number(minRequirement);
  const examQ = examQuestionCount.trim() === "" ? null : Number(examQuestionCount);
  const deadlineTooShortForQuiz =
    type === "QUIZ_TEST" &&
    timeLimitSeconds != null &&
    Number.isFinite(deadlineMs) &&
    deadlineMs - Date.now() < timeLimitSeconds * 1000;
  const errors = {
    classId: classId ? null : "Chọn lớp",
    type: type ? null : "Chọn loại bài",
    target: target ? null : "Chọn nội dung để giao",
    title: title.trim().length < 3 ? "Tên bài từ 3 đến 255 ký tự" : title.trim().length > 255 ? "Tên bài tối đa 255 ký tự" : null,
    deadline: !deadlineValue
      ? "Chọn hạn nộp"
      : isPastDeadline(deadlineValue)
        ? "Hạn nộp phải ở tương lai"
        : deadlineTooShortForQuiz && timeLimitSeconds != null
          ? `Hạn nộp phải cách hiện tại ít nhất bằng thời gian làm bài (${formatMinutesReadable(Math.round(timeLimitSeconds / 60))})`
          : null,
    timeLimitSeconds:
      type === "QUIZ_TEST" && timeLimitSeconds == null
        ? "Chọn thời gian làm bài hợp lệ (1–180 phút)"
        : null,
    minRequirement:
      type !== "QUIZ_TEST" && min !== null && !(Number.isInteger(min) && min > 0)
        ? "Nhập số nguyên lớn hơn 0"
        : type === "BATTLE_MAP_MEMORY" && min !== null && min > 100
          ? "Ngưỡng độ chính xác tối đa là 100%"
          : type === "AI_CHAT_ROLEPLAY" && min !== null && min > 200
            ? "Tối đa 200 lượt"
            : min !== null && min > 14400
              ? "Tối đa 14.400 giây (4 giờ)"
              : null,
    examQuestionCount:
      type === "AI_CHAT_ROLEPLAY" && examQ !== null && !(Number.isInteger(examQ) && examQ >= 3 && examQ <= 10)
        ? "Số câu vấn đáp phải là số nguyên từ 3 đến 10"
        : null,
  };
  const firstError = Object.values(errors).find(Boolean) ?? null;
  // Fields in section 3 show their error right under them; only the picks at the top are repeated by the buttons.
  const farError = errors.classId ?? errors.type ?? errors.target;

  const submit = () => {
    setTouched(true);
    if (firstError || !type || !target) return;
    create.mutate(
      {
        classId,
        title: title.trim(),
        description: description.trim() || undefined,
        assignmentType: type,
        targetId: target.id,
        deadline: deadlineValue,
        minRequirement: type !== "QUIZ_TEST" && min !== null ? min : undefined,
        examQuestionCount: type === "AI_CHAT_ROLEPLAY" && examQ !== null ? examQ : undefined,
        timeLimitSeconds: type === "QUIZ_TEST" && timeLimitSeconds != null ? timeLimitSeconds : undefined,
      },
      {
        onSuccess: (created) => {
          toast.success(`Đã giao bài cho lớp ${created.className ?? classes.find((c) => c.id === classId)?.className ?? ""}`, {
            description: `${created.totalStudents} học sinh được giao bài.`,
          });
          router.push(ROUTES.TEACHING.ASSIGNMENT_DETAIL(created.assignmentId));
        },
        onError: (err) => toast.error(apiErrorMessage(err, "Không giao được bài tập.")),
      },
    );
  };

  const show = (e: string | null) => (touched ? e : null);

  return (
    <div className="space-y-6">
      <Panel>
        <h2 className="archive-title is-plain text-xl">1. Lớp & loại bài</h2>
        <Field label="Giao cho lớp" required error={show(errors.classId)}>
          <StaffFormSelect
            value={classId}
            onValueChange={setClassId}
            placeholder="Chọn lớp"
            options={classes.map((c) => ({
              value: c.id,
              label: `Lớp ${c.className}${c.academicYear ? ` (${c.academicYear})` : ""} · ${c.studentCount} học sinh`,
            }))}
            className="w-full sm:w-[320px]"
          />
        </Field>
        <Field label="Loại bài tập" required error={show(errors.type)}>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Loại bài tập">
            {ASSIGNMENT_TYPES.map((t) => {
              const meta = ASSIGNMENT_TYPE_META[t];
              const Icon = meta.icon;
              const active = type === t;
              return (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    if (type !== t) {
                      setTarget(null);
                      setMinRequirement("");
                      setExamQuestionCount("");
                    }
                    setType(t);
                  }}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-sm border p-4 text-left transition-colors",
                    active ? "border-[var(--accent-gold)] bg-[var(--accent-gold-active-bg)]" : "border-[var(--border-strong)] hover:border-[var(--text-primary)]",
                  )}
                >
                  <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", active ? "text-[var(--accent-gold)]" : meta.color)} aria-hidden="true" />
                  <span>
                    <span className="block font-semibold text-content-heading">{meta.label}</span>
                    <span className="block text-sm text-content-muted">{meta.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </Field>
      </Panel>

      {type && (
        <Panel>
          <h2 className="archive-title is-plain text-xl">2. Nội dung: {ASSIGNMENT_TYPE_META[type].target.toLowerCase()}</h2>
          {target && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span>
                Đã chọn: <span className="font-semibold text-[var(--accent-gold)]">{target.title}</span>
              </span>
              {target.preview && (
                <button type="button" className="archive-link" onClick={() => setPreviewing(true)}>
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Xem chi tiết
                </button>
              )}
            </p>
          )}
          <TargetPreviewDrawer target={previewing ? target : null} onClose={() => setPreviewing(false)} selected />
          <TargetPicker
            forClass={forClass}
            type={type}
            source={source}
            onSourceChange={setSource}
            selected={target}
            onSelect={chooseTarget}
            returnTo={returnTo}
            preselectId={initialTargetId}
          />
          {show(errors.target) && <p className="text-[12px] text-[var(--accent-danger)]">{errors.target}</p>}
        </Panel>
      )}

      {type && (
        <Panel>
          <h2 className="archive-title is-plain text-xl">3. Thông tin bài</h2>
          <Field label="Tên bài tập" required error={show(errors.title)} hint="3–255 ký tự." htmlFor="as-title">
            <StaffFormInput
              id="as-title"
              value={title}
              maxLength={255}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Kiểm tra 15 phút: Chiến dịch Điện Biên Phủ"
            />
          </Field>
          <Field label="Mô tả / lời dặn cho học sinh" htmlFor="as-description">
            <StaffFormTextarea
              id="as-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="VD: Đọc kỹ sự kiện lịch sử và chuẩn bị câu hỏi thảo luận."
              className="min-h-[100px]"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Hạn nộp" required error={show(errors.deadline)} hint="Phải ở tương lai và không vượt quá ngày kết thúc năm học của trường. Học sinh nộp sau hạn sẽ bị tính nộp muộn." htmlFor="as-due">
              <DateTimeInput component={StaffFormInput} id="as-due" value={deadline} onValueChange={setDeadline} min={todayIso()} />
            </Field>
            {type === "AI_CHAT_ROLEPLAY" && (
              <>
                <Field
                  label="Bước 1: Số lượt chat tối thiểu (30% điểm)"
                  error={show(errors.minRequirement)}
                  hint={`Để trống = ${DEFAULT_MIN.AI_CHAT_ROLEPLAY} lượt (bắt buộc hoàn thành trước khi mở Bước 2).`}
                  htmlFor="as-min"
                >
                  <StaffFormInput id="as-min" type="number" min={1} step={1} value={minRequirement} onChange={(e) => setMinRequirement(e.target.value)} placeholder={String(DEFAULT_MIN.AI_CHAT_ROLEPLAY)} />
                </Field>
                <Field
                  label="Bước 2: Số câu hỏi vấn đáp (70% điểm)"
                  error={show(errors.examQuestionCount)}
                  hint={`Từ 3 đến 10 câu. Để trống = ${DEFAULT_EXAM_QUESTIONS} câu (mặc định).`}
                  htmlFor="as-exam-q"
                >
                  <StaffFormInput id="as-exam-q" type="number" min={3} max={10} step={1} value={examQuestionCount} onChange={(e) => setExamQuestionCount(e.target.value)} placeholder={String(DEFAULT_EXAM_QUESTIONS)} />
                </Field>
              </>
            )}
            {type === "CONTEXT_READING" && (
              <Field
                label="Thời gian đọc tối thiểu (giây)"
                error={show(errors.minRequirement)}
                hint={
                  min && min > 0
                    ? `= ${formatDuration(min)}`
                    : `Để trống = ${DEFAULT_MIN.CONTEXT_READING} giây (${formatDuration(DEFAULT_MIN.CONTEXT_READING)}, mặc định của hệ thống).`
                }
                htmlFor="as-min"
              >
                <StaffFormInput id="as-min" type="number" min={1} step={1} value={minRequirement} onChange={(e) => setMinRequirement(e.target.value)} placeholder={String(DEFAULT_MIN.CONTEXT_READING)} />
              </Field>
            )}
            {type === "BATTLE_MAP_MEMORY" && (
              <Field
                label="Ngưỡng độ chính xác để đạt 10 điểm (%)"
                error={show(errors.minRequirement)}
                hint={`Từ 1 đến 100%. Để trống = ${DEFAULT_MIN.BATTLE_MAP_MEMORY}% (mặc định: đạt 85% được 8.5 điểm).`}
                htmlFor="as-min"
              >
                <StaffFormInput id="as-min" type="number" min={1} max={100} step={1} value={minRequirement} onChange={(e) => setMinRequirement(e.target.value)} placeholder={String(DEFAULT_MIN.BATTLE_MAP_MEMORY)} />
              </Field>
            )}
            {type === "VISUAL_NOVEL_READING" && (
              <p className="sm:col-span-2 text-xs text-content-muted">
                Học sinh đọc hết các giai đoạn của Visual Novel tới màn hình kết thúc và trả lời các câu hỏi tương tác (nếu có) để nộp bài.
              </p>
            )}
          </div>
          {type === "QUIZ_TEST" && (
            <div className="space-y-2.5 rounded-sm border border-[var(--border-default)] bg-[var(--bg-elevated)]/60 px-3.5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-content-text">
                  Thời gian làm bài:{" "}
                  <strong className="text-content-heading">
                    {timeLimitSeconds != null ? formatMinutesReadable(Math.round(timeLimitSeconds / 60)) : "Chưa hợp lệ"}
                  </strong>
                  {!customizingTimeLimit && (
                    <span className="ml-1.5 text-xs text-content-muted">
                      ({quizDefaultTimeLimit ? "theo bộ đề" : "mặc định"})
                    </span>
                  )}
                </p>
                {customizingTimeLimit ? (
                  <button
                    type="button"
                    className="text-xs font-semibold text-content-muted underline-offset-2 hover:text-content-heading hover:underline"
                    onClick={() => {
                      setTimeLimitSeconds(quizDefaultTimeLimit ?? QUIZ_TIME_LIMIT_DEFAULT_SECONDS);
                      setCustomizingTimeLimit(false);
                    }}
                  >
                    Dùng mặc định bộ đề
                  </button>
                ) : (
                  <button
                    type="button"
                    className="text-xs font-semibold text-[var(--accent-gold)] underline-offset-2 hover:underline"
                    onClick={() => setCustomizingTimeLimit(true)}
                  >
                    Đổi riêng cho lớp này
                  </button>
                )}
              </div>
              {customizingTimeLimit && (
                <Field label="Tùy chỉnh thời gian làm bài cho lớp này" required error={show(errors.timeLimitSeconds)} htmlFor="as-time-limit">
                  <QuizTimeLimitInput
                    id="as-time-limit"
                    valueSeconds={timeLimitSeconds}
                    onChangeSeconds={setTimeLimitSeconds}
                    defaultFromQuizSeconds={quizDefaultTimeLimit}
                  />
                </Field>
              )}
              <p className="text-xs text-content-muted">
                Bài kiểm tra tự chấm theo thang 10; thời gian làm bài được lưu riêng cho bài tập này và không bị ảnh hưởng nếu sửa bộ đề gốc sau đó.
              </p>
            </div>
          )}
        </Panel>
      )}

      {/* A reminder by the button for errors scrolled out of view; before a type is picked the form is one short
          step and the error already sits right above, so it would only repeat it. */}
      {touched && farError && type && <p className="text-sm text-[var(--accent-danger)]">{farError}</p>}

      <div className="flex flex-wrap justify-end gap-2">
        <Link href={ROUTES.TEACHING.ASSIGNMENTS} className="btn-line">
          Hủy
        </Link>
        <button type="button" className="btn-crimson" onClick={submit} disabled={create.isPending}>
          {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}
          Giao bài
        </button>
      </div>
    </div>
  );
}

/* ───────────────────────── Target pickers ───────────────────────── */

/** mine = tu soan; school = giao vien khac chia se toan truong; library = HistoryTalk. "school" cu tren URL van hop le. */
export type TargetSource = "mine" | "school" | "library";

const SOURCE_TABS: { value: TargetSource; label: string; hint: string }[] = [
  { value: "mine", label: "Tôi soạn", hint: "Nội dung bạn tự soạn trong Soạn tư liệu." },
  { value: "school", label: "Giáo viên khác soạn", hint: "Do giáo viên khác trong trường soạn và chia sẻ toàn trường. Bạn giao được nhưng không sửa được." },
  { value: "library", label: "HistoryTalk", hint: "Nội dung có sẵn do HistoryTalk biên soạn." },
];

/** Ba nguon noi dung tach rieng: cua toi, cua giao vien khac trong truong, thu vien HistoryTalk. */
function SourceTabs({ value, onChange }: { value: TargetSource; onChange: (v: TargetSource) => void }) {
  return (
    <div className="space-y-1.5">
      <div role="tablist" aria-label="Nguồn nội dung" className="flex flex-wrap rounded-sm border border-border-card sm:inline-flex">
        {SOURCE_TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={value === t.value}
            onClick={() => onChange(t.value)}
            className={cn(
              "flex-1 px-4 py-2 text-sm font-semibold transition-colors sm:flex-none",
              value === t.value ? "bg-[var(--text-primary)] text-[var(--bg-surface)]" : "text-content-heading hover:bg-[var(--status-neutral-bg)]",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-content-muted">{SOURCE_TABS.find((t) => t.value === value)?.hint}</p>
    </div>
  );
}

function TargetList({
  options,
  selected,
  onSelect,
  blocked = {},
}: {
  options: Target[];
  selected: Target | null;
  onSelect: (t: Target) => void;
  /** Rows that cannot be chosen yet, with the notice (and fix) shown under them. */
  blocked?: Record<string, React.ReactNode>;
}) {
  const [search, setSearch] = React.useState("");
  const [previewing, setPreviewing] = React.useState<Target | null>(null);
  const q = normalizeText(search);
  const shown = q ? options.filter((o) => normalizeText(`${o.title} ${o.meta ?? ""}`).includes(q)) : options;
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput value={search} onChange={setSearch} placeholder="Tìm theo tên, năm, địa điểm..." className="sm:w-[340px]" />
        <p className="text-xs text-content-muted">{q ? `${shown.length} / ${options.length} kết quả` : `${options.length} nội dung`}</p>
      </div>
      <ul role="radiogroup" aria-label="Nội dung" className="max-h-96 divide-y divide-[var(--border-default)] overflow-y-auto rounded-sm border border-[var(--border-strong)]">
        {shown.length === 0 && <li className="p-3 text-sm text-content-muted">Không tìm thấy nội dung phù hợp.</li>}
        {shown.map((o) => {
          const active = selected?.id === o.id;
          const notice = blocked[o.id];
          return (
            <li key={o.id} className={cn(active ? "bg-[var(--accent-gold-active-bg)]" : "hover:bg-[var(--status-neutral-bg)]")}>
              <div className="flex items-center">
              <button
                type="button"
                role="radio"
                aria-checked={active}
                aria-disabled={notice ? true : undefined}
                onClick={() => !notice && onSelect(o)}
                className={cn("flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left text-sm", notice && "cursor-not-allowed opacity-60")}
              >
                <span
                  className={cn(
                    "grid h-4 w-4 shrink-0 place-items-center rounded-full border",
                    active ? "border-[var(--accent-gold)] bg-[var(--accent-gold)]" : "border-border-card",
                  )}
                  aria-hidden="true"
                >
                  {active && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-content-heading">{o.title}</span>
                  {o.meta && <span className="block truncate text-xs text-content-muted">{o.meta}</span>}
                </span>
              </button>
              {o.preview && (
                <button
                  type="button"
                  onClick={() => setPreviewing(o)}
                  className="mr-2 inline-flex shrink-0 items-center gap-1.5 rounded-sm px-2.5 py-1.5 text-xs font-semibold text-content-heading hover:bg-[var(--bg-main)] hover:text-[var(--accent-gold)]"
                  aria-label={`Xem chi tiết ${o.title}`}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Xem
                </button>
              )}
              </div>
              {notice && <div className="px-3 pb-2.5 pl-10">{notice}</div>}
            </li>
          );
        })}
      </ul>
      <TargetPreviewDrawer
        target={previewing}
        onClose={() => setPreviewing(null)}
        selected={Boolean(previewing && selected?.id === previewing.id)}
        onSelect={previewing && !blocked[previewing.id] ? () => onSelect(previewing) : undefined}
      />
    </div>
  );
}

type PickerProps = { selected: Target | null; onSelect: (t: Target) => void };
type ForClass = { id: string; name: string };

/**
 * School content set to "Lớp được chọn" opens only for the ticked classes, and an assignment does not widen that
 * (the backend refuses it). Returns the item that has to be shared with `forClass`, or null when it is fine.
 */
function notSharedWith(item: LocalItem | undefined, forClass: ForClass | null): LocalItem | null {
  if (!item || !forClass || item.contentScope !== "CLASS_ONLY") return null;
  return (item.classIds ?? []).includes(forClass.id) ? null : item;
}

/** "Lớp 10A2 chưa được xem …" with a one-click fix: add the class to who sees the item, then pick it. */
function ShareWithClass({ item, forClass, what, onShared }: { item: LocalItem; forClass: ForClass; what: string; onShared: () => void }) {
  const m = useLocalContentMutations();
  const update = item.type === "CONTEXT" ? m.updateContext : m.updateCharacter;
  const share = () =>
    update.mutate(
      { id: item.id, payload: { contentScope: "CLASS_ONLY", classIds: [...(item.classIds ?? []), forClass.id] } },
      {
        onSuccess: () => {
          toast.success(`Đã cho lớp ${forClass.name} xem “${item.name}”`);
          onShared();
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Không thêm được lớp. Vui lòng thử lại.")),
      },
    );
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-[var(--status-warning,var(--accent-gold))]">
      <span className="inline-flex items-center gap-1.5">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Lớp {forClass.name} chưa được xem {what}, học sinh sẽ không mở được bài.
      </span>
      <button type="button" onClick={share} disabled={update.isPending} className="btn-line h-7 px-2.5 text-xs">
        {update.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Plus className="h-3.5 w-3.5" aria-hidden="true" />}
        Thêm lớp {forClass.name}
      </button>
    </div>
  );
}

function ApiState({ loading, error, children }: { loading: boolean; error: unknown; children: React.ReactNode }) {
  if (loading)
    return (
      <p className="flex items-center gap-2 text-sm text-content-muted">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-gold)]" aria-hidden="true" /> Đang tải nội dung...
      </p>
    );
  if (error) return <p className="text-sm text-[var(--accent-danger)]">{apiErrorMessage(error, "Không tải được nội dung. Thử lại sau.")}</p>;
  return <>{children}</>;
}

/** Empty state chung cho noi dung cua truong: noi ro can lam gi va dan toi Kho tu lieu. */
function SchoolEmpty({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-sm border border-dashed border-[var(--border-strong)] bg-[var(--bg-main)] p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-bold text-content-heading">{title}</p>
        <p className="mt-1 text-sm text-content-muted">{description}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/** BE chi cho giao noi dung cua truong khi da xuat ban (TeacherAssignmentServiceImpl). */
const usableLocal = (item: LocalItem) => item.isPublished && !isHidden(item);

/** Noi dung cua truong do chinh giao vien dang dang nhap soan? */
function useIsMine() {
  const user = useAuthStore((s) => s.user);
  return React.useCallback(
    (createdBy: string | { uid?: string; userName?: string } | null | undefined) => {
      if (!user || !createdBy) return false;
      if (typeof createdBy === "string") return createdBy === user.uid || createdBy === user.userName;
      return createdBy.uid === user.uid;
    },
    [user],
  );
}

export function TargetPicker({
  type,
  source,
  onSourceChange,
  selected,
  onSelect,
  returnTo,
  preselectId,
  forClass = null,
}: PickerProps & {
  /** The class being assigned: school content not shared with it is flagged, its students could not open it. */
  forClass?: ForClass | null;
  type: AssignmentType;
  source: TargetSource;
  onSourceChange: (s: TargetSource) => void;
  /** URL cua trang giao bai, de trinh soan bo de quay lai dung cho. */
  returnTo: string;
  /** ?targetId= khi quay lai tu trinh soan bo de. */
  preselectId?: string | null;
}) {
  const owner = source === "mine" ? "mine" : "others";
  const contextFilter: ContextFilter =
    type === "BATTLE_MAP_MEMORY" ? "battleMap" : type === "VISUAL_NOVEL_READING" ? "story" : "all";
  const isContextType =
    type === "CONTEXT_READING" || type === "BATTLE_MAP_MEMORY" || type === "VISUAL_NOVEL_READING";
  return (
    <div className="space-y-4">
      <SourceTabs value={source} onChange={onSourceChange} />
      {source !== "library" ? (
        type === "QUIZ_TEST" ? (
          <SchoolQuizPicker key={owner} owner={owner} forClass={forClass} selected={selected} onSelect={onSelect} returnTo={returnTo} preselectId={preselectId} />
        ) : (
          <SchoolItemPicker
            key={`${owner}-${contextFilter}`}
            owner={owner}
            kind={isContextType ? "CONTEXT" : "CHARACTER"}
            contextFilter={contextFilter}
            forClass={forClass}
            selected={selected}
            onSelect={onSelect}
          />
        )
      ) : isContextType ? (
        <ContextPicker key={contextFilter} contextFilter={contextFilter} selected={selected} onSelect={onSelect} />
      ) : type === "AI_CHAT_ROLEPLAY" ? (
        <CharacterPicker selected={selected} onSelect={onSelect} />
      ) : (
        <QuizPicker selected={selected} onSelect={onSelect} />
      )}
    </div>
  );
}

type Owner = "mine" | "others";
type ContextFilter = "all" | "battleMap" | "story";

function matchesContextFilter(
  item: { battleMap?: unknown; storyScript?: unknown },
  filter: ContextFilter,
): boolean {
  if (filter === "battleMap") {
    return isBattleMap(item.battleMap) && isGradableMap(item.battleMap);
  }
  if (filter === "story") {
    return isStoryScript(item.storyScript) && isPlayableScript(item.storyScript);
  }
  return true;
}

/** Boi canh / nhan vat cua truong (GET /teacher/local-contents/...), chi ban da xuat ban. */
function SchoolItemPicker({
  kind,
  owner,
  contextFilter = "all",
  selected,
  onSelect,
  forClass = null,
}: PickerProps & { kind: "CONTEXT" | "CHARACTER"; owner: Owner; contextFilter?: ContextFilter; forClass?: ForClass | null }) {
  const local = useTeacherLocalContent();
  const isMine = useIsMine();
  const all = (kind === "CONTEXT" ? local.contexts : local.characters).filter((item) => isMine(item.createdBy) === (owner === "mine"));
  const usable = all.filter((item) => usableLocal(item) && (kind !== "CONTEXT" || matchesContextFilter(item, contextFilter)));
  // Only unpublished items count as drafts: a published event without a battle map is not "nháp hoặc bị ẩn".
  const drafts = all.filter((item) => !usableLocal(item) && (kind !== "CONTEXT" || matchesContextFilter(item, contextFilter))).length;
  const noun =
    kind === "CHARACTER"
      ? "nhân vật"
      : contextFilter === "battleMap"
        ? "sự kiện có lược đồ trận đánh chấm được"
        : contextFilter === "story"
          ? "sự kiện có kịch bản Visual Novel đã xuất bản"
          : "sự kiện lịch sử";
  const options: Target[] = usable.map((item) => ({
    id: item.id,
    title: item.name,
    meta: (kind === "CONTEXT"
      ? [yearText(item.year, item.isBC), item.location]
      : [item.title]
    )
      .concat(owner === "others" ? [item.createdBy?.fullName || item.createdBy?.userName] : [])
      .filter(Boolean)
      .join(" · "),
    preview: { kind: "local", item, focus: previewFocus(contextFilter) },
  }));
  const blocked: Record<string, React.ReactNode> = {};
  options.forEach((o, i) => {
    const item = notSharedWith(usable[i], forClass);
    if (item && forClass) {
      blocked[o.id] = <ShareWithClass item={item} forClass={forClass} what={kind === "CHARACTER" ? "nhân vật này" : "sự kiện này"} onShared={() => onSelect(o)} />;
    }
  });

  return (
    <ApiState loading={local.isLoading} error={local.isError ? local.error : null}>
      {options.length === 0 ? (
        owner === "mine" ? (
          <SchoolEmpty
            title={`Bạn chưa có ${noun} nào đã xuất bản`}
            description={
              drafts > 0
                ? `Có ${drafts} ${noun} đang là nháp hoặc bị ẩn. Xuất bản trong Kho tư liệu để giao cho lớp.`
                : `Soạn ${noun} trong Kho tư liệu, hoặc chọn ở tab Giáo viên trong trường / Thư viện HistoryTalk.`
            }
            action={
              <Link href={ROUTES.TEACHING.LOCAL_NEW(kind)} className="btn-line" target="_blank">
                <Plus className="h-4 w-4" aria-hidden="true" /> Soạn {noun} mới
              </Link>
            }
          />
        ) : (
          <SchoolEmpty
            title={`Chưa có giáo viên nào chia sẻ ${noun}`}
            description={`Khi giáo viên khác trong trường xuất bản ${noun} ở phạm vi toàn trường, ${noun} sẽ hiện ở đây.`}
          />
        )
      ) : (
        <div className="space-y-2">
          <TargetList options={options} selected={selected} onSelect={onSelect} blocked={blocked} />
          {owner === "mine" && drafts > 0 && <p className="text-xs text-content-muted">{drafts} {noun} nháp / bị ẩn không hiện ở đây.</p>}
        </div>
      )}
    </ApiState>
  );
}

/**
 * Bo de cua truong: moi bo de gan voi mot boi canh cua truong
 * (POST /teacher/local-contents/contexts/{contextId}/quizzes). Ban nhap cua minh hien rieng de soan tiep.
 */
/** Every quiz of the school's own contexts (mine and other teachers'), one query per context, shared cache. */
function useSchoolQuizzes() {
  const local = useTeacherLocalContent();
  const results = useQueries({
    queries: local.contexts.map((c) => ({
      queryKey: localKeys.contextQuizzes(c.id),
      queryFn: () => localQuizService.listForContext(c.id),
    })),
  });
  return {
    local,
    loading: local.isLoading || results.some((r) => r.isLoading),
    quizzes: results.flatMap((r) => r.data?.items ?? []),
  };
}

function SchoolQuizPicker({
  owner,
  selected,
  onSelect,
  returnTo,
  preselectId,
  forClass = null,
}: PickerProps & { owner: Owner; returnTo: string; preselectId?: string | null; forClass?: ForClass | null }) {
  const isMine = useIsMine();
  const school = useSchoolQuizzes();
  const { local, loading } = school;
  const quizzes = school.quizzes.filter((z) => isMine(z.createdBy) === (owner === "mine"));
  const published = quizzes.filter((z) => z.isPublished);
  const drafts = owner === "mine" ? quizzes.filter((z) => !z.isPublished) : [];
  const options: Target[] = published.map((z) => ({
    id: z.quizId,
    title: z.title,
    meta: [`${z.questions.length} câu`, z.contextTitle].filter(Boolean).join(" · "),
    preview: {
      kind: "localQuiz",
      quiz: z,
      editHref: owner === "mine" ? `${ROUTES.TEACHING.LOCAL_QUIZ(z.quizId)}?returnTo=${encodeURIComponent(`${returnTo}&targetId=${z.quizId}`)}` : undefined,
    },
  }));
  // A quiz follows who sees its context.
  const blocked: Record<string, React.ReactNode> = {};
  published.forEach((z, i) => {
    const context = notSharedWith(local.contexts.find((c) => c.id === z.contextId), forClass);
    if (context && forClass) {
      blocked[z.quizId] = (
        <ShareWithClass item={context} forClass={forClass} what={`sự kiện “${context.name}” của bộ đề này`} onShared={() => onSelect(options[i])} />
      );
    }
  });

  // Quay lai tu trinh soan bo de: tu chon bo de vua soan.
  const preselected = React.useRef(false);
  React.useEffect(() => {
    if (preselected.current || !preselectId || selected) return;
    const hit = options.find((o) => o.id === preselectId);
    if (hit) {
      preselected.current = true;
      onSelect(hit);
    }
  }, [options, preselectId, selected, onSelect]);

  return (
    <ApiState loading={loading} error={local.isError ? local.error : null}>
      <div className="space-y-4">
        {owner === "mine" && <NewQuizForm contexts={local.contexts} returnTo={returnTo} />}
        {options.length > 0 ? (
          <TargetList options={options} selected={selected} onSelect={onSelect} blocked={blocked} />
        ) : owner === "mine" ? (
          local.contexts.length > 0 && <p className="text-sm text-content-muted">Bạn chưa có bộ đề nào đã xuất bản.</p>
        ) : (
          <SchoolEmpty
            title="Chưa có giáo viên nào chia sẻ bộ đề"
            description="Bộ đề giáo viên khác trong trường xuất bản sẽ hiện ở đây."
          />
        )}
        {drafts.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-sm font-semibold text-content-subtle">Bản nháp — xuất bản để giao được</p>
            <ul className="divide-y divide-[var(--border-default)] rounded-sm border border-dashed border-[var(--border-strong)]">
              {drafts.map((z) => (
                <li key={z.quizId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-content-heading">{z.title}</span>
                    <span className="block text-xs text-content-muted">
                      {z.questions.length} câu · {z.contextTitle}
                    </span>
                  </span>
                  <Link href={`${ROUTES.TEACHING.LOCAL_QUIZ(z.quizId)}?returnTo=${encodeURIComponent(`${returnTo}&targetId=${z.quizId}`)}`} className="archive-link shrink-0">
                    Soạn tiếp <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </ApiState>
  );
}

/** Soan bo de moi o trang rieng (cau hoi soan truoc, BE bat buoc >= 1 cau), xong quay lai day. */
function NewQuizForm({ contexts, returnTo }: { contexts: LocalItem[]; returnTo: string }) {
  if (contexts.length === 0) {
    return (
      <SchoolEmpty
        title="Cần một sự kiện lịch sử của trường để soạn bộ đề"
        description="Bộ đề của trường luôn gắn với một sự kiện lịch sử trong Kho tư liệu. Tạo sự kiện lịch sử trước, hoặc chọn bộ đề có sẵn ở tab HistoryTalk."
        action={
          <Link href={ROUTES.TEACHING.LOCAL_NEW("CONTEXT")} className="btn-line" target="_blank">
            <Plus className="h-4 w-4" aria-hidden="true" /> Tạo sự kiện lịch sử
          </Link>
        }
      />
    );
  }
  return (
    <Link href={ROUTES.TEACHING.LOCAL_QUIZ_NEW({ returnTo })} className="btn-ink">
      <Plus className="h-4 w-4" aria-hidden="true" /> Soạn bộ đề mới
    </Link>
  );
}

/** The drawer leads with what the assignment hands out: the story, the battle map, or the event (its video). */
const previewFocus = (filter?: ContextFilter): PreviewFocus =>
  filter === "battleMap" ? "map" : filter === "story" ? "story" : "context";

/** GET /historical-contexts */
function ContextPicker({
  contextFilter = "all",
  selected,
  onSelect,
}: PickerProps & { contextFilter?: ContextFilter }) {
  const q = useEvents({ page: 1, limit: 100 });
  const options: Target[] = (q.data?.content ?? [])
    .filter((e) => matchesContextFilter(e, contextFilter))
    .map((e) => ({
      id: e.id,
      title: e.title,
      meta: [e.yearLabel ?? (e.year ? (e.year < 0 ? `${-e.year} TCN` : String(e.year)) : null), e.location].filter(Boolean).join(" · "),
      preview: { kind: "event", id: e.id, focus: previewFocus(contextFilter) },
    }));
  return (
    <ApiState loading={q.isLoading} error={q.isError ? q.error : null}>
      <TargetList options={options} selected={selected} onSelect={onSelect} />
    </ApiState>
  );
}

/**
 * GET /chat/scenarios: HistoryTalk characters that have at least one context to chat in, with those contexts.
 * The assignment stores only the character; the student picks one of its contexts when starting.
 */
function CharacterPicker({ selected, onSelect }: PickerProps) {
  const q = useChatScenarios();
  const options: Target[] = React.useMemo(() => {
    const byCharacter = new Map<string, { title: string; subtitle?: string | null; contexts: string[] }>();
    for (const s of q.data ?? []) {
      if (s.scope !== "GLOBAL") continue; // the school's own characters are in the other tabs
      const entry = byCharacter.get(s.characterId) ?? { title: s.characterName, subtitle: s.characterTitle, contexts: [] };
      if (!entry.contexts.includes(s.contextName)) entry.contexts.push(s.contextName);
      byCharacter.set(s.characterId, entry);
    }
    return [...byCharacter].map(([id, c]) => ({
      id,
      title: c.title,
      meta: [c.subtitle, `Sự kiện lịch sử: ${c.contexts.join(", ")}`].filter(Boolean).join(" · "),
      preview: { kind: "character" as const, id },
    }));
  }, [q.data]);
  return (
    <ApiState loading={q.isLoading} error={q.isError ? q.error : null}>
      <TargetList options={options} selected={selected} onSelect={onSelect} />
    </ApiState>
  );
}

/**
 * GET /quizzes — bo de HistoryTalk (Content Admin soan). The endpoint also returns the viewer's school quizzes (so
 * students see them), which already sit in "Tôi soạn" / "Giáo viên khác soạn": they are left out here.
 */
function QuizPicker({ selected, onSelect }: PickerProps) {
  const q = useQuizSets();
  const school = useSchoolQuizzes();
  const schoolIds = new Set(school.quizzes.map((z) => z.quizId));
  const options: Target[] = (q.data?.content ?? []).filter((z) => !schoolIds.has(z.quizId)).map((z) => ({
    id: z.quizId,
    title: z.title,
    meta: [z.contextTitle].filter(Boolean).join(" · "),
    preview: { kind: "quiz", quiz: z },
  }));
  return (
    <ApiState loading={q.isLoading || school.loading} error={q.isError ? q.error : null}>
      <TargetList options={options} selected={selected} onSelect={onSelect} />
    </ApiState>
  );
}
