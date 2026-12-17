"use client";

import * as React from "react";
import { Clock } from "lucide-react";

import { StaffFormInput } from "@/components/staff/staff-form";
import { cn } from "@/lib/utils/cn";

export const QUIZ_TIME_LIMIT_MIN_MINUTES = 1;
export const QUIZ_TIME_LIMIT_MAX_MINUTES = 180;
export const QUIZ_TIME_LIMIT_DEFAULT_SECONDS = 15 * 60;
export const QUIZ_TIME_LIMIT_PRESETS = [5, 10, 15, 30, 45, 60, 90] as const;

export function formatMinutesReadable(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} phút`;
  if (m === 0) return `${h} giờ`;
  return `${h} giờ ${m} phút`;
}

export function validateTimeLimitMinutes(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "Nhập thời gian làm bài (1–180 phút).";
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < QUIZ_TIME_LIMIT_MIN_MINUTES) {
    return "Thời gian làm bài tối thiểu là 1 phút.";
  }
  if (num > QUIZ_TIME_LIMIT_MAX_MINUTES) {
    return "Thời gian làm bài tối đa là 180 phút (3 giờ).";
  }
  return null;
}

export interface QuizTimeLimitInputProps {
  id?: string;
  /** Giá trị hiện tại tính bằng giây (null nếu người dùng đang xóa trống/nhập không hợp lệ). */
  valueSeconds: number | null;
  onChangeSeconds: (seconds: number | null) => void;
  disabled?: boolean;
  disabledReason?: string;
  error?: string | null;
  /** Gợi ý mặc định từ bộ đề gốc (dùng trong màn hình Giao bài). */
  defaultFromQuizSeconds?: number | null;
}

/**
 * Bộ chọn thời gian làm bài Quiz chuẩn: các mốc chọn nhanh + ô nhập số phút tùy chỉnh (1–180 phút).
 */
export function QuizTimeLimitInput({
  id = "quiz-time-limit-minutes",
  valueSeconds,
  onChangeSeconds,
  disabled = false,
  disabledReason,
  error,
  defaultFromQuizSeconds,
}: QuizTimeLimitInputProps) {
  const initialMinutes =
    valueSeconds != null && valueSeconds > 0
      ? String(Math.round(valueSeconds / 60))
      : "";
  const [text, setText] = React.useState(initialMinutes);

  // Đồng bộ khi prop valueSeconds thay đổi từ bên ngoài (ví dụ chọn bộ đề khác trong Assignment Wizard)
  React.useEffect(() => {
    if (valueSeconds != null && valueSeconds > 0) {
      const next = String(Math.round(valueSeconds / 60));
      setText((prev) => (Number(prev) === Number(next) && prev.trim() !== "" ? prev : next));
    }
  }, [valueSeconds]);

  const activeMinutes = valueSeconds != null && valueSeconds > 0 ? Math.round(valueSeconds / 60) : null;
  const inlineError = error ?? validateTimeLimitMinutes(text);

  const selectPreset = (mins: number) => {
    if (disabled) return;
    setText(String(mins));
    onChangeSeconds(mins * 60);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setText(next);
    const trimmed = next.trim();
    if (!trimmed) {
      onChangeSeconds(null);
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isInteger(parsed) && parsed >= QUIZ_TIME_LIMIT_MIN_MINUTES && parsed <= QUIZ_TIME_LIMIT_MAX_MINUTES) {
      onChangeSeconds(parsed * 60);
    } else {
      onChangeSeconds(null);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn nhanh thời gian làm bài">
        {QUIZ_TIME_LIMIT_PRESETS.map((mins) => {
          const active = activeMinutes === mins;
          return (
            <button
              key={mins}
              type="button"
              disabled={disabled}
              onClick={() => selectPreset(mins)}
              className={cn(
                "rounded-sm border px-2.5 py-1.5 text-xs font-semibold tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-50",
                active
                  ? "border-[var(--accent-gold)] bg-[var(--accent-gold)] text-white"
                  : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-content-heading hover:border-[var(--text-primary)]",
              )}
            >
              {mins} phút
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative w-32">
          <StaffFormInput
            id={id}
            type="number"
            inputMode="numeric"
            min={QUIZ_TIME_LIMIT_MIN_MINUTES}
            max={QUIZ_TIME_LIMIT_MAX_MINUTES}
            step={1}
            disabled={disabled}
            value={text}
            onChange={handleInputChange}
            placeholder="VD: 15"
            aria-invalid={Boolean(inlineError)}
            className="pr-12 tabular-nums"
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-content-muted">
            phút
          </span>
        </div>

        {activeMinutes != null && activeMinutes >= 60 && !inlineError && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-content-muted">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            = {formatMinutesReadable(activeMinutes)}
          </span>
        )}

        {defaultFromQuizSeconds != null && defaultFromQuizSeconds > 0 && (
          <span className="text-xs text-content-muted">
            Mặc định từ bộ đề: <strong className="text-content-heading">{formatMinutesReadable(Math.round(defaultFromQuizSeconds / 60))}</strong>
          </span>
        )}
      </div>

      {disabled && disabledReason ? (
        <p className="text-xs text-content-muted">{disabledReason}</p>
      ) : inlineError ? (
        <p className="text-xs text-[var(--accent-danger)]">{inlineError}</p>
      ) : (
        <p className="text-xs text-content-muted">
          Từ 1 đến 180 phút (tối đa 3 giờ). Học sinh sẽ thấy đồng hồ đếm ngược và hệ thống tự nộp khi hết giờ.
        </p>
      )}
    </div>
  );
}
