"use client";

import React, { useState, useCallback, useRef, useEffect } from "react";
import { EmptyState } from "@/components/ui/empty-state";
import { ArrowLeft, ArrowRight, CircleHelp, ClipboardCheck, Clock, Keyboard, X } from "lucide-react";
import type { QuizSet, QuizQuestion } from "@/services/quiz.service";
import { saveQuizProgress } from "@/features/quiz/progress-storage";
import { isAnswerComplete, type AnswerData } from "@/features/quiz/question-data";
import { cn } from "@/lib/utils/cn";
import { QuizCheer, QuizConfetti, type Cheer, type CheerTone } from "./QuizFx";
import { QuizProgressBar, type SegmentState } from "./QuizProgressBar";
import { QuizQuestionCard } from "./QuizQuestionCard";

const AUTO_SUBMIT_BUFFER_SECONDS = 2;
/** Cho mot nhip de nguoi hoc thay o vua chon roi moi sang cau sau. */
const AUTO_ADVANCE_MS = 420;

interface QuizSessionPageProps {
  quiz: QuizSet;
  questions: QuizQuestion[];
  sessionId: string;
  /** `unsure`: id cac cau nguoi hoc danh dau "Phan van" — man ket qua dung de phan tich muc do hieu bai. */
  onSubmit: (answers: Record<string, AnswerData>, elapsedSeconds: number, unsure: string[]) => Promise<boolean>;
  onBack: () => void;
  onGoHome?: () => void;
  onRetry: () => void;
  startTime: number;
  limitedTime?: number;
  initialAnswers?: Record<string, AnswerData>;
  initialFlagged?: string[];
  /** Nhung trong trang bai tap: khong chiem ca man hinh, thanh tien do dinh o dau khi cuon. */
  embedded?: boolean;
}

/**
 * Lam bai tung cau mot (che do tap trung): thanh tien do chia doan, phim tat, tu sang cau khi chon trac nghiem,
 * man xem lai truoc khi nop. Dap an chi hien sau khi nop.
 */
