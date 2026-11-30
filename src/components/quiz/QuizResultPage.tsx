"use client";

import React, { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CircleHelp, Minus, ShieldCheck, Sprout, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import type { QuizSet, QuizQuestion } from "@/services/quiz.service";
import type { AnswerData } from "@/features/quiz/question-data";
import { characterService } from "@/services/character.service";
import { queryKeys } from "@/shared/query-key";
import { isValidUrl } from "@/lib/utils/url";
import { chatModeTargetOf, useChatModePicker } from "@/components/chat/chat-mode-dialog";
import { cn } from "@/lib/utils/cn";
import { useQuizSessionDetail } from "@/features/quiz/hooks";
import { QuestionAnswerReview } from "./QuestionAnswerReview";
import { Mascot, type MascotMood } from "@/components/mascot/Mascot";
import { CountUp } from "@/components/ui/count-up";

interface SubmitResult {
  score: number;
  totalQuestions: number;
  percentage: number;
  durationSeconds?: number;
  correctAnswers: number[];
  wrongAnswers: number[];
}

interface QuizResultPageProps {
  quiz: QuizSet;
  questions: QuizQuestion[];
  answers: Record<string, AnswerData>;
  /** Cau nguoi hoc danh dau "Phan van" luc lam bai. */
  unsure?: string[];
  submitResult: SubmitResult | null;
  onRetry: () => void;
  /** Session vua nop — dung de lay previousAttempt (so voi lan truoc). */
  sessionId?: string | null;
}

function formatDuration(seconds?: number) {
  if (seconds === undefined) return "Không ghi nhận";
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  if (minutes <= 0) return `${remainingSeconds}s`;
  return `${minutes}m ${remainingSeconds}s`;
}

function normalizeQuestionCount(value: number, totalQuestions: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(Math.round(value), 0), totalQuestions);
}

/**
 * Ban do hieu biet: ghep do tu tin (nut "Phan van") voi ket qua dung/sai.
 * "Sai ma tuong dung" la cho hieu nham — can on truoc nhat.
 */
type Bucket = "mastered" | "lucky" | "misconception" | "gap";
const BUCKETS: { key: Bucket; label: string; hint: string; icon: LucideIcon; cls: string }[] = [
  { key: "misconception", label: "Sai mà tưởng đúng", hint: "Hiểu nhầm — ôn trước nhất", icon: AlertTriangle, cls: "border-[var(--accent-danger)] text-accent-danger" },
  { key: "gap", label: "Chưa nắm", hint: "Sai hoặc bỏ trống khi còn phân vân", icon: Sprout, cls: "border-[var(--men-lam)] text-[var(--men-lam)]" },
  { key: "lucky", label: "Đúng nhưng phân vân", hint: "Cần củng cố cho chắc", icon: CircleHelp, cls: "border-[var(--accent-gold)] text-[var(--gold-on-light)]" },
  { key: "mastered", label: "Nắm vững", hint: "Đúng và tự tin", icon: ShieldCheck, cls: "border-[var(--status-success)] text-[var(--status-success)]" },
];

// So sanh % lan nay voi lan gan nhat truoc do cua cung quiz.
function ComparisonBadge({
  percentage,
  previous,
}: {
  percentage: number;
  previous: { percentage: number };
}) {
  const delta = percentage - previous.percentage;
  const Icon = delta > 0 ? TrendingUp : delta < 0 ? TrendingDown : Minus;
  const text =
    delta === 0
      ? `Bằng lần trước (${previous.percentage}%)`
      : `${delta > 0 ? "+" : ""}${delta}% so với lần trước (${previous.percentage}%)`;

  return (
    <div
      className={cn(
        "mt-4 inline-flex items-center gap-1.5 rounded-sm border px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.06em]",
        delta > 0
          ? "border-[var(--status-success)] text-[var(--status-success)]"
          : delta < 0
            ? "border-[var(--accent-danger)] text-accent-danger"
            : "border-[var(--border-strong)] text-content-muted",
      )}
    >
      <Icon size={13} strokeWidth={2.25} />
      {text}
    </div>
  );
}

