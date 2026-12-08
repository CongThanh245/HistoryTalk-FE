"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, CheckCircle2, ListChecks, LogIn, MapPin, Send, Star } from "lucide-react";
import type { QuizSet } from "@/services/quiz.service";
import { cn } from "@/lib/utils/cn";
import { useAuthStore } from "@/store/auth.store";
import { useMyQuizResults } from "@/features/quiz/hooks";
import { QuizHistoryView } from "./quiz-history-view";
import { Mascot } from "@/components/mascot/Mascot";
import { useEventDetail } from "@/features/events/hooks";
import { ROUTES } from "@/constants/routes";

const HOW_IT_WORKS = [
  { icon: ListChecks, text: "Đọc câu hỏi và chọn đáp án; đổi đáp án thoải mái trước khi nộp." },
  { icon: Send, text: "Nộp bài khi xong, hoặc khi hết giờ nếu bạn chọn giới hạn thời gian." },
  { icon: CheckCircle2, text: "Xem điểm và đáp án đúng của từng câu, kèm lời giải thích nếu có." },
] as const;

/** The quiz's historical event: picture, year, place and summary, so the page says what the quiz is about. */
function QuizEventCard({ contextId }: { contextId: string }) {
  const { data: event } = useEventDetail(contextId);
  if (!event) return null;
  return (
    <div className="mt-6 overflow-hidden rounded-lg border border-border-card bg-[var(--bg-elevated)] sm:flex">
      {event.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- event cover from the content storage
        <img src={event.imageUrl} alt={event.title} className="aspect-video w-full object-cover sm:aspect-auto sm:w-48 sm:shrink-0" />
      )}
      <div className="min-w-0 space-y-1.5 p-4">
        <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-content-muted">Sự kiện lịch sử của đề</p>
        <p className="font-semibold text-content-heading">
          {event.title}
          {event.yearLabel || event.year ? <span className="font-normal text-content-muted"> · {event.yearLabel ?? event.year}</span> : null}
        </p>
        {event.location && (
          <p className="flex items-center gap-1 text-xs text-content-muted">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {event.location}
          </p>
        )}
        {event.summary && <p className="line-clamp-3 text-sm leading-6 text-[var(--text-secondary)]">{event.summary}</p>}
        <Link href={ROUTES.EVENT_DETAIL(event.id)} className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--gold-on-light)] hover:underline">
          Đọc về sự kiện trước khi làm <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

const ERA_LABELS: Record<QuizSet["era"], string> = {
  ALL: "Tổng hợp",
  ANCIENT: "Cổ đại",
  MEDIEVAL: "Trung đại",
  MODERN: "Cận đại",
  CONTEMPORARY: "Hiện đại",
};

const TIME_PRESETS = [
  { label: "Không giới hạn", seconds: undefined },
  { label: "5 phút", seconds: 5 * 60 },
  { label: "10 phút", seconds: 10 * 60 },
  { label: "15 phút", seconds: 15 * 60 },
  { label: "30 phút", seconds: 30 * 60 },
] as const;

interface QuizDetailPageProps {
  quiz: QuizSet;
  onStart: (limitedTime?: number) => void;
}

