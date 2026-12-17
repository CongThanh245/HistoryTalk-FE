"use client";

import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, House, LayoutGrid, RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Mascot } from "@/components/mascot/Mascot";
import { useConfirm } from "@/components/commons/use-confirm";

interface QuizProgressBarProps {
  quizTitle: string;
  totalQuestions: number;
  answeredCount: number;
  answers: Record<string, unknown>;
  questionIds: string[];
  elapsedSeconds: number;
  limitedTime?: number;
  flagged?: Set<string>;
  onBack: () => void;
  /** Bo trong de an nut "Về trang" (vd. lam bai kiem tra trong trang bai tap: "Quay lại" da du). */
  onGoHome?: () => void;
  /** Bo trong de an nut "Làm lại" (vd. che do bai kiem tra Assignment). */
  onRetry?: () => void;
  scrollToQuestion: (index: number) => void;
  /** QuizFlow dat nut mo danh sach de o goc trai: chua cho cho no. Trang bai tap khong co nut do. */
  inset?: boolean;
}

export function formatTime(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

export function QuizProgressBar({
  quizTitle,
  totalQuestions,
  answeredCount,
  answers,
  questionIds,
  elapsedSeconds,
  limitedTime,
  flagged,
  onBack,
  onGoHome,
  onRetry,
  scrollToQuestion,
  inset = true,
}: QuizProgressBarProps) {
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [panelOpen, setPanelOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const hasTimeLimit = typeof limitedTime === "number" && limitedTime > 0;
  const remainingSeconds = hasTimeLimit
    ? Math.max((limitedTime ?? 0) - elapsedSeconds, 0)
    : 0;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setPanelOpen(false);
      }
    }
    if (panelOpen) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [panelOpen]);

  const pct = Math.round((answeredCount / Math.max(totalQuestions, 1)) * 100);
  const timerDanger = hasTimeLimit && remainingSeconds <= 30;

  return (
    <div
      ref={panelRef}
      className="sticky top-0 z-20 flex-shrink-0 bg-[var(--bg-surface)] border-b border-[var(--text-primary)]"
    >
      {confirmDialog}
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

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="archive-title is-plain text-[15px] truncate">
              {quizTitle}
            </p>
          </div>
          <p className="whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.1em] text-content-muted">
            {answeredCount}/{totalQuestions} câu<span className="hidden sm:inline"> đã trả lời</span>
          </p>
        </div>

        <button
          onClick={() => setPanelOpen((v) => !v)}
          className={cn(
            "p-1.5 rounded-sm border transition-colors flex-shrink-0 relative",
            panelOpen
              ? "bg-[var(--text-primary)] text-[var(--text-inverse)] border-[var(--text-primary)]"
              : "text-content-heading bg-transparent border-[var(--border-strong)] hover:border-[var(--text-primary)]",
          )}
          title="Danh sách câu hỏi"
        >
          <LayoutGrid size={16} />
          {answeredCount < totalQuestions && (
            <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-sm text-[10px] font-bold flex items-center justify-center bg-accent-gold text-[#FFFFFF]">
              {totalQuestions - answeredCount}
            </span>
          )}
        </button>

        <div
          className={cn(
            "flex min-w-[64px] items-center gap-1.5 rounded-sm px-2 py-1 text-xs flex-shrink-0 border sm:min-w-[104px] sm:px-3",
            timerDanger
              ? "bg-[var(--status-danger-bg)] text-accent-danger border-[var(--accent-danger)]"
              : "bg-[var(--bg-elevated)] text-content-heading border-[var(--text-primary)]",
          )}
        >
          <Mascot mood={timerDanger ? "timeout" : "idle"} size={22} arms={false} className="hidden sm:block" />
          <span className="flex flex-col items-center">
            <span className="hidden text-[9px] font-bold uppercase tracking-[0.12em] leading-none opacity-75 sm:block">
              {hasTimeLimit ? "Còn lại" : "Thời gian"}
            </span>
            <span className="font-display text-lg font-extrabold leading-5 tabular-nums">
              {formatTime(hasTimeLimit ? remainingSeconds : elapsedSeconds)}
            </span>
          </span>
        </div>

        <div className="hidden h-5 w-px flex-shrink-0 bg-[var(--border-strong)] sm:block" />

        {onGoHome && (
          <button
            onClick={onGoHome}
            className="inline-flex items-center gap-1.5 px-2 py-1.5 rounded-sm text-[11px] font-bold uppercase tracking-[0.08em] transition-colors flex-shrink-0 bg-transparent text-content-heading border border-[var(--text-primary)] hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)] sm:px-3"
            title="Về trang quiz"
            aria-label="Về trang quiz"
          >
            <House size={14} className="sm:hidden" aria-hidden="true" />
            <span className="hidden sm:inline">Về trang</span>
          </button>
        )}

        {onRetry && (
          <button
            onClick={async () => {
              if (answeredCount > 0 && !(await confirm({ title: "Làm lại từ đầu?", description: "Các câu đã trả lời sẽ bị xóa.", confirmLabel: "Làm lại", variant: "warning" }))) return;
              onRetry();
            }}
            aria-label="Làm lại"
            className="inline-flex items-center gap-1.5 px-2 py-1.5 sm:px-3 rounded-sm text-[11px] font-bold uppercase tracking-[0.08em] transition-colors flex-shrink-0 bg-[var(--text-primary)] text-[var(--text-inverse)] border border-[var(--text-primary)] hover:bg-[var(--accent-gold)] hover:border-[var(--accent-gold)] hover:text-[#FFFFFF]"
            title="Làm lại"
          >
            <RotateCcw size={14} className="sm:hidden" aria-hidden="true" />
            <span className="hidden sm:inline">Làm lại</span>
          </button>
        )}
      </div>

      <div className="h-1 bg-[var(--border-default)]">
        <div
          className={cn(
            "h-full transition-all duration-500",
            pct === 100 ? "bg-[var(--status-success)]" : "sand-progress",
          )}
          style={{ width: `${pct}%` }}
        />
      </div>

      {panelOpen && (
        <div className="absolute left-0 right-0 top-full z-30 px-4 py-3 bg-[var(--bg-surface)] border-b border-[var(--text-primary)] shadow-[var(--shadow-soft)]">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-3 text-[10px] font-bold uppercase tracking-[0.08em] text-content-muted">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-[1px] inline-block bg-[var(--text-primary)]" />
                Đã làm ({answeredCount})
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-[1px] inline-block bg-[var(--bg-surface)] border border-[var(--border-strong)]" />
                Chưa làm ({totalQuestions - answeredCount})
              </span>
              {!!flagged?.size && (
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full inline-block bg-accent-gold" />
                  Đã đánh dấu ({flagged.size})
                </span>
              )}
            </div>
            <button
              onClick={() => setPanelOpen(false)}
              className="text-content-muted transition-colors hover:text-content-heading"
            >
              <X size={14} />
            </button>
          </div>

          <div className="flex flex-wrap gap-1">
            {questionIds.map((qId, idx) => {
              const answered = answers[qId] !== undefined;
              const isFlagged = flagged?.has(qId);
              return (
                <button
                  key={qId}
                  onClick={() => scrollToQuestion(idx)}
                  className={cn(
                    "relative w-8 h-8 rounded-sm text-xs font-bold transition-colors border tabular-nums",
                    answered
                      ? "bg-[var(--text-primary)] text-[var(--text-inverse)] border-[var(--text-primary)]"
                      : "bg-[var(--bg-surface)] text-content-muted border-[var(--border-strong)] hover:border-[var(--text-primary)]",
                  )}
                >
                  {idx + 1}
                  {isFlagged && (
                    <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-accent-gold border-[1.5px] border-[var(--bg-surface)]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