export function QuizResultPage({
  quiz,
  questions,
  answers,
  unsure = [],
  submitResult,
  onRetry,
  sessionId,
}: QuizResultPageProps) {
  const router = useRouter();
  const { openChatModes, chatModeDialog } = useChatModePicker({
    title: "Bạn cần đăng nhập để chat",
    description: "Đăng nhập để trò chuyện và ôn lại kiến thức với nhân vật lịch sử.",
  });
  const [reviewFilter, setReviewFilter] = useState<"all" | "wrong" | Bucket>("all");
  // previousAttempt + questionData day du (co dap an) de hien phan xem lai.
  const { data: sessionDetail } = useQuizSessionDetail(sessionId ?? null);
  const previousAttempt = sessionDetail?.previousAttempt;

  // Luc lam bai BE luoc dap an; chi tiet phien (sau khi nop) co questionData day du.
  const reviewQuestions = new Map(
    (sessionDetail?.questions ?? []).map((q) => [q.questionId, q]),
  );

  const score =
    submitResult?.score ??
    questions.filter((q, idx) => isCorrect(q, idx)).length;

  const totalQuestions = submitResult?.totalQuestions ?? questions.length;
  const correctCount = normalizeQuestionCount(
    submitResult?.correctAnswers.length ?? score,
    totalQuestions,
  );
  const wrongCount = normalizeQuestionCount(
    submitResult?.wrongAnswers.length ?? totalQuestions - correctCount,
    totalQuestions,
  );
  const durationSeconds = submitResult?.durationSeconds;
  const percentage =
    submitResult?.percentage ?? Math.round((score / Math.max(totalQuestions, 1)) * 100);

  const showReviewSection = wrongCount > 0 && !!quiz.contextId;
  const { data: reviewCharacters = [] } = useQuery({
    queryKey: queryKeys.characters.byContext(quiz.contextId ?? ""),
    queryFn: () => characterService.getByContext(quiz.contextId!),
    enabled: showReviewSection,
    staleTime: 1000 * 60 * 5,
    select: (data) => data.slice(0, 3),
  });

  const tier: { label: string; colorClass: string; bgClass: string; mood: MascotMood; line: string } =
    percentage >= 90
      ? { label: "Xuất sắc", colorClass: "text-accent-gold", bgClass: "border-[var(--accent-gold)]", mood: "happy", line: "Quá đỉnh! Bạn nắm rất chắc giai đoạn này." }
      : percentage >= 70
        ? { label: "Khá tốt", colorClass: "text-[var(--status-success)]", bgClass: "border-[var(--status-success)]", mood: "happy", line: "Làm tốt lắm! Chỉ còn vài chỗ cần xem lại." }
        : percentage >= 50
          ? { label: "Ổn định", colorClass: "text-content-heading", bgClass: "border-[var(--text-primary)]", mood: "idle", line: "Nền tảng ổn rồi, ôn thêm chút là lên hạng." }
          : { label: "Cần ôn lại", colorClass: "text-accent-danger", bgClass: "border-[var(--accent-danger)]", mood: "sad", line: "Không sao, lật đồng hồ và thử lại nhé!" };

  function isCorrect(q: QuizQuestion, idx: number): boolean {
    const detail = reviewQuestions.get(q.questionId);
    if (detail) return detail.correct;
    return submitResult?.correctAnswers.includes(idx) ?? false;
  }

  const unsureSet = new Set(unsure);
  const bucketOf = (q: QuizQuestion, idx: number): Bucket => {
    const correct = isCorrect(q, idx);
    const doubted = unsureSet.has(q.questionId);
    const answered = (reviewQuestions.get(q.questionId)?.submittedAnswer ?? answers[q.questionId]) !== undefined;
    if (correct) return doubted ? "lucky" : "mastered";
    return answered && !doubted ? "misconception" : "gap";
  };
  const bucketCounts = questions.reduce<Record<Bucket, number>>(
    (acc, q, idx) => ({ ...acc, [bucketOf(q, idx)]: acc[bucketOf(q, idx)] + 1 }),
    { mastered: 0, lucky: 0, misconception: 0, gap: 0 },
  );
  const advice =
    bucketCounts.misconception > 0
      ? `Ưu tiên xem lại ${bucketCounts.misconception} câu bạn tự tin nhưng sai — đó là chỗ đang hiểu nhầm.`
      : bucketCounts.lucky > 0
        ? `${bucketCounts.lucky} câu đúng nhưng còn phân vân — ôn lại để lần sau trả lời chắc chắn.`
        : bucketCounts.gap > 0
          ? `Còn ${bucketCounts.gap} câu chưa nắm — xem giải thích rồi làm lại nhé.`
          : "Bạn đúng hết và đều tự tin. Thử đề khó hơn hoặc đặt giới hạn thời gian!";

  return (
    <main className="min-h-full px-5 pb-7 pt-14 md:px-8 bg-[var(--bg-content)]">
      {chatModeDialog}
      <div className="mx-auto max-w-4xl">
        <section className="mb-6 rounded-sm border border-border-card bg-[var(--bg-surface)]">
          <div className="grid md:grid-cols-[1fr_240px] md:items-stretch">
            <div className="flex items-center gap-5 p-6 md:p-7">
              <Mascot mood={tier.mood} size={92} label={tier.label} className="hidden sm:block" />
              <div className="min-w-0">
                <h1 className="archive-title is-plain mt-2 text-[28px] md:text-[36px]">
                  {quiz.title}
                </h1>
                <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span
                    className={cn(
                      "inline-flex rounded-sm px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] border",
                      tier.bgClass,
                      tier.colorClass,
                    )}
                  >
                    {tier.label}
                  </span>
                  <p className="text-sm text-content-muted">{tier.line}</p>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center border-t md:border-t-0 md:border-l border-[var(--text-primary)] bg-[var(--bg-elevated)] p-5 text-center">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-content-muted">
                Điểm
              </p>
              <p className={cn("mt-2 font-display text-[84px] font-extrabold leading-[0.9] tabular-nums", tier.colorClass)}>
                <CountUp value={correctCount} duration={1100} />
                <span className="text-[36px] text-content-muted">/{totalQuestions}</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-[var(--text-primary)]">
            {[
              { label: "Đúng", value: correctCount, colorClass: "text-[var(--status-success)]" },
              { label: "Sai", value: wrongCount, colorClass: "text-accent-danger" },
              { label: "Tổng câu", value: totalQuestions, colorClass: "text-content-heading" },
              { label: "Thời gian", value: formatDuration(durationSeconds), colorClass: "text-accent-gold" },
            ].map((item) => (
              <div
                key={item.label}
                className="border-r border-b sm:border-b-0 border-[var(--border-strong)] last:border-r-0 px-4 py-3 [&:nth-child(2)]:border-r-0 sm:[&:nth-child(2)]:border-r"
              >
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-content-muted">
                  {item.label}
                </p>
                <p className={cn("mt-1 font-display text-[28px] font-extrabold leading-[1.15]", item.colorClass)}>
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          {previousAttempt && (
            <div className="px-6 pb-5 md:px-7 border-t border-[var(--border-strong)]">
              <ComparisonBadge percentage={percentage} previous={previousAttempt} />
            </div>
          )}
        </section>

        <section className="mb-6 rounded-sm border border-border-card bg-[var(--bg-surface)] p-5">
          <h2 className="archive-title mb-1 mt-1 text-[22px]">Bản đồ hiểu biết</h2>
          <p className="mb-4 text-sm text-content-muted">{advice}</p>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {BUCKETS.map(({ key, label, hint, icon: Icon, cls }) => {
              const count = bucketCounts[key];
              const active = reviewFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={count === 0}
                  aria-pressed={active}
                  onClick={() => {
                    setReviewFilter(active ? "all" : key);
                    document.getElementById("quiz-review")?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  className={cn(
                    "rounded-lg border-2 p-3 text-left transition-[transform,background-color] enabled:hover:-translate-y-0.5 disabled:opacity-45",
                    cls,
                    active ? "bg-[var(--bg-elevated)] shadow-[var(--shadow-soft)]" : "bg-transparent",
                  )}
                >
                  <span className="flex items-center justify-between">
                    <Icon size={18} aria-hidden="true" />
                    <span className="font-display text-[28px] font-extrabold leading-none tabular-nums">{count}</span>
                  </span>
                  <span className="mt-2 block text-[13px] font-bold text-content-heading">{label}</span>
                  <span className="block text-[11px] text-content-muted">{hint}</span>
                </button>
              );
            })}
          </div>
          {unsure.length === 0 && (
            <p className="mt-3 text-xs text-content-subtle">
              Mẹo: lần sau bấm <b>Phân vân</b> ở những câu chưa chắc để bản đồ này chính xác hơn.
            </p>
          )}
        </section>

        {showReviewSection && reviewCharacters.length > 0 && (
          <section className="mb-6 rounded-sm border border-border-card bg-[var(--bg-surface)] p-5">
            <h2 className="archive-title mb-1 mt-1 text-[22px]">
              Ôn lại cùng nhân vật
            </h2>
            <p className="mb-4 text-sm text-content-muted">
              Có vẻ bạn đã trả lời chưa đúng <b>{wrongCount}</b> câu — hãy thử hỏi lại các nhân vật lịch sử để ôn lại kiến thức nhé!
            </p>
            <div className="grid sm:grid-cols-3 border-t border-l border-[var(--text-primary)]">
              {reviewCharacters.map((character) => (
                <button
                  key={character.id}
                  onClick={() =>
                    openChatModes(chatModeTargetOf(character, quiz.contextId))
                  }
                  className="group flex items-center gap-3 border-r border-b border-[var(--text-primary)] p-3 text-left transition-colors hover:bg-[var(--text-primary)]"
                >
                  <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-full">
                    <Image
                      src={isValidUrl(character.imageUrl) ? character.imageUrl! : "/card.jpg"}
                      alt={character.name}
                      fill
                      className="archive-photo object-cover object-top"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="archive-title is-plain truncate text-[17px] group-hover:text-[var(--text-inverse)]">
                      {character.name}
                    </p>
                    <p className="truncate text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--gold-on-light)] group-hover:text-accent-on-ink">
                      {character.title}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        <section id="quiz-review" className="scroll-mt-6">
          <div className="archive-heading flex-wrap !mb-0">
            <div>
              <h2 className="archive-title">
                Xem lại đáp án
              </h2>
            </div>
            {wrongCount > 0 && (
              <div className="flex gap-2">
                <button
                  onClick={() => setReviewFilter("all")}
                  className={cn(
                    "rounded-sm px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] transition-colors border",
                    reviewFilter === "all"
                      ? "bg-[var(--text-primary)] text-[var(--text-inverse)] border-[var(--text-primary)]"
                      : "bg-transparent text-content-muted border-[var(--border-strong)] hover:border-[var(--text-primary)]",
                  )}
                >
                  Tất cả ({questions.length})
                </button>
                <button
                  onClick={() => setReviewFilter("wrong")}
                  className={cn(
                    "rounded-sm px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] transition-colors border",
                    reviewFilter === "wrong"
                      ? "bg-[var(--accent-danger)] text-[var(--text-inverse)] border-[var(--accent-danger)]"
                      : "bg-transparent text-content-muted border-[var(--border-strong)] hover:border-[var(--text-primary)]",
                  )}
                >
                  Câu sai ({wrongCount})
                </button>
              </div>
            )}
          </div>

          <div>
            {questions.map((q, idx) => {
              const detail = reviewQuestions.get(q.questionId);
              const reviewQ = detail ?? q;
              const selected = detail?.submittedAnswer ?? answers[q.questionId];
              const correct = isCorrect(q, idx);
              const notAnswered = selected === undefined;

              if (reviewFilter === "wrong" && correct) return null;
              if (reviewFilter !== "all" && reviewFilter !== "wrong" && bucketOf(q, idx) !== reviewFilter) return null;

              return (
                <article
                  key={q.questionId}
                  className={cn(
                    "border-b border-b-[var(--border-default)] py-4 pl-4 pr-1",
                    notAnswered
                      ? ""
                      : correct
                        ? ""
                        : "",
                  )}
                >
                  <div className="mb-3 flex items-start gap-3">
                    <span
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-sm font-display text-sm font-extrabold",
                        correct
                          ? "bg-[var(--status-success)] text-[var(--text-inverse)]"
                          : "border border-border-card text-content-heading",
                      )}
                    >
                      {idx + 1}
                    </span>
                    <p className="flex-1 text-sm font-semibold leading-6 text-content-heading">
                      {q.content}
                    </p>
                  </div>

                  <QuestionAnswerReview
                    question={reviewQ}
                    answer={selected}
                    correct={correct}
                  />

                  {q.explanation && (
                    <p className="mt-3 border-l border-[var(--border-strong)] pl-3 text-sm leading-6 text-content-muted">
                      {q.explanation}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        <div className="flex flex-col gap-2 pb-6 pt-6 sm:flex-row">
          <button
            onClick={() => router.push("/quiz")}
            className="btn-line h-12 flex-1"
          >
            Về trang quiz
          </button>
          <button
            onClick={() => router.push("/quiz?view=history")}
            className="btn-ink h-12 flex-1"
          >
            Xem lịch sử
          </button>
          <button
            onClick={onRetry}
            className="btn-crimson h-12 flex-1"
          >
            Làm lại
          </button>
        </div>
      </div>
    </main>
  );
}
