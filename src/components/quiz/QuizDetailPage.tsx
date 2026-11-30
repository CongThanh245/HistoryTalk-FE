"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CircleHelp, EyeOff, Keyboard, Star, Target, Trophy } from "lucide-react";
import type { QuizSet } from "@/services/quiz.service";
import { cn } from "@/lib/utils/cn";
import { useAuthStore } from "@/store/auth.store";
import { useMyQuizResults } from "@/features/quiz/hooks";
import { QuizHistoryView } from "./quiz-history-view";
import { Mascot } from "@/components/mascot/Mascot";

const ERA_LABELS: Record<QuizSet["era"], string> = {
  ALL: "Tổng hợp",
  ANCIENT: "Cổ đại",
  MEDIEVAL: "Trung đại",
  MODERN: "Cận đại",
  CONTEMPORARY: "Hiện đại",
};

const PRESET_MINUTES = [5, 10, 15, 30];

interface QuizDetailPageProps {
  quiz: QuizSet;
  onStart: (limitedTime?: number) => void;
}

export function QuizDetailPage({ quiz, onStart }: QuizDetailPageProps) {
  const router = useRouter();
  const suggestedMinutes = quiz.durationSeconds ? Math.max(1, Math.round(quiz.durationSeconds / 60)) : undefined;
  /** undefined = khong gioi han; "custom" = nhap so phut. */
  const [choice, setChoice] = useState<number | "custom" | undefined>(undefined);
  const [customMinutes, setCustomMinutes] = useState("");

  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  // Lich su lam bai rieng cho quiz nay (BE loc theo quizId).
  const { data: historyData, isLoading: historyLoading } = useMyQuizResults({ quizId: quiz.quizId, size: 20 }, isAuthenticated);
  // Filtered here too: a backend that ignores ?quizId returns every attempt, which showed other quizzes' results.
  const quizHistory = useMemo(
    () => (historyData?.content ?? []).filter((r) => r.quizId === quiz.quizId),
    [historyData?.content, quiz.quizId],
  );
  const best = quizHistory.length ? Math.max(...quizHistory.map((r) => r.percentage)) : null;
  const last = quizHistory.length
    ? [...quizHistory].sort((a, b) => b.completedAt.localeCompare(a.completedAt))[0].percentage
    : null;

  const limitedTime = useMemo(() => {
    if (choice === "custom") {
      const minutes = Number(customMinutes);
      return Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes * 60) : undefined;
    }
    return choice ? choice * 60 : undefined;
  }, [choice, customMinutes]);

  const presets = [...new Set([...(suggestedMinutes ? [suggestedMinutes] : []), ...PRESET_MINUTES])].sort((a, b) => a - b);
  const chip = (active: boolean) =>
    cn(
      "h-9 rounded-full border px-3.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-gold)]",
      active
        ? "border-[var(--text-primary)] bg-[var(--text-primary)] font-semibold text-[var(--text-inverse)]"
        : "border-[var(--border-default)] bg-[var(--bg-surface)] font-medium text-[var(--text-secondary)] hover:border-[var(--text-primary)] hover:text-content-heading",
    );

  return (
    <main className="min-h-full bg-[var(--bg-content)] px-5 pb-7 pt-2.5 md:px-8">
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

      <div className="mx-auto max-w-5xl">
        <section className="relative overflow-hidden rounded-2xl border border-border-card bg-[var(--bg-surface)]">
          <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
            <div className="p-6 md:p-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--status-neutral-bg)] px-2.5 py-0.5 text-xs font-semibold text-content-heading">
                  {ERA_LABELS[quiz.era] ?? quiz.era}
                </span>
                {quiz.rating ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-content-heading">
                    <Star size={13} fill="var(--accent-gold)" color="var(--accent-gold)" aria-hidden="true" />
                    {quiz.rating.toFixed(1)}
                  </span>
                ) : null}
                <span className="text-xs text-content-muted">{quiz.playCount.toLocaleString("vi-VN")} lượt làm</span>
              </div>

              <h1 className="archive-title is-plain mt-3 text-[28px] md:text-[38px]">{quiz.title}</h1>
              {quiz.contextTitle && <p className="mt-2 text-sm font-semibold text-[var(--gold-on-light)]">{quiz.contextTitle}</p>}
              {(quiz.grade || quiz.chapterTitle) && (
                <p className="mt-1 text-sm text-text-tertiary">
                  {quiz.grade ? `Lớp ${quiz.grade}` : ""}
                  {quiz.grade && quiz.chapterTitle ? " · " : ""}
                  {quiz.chapterNumber ? `Chương ${quiz.chapterNumber}: ` : ""}
                  {quiz.chapterTitle ?? ""}
                </p>
              )}

              {/* Thanh tich ca nhan: dat muc tieu cu the thay vi chi "lam bai". */}
              {isAuthenticated && best !== null ? (
                <div className="mt-6 grid grid-cols-3 overflow-hidden rounded-xl border border-border-card">
                  {[
                    { icon: Trophy, label: "Cao nhất", value: `${best}%`, cls: "text-[var(--gold-on-light)]" },
                    { icon: Target, label: "Gần nhất", value: `${last}%`, cls: "text-content-heading" },
                    { icon: CircleHelp, label: "Số lần làm", value: String(quizHistory.length), cls: "text-content-heading" },
                  ].map(({ icon: Icon, label, value, cls }) => (
                    <div key={label} className="border-r border-border-card bg-[var(--bg-elevated)] px-4 py-3 last:border-r-0">
                      <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.08em] text-content-muted">
                        <Icon size={12} aria-hidden="true" /> {label}
                      </p>
                      <p className={cn("mt-1 font-display text-[26px] font-extrabold leading-none tabular-nums", cls)}>{value}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-6 rounded-xl border border-dashed border-[var(--border-strong)] px-4 py-3 text-sm text-content-muted">
                  Lần đầu làm đề này — điểm của bạn sẽ thành mốc để lần sau vượt qua.
                </p>
              )}

              <ul className="mt-6 grid gap-3 text-sm text-content-text sm:grid-cols-3">
                <li className="flex gap-2.5">
                  <EyeOff size={18} className="mt-0.5 flex-shrink-0 text-[var(--men-lam)]" aria-hidden="true" />
                  <span><b>Nộp xong mới có đáp án</b> — làm như thi thật.</span>
                </li>
                <li className="flex gap-2.5">
                  <CircleHelp size={18} className="mt-0.5 flex-shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
                  <span>Đánh dấu <b>Phân vân</b> để biết mình đúng nhờ chắc hay nhờ may.</span>
                </li>
                <li className="flex gap-2.5">
                  <Keyboard size={18} className="mt-0.5 flex-shrink-0 text-[var(--jade)]" aria-hidden="true" />
                  <span>Bấm <kbd className="quiz-kbd">A</kbd>–<kbd className="quiz-kbd">D</kbd> để chọn nhanh, <kbd className="quiz-kbd">←</kbd><kbd className="quiz-kbd">→</kbd> chuyển câu.</span>
                </li>
              </ul>
            </div>

            <aside className="border-t border-border-card bg-[var(--bg-elevated)] p-6 lg:border-l lg:border-t-0 md:p-7">
              <div className="flex items-center gap-3">
                <Mascot mood="happy" size={52} />
                <div>
                  <p className="text-lg font-semibold text-content-heading">Sẵn sàng thử sức?</p>
                  {best !== null && best < 100 && (
                    <p className="text-sm text-content-muted">
                      Mục tiêu: vượt <b className="text-[var(--gold-on-light)]">{best}%</b>
                    </p>
                  )}
                </div>
              </div>

              <p className="mt-6 text-[13.5px] font-semibold text-content-heading">Thời gian làm bài</p>
              <div role="group" aria-label="Giới hạn thời gian" className="mt-2 flex flex-wrap gap-2">
                <button type="button" aria-pressed={choice === undefined} onClick={() => setChoice(undefined)} className={chip(choice === undefined)}>
                  Thoải mái
                </button>
                {presets.map((m) => (
                  <button key={m} type="button" aria-pressed={choice === m} onClick={() => setChoice(m)} className={chip(choice === m)}>
                    {m} phút{m === suggestedMinutes ? " ★" : ""}
                  </button>
                ))}
                <button type="button" aria-pressed={choice === "custom"} onClick={() => setChoice("custom")} className={chip(choice === "custom")}>
                  Tự chọn
                </button>
              </div>
              {suggestedMinutes && <p className="mt-2 text-xs text-content-muted">★ Thời gian gợi ý cho đề này.</p>}
              {choice === "custom" && (
                <label className="mt-3 flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    autoFocus
                    value={customMinutes}
                    onChange={(event) => setCustomMinutes(event.target.value)}
                    placeholder="20"
                    aria-label="Số phút"
                    className="h-10 w-24 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-content-heading outline-none transition-colors focus:border-[var(--accent-gold)] focus:ring-2 focus:ring-[var(--accent-gold)]/20"
                  />
                  <span className="text-sm text-content-muted">phút</span>
                </label>
              )}
              <p className="mt-3 text-xs leading-5 text-content-muted">
                {limitedTime ? "Hết giờ hệ thống tự nộp các câu đã chọn." : "Không đếm ngược — làm theo nhịp của bạn."}
              </p>

              <button onClick={() => onStart(limitedTime)} className="btn-crimson mt-6 h-12 w-full text-[15px]">
                {best !== null ? "Làm lại để vượt điểm" : "Bắt đầu làm bài"}
              </button>
            </aside>
          </div>
        </section>

        {isAuthenticated && (
          <div className="mt-8">
            <QuizHistoryView results={quizHistory} isLoading={historyLoading} onRetake={() => onStart(limitedTime)} />
          </div>
        )}
      </div>
    </main>
  );
}
