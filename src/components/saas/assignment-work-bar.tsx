"use client";

import * as React from "react";
import { ArrowLeft, CheckCircle2, Clock, Loader2, MessageCircle, PauseCircle, Send, ShieldAlert } from "lucide-react";
import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { formatScore, formatSeconds, parseLocal } from "@/components/saas/student-assignment-card";
import { cn } from "@/lib/utils/cn";

/**
 * Count completed AI replies that happened AFTER the student's first question.
 * Excludes the character's automatic opening greeting so a fresh session starts at 0.
 */
export function countCompletedChatTurns(
  messages: readonly { role: string }[] | null | undefined,
): number {
  if (!messages || messages.length === 0) return 0;
  const firstUserIdx = messages.findIndex((m) => m.role === "USER");
  if (firstUserIdx === -1) return 0;
  return messages.slice(firstUserIdx + 1).filter((m) => m.role === "ASSISTANT").length;
}

/** Live elapsed seconds since an assignment's startedAt (UTC ISO/LocalDateTime). */
export function useReadingElapsed(startedAt: string | null | undefined, active: boolean) {
  const startMs = React.useMemo(() => parseLocal(startedAt)?.getTime() ?? null, [startedAt]);
  const [now, setNow] = React.useState(() => Date.now());

  React.useEffect(() => {
    if (!active || startMs === null) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active, startMs]);

  if (startMs === null) return 0;
  return Math.max(0, Math.floor((now - startMs) / 1000));
}

function formatClock(totalSeconds: number) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export interface AssignmentWorkBarProps {
  title: string;
  className?: string;
  mode: "CONTEXT_READING" | "AI_CHAT_ROLEPLAY";
  current: number;
  required: number;
  isLate?: boolean;
  paused?: boolean;
  violationCount?: number;
  submitting?: boolean;
  disabled?: boolean;
  onSubmit: () => void;
  onBack?: () => void;
  backLabel?: string;
  extraActions?: React.ReactNode;
  wrapperClassName?: string;
}

/**
 * Sticky progress & submission bar shown directly while the student is reading a context
 * or chatting with an AI character for an assignment — eliminates tab/page-hopping to submit.
 */
export function AssignmentWorkBar({
  title,
  className,
  mode,
  current,
  required,
  isLate,
  paused = false,
  violationCount = 0,
  submitting = false,
  disabled = false,
  onSubmit,
  onBack,
  backLabel = "Quay lại bài tập",
  extraActions,
  wrapperClassName,
}: AssignmentWorkBarProps) {
  const [confirmEarly, setConfirmEarly] = React.useState(false);

  const safeReq = Math.max(1, required);
  const pct = Math.min(100, Math.round((current / safeReq) * 100));
  const met = current >= safeReq;
  const estimatedScore = Math.min(10, (current / safeReq) * 10);
  const chatEmpty = mode === "AI_CHAT_ROLEPLAY" && current <= 0;
  const submitDisabled = submitting || disabled || chatEmpty;

  const progressText =
    mode === "CONTEXT_READING"
      ? `Đã đọc ${formatClock(current)} / ${formatClock(safeReq)}`
      : `Đã trao đổi ${current} / ${safeReq} lượt trả lời`;

  const earlyDescription =
    mode === "CONTEXT_READING"
      ? `Bạn mới đọc ${formatSeconds(current)} trên yêu cầu ${formatSeconds(safeReq)}. Nếu nộp ngay, hệ thống sẽ chấm khoảng ${formatScore(estimatedScore)} / 10 điểm. Bạn muốn nộp luôn hay đọc tiếp để đạt 10 điểm?`
      : `Bạn mới có ${current} trên ${safeReq} lượt trả lời từ nhân vật. Nếu nộp ngay, hệ thống sẽ chấm khoảng ${formatScore(estimatedScore)} / 10 điểm. Bạn muốn nộp luôn hay trò chuyện tiếp để đạt 10 điểm?`;

  const handleSubmitClick = () => {
    if (submitDisabled) return;
    if (!met) {
      setConfirmEarly(true);
      return;
    }
    onSubmit();
  };

  return (
    <>
      <div
        className={cn(
          "sticky top-0 z-30 border-b border-[var(--border-strong)] bg-[var(--bg-surface)]/95 px-4 py-3 backdrop-blur-sm",
          wrapperClassName,
        )}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-[var(--border-strong)] px-2.5 py-1.5 text-xs font-semibold text-content-heading transition-colors hover:border-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">{backLabel}</span>
              </button>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="truncate text-sm font-bold text-content-heading">{title}</span>
                {className && (
                  <span className="shrink-0 text-[11px] font-medium text-content-muted">
                    · Lớp {className}
                  </span>
                )}
                {isLate && (
                  <span className="shrink-0 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-danger)]">
                    Quá hạn (sẽ tính nộp muộn)
                  </span>
                )}
                {mode === "CONTEXT_READING" && paused && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--status-warning)]">
                    <PauseCircle className="h-3 w-3" aria-hidden="true" />
                    Tạm dừng (rời tab)
                  </span>
                )}
                {violationCount > 0 && (
                  <span
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-danger)]"
                    title="Hệ thống ghi nhận số lần bạn rời màn hình làm bài quá 2 giây"
                  >
                    <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                    Rời tab: {violationCount} lần
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums",
                    met ? "text-[var(--jade)]" : "text-content-muted",
                  )}
                >
                  {met ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : mode === "CONTEXT_READING" ? (
                    <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
                  ) : (
                    <MessageCircle className="h-3.5 w-3.5 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
                  )}
                  {progressText}
                  {met && " · Đủ đạt 10/10"}
                </span>
                <div
                  className="h-1.5 w-28 overflow-hidden rounded-full bg-[var(--bg-elevated)] sm:w-36"
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${pct}%`,
                      background: met ? "var(--jade)" : "var(--accent-gold)",
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {extraActions}
            <button
              type="button"
              onClick={handleSubmitClick}
              disabled={submitDisabled}
              className={cn(
                "btn-crimson !py-2 !text-xs sm:!text-sm",
                met && "!bg-[var(--jade)] hover:!opacity-95",
              )}
              title={chatEmpty ? "Cần ít nhất 1 lượt trả lời từ nhân vật trước khi nộp" : undefined}
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              {met ? "Nộp bài (10/10)" : chatEmpty ? "Chưa có lượt trả lời" : "Nộp bài"}
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmEarly}
        onOpenChange={setConfirmEarly}
        variant="warning"
        title="Chưa đạt yêu cầu tối đa — vẫn nộp bài?"
        description={earlyDescription}
        confirmLabel={`Nộp luôn (~${formatScore(estimatedScore)} điểm)`}
        cancelLabel="Tiếp tục làm"
        isPending={submitting}
        onConfirm={() => {
          setConfirmEarly(false);
          onSubmit();
        }}
      />
    </>
  );
}
