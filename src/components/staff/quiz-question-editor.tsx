"use client";

import * as React from "react";
import {
  ArrowUp, ArrowDown, Pencil, Trash2,
  Plus, CheckCircle2, X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils/cn";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { newId } from "./staff-utils";
import {
  QUESTION_TYPE_LABELS,
  type QuestionType,
} from "@/features/quiz/question-data";
import type { CreateQuestionPayload, QuestionDifficulty, StaffQuizQuestion } from "@/services/staff.quiz.service";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MatchingDraftPair {
  left: string;
  right: string;
}

/**
 * Draft cau hoi trong editor. Moi loai dung nhom field rieng; khi luu se
 * quy doi sang `questionType` + `questionData` theo contract BE (xem toQuestionPayload).
 */
export interface QuizQuestion {
  questionId: string;
  orderIndex: number;
  content: string;
  questionType: QuestionType;
  // MULTIPLE_CHOICE: 2–6 options, one or more correct (0-based indices) — same as the backend's questionData.
  options: string[];
  correctAnswers: number[];
  // FILL_IN_BLANK
  acceptedAnswers: string[];
  caseSensitive: boolean;
  // MATCHING
  matchingPairs: MatchingDraftPair[];
  explanation?: string;
  difficulty: QuestionDifficulty;
}

interface QuizQuestionEditorProps {
  questions: QuizQuestion[];
  onChange: (qs: QuizQuestion[]) => void;
  /** Bao cho trang cha biet dang co form cau hoi mo (chua luu) de chan nut luu bo de. */
  onEditingChange?: (editing: boolean) => void;
}

const LABELS = ["A", "B", "C", "D", "E", "F"] as const;
const MIN_OPTIONS = 2;
const MAX_OPTIONS = 6;
const QUESTION_TYPES: QuestionType[] = ["MULTIPLE_CHOICE", "FILL_IN_BLANK", "MATCHING"];
export const QUESTION_TYPE_HINTS: Record<QuestionType, string> = {
  MULTIPLE_CHOICE: "2–6 phương án, một hoặc nhiều đáp án đúng",
  FILL_IN_BLANK: "Người học gõ câu trả lời",
  MATCHING: "Nối vế trái với vế phải",
};
export const DIFFICULTY_LABELS: Record<QuestionDifficulty, string> = { EASY: "Dễ", MEDIUM: "Trung bình", HARD: "Khó" };
const DIFFICULTIES: QuestionDifficulty[] = ["EASY", "MEDIUM", "HARD"];
// Cau moi ke thua do kho cua cau vua soan trong phien nay, nen bo de cung muc do khong phai chon lai tung cau.
let lastDifficulty: QuestionDifficulty = "MEDIUM";
const EMPTY_TYPE_FIELDS = {
  questionType: "MULTIPLE_CHOICE" as QuestionType,
  options: ["", "", "", ""],
  // None marked: a pre-marked A went out as the right answer whenever the author forgot to change it.
  correctAnswers: [] as number[],
  acceptedAnswers: [""],
  caseSensitive: false,
  matchingPairs: [{ left: "", right: "" }, { left: "", right: "" }],
};
const makeEmpty = (): QuizQuestion => ({
  questionId: newId(), orderIndex: 0, content: "", explanation: "", difficulty: lastDifficulty,
  ...EMPTY_TYPE_FIELDS,
});
const reindex = (qs: QuizQuestion[]) => qs.map((q, i) => ({ ...q, orderIndex: i + 1 }));

// ─── Contract conversion ──────────────────────────────────────────────────────

/** Draft editor → payload POST/PUT cau hoi (questionType + questionData). */
export function toQuestionPayload(q: QuizQuestion): CreateQuestionPayload {
  const base = { content: q.content.trim(), explanation: q.explanation?.trim() || undefined, difficulty: q.difficulty };
  if (q.questionType === "FILL_IN_BLANK") {
    return {
      ...base,
      questionType: "FILL_IN_BLANK",
      questionData: {
        acceptedAnswers: q.acceptedAnswers.map((a) => a.trim()).filter(Boolean),
        caseSensitive: q.caseSensitive,
        trimWhitespace: true,
      },
    };
  }
  if (q.questionType === "MATCHING") {
    const pairs = q.matchingPairs.filter((p) => p.left.trim() && p.right.trim());
    const leftItems = pairs.map((p, i) => ({ id: `L${i + 1}`, text: p.left.trim() }));
    const rightItems = pairs.map((p, i) => ({ id: `R${i + 1}`, text: p.right.trim() }));
    return {
      ...base,
      questionType: "MATCHING",
      questionData: {
        leftItems,
        // Sap xep cot phai theo chu cai de thu tu khong lo dap an.
        rightItems: [...rightItems].sort((a, b) => a.text.localeCompare(b.text, "vi")),
        correctPairs: pairs.map((_, i) => ({ leftId: `L${i + 1}`, rightId: `R${i + 1}` })),
      },
    };
  }
  return {
    ...base,
    questionType: "MULTIPLE_CHOICE",
    questionData: {
      options: q.options.map((text, i) => ({ id: String(i), text: text.trim() })),
      correctOptionIds: [...q.correctAnswers].sort((a, b) => a - b).map(String),
    },
  };
}

/** Cau hoi tu BE (staff, co dap an) → draft editor. */
export function fromStaffQuestion(q: StaffQuizQuestion): QuizQuestion {
  const data = q.questionData;
  const draft: QuizQuestion = {
    ...makeEmpty(),
    questionId: q.questionId,
    content: q.content,
    questionType: q.questionType,
    explanation: q.explanation ?? "",
    difficulty: q.difficulty ?? "MEDIUM",
  };
  if (q.questionType === "FILL_IN_BLANK") {
    draft.acceptedAnswers = data.acceptedAnswers?.length ? [...data.acceptedAnswers] : [""];
    draft.caseSensitive = data.caseSensitive ?? false;
  } else if (q.questionType === "MATCHING") {
    const text = (items: typeof data.leftItems, id: string) => items?.find((it) => it.id === id)?.text ?? "";
    const pairs = (data.correctPairs ?? []).map((p) => ({
      left: text(data.leftItems, p.leftId),
      right: text(data.rightItems, p.rightId),
    }));
    draft.matchingPairs = pairs.length ? pairs : EMPTY_TYPE_FIELDS.matchingPairs;
  } else {
    // Keep every option and every correct one: truncating to 4 / the first correct answer rewrote
    // imported questions (5 options, "0|1|3") the next time the quiz was saved.
    const opts = (data.options ?? []).map((o) => o.text);
    while (opts.length < MIN_OPTIONS) opts.push("");
    draft.options = opts;
    const correct = (data.options ?? []).flatMap((o, i) => (data.correctOptionIds?.includes(o.id) ? [i] : []));
    draft.correctAnswers = correct.length ? correct : [0];
  }
  return draft;
}

/** Two options with the same text: the student sees them alike, but only one would be graded as right. */
const hasDuplicateOptions = (q: QuizQuestion) => {
  const texts = q.options.map((o) => o.trim().toLocaleLowerCase("vi")).filter(Boolean);
  return new Set(texts).size !== texts.length;
};

function isQuestionValid(q: QuizQuestion): boolean {
  if (!q.content.trim()) return false;
  if (q.questionType === "FILL_IN_BLANK") return q.acceptedAnswers.some((a) => a.trim());
  if (q.questionType === "MATCHING") {
    return q.matchingPairs.length >= 2 && q.matchingPairs.every((p) => p.left.trim() && p.right.trim());
  }
  return (
    q.options.length >= MIN_OPTIONS && q.options.length <= MAX_OPTIONS && q.options.every((o) => o.trim()) && !hasDuplicateOptions(q) &&
    q.correctAnswers.length > 0 && q.correctAnswers.every((i) => i >= 0 && i < q.options.length)
  );
}

function describeAnswer(q: QuizQuestion): string {
  if (q.questionType === "FILL_IN_BLANK") return q.acceptedAnswers.filter((a) => a.trim()).join(" / ");
  if (q.questionType === "MATCHING") return q.matchingPairs.map((p) => `${p.left} → ${p.right}`).join("; ");
  return q.correctAnswers.map((i) => `${LABELS[i]}. ${q.options[i]}`).join("; ");
}

// ─── Inline Question Form ─────────────────────────────────────────────────────

interface QFormProps {
  initial?: QuizQuestion;
  /** Loai cau hoi khi tao moi (chon san tu thanh "Thêm câu"). */
  initialType?: QuestionType;
  orderIndex: number;
  onSave: (q: QuizQuestion) => void;
  onCancel: () => void;
  isSaving?: boolean;
}

const FIELD_LABEL = "text-xs font-semibold px-1 text-content-subtle";
const FIELD_INPUT = "h-10 text-sm rounded-sm border-2 transition-all bg-[var(--bg-elevated)] border-[var(--border-default)]";

export function QuestionForm({ initial, initialType, orderIndex, onSave, onCancel, isSaving = false }: QFormProps) {
  const [draft, setDraft] = React.useState<QuizQuestion>(
    initial ?? { ...makeEmpty(), orderIndex, ...(initialType && { questionType: initialType }) },
  );
  const ref = React.useRef<HTMLDivElement>(null);
  // Form mo o cuoi danh sach dai: cuon toi de nguoi soan khong phai tu tim.
  React.useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);
  const setOpt = (i: number, v: string) =>
    setDraft((s) => ({ ...s, options: s.options.map((o, k) => (k === i ? v : o)) }));
  const toggleCorrect = (i: number) =>
    setDraft((s) => ({
      ...s,
      correctAnswers: s.correctAnswers.includes(i) ? s.correctAnswers.filter((k) => k !== i) : [...s.correctAnswers, i],
    }));
  const addOption = () => setDraft((s) => (s.options.length >= MAX_OPTIONS ? s : { ...s, options: [...s.options, ""] }));
  // Removing an option shifts the indices after it, so the correct-answer marks follow their options.
  const removeOption = (i: number) =>
    setDraft((s) => s.options.length <= MIN_OPTIONS ? s : {
      ...s,
      options: s.options.filter((_, k) => k !== i),
      correctAnswers: s.correctAnswers.filter((k) => k !== i).map((k) => (k > i ? k - 1 : k)),
    });
  const setAccepted = (i: number, v: string) =>
    setDraft((s) => ({ ...s, acceptedAnswers: s.acceptedAnswers.map((a, k) => (k === i ? v : a)) }));
  const setPair = (i: number, side: keyof MatchingDraftPair, v: string) =>
    setDraft((s) => ({ ...s, matchingPairs: s.matchingPairs.map((p, k) => (k === i ? { ...p, [side]: v } : p)) }));
  const valid = isQuestionValid(draft);

  return (
    <div ref={ref} className="scroll-mt-24 rounded-sm border-2 border-[var(--accent-gold)] p-6 space-y-5 transition-all animate-in zoom-in-95 duration-200 bg-[var(--bg-elevated)]">
      <p className="text-sm font-bold text-content-heading">{initial ? `Sửa câu ${orderIndex}` : `Câu hỏi mới (câu ${orderIndex})`}</p>

      {/* Question type */}
      <div className="grid gap-2">
        <Label className={FIELD_LABEL}>Loại câu hỏi</Label>
        <div className="flex flex-wrap gap-1.5">
          {QUESTION_TYPES.map((type) => (
            <button key={type} type="button"
              onClick={() => setDraft((s) => ({ ...s, questionType: type }))}
              aria-pressed={draft.questionType === type}
              className={cn(
                "px-3 py-1.5 rounded-sm text-left border transition-all",
                draft.questionType === type
                  ? "bg-[var(--accent-gold-active-bg)] border-accent-gold text-content-heading"
                  : "bg-transparent border-card-light-border text-content-muted",
              )}>
              <span className="block text-xs font-semibold">{QUESTION_TYPE_LABELS[type]}</span>
              <span className="block text-[12px] opacity-80">{QUESTION_TYPE_HINTS[type]}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Difficulty: preselected, one tap to change */}
      <div className="flex flex-wrap items-center gap-2">
        <Label className={FIELD_LABEL}>Độ khó</Label>
        <div className="inline-flex overflow-hidden rounded-sm border border-card-light-border">
          {DIFFICULTIES.map((d) => (
            <button key={d} type="button"
              onClick={() => setDraft((s) => ({ ...s, difficulty: d }))}
              aria-pressed={draft.difficulty === d}
              className={cn(
                "px-3 py-1 text-xs font-semibold transition-all",
                draft.difficulty === d
                  ? "bg-[var(--accent-gold-active-bg)] text-content-heading"
                  : "bg-transparent text-content-muted hover:bg-[var(--status-neutral-bg)]",
              )}>
              {DIFFICULTY_LABELS[d]}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="grid gap-2">
        <Label className={FIELD_LABEL}>Nội dung câu hỏi *</Label>
        <Textarea value={draft.content}
          onChange={(e) => setDraft((s) => ({ ...s, content: e.target.value }))}
          placeholder="Nhập nội dung câu hỏi..."
          className="min-h-[100px] text-sm rounded-sm border-2 focus:ring-0 transition-all border-[var(--border-default)] bg-[var(--bg-elevated)]" />
      </div>

      {draft.questionType === "MULTIPLE_CHOICE" && (
        <div className="grid gap-3">
          <Label className={FIELD_LABEL}>Đáp án & Đáp án đúng ✓ <span className="font-normal normal-case">(bấm chữ cái để đánh dấu, chọn được nhiều)</span></Label>
          <div className="grid gap-2.5">
            {draft.options.map((option, idx) => {
              const lbl = LABELS[idx];
              const correct = draft.correctAnswers.includes(idx);
              return (
                <div key={idx} className="flex items-center gap-3">
                  <button type="button"
                    onClick={() => toggleCorrect(idx)}
                    aria-pressed={correct}
                    className={cn(
                      "shrink-0 w-9 h-9 rounded-sm border-2 flex items-center justify-center transition-all duration-200 active:scale-90",
                      correct
                        ? "border-[var(--status-success)] bg-[var(--status-success)] text-white"
                        : "border-card-light-border bg-[var(--bg-elevated)] text-content-muted",
                    )}
                    title="Đánh dấu đáp án đúng">
                    {correct ? <CheckCircle2 className="w-5 h-5" /> : <span className="text-sm font-bold">{lbl}</span>}
                  </button>
                  <Input value={option} onChange={(e) => setOpt(idx, e.target.value)}
                    placeholder={`Đáp án ${lbl}...`}
                    className={cn("flex-1", FIELD_INPUT, correct && "border-[var(--status-success-border)]")} />
                  {draft.options.length > MIN_OPTIONS && (
                    <button type="button" onClick={() => removeOption(idx)} aria-label={`Xóa đáp án ${lbl}`} title="Xóa đáp án"
                      className="shrink-0 rounded-sm p-1.5 text-content-muted hover:bg-[var(--status-neutral-bg)] hover:text-[var(--accent-danger)]">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {draft.options.length < MAX_OPTIONS && (
            <button type="button" onClick={addOption} className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-[var(--accent-gold)] hover:underline">
              <Plus className="h-4 w-4" /> Thêm đáp án
            </button>
          )}
          {draft.correctAnswers.length === 0 && <p className="text-xs text-[var(--accent-danger)]">Đánh dấu ít nhất một đáp án đúng.</p>}
          {hasDuplicateOptions(draft) && <p className="text-xs text-[var(--accent-danger)]">Có hai đáp án giống nhau.</p>}
        </div>
      )}

      {draft.questionType === "FILL_IN_BLANK" && (
        <div className="grid gap-3">
          <Label className={FIELD_LABEL}>Các đáp án được chấp nhận *</Label>
          <div className="grid gap-2.5">
            {draft.acceptedAnswers.map((ans, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Input value={ans} onChange={(e) => setAccepted(idx, e.target.value)}
                  placeholder={idx === 0 ? "Vd. Ngô Quyền" : "Cách viết khác (tuỳ chọn)"}
                  className={cn("flex-1", FIELD_INPUT)} />
                <Button type="button" variant="ghost" size="icon-sm" className="rounded-sm h-8 w-8 text-accent-danger"
                  disabled={draft.acceptedAnswers.length <= 1}
                  onClick={() => setDraft((s) => ({ ...s, acceptedAnswers: s.acceptedAnswers.filter((_, k) => k !== idx) }))}
                  title="Xóa">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <Button type="button" variant="outline" size="sm" className="h-8 px-3 text-xs gap-1.5 rounded-sm border-card-light-border bg-transparent text-content-text"
              onClick={() => setDraft((s) => ({ ...s, acceptedAnswers: [...s.acceptedAnswers, ""] }))}>
              <Plus className="h-3.5 w-3.5" /> Thêm cách viết
            </Button>
            <label className="flex items-center gap-2 text-xs text-content-muted cursor-pointer">
              <input type="checkbox" checked={draft.caseSensitive}
                onChange={(e) => setDraft((s) => ({ ...s, caseSensitive: e.target.checked }))} />
              Phân biệt chữ hoa / thường
            </label>
          </div>
        </div>
      )}

      {draft.questionType === "MATCHING" && (
        <div className="grid gap-3">
          <Label className={FIELD_LABEL}>Các cặp đúng (tối thiểu 2) *</Label>
          <p className="px-1 text-xs text-content-muted">Cột phải sẽ được xáo thứ tự khi hiển thị cho người học.</p>
          <div className="grid gap-2.5">
            {draft.matchingPairs.map((pair, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <Input value={pair.left} onChange={(e) => setPair(idx, "left", e.target.value)}
                  placeholder="Vế trái (vd. Ngô Quyền)" className={cn("flex-1", FIELD_INPUT)} />
                <span className="text-content-subtle">→</span>
                <Input value={pair.right} onChange={(e) => setPair(idx, "right", e.target.value)}
                  placeholder="Vế phải (vd. Bạch Đằng 938)" className={cn("flex-1", FIELD_INPUT)} />
                <Button type="button" variant="ghost" size="icon-sm" className="rounded-sm h-8 w-8 text-accent-danger"
                  disabled={draft.matchingPairs.length <= 2}
                  onClick={() => setDraft((s) => ({ ...s, matchingPairs: s.matchingPairs.filter((_, k) => k !== idx) }))}
                  title="Xóa cặp">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
          <div>
            <Button type="button" variant="outline" size="sm" className="h-8 px-3 text-xs gap-1.5 rounded-sm border-card-light-border bg-transparent text-content-text"
              onClick={() => setDraft((s) => ({ ...s, matchingPairs: [...s.matchingPairs, { left: "", right: "" }] }))}>
              <Plus className="h-3.5 w-3.5" /> Thêm cặp
            </Button>
          </div>
        </div>
      )}

      {/* Explanation */}
      <div className="grid gap-2">
        <Label className={FIELD_LABEL}>Giải thích (tuỳ chọn)</Label>
        <Input value={draft.explanation ?? ""}
          onChange={(e) => setDraft((s) => ({ ...s, explanation: e.target.value }))}
          placeholder="Lý do vì sao đáp án này đúng..."
          className={FIELD_INPUT} />
      </div>

      <div className="flex gap-2.5 pt-2 border-t border-card-light-border mt-4">
        <Button type="button" size="sm" className="px-6 rounded-sm font-bold transition-all active:scale-95 border-none bg-[var(--accent-gold)] text-white hover:bg-[var(--accent-bronze)]"
          disabled={!valid || isSaving} onClick={() => { if (!valid) return; lastDifficulty = draft.difficulty; onSave({ ...draft }); }}>
          Lưu câu hỏi
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}
          className="rounded-sm px-4 text-content-muted hover:bg-[var(--status-neutral-bg)]">Hủy bỏ</Button>
      </div>
    </div>
  );
}

// ─── Question Row ─────────────────────────────────────────────────────────────

export function QuestionTypeBadge({ type }: { type: QuestionType }) {
  return (
    <span className="shrink-0 text-xs font-semibold px-1.5 py-0.5 rounded-full bg-[var(--status-neutral-bg)] text-content-muted border border-[var(--border-default)]">
      {QUESTION_TYPE_LABELS[type]}
    </span>
  );
}

export function QuestionAnswerSummary({ q }: { q: QuizQuestion }) {
  return (
    <div className="flex items-center gap-2 mt-1.5 overflow-hidden">
      <QuestionTypeBadge type={q.questionType} />
      <span className="shrink-0 text-xs font-semibold px-1.5 py-0.5 rounded-full bg-[var(--status-neutral-bg)] text-content-muted border border-[var(--border-default)]">{DIFFICULTY_LABELS[q.difficulty]}</span>
      <span className="shrink-0 text-xs font-semibold px-1.5 py-0.5 rounded-full bg-[var(--status-success-bg)] text-[var(--status-success)] border border-[var(--status-success-border)]">Đúng</span>
      <p className="text-xs truncate font-medium text-content-muted">{describeAnswer(q)}</p>
    </div>
  );
}

function QuestionRow({ q, idx, total, onEdit, onDelete, onMove }: {
  q: QuizQuestion; idx: number; total: number;
  onEdit: () => void; onDelete: () => void; onMove: (d: "up" | "down") => void;
}) {
  return (
    <div className="flex items-start gap-4 rounded-sm border border-card-light-border bg-card-light-bg px-5 py-4 group transition-all hover:border-[var(--text-primary)]">
      <div className="shrink-0 w-8 h-8 rounded-sm flex items-center justify-center text-xs font-bold bg-accent-blue/10 text-accent-blue">
        {idx + 1}
      </div>
      {/* The question itself opens it for editing (the pencil on the right is the same). */}
      <button
        type="button"
        onClick={onEdit}
        title={`Sửa câu ${idx + 1}`}
        className="flex-1 min-w-0 cursor-pointer rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-gold)]"
      >
        <p className="text-sm font-semibold leading-relaxed text-content-text">{q.content}</p>
        <QuestionAnswerSummary q={q} />
      </button>
      <div className="flex items-center gap-1 shrink-0">
        <div className="flex items-center gap-0.5 bg-[var(--status-neutral-bg)] p-0.5 rounded-sm border border-[var(--border-default)]">
          <Button type="button" variant="ghost" size="icon-sm" className="rounded-sm h-7 w-7 hover:bg-[var(--bg-elevated)]"
            disabled={idx === 0} onClick={() => onMove("up")} title="Lên">
            <ArrowUp className="h-3.5 w-3.5" />
          </Button>
          <Button type="button" variant="ghost" size="icon-sm" className="rounded-sm h-7 w-7 hover:bg-[var(--bg-elevated)]"
            disabled={idx === total - 1} onClick={() => onMove("down")} title="Xuống">
            <ArrowDown className="h-3.5 w-3.5" />
          </Button>
        </div>
        <div className="w-px h-4 bg-[var(--border-default)] mx-1" />
        <Button type="button" variant="ghost" size="icon-sm" className="rounded-sm h-8 w-8 text-accent-blue hover:bg-accent-blue/10"
          onClick={onEdit} title="Sửa">
          <Pencil className="h-4 w-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" className="rounded-sm h-8 w-8 text-accent-danger hover:bg-accent-danger/10"
          onClick={onDelete} title="Xóa">
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

// ─── Main Editor ──────────────────────────────────────────────────────────────

export function QuizQuestionEditor({ questions, onChange, onEditingChange }: QuizQuestionEditorProps) {
  const [addingNew, setAddingNew] = React.useState<QuestionType | null>(null);
  const [editingId, setEditingId] = React.useState<string | null>(null);

  const editing = addingNew !== null || editingId !== null;
  React.useEffect(() => { onEditingChange?.(editing); }, [editing, onEditingChange]);

  const handleSaveNew = (q: QuizQuestion) => { onChange(reindex([...questions, q])); setAddingNew(null); };
  const handleSaveEdit = (u: QuizQuestion) => { onChange(reindex(questions.map((q) => q.questionId === u.questionId ? u : q))); setEditingId(null); };
  // Xoa ngay, cho hoan tac trong toast thay vi hop xac nhan.
  const handleDelete = (id: string) => {
    const index = questions.findIndex((q) => q.questionId === id);
    if (index < 0) return;
    const before = questions;
    onChange(reindex(questions.filter((q) => q.questionId !== id)));
    toast(`Đã xóa câu ${index + 1}`, { action: { label: "Hoàn tác", onClick: () => onChange(before) } });
  };
  const typeCounts = QUESTION_TYPES
    .map((type) => ({ type, n: questions.filter((q) => q.questionType === type).length }))
    .filter((c) => c.n > 0);
  const handleMove = (id: string, dir: "up" | "down") => {
    const i = questions.findIndex((q) => q.questionId === id); if (i < 0) return;
    const next = [...questions]; const j = dir === "up" ? i - 1 : i + 1;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]]; onChange(reindex(next));
  };

  return (
    <div className="space-y-3">
      {/* Header: count by type. Questions are added one by one with the "Thêm câu" bar below. */}
      <div className="min-w-0">
        <span className="text-sm font-semibold text-content-heading">Câu hỏi ({questions.length})</span>
        {typeCounts.length > 0 && (
          <p className="text-xs text-content-muted">
            {typeCounts.map((c) => `${c.n} ${QUESTION_TYPE_LABELS[c.type].toLowerCase()}`).join(" · ")}
          </p>
        )}
      </div>

      {/* Question list */}
      <div className="space-y-2">
        {questions.map((q, idx) => (
          <div key={q.questionId}>
            {editingId === q.questionId
              ? <QuestionForm initial={q} orderIndex={idx + 1}
                onSave={handleSaveEdit} onCancel={() => setEditingId(null)} />
              : <QuestionRow q={q} idx={idx} total={questions.length}
                onEdit={() => { setAddingNew(null); setEditingId(q.questionId); }}
                onDelete={() => handleDelete(q.questionId)}
                onMove={(d) => handleMove(q.questionId, d)} />
            }
          </div>
        ))}
        {addingNew && (
          <QuestionForm key={addingNew} initialType={addingNew} orderIndex={questions.length + 1}
            onSave={handleSaveNew} onCancel={() => setAddingNew(null)} />
        )}
        {/* Luon co thanh them cau o cuoi danh sach (truoc day chi hien khi bo de rong). */}
        {!addingNew && (
          <div className={cn(
            "rounded-sm border-2 border-dashed border-card-light-border px-4",
            questions.length ? "py-4" : "py-10",
          )}>
            {!questions.length && (
              <p className="mb-3 text-center text-sm text-content-muted">Chưa có câu hỏi nào. Chọn loại câu để bắt đầu soạn.</p>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span className="flex items-center gap-1 text-xs font-semibold text-content-subtle">
                <Plus className="h-3.5 w-3.5" /> Thêm câu:
              </span>
              {QUESTION_TYPES.map((type) => (
                <Button key={type} type="button" size="sm" variant="outline"
                  disabled={editingId !== null}
                  title={QUESTION_TYPE_HINTS[type]}
                  className="rounded-sm border-card-light-border bg-transparent text-content-text"
                  onClick={() => setAddingNew(type)}>
                  {QUESTION_TYPE_LABELS[type]}
                </Button>
              ))}
            </div>
            {editingId !== null && (
              <p className="mt-2 text-center text-xs text-content-muted">Lưu hoặc hủy câu đang sửa trước khi thêm câu mới.</p>
            )}
          </div>
        )}
      </div>

    </div>
  );
}
