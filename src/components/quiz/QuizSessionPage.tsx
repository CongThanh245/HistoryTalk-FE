"use client";

import React, {
  useState,
  useCallback,
  useRef,
  useEffect,
  useMemo,
} from "react";
import { EmptyState } from "@/components/ui/empty-state";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Link2,
  ListChecks,
  PenLine,
} from "lucide-react";
import type { QuizSet, QuizQuestion } from "@/services/quiz.service";
import {
  saveAssignmentQuizDraft,
  saveQuizProgress,
} from "@/features/quiz/progress-storage";
import {
  isAnswerComplete,
  type AnswerData,
} from "@/features/quiz/question-data";
import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { QuizCheer, type Cheer, type CheerTone } from "./QuizFx";
import { QuizNavPanel } from "./QuizNavPanel";
import { QuizProgressBar } from "./QuizProgressBar";
import { QuizQuestionCard } from "./QuizQuestionCard";

const AUTO_SUBMIT_BUFFER_SECONDS = 2;
// Tra loi lien tiep trong khoang nay (che do thi) thi tinh la "combo".

interface QuizSessionPageProps {
  quiz: QuizSet;
  questions: QuizQuestion[];
  sessionId: string;
  onSubmit: (
    answers: Record<string, AnswerData>,
    elapsedSeconds: number,
  ) => Promise<boolean>;
  onBack: () => void;
  onGoHome?: () => void;
  /** Khong co (bai tap duoc giao): an nut "Làm lại", de thoi gian lam bai khong bi tinh lai. */
  onRetry?: () => void;
  startTime: number;
  /** Bù lệch đồng hồ client so với server (serverTimeMs - Date.now()). */
  clockOffsetMs?: number;
  limitedTime?: number;
  initialAnswers?: Record<string, AnswerData>;
  initialFlagged?: string[];
  /**
   * Nhung trong trang khac (bai tap duoc giao): cau hoi chay theo chieu dai trang thay vi
   * cuon trong khung cao co dinh, thanh tien do dinh o dau khi cuon.
   */
  embedded?: boolean;
  /** Chế độ bài kiểm tra Assignment: ẩn nút làm lại, chặn thoát tự do (thoát = xác nhận & tự nộp bài). */
  assignmentMode?: boolean;
}