export function QuizSessionPage({
  quiz,
  questions,
  sessionId,
  onSubmit,
  onBack,
  onGoHome,
  onRetry,
  startTime,
  limitedTime,
  initialAnswers,
  initialFlagged,
  embedded = false,
}: QuizSessionPageProps) {
  const [answers, setAnswers] = useState<Record<string, AnswerData>>(initialAnswers ?? {});
  const [unsure, setUnsure] = useState<Set<string>>(() => new Set(initialFlagged ?? []));
  const [current, setCurrent] = useState(() => {
    // Tiep tuc bai lam do: mo o cau dau tien chua tra loi.
    const first = questions.findIndex((q) => !isAnswerComplete(q, initialAnswers?.[q.questionId]));
    return first < 0 ? 0 : first;
  });
  const [reviewOpen, setReviewOpen] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const answersRef = useRef<Record<string, AnswerData>>(answers);
  const unsureRef = useRef(unsure);
  const submittedRef = useRef(false);
  const advanceTimer = useRef<number | undefined>(undefined);
  const topRef = useRef<HTMLDivElement>(null);
  const hasTimeLimit = typeof limitedTime === "number" && limitedTime > 0;
  const total = questions.length;
  const question = questions[current];

  const isDone = useCallback(
    (q: QuizQuestion) => isAnswerComplete(q, answers[q.questionId]),
    [answers],
  );
  const answeredCount = questions.filter(isDone).length;
  const blankCount = total - answeredCount;
  const segments: SegmentState[] = questions.map((q) =>
    unsure.has(q.questionId) ? "unsure" : isDone(q) ? "done" : "empty",
  );

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);
  useEffect(() => {
    unsureRef.current = unsure;
  }, [unsure]);

  const submitOnce = useCallback(
    async (finalAnswers: Record<string, AnswerData>, elapsed: number) => {
      if (submittedRef.current) return false;
      submittedRef.current = true;
      setIsSubmitted(true);
      const ok = await onSubmit(finalAnswers, elapsed, Array.from(unsureRef.current));
      if (!ok) {
        submittedRef.current = false;
        setIsSubmitted(false);
      }
      return ok;
    },
    [onSubmit],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextElapsed = Math.floor((Date.now() - startTime) / 1000);
      setElapsedSeconds(nextElapsed);
      const submitAt = Math.max((limitedTime ?? 0) - AUTO_SUBMIT_BUFFER_SECONDS, 0);
      if (hasTimeLimit && nextElapsed >= submitAt) {
        window.clearInterval(timer);
        void submitOnce(answersRef.current, nextElapsed);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasTimeLimit, limitedTime, startTime, submitOnce]);

  // ── Loi co vu: chi o moc nua chang va khi xong het (chua biet dung sai nen khong khen tung cau) ──
  const [cheer, setCheer] = useState<Cheer | null>(null);
  const [confettiKey, setConfettiKey] = useState(0);
  const cheerId = useRef(0);
  useEffect(() => {
    if (!cheer) return;
    const t = window.setTimeout(() => setCheer(null), 1700);
    return () => window.clearTimeout(t);
  }, [cheer]);
  useEffect(() => {
    if (!confettiKey) return;
    const t = window.setTimeout(() => setConfettiKey(0), 4500);
    return () => window.clearTimeout(t);
  }, [confettiKey]);
  const show = (text: string, tone: CheerTone) => setCheer({ id: ++cheerId.current, text, tone });

  const goTo = useCallback(
    (index: number) => {
      window.clearTimeout(advanceTimer.current);
      setReviewOpen(false);
      setCurrent(Math.max(0, Math.min(total - 1, index)));
      if (embedded) topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    },
    [total, embedded],
  );
  const next = useCallback(() => {
    if (current >= total - 1) setReviewOpen(true);
    else goTo(current + 1);
  }, [current, total, goTo]);
  const prev = useCallback(() => goTo(current - 1), [current, goTo]);

  const handleAnswer = useCallback(
    (questionId: string, answer: AnswerData) => {
      const q = questions.find((x) => x.questionId === questionId);
      if (!q) return;
      const wasDone = isAnswerComplete(q, answersRef.current[questionId]);
      const nowDone = isAnswerComplete(q, answer);
      setAnswers((p) => ({ ...p, [questionId]: answer }));

      if (!wasDone && nowDone) {
        const done = questions.filter((x) => x.questionId === questionId || isAnswerComplete(x, answersRef.current[x.questionId])).length;
        if (done === total) {
          setConfettiKey((k) => k + 1);
          show("Xong hết rồi! Xem lại rồi nộp nhé 🎉", "good");
        } else if (total >= 4 && done === Math.ceil(total / 2)) {
          show("Đã đi được nửa chặng! 💪", "info");
        }
      }
      // Trac nghiem: chon xong tu sang cau sau (cau cuoi thi mo man xem lai).
      if (q.questionType === "MULTIPLE_CHOICE" && nowDone) {
        window.clearTimeout(advanceTimer.current);
        advanceTimer.current = window.setTimeout(() => {
          if (questions[current]?.questionId !== questionId) return;
          if (current >= total - 1) setReviewOpen(true);
          else setCurrent(current + 1);
        }, AUTO_ADVANCE_MS);
      }
    },
    [questions, total, current],
  );

  const toggleUnsure = useCallback((questionId: string) => {
    setUnsure((p) => {
      const n = new Set(p);
      if (n.has(questionId)) n.delete(questionId);
      else n.add(questionId);
      return n;
    });
  }, []);

  // Luu tam tien trinh de tiep tuc neu thoat giua chung (xem QuizFlow.handleStart).
  useEffect(() => {
    saveQuizProgress({
      quizId: quiz.quizId,
      sessionId,
      quizTitle: quiz.title,
      questions,
      answers,
      limitedTime,
      elapsedSeconds,
      flagged: Array.from(unsure),
      savedAt: Date.now(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, unsure]);

  useEffect(() => () => window.clearTimeout(advanceTimer.current), []);

  const handleSubmit = () => {
    const elapsed = Math.floor((Date.now() - startTime) / 1000);
    void submitOnce(answers, elapsed);
  };

  // ── Phim tat: A-D / 1-4 chon, ←/→ chuyen cau, F phan van, Enter cau tiep ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isSubmitted) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (reviewOpen) {
        if (e.key === "Escape") setReviewOpen(false);
        return;
      }
      if (!question) return;
      const key = e.key.toLowerCase();
      if (e.key === "ArrowRight" || e.key === "Enter") {
        if (e.key === "Enter" && target?.closest("button")) return;
        e.preventDefault();
        next();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        prev();
      } else if (key === "f") {
        toggleUnsure(question.questionId);
      } else if (question.questionType === "MULTIPLE_CHOICE") {
        const idx = "abcdefgh".indexOf(key) >= 0 ? "abcdefgh".indexOf(key) : "12345678".indexOf(key);
        const option = idx >= 0 ? question.questionData.options?.[idx] : undefined;
        if (option) handleAnswer(question.questionId, { selectedOptionIds: [option.id] });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [question, reviewOpen, isSubmitted, next, prev, toggleUnsure, handleAnswer]);

  // A quiz whose questions were all removed still starts a session with none: say so instead of letting a submit
  // the API rejects ("answers không được để trống").
  if (total === 0 || !question) {
    return (
      <div className="flex min-h-full items-center justify-center px-4 py-12">
        <EmptyState
          mascot="sad"
          title="Bộ đề này chưa có câu hỏi"
          description="Có thể câu hỏi đang được cập nhật. Bạn thử bộ đề khác nhé."
          action={
            <button type="button" className="btn-line" onClick={onBack}>
              Quay lại danh sách
            </button>
          }
        />
      </div>
    );
  }

  const isLast = current === total - 1;
  const remaining = hasTimeLimit ? Math.max((limitedTime ?? 0) - elapsedSeconds, 0) : 0;

  const stage = reviewOpen ? (
    <ReviewPanel
      questions={questions}
      segments={segments}
      answeredCount={answeredCount}
      blankCount={blankCount}
      unsureCount={unsure.size}
      submitting={isSubmitted}
      onJump={goTo}
      onClose={() => setReviewOpen(false)}
      onSubmit={handleSubmit}
    />
  ) : (
    <>
      <QuizQuestionCard
        key={question.questionId}
        question={question}
        index={current}
        total={total}
        answer={answers[question.questionId]}
        onAnswer={handleAnswer}
        unsure={unsure.has(question.questionId)}
        onToggleUnsure={toggleUnsure}
      />

      <nav className="flex items-center gap-3" aria-label="Chuyển câu">
        <button type="button" onClick={prev} disabled={current === 0} className="btn-line h-11 px-4 disabled:opacity-40">
          <ArrowLeft size={16} aria-hidden="true" /> Câu trước
        </button>
        <p className="hidden flex-1 items-center justify-center gap-1.5 text-xs text-content-subtle md:flex">
          <Keyboard size={14} aria-hidden="true" />
          <kbd className="quiz-kbd">A</kbd>–<kbd className="quiz-kbd">D</kbd> chọn ·
          <kbd className="quiz-kbd">←</kbd><kbd className="quiz-kbd">→</kbd> chuyển câu ·
          <kbd className="quiz-kbd">F</kbd> phân vân
        </p>
        <button
          type="button"
          onClick={next}
          className={cn("ml-auto h-11 px-5 md:ml-0", isLast ? "btn-crimson" : "btn-ink")}
        >
          {isLast ? (
            <>
              <ClipboardCheck size={16} aria-hidden="true" /> Xem lại &amp; nộp
            </>
          ) : (
            <>
              Câu tiếp <ArrowRight size={16} aria-hidden="true" />
            </>
          )}
        </button>
      </nav>
    </>
  );

  const progressBar = (
    <QuizProgressBar
      quizTitle={quiz.title}
      segments={segments}
      current={reviewOpen ? -1 : current}
      answeredCount={answeredCount}
      elapsedSeconds={elapsedSeconds}
      limitedTime={limitedTime}
      onBack={onBack}
      onGoHome={onGoHome}
      onRetry={onRetry}
      onJump={goTo}
      onReview={() => setReviewOpen(true)}
      inset={!embedded}
    />
  );

  const fx = (
    <>
      {confettiKey > 0 && <QuizConfetti key={confettiKey} />}
      {cheer && <QuizCheer key={cheer.id} cheer={cheer} />}
    </>
  );

  const body = (
    <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6 md:py-10">
      {hasTimeLimit && remaining <= 60 && (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-[var(--accent-danger)] bg-[var(--status-danger-bg)] px-4 py-2.5 text-sm font-semibold text-accent-danger">
          <Clock size={16} aria-hidden="true" /> Còn dưới 1 phút — hết giờ hệ thống tự nộp các câu đã chọn.
        </p>
      )}
      {stage}
    </div>
  );

  if (embedded) {
    return (
      <div ref={topRef} className="scroll-mt-4">
        <div className="sticky top-0 z-20 -mx-4 sm:-mx-6">{progressBar}</div>
        {body}
        {fx}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[var(--bg-content)]">
      {fx}
      {progressBar}
      <div className="quiz-stage flex-1 overflow-y-auto">{body}</div>
    </div>
  );
}

function ReviewPanel({
  questions,
  segments,
  answeredCount,
  blankCount,
  unsureCount,
  submitting,
  onJump,
  onClose,
  onSubmit,
}: {
  questions: QuizQuestion[];
  segments: SegmentState[];
  answeredCount: number;
  blankCount: number;
  unsureCount: number;
  submitting: boolean;
  onJump: (index: number) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const firstBlank = segments.findIndex((s) => s === "empty");
  const firstUnsure = segments.findIndex((s) => s === "unsure");
  const ready = blankCount === 0 && unsureCount === 0;

  return (
    <section aria-labelledby="quiz-review-title" className="quiz-enter overflow-hidden rounded-2xl border border-border-card bg-[var(--bg-surface)] shadow-[var(--shadow-soft)]">
      <header className="flex items-start gap-3 border-b border-[var(--border-default)] px-5 py-4 md:px-7">
        <div className="flex-1">
          <h2 id="quiz-review-title" className="archive-title is-plain text-[24px]">Xem lại trước khi nộp</h2>
          <p className="mt-1 text-sm text-content-muted">
            {ready
              ? "Bạn đã trả lời đủ và không còn câu phân vân. Sẵn sàng nộp!"
              : [
                  blankCount > 0 && `${blankCount} câu chưa trả lời`,
                  unsureCount > 0 && `${unsureCount} câu còn phân vân`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Quay lại làm bài" className="grid h-9 w-9 place-items-center rounded-lg border border-[var(--border-default)] text-content-muted hover:text-content-heading">
          <X size={16} />
        </button>
      </header>

      <div className="grid grid-cols-3 border-b border-[var(--border-default)] text-center">
        {[
          { label: "Đã trả lời", value: answeredCount, cls: "text-[var(--jade)]" },
          { label: "Phân vân", value: unsureCount, cls: "text-[var(--gold-on-light)]" },
          { label: "Bỏ trống", value: blankCount, cls: blankCount ? "text-accent-danger" : "text-content-muted" },
        ].map((x) => (
          <div key={x.label} className="border-r border-[var(--border-default)] px-3 py-3 last:border-r-0">
            <p className={cn("font-display text-[28px] font-extrabold leading-none tabular-nums", x.cls)}>{x.value}</p>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.1em] text-content-muted">{x.label}</p>
          </div>
        ))}
      </div>

      <div className="px-5 py-5 md:px-7">
        <p className="mb-2 text-xs text-content-muted">Bấm vào một câu để quay lại sửa.</p>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-2">
          {questions.map((q, i) => (
            <button
              key={q.questionId}
              type="button"
              onClick={() => onJump(i)}
              title={`Câu ${i + 1}`}
              className={cn(
                "relative h-11 rounded-lg border-2 font-display text-sm font-extrabold tabular-nums transition-transform hover:-translate-y-0.5",
                segments[i] === "done" && "border-[var(--jade)] bg-[color-mix(in_srgb,var(--jade)_12%,var(--bg-surface))] text-[var(--jade)]",
                segments[i] === "unsure" && "border-[var(--accent-gold)] bg-[var(--accent-gold-active-bg)] text-[var(--gold-on-light)]",
                segments[i] === "empty" && "border-dashed border-[var(--border-strong)] text-content-muted",
              )}
            >
              {i + 1}
              {segments[i] === "unsure" && <CircleHelp size={12} className="absolute -right-1.5 -top-1.5 rounded-full bg-[var(--bg-surface)] text-[var(--accent-gold)]" aria-label="phân vân" />}
            </button>
          ))}
        </div>

        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          {firstBlank >= 0 ? (
            <button type="button" onClick={() => onJump(firstBlank)} className="btn-line h-12 flex-1">
              Làm câu bỏ trống ({firstBlank + 1})
            </button>
          ) : firstUnsure >= 0 ? (
            <button type="button" onClick={() => onJump(firstUnsure)} className="btn-line h-12 flex-1">
              Xem câu phân vân ({firstUnsure + 1})
            </button>
          ) : null}
          <button type="button" onClick={onSubmit} disabled={submitting} className="btn-crimson h-12 flex-1 disabled:opacity-60">
            {submitting ? "Đang nộp..." : blankCount > 0 ? `Vẫn nộp (${blankCount} câu trống)` : "Nộp bài"}
          </button>
        </div>
      </div>
    </section>
  );
}
