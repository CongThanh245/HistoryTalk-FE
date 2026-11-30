"use client";

import React from "react";
import { ArrowLeft, ClipboardCheck, House, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Mascot } from "@/components/mascot/Mascot";

export type SegmentState = "done" | "unsure" | "empty";

interface QuizProgressBarProps {
  quizTitle: string;
  /** Trang thai tung cau, theo thu tu: moi cau mot doan tren thanh tien do. */
  segments: SegmentState[];
  /** Cau dang mo (-1 khi dang o man xem lai). */
  current: number;
  answeredCount: number;
  elapsedSeconds: number;
  limitedTime?: number;
  onBack: () => void;
  /** Bo trong de an nut "Về trang" (vd. lam bai kiem tra trong trang bai tap: "Quay lại" da du). */
  onGoHome?: () => void;
  onRetry: () => void;
  onJump: (index: number) => void;
  onReview: () => void;
  /** QuizFlow dat nut mo danh sach de o goc trai: chua cho cho no. Trang bai tap khong co nut do. */
  inset?: boolean;
}

export function formatTime(seconds: number) {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

const SEGMENT_LABEL: Record<SegmentState, string> = { done: "đã trả lời", unsure: "phân vân", empty: "chưa trả lời" };

export function QuizProgressBar({
  quizTitle,
  segments,
  current,
  answeredCount,
  elapsedSeconds,
  limitedTime,
  onBack,
  onGoHome,
  onRetry,
  onJump,
  onReview,
  inset = true,
}: QuizProgressBarProps) {
  const total = segments.length;
  const hasTimeLimit = typeof limitedTime === "number" && limitedTime > 0;
  const remainingSeconds = hasTimeLimit ? Math.max((limitedTime ?? 0) - elapsedSeconds, 0) : 0;
  const timerDanger = hasTimeLimit && remainingSeconds <= 30;
  const timeRatio = hasTimeLimit ? remainingSeconds / (limitedTime ?? 1) : 1;

  return (
    <div className="sticky top-0 z-20 flex-shrink-0 border-b border-[var(--text-primary)] bg-[var(--bg-surface)]">
      <div className="flex h-14 items-center gap-2 px-3 sm:px-4">
        <button
          onClick={onBack}
          className={cn(
            "inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-sm px-2 text-[11px] font-bold uppercase tracking-[0.08em] text-content-heading transition-colors hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)] sm:px-3",
            inset && "ml-10",
          )}
          title="Quay lại"
          aria-label="Quay lại"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span className="hidden sm:inline">Quay lại</span>
        </button>

        <div className="min-w-0 flex-1">
          <p className="archive-title is-plain truncate text-[15px]">{quizTitle}</p>
          <p className="whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.1em] text-content-muted">
            {answeredCount}/{total} câu<span className="hidden sm:inline"> đã trả lời</span>
          </p>
        </div>

        <div
          role="timer"
          aria-label={hasTimeLimit ? "Thời gian còn lại" : "Thời gian đã làm"}
          className={cn(
            "relative flex min-w-[64px] flex-shrink-0 items-center gap-1.5 overflow-hidden rounded-sm border px-2 py-1 text-xs sm:min-w-[104px] sm:px-3",
            timerDanger
              ? "animate-pulse border-[var(--accent-danger)] bg-[var(--status-danger-bg)] text-accent-danger"
              : "border-[var(--text-primary)] bg-[var(--bg-elevated)] text-content-heading",
          )}
        >
          {hasTimeLimit && (
            // Vach cat chay: phan con lai cua gio lam bai.
            <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-[var(--gold-leaf-bg)] transition-[width] duration-1000 ease-linear" style={{ width: `${timeRatio * 100}%` }} />
          )}
          <Mascot mood={timerDanger ? "timeout" : "idle"} size={22} arms={false} className="relative hidden sm:block" />
          <span className="relative flex flex-col items-center">
            <span className="hidden text-[9px] font-bold uppercase leading-none tracking-[0.12em] opacity-75 sm:block">
              {hasTimeLimit ? "Còn lại" : "Thời gian"}
            </span>
            <span className="font-display text-lg font-extrabold leading-5 tabular-nums">
              {formatTime(hasTimeLimit ? remainingSeconds : elapsedSeconds)}
            </span>
          </span>
        </div>

        <button
          type="button"
          onClick={onReview}
          className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-sm border border-[var(--text-primary)] px-2 py-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-content-heading transition-colors hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)] sm:px-3"
          title="Xem lại & nộp bài"
          aria-label="Xem lại và nộp bài"
        >
          <ClipboardCheck size={14} aria-hidden="true" />
          <span className="hidden sm:inline">Nộp bài</span>
        </button>

        {onGoHome && (
          <button
            onClick={onGoHome}
            className="hidden flex-shrink-0 items-center gap-1.5 rounded-sm border border-[var(--text-primary)] bg-transparent px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-content-heading transition-colors hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)] md:inline-flex"
            title="Về trang quiz"
            aria-label="Về trang quiz"
          >
            <House size={14} aria-hidden="true" />
          </button>
        )}

        <button
          onClick={() => {
            if (answeredCount > 0 && !window.confirm("Làm lại từ đầu? Các câu đã trả lời sẽ bị xóa.")) return;
            onRetry();
          }}
          aria-label="Làm lại"
          title="Làm lại"
          className="inline-flex flex-shrink-0 items-center rounded-sm border border-[var(--border-strong)] px-2 py-1.5 text-content-heading transition-colors hover:border-[var(--text-primary)]"
        >
          <RotateCcw size={14} aria-hidden="true" />
        </button>
      </div>

      {/* Moi cau mot doan: xanh = da tra loi, vang = phan van, trong = chua lam; doan dang mo duoc nhan dam. */}
      <div className="flex gap-[3px] px-3 pb-2 sm:px-4" role="list" aria-label="Tiến độ từng câu">
        {segments.map((state, i) => (
          <button
            key={i}
            type="button"
            role="listitem"
            onClick={() => onJump(i)}
            title={`Câu ${i + 1}: ${SEGMENT_LABEL[state]}`}
            aria-label={`Câu ${i + 1}, ${SEGMENT_LABEL[state]}`}
            aria-current={i === current ? "step" : undefined}
            className={cn(
              "h-2 min-w-[6px] flex-1 rounded-full transition-[background-color,transform] duration-300 hover:scale-y-150",
              state === "done" && "bg-[var(--jade)]",
              state === "unsure" && "bg-[var(--accent-gold)]",
              state === "empty" && "bg-[var(--border-default)]",
              i === current && "ring-2 ring-[var(--text-primary)] ring-offset-1 ring-offset-[var(--bg-surface)]",
            )}
          />
        ))}
      </div>
    </div>
  );
}