export function QuizSessionPage({
  quiz,
  questions,
  sessionId,
  onSubmit,
  onBack,
  onGoHome,
  onRetry,
  startTime,
  clockOffsetMs = 0,
  limitedTime,
  initialAnswers,
  initialFlagged,
  embedded = false,
  assignmentMode = false,
}: QuizSessionPageProps) {
  const computeElapsed = useCallback(
    () => Math.max(0, Math.floor((Date.now() + clockOffsetMs - startTime) / 1000)),
    [clockOffsetMs, startTime],
  );
  const [answers, setAnswers] = useState<Record<string, AnswerData>>(
    initialAnswers ?? {},
  );
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(() =>
    Math.max(0, Math.floor((Date.now() + clockOffsetMs - startTime) / 1000)),
  );
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [exitConfirmOpen, setExitConfirmOpen] = useState(false);
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  // Cau nguoi dung tu danh dau de quay lai xem truoc khi nop bai (khong gui len server).
  const [flagged, setFlagged] = useState<Set<string>>(
    () => new Set(initialFlagged ?? []),
  );
  const answersRef = useRef<Record<string, AnswerData>>({});
  const submittedRef = useRef(false);
  const questionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const hasTimeLimit = typeof limitedTime === "number" && limitedTime > 0;

  // Cau dien chu / noi cap chi tinh la "da tra loi" khi nhap du.
  const completedAnswers = useMemo(() => {
    const result: Record<string, AnswerData> = {};
    for (const q of questions) {
      const answer = answers[q.questionId];
      if (answer && isAnswerComplete(q, answer)) result[q.questionId] = answer;
    }
    return result;
  }, [answers, questions]);
  const answeredCount = Object.keys(completedAnswers).length;
  const allAnswered = answeredCount === questions.length;
  const questionIds = questions.map((q) => q.questionId);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const submitOnce = useCallback(
    async (finalAnswers: Record<string, AnswerData>, elapsed: number) => {
      if (submittedRef.current) return false;
      submittedRef.current = true;
      setIsSubmitted(true);
      const ok = await onSubmit(finalAnswers, elapsed);
      if (!ok) {
        submittedRef.current = false;
        setIsSubmitted(false);
      }
      return ok;
    },
    [onSubmit],
  );

  useEffect(() => {
    const tick = () => {
      const nextElapsed = computeElapsed();
      setElapsedSeconds(nextElapsed);

      const submitAt = Math.max(
        (limitedTime ?? 0) - AUTO_SUBMIT_BUFFER_SECONDS,
        0,
      );
      if (hasTimeLimit && nextElapsed >= submitAt) {
        return true;
      }
      return false;
    };

    if (tick()) {
      void submitOnce(answersRef.current, computeElapsed());
      return;
    }

    const timer = window.setInterval(() => {
      if (tick()) {
        window.clearInterval(timer);
        void submitOnce(answersRef.current, computeElapsed());
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [hasTimeLimit, limitedTime, computeElapsed, submitOnce]);

  // Chế độ bài kiểm tra Assignment: cảnh báo beforeunload & chặn nút Back trình duyệt (popstate).
  useEffect(() => {
    if (!assignmentMode) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (submittedRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };

    window.history.pushState({ assignmentQuizGuard: true }, "", window.location.href);
    const handlePopState = () => {
      if (submittedRef.current) return;
      window.history.pushState({ assignmentQuizGuard: true }, "", window.location.href);
      setExitConfirmOpen(true);
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("popstate", handlePopState);
    };
  }, [assignmentMode]);

  // ── Hieu ung vui: loi co vu, chuoi lien tiep, phao giay khi tra loi het ──
  const [cheer, setCheer] = useState<Cheer | null>(null);
  const cheerIdRef = useRef(0);

  useEffect(() => {
    if (!cheer) return;
    const t = window.setTimeout(() => setCheer(null), 1700);
    return () => window.clearTimeout(t);
  }, [cheer]);

  const celebrate = useCallback(
    (questionId: string, answer: AnswerData) => {
      const q = questions.find((x) => x.questionId === questionId);
      if (!q) return;
      const prevAnswers = answersRef.current;
      const prev = prevAnswers[questionId];
      if ((prev && isAnswerComplete(q, prev)) || !isAnswerComplete(q, answer))
        return;

      const show = (text: string, tone: CheerTone) =>
        setCheer({ id: ++cheerIdRef.current, text, tone });
      const done = questions.filter((x) => {
        if (x.questionId === questionId) return true;
        const a = prevAnswers[x.questionId];
        return !!a && isAnswerComplete(x, a);
      }).length;

      // No "Chuỗi xN" badge: in a test nobody knows yet which answers are right, and a flame with "Chuỗi" read
      // as a run of correct answers.

      // Che do thi chua biet dung sai, nen chi bao trang thai, khong ban phao giay.
      if (done === questions.length) {
        show("Đã trả lời hết, có thể nộp bài", "info");
      }
      // Che do thi khong bao gi ve dung/sai, nen khong reo khen moi lan chon de tranh nguoi dung tuong chon dung.
    },
    [questions],
  );

  const handleAnswer = useCallback(
    (questionId: string, answer: AnswerData) => {
      celebrate(questionId, answer);
      setAnswers((prev) => {
        const alreadyAnswered = prev[questionId] !== undefined;
        const next = { ...prev, [questionId]: answer };
        const currentIdx = questions.findIndex(
          (q) => q.questionId === questionId,
        );

        // Chi tu cuon voi cau trac nghiem — cau dien chu / noi cap con dang nhap tiep.
        if (
          !alreadyAnswered &&
          questions[currentIdx]?.questionType === "MULTIPLE_CHOICE"
        ) {
          const nextQ = questions[currentIdx + 1];
          if (nextQ) {
            setTimeout(() => {
              questionRefs.current[nextQ.questionId]?.scrollIntoView({
                behavior: "smooth",
                block: "center",
              });
            }, 450);
          }
        }

        return next;
      });
    },
    [questions, celebrate],
  );

  // Tu dong luu tam tien trinh moi khi tra loi / danh dau.
  // Assignment luu rieng theo sessionId de khong lan voi luyen tap tu do.
  useEffect(() => {
    if (assignmentMode) {
      saveAssignmentQuizDraft(sessionId, answers, Array.from(flagged));
      return;
    }
    saveQuizProgress({
      quizId: quiz.quizId,
      sessionId,
      quizTitle: quiz.title,
      questions,
      answers,
      limitedTime,
      elapsedSeconds,
      flagged: Array.from(flagged),
      savedAt: Date.now(),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, flagged, assignmentMode, sessionId]);

  const toggleFlag = useCallback((questionId: string) => {
    setFlagged((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  }, []);

  const scrollToQuestion = useCallback(
    (index: number) => {
      const qId = questions[index]?.questionId;
      if (!qId) return;
      questionRefs.current[qId]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    },
    [questions],
  );

  const handleSubmit = () => {
    // The official test has one attempt: a stray click with questions left must not turn in a 0 for good.
    if (assignmentMode && !allAnswered && !submittedRef.current) {
      setSubmitConfirmOpen(true);
      return;
    }
    void submitOnce(answersRef.current, computeElapsed());
  };

  const handleRequestBack = () => {
    if (assignmentMode && !submittedRef.current) {
      setExitConfirmOpen(true);
      return;
    }
    onBack();
  };

  const handleConfirmExitAndSubmit = () => {
    setExitConfirmOpen(false);
    void submitOnce(answersRef.current, computeElapsed());
  };

  // A quiz whose questions were all removed still starts a session with none: say so instead of cheering
  // "bạn đã trả lời cả 0 câu" and letting a submit the API rejects ("answers không được để trống").
  if (questions.length === 0) {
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

  const progressBar = (
    <QuizProgressBar
      quizTitle={quiz.title}
      totalQuestions={questions.length}
      answeredCount={answeredCount}
      answers={completedAnswers}
      questionIds={questionIds}
      elapsedSeconds={elapsedSeconds}
      limitedTime={limitedTime}
      flagged={flagged}
      onBack={handleRequestBack}
      onGoHome={onGoHome}
      onRetry={assignmentMode ? undefined : onRetry}
      scrollToQuestion={scrollToQuestion}
      inset={!embedded}
    />
  );

  const exitConfirmDialog = assignmentMode ? (
    <>
    <ConfirmDialog
      open={submitConfirmOpen}
      onOpenChange={setSubmitConfirmOpen}
      variant="warning"
      title={`Còn ${questions.length - answeredCount} câu chưa trả lời`}
      description="Câu chưa trả lời tính 0 điểm. Bài kiểm tra chỉ có 1 lượt, nộp rồi không làm lại được."
      cancelLabel="Làm tiếp"
      confirmLabel="Vẫn nộp bài"
      onConfirm={() => {
        setSubmitConfirmOpen(false);
        void submitOnce(answersRef.current, computeElapsed());
      }}
    />
    <ConfirmDialog
      open={exitConfirmOpen}
      onOpenChange={setExitConfirmOpen}
      variant="danger"
      title="Thoát và nộp bài kiểm tra?"
      description={`Bạn đang làm bài kiểm tra (đã trả lời ${answeredCount}/${questions.length} câu). Nếu thoát ngay lúc này, hệ thống sẽ tự động nộp bài với các đáp án hiện tại và bạn không thể làm lại.`}
      cancelLabel="Tiếp tục làm bài"
      confirmLabel="Thoát & Nộp bài ngay"
      onConfirm={handleConfirmExitAndSubmit}
    />
    </>
  ) : null;

  const questionList = (
    <>
      {hasTimeLimit && (
        <div className="flex items-center gap-2 rounded-[4px] border-2 border-[var(--gold-leaf)] bg-[var(--gold-leaf-bg)] px-4 py-3 text-sm font-medium text-content-text">
          <Clock
            size={16}
            className="flex-shrink-0 text-[var(--gold-leaf)]"
            aria-hidden="true"
          />
          Hết thời gian hệ thống sẽ tự động nộp bài với các câu đã chọn.
        </div>
      )}

      {questions.map((q, idx) => (
        <div
          key={q.questionId}
          ref={(el) => {
            questionRefs.current[q.questionId] = el;
          }}
          className="scroll-mt-6"
        >
          <QuizQuestionCard
            question={q}
            index={idx}
            answer={answers[q.questionId]}
            onAnswer={handleAnswer}
            flagged={flagged.has(q.questionId)}
            onToggleFlag={toggleFlag}
          />
        </div>
      ))}

      <div className="flex flex-col gap-4 rounded-xl border border-border-card bg-[var(--bg-surface)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[15px] font-semibold text-content-heading">
            {allAnswered && (
              <CheckCircle2
                size={18}
                className="flex-shrink-0 text-[var(--jade)]"
                aria-hidden="true"
              />
            )}
            Đã trả lời {answeredCount}/{questions.length} câu
          </p>
          {allAnswered ? (
            <p className="mt-0.5 text-xs text-content-muted">
              Kiểm tra lại nếu cần, sau khi nộp sẽ không sửa được đáp án.
            </p>
          ) : (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-content-muted">
              <span>Chưa làm:</span>
              {questions.map((q, idx) =>
                completedAnswers[q.questionId] ? null : (
                  <button
                    key={q.questionId}
                    type="button"
                    onClick={() => scrollToQuestion(idx)}
                    className="h-6 min-w-6 rounded-md border border-[var(--border-strong)] px-1.5 font-semibold tabular-nums text-content-heading transition-colors hover:bg-[var(--bg-elevated)]"
                  >
                    {idx + 1}
                  </button>
                ),
              )}
            </div>
          )}
        </div>

        <button
          onClick={handleSubmit}
          disabled={isSubmitted}
          className="h-11 flex-shrink-0 rounded-lg bg-[var(--text-primary)] px-8 text-[15px] font-semibold text-[var(--text-inverse)] transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {isSubmitted ? "Đang nộp..." : "Nộp bài"}
        </button>
      </div>
    </>
  );

  const fx = cheer && <QuizCheer key={cheer.id} cheer={cheer} />;

  const typeCounts = questions.reduce<
    Record<QuizQuestion["questionType"], number>
  >((acc, q) => ({ ...acc, [q.questionType]: acc[q.questionType] + 1 }), {
    MULTIPLE_CHOICE: 0,
    FILL_IN_BLANK: 0,
    MATCHING: 0,
  });
  const heroChips = [
    {
      icon: ListChecks,
      text: `${typeCounts.MULTIPLE_CHOICE} trắc nghiệm`,
      show: typeCounts.MULTIPLE_CHOICE > 0,
    },
    {
      icon: PenLine,
      text: `${typeCounts.FILL_IN_BLANK} điền chỗ trống`,
      show: typeCounts.FILL_IN_BLANK > 0,
    },
    {
      icon: Link2,
      text: `${typeCounts.MATCHING} nối cặp`,
      show: typeCounts.MATCHING > 0,
    },
    {
      icon: Clock,
      text: hasTimeLimit
        ? `Giới hạn ${Math.round((limitedTime ?? 0) / 60)} phút`
        : "Không giới hạn thời gian",
      show: true,
    },
  ].filter((c) => c.show);

  if (embedded) {
    // Trong trang bai tap: cau hoi ben trai theo chieu dai trang, cot dieu huong
    // (dong ho / luoi cau / nop bai) dinh ben phai. Man hep dung thanh tien do dinh tren.
    return (
      <div className="space-y-4">
        <div className="sticky top-0 z-20 -mx-4 sm:-mx-6 lg:hidden">
          {progressBar}
        </div>

        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start lg:gap-8">
          <div className="min-w-0 space-y-5">
            {/* Plain header: what the test is and its make-up in one line (no dark block, offset shadow or watermark). */}
            <div className="rounded-lg border border-border-card bg-[var(--bg-surface)] px-6 py-5">
              <button
                type="button"
                onClick={handleRequestBack}
                className="hidden items-center gap-1.5 text-[13px] font-medium text-content-muted transition-colors hover:text-content-heading lg:inline-flex"
              >
                <ArrowLeft size={14} aria-hidden="true" />
                Quay lại bài tập
              </button>
              <p className="mt-3 text-xs font-semibold uppercase tracking-[0.08em] text-[var(--accent-gold)]">
                Bài kiểm tra · {questions.length} câu hỏi
              </p>
              <h2 className="mt-1 text-2xl font-bold leading-tight text-content-heading">{quiz.title}</h2>
              <p className="mt-2 text-sm text-content-muted">{heroChips.map(({ text }) => text).join(" · ")}</p>
            </div>

            {questionList}
          </div>

          <aside className="hidden lg:sticky lg:top-6 lg:block">
            <QuizNavPanel
              totalQuestions={questions.length}
              answeredCount={answeredCount}
              answers={completedAnswers}
              questionIds={questionIds}
              elapsedSeconds={elapsedSeconds}
              limitedTime={limitedTime}
              flagged={flagged}
              submitting={isSubmitted}
              onSubmit={handleSubmit}
              onRetry={assignmentMode ? undefined : onRetry}
              scrollToQuestion={scrollToQuestion}
            />
          </aside>
        </div>
        {exitConfirmDialog}
        {fx}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[var(--bg-content)]">
      {exitConfirmDialog}
      {fx}
      {progressBar}

      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto">
        {/* Wider column: at max-w-2xl the questions sat in a narrow strip with large empty margins either side. */}
        <div className="max-w-4xl mx-auto px-4 py-6 space-y-5">
          {questionList}
          <div className="h-8" />
        </div>
      </div>
    </div>
  );
}