export function QuizDetailPage({ quiz, onStart }: QuizDetailPageProps) {
  const router = useRouter();
  const [selectedTime, setSelectedTime] = useState<number | undefined>();
  const [customMinutes, setCustomMinutes] = useState("");

  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  // Lich su lam bai rieng cho quiz nay (BE loc theo quizId).
  const { data: historyData, isLoading: historyLoading } = useMyQuizResults(
    { quizId: quiz.quizId, size: 20 },
    isAuthenticated,
  );
  // Filtered here too: a backend that ignores ?quizId returns every attempt, which showed other quizzes' results
  // (e.g. "10 Câu Hỏi Về Điện Biên…") in this quiz's history.
  const quizHistory = useMemo(
    () => (historyData?.content ?? []).filter((r) => r.quizId === quiz.quizId),
    [historyData?.content, quiz.quizId],
  );

  const resolvedLimitedTime = useMemo(() => {
    const minutes = Number(customMinutes);
    if (Number.isFinite(minutes) && minutes > 0) {
      return Math.round(minutes * 60);
    }
    return selectedTime;
  }, [customMinutes, selectedTime]);

  return (
    <main className="min-h-full px-5 pb-7 pt-2.5 md:px-8 bg-[var(--bg-content)]">
      {/* Same row as the list toggle in the top-left corner. */}
      <div className="mb-4 pl-10">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-content-heading"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Quay lại
        </button>
      </div>
      <div className="mx-auto max-w-4xl">

        <section className="relative rounded-xl border border-border-card bg-[var(--bg-surface)] p-5 md:p-8">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
            <div>
              <div className="mb-4 flex flex-wrap gap-2">
                <span className="rounded-full bg-[var(--status-neutral-bg)] px-2.5 py-0.5 text-xs font-medium text-content-heading">
                  {ERA_LABELS[quiz.era] ?? quiz.era}
                </span>
              </div>

              <h1 className="archive-title is-plain text-[26px] md:text-[34px]">
                {quiz.title}
              </h1>
              {quiz.contextTitle && (
                <p className="mt-2 text-sm font-medium text-[var(--gold-on-light)]">
                  {quiz.contextTitle}
                </p>
              )}
              {(quiz.grade || quiz.chapterTitle) && (
                <p className="mt-1 text-sm text-text-tertiary">
                  {quiz.grade ? `Lớp ${quiz.grade}` : ""}
                  {quiz.grade && quiz.chapterTitle ? " · " : ""}
                  {quiz.chapterNumber ? `Chương ${quiz.chapterNumber}: ` : ""}
                  {quiz.chapterTitle ?? ""}
                </p>
              )}

              {quiz.rating ? (
                <div className="mt-4 flex items-center gap-2">
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <Star
                        key={i}
                        size={16}
                        color="var(--accent-gold)"
                        fill={i <= Math.round(quiz.rating!) ? "var(--accent-gold)" : "transparent"}
                        strokeWidth={1.5}
                      />
                    ))}
                  </div>
                  <span className="text-sm font-semibold tabular-nums text-content-heading">
                    {quiz.rating.toFixed(1)}/5
                  </span>
                </div>
              ) : null}

              <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {[
                  { label: "Lượt làm", value: quiz.playCount.toLocaleString("vi-VN") },
                  ...(quiz.userPlayCount
                    ? [{ label: "Bạn đã làm", value: `${quiz.userPlayCount} lần` }]
                    : []),
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-lg border border-border-card bg-[var(--bg-elevated)] px-4 py-3"
                  >
                    <p className="text-[13px] text-[var(--text-secondary)]">
                      {item.label}
                    </p>
                    <p className="mt-1 text-lg font-bold leading-tight tabular-nums text-content-heading">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>

              {quiz.contextId && <QuizEventCard contextId={quiz.contextId} />}

              <div className="mt-6">
                <p className="text-[13.5px] font-semibold text-content-heading">Cách làm bài</p>
                <ol className="mt-2 space-y-2">
                  {HOW_IT_WORKS.map(({ icon: Icon, text }, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-sm leading-6 text-[var(--text-secondary)]">
                      <Icon className="mt-1 h-4 w-4 shrink-0 text-[var(--gold-on-light)]" aria-hidden="true" />
                      {text}
                    </li>
                  ))}
                </ol>
              </div>

              {!isAuthenticated && (
                <p className="mt-6 flex items-start gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm leading-6 text-content-muted">
                  <LogIn className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
                  Cần đăng nhập để làm bài, lưu điểm và xem lại các lần làm trước.
                </p>
              )}

              {isAuthenticated && (
                <div className="mt-8">
                  <QuizHistoryView
                    results={quizHistory}
                    isLoading={historyLoading}
                    onRetake={() => onStart(resolvedLimitedTime)}
                  />
                </div>
              )}
            </div>

            <aside className="rounded-xl border border-border-card bg-[var(--bg-elevated)] p-5 lg:sticky lg:top-6">
              <div className="flex items-center gap-3">
                <Mascot mood="happy" size={52} />
                <p className="text-lg font-semibold text-content-heading">
                  Sẵn sàng làm bài?
                </p>
              </div>
              <p className="mt-2 text-sm leading-6 text-content-muted">
                Chọn giới hạn thời gian nếu muốn làm bài theo đồng hồ đếm ngược.
                {quiz.durationSeconds ? (
                  <> Gợi ý: <b>{Math.round(quiz.durationSeconds / 60)} phút</b>.</>
                ) : null}
              </p>

              <p className="mt-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-[13px] leading-5 text-content-muted">
                Nộp bài xong mới hiện đáp án đúng/sai, giống thi thật.
              </p>

              <p className="mt-5 text-[13.5px] font-semibold text-content-heading">Thời gian</p>
              <div role="group" aria-label="Giới hạn thời gian" className="mt-2 grid grid-cols-2 gap-2">
                {TIME_PRESETS.map((preset) => {
                  const active = selectedTime === preset.seconds && customMinutes.trim() === "";
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setSelectedTime(preset.seconds);
                        setCustomMinutes("");
                      }}
                      className={cn(
                        "h-10 rounded-lg border text-sm transition-colors first:col-span-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-gold)]",
                        active
                          ? "border-[var(--accent-gold)] bg-[var(--accent-gold-active-bg)] font-semibold text-content-heading"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)] font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-content-heading",
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <label className="mt-3 block">
                <span className="text-[13px] text-[var(--text-secondary)]">
                  Hoặc nhập số phút
                </span>
                <input
                  type="number"
                  min={1}
                  value={customMinutes}
                  onChange={(event) => setCustomMinutes(event.target.value)}
                  placeholder="Ví dụ: 20"
                  className="mt-1 h-10 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-content-heading outline-none transition-colors focus:border-[var(--accent-gold)] focus:ring-2 focus:ring-[var(--accent-gold)]/20"
                />
              </label>

              <button
                onClick={() => onStart(resolvedLimitedTime)}
                className="btn-crimson mt-5 h-12 w-full"
              >
                Bắt đầu làm bài
              </button>
            </aside>
          </div>
        </section>
      </div>
    </main>
  );
}
