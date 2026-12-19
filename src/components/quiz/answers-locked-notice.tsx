"use client";

import { LockKeyhole } from "lucide-react";
import { formatVietnamDateTime } from "@/lib/utils/datetime";

/** Replaces the per-question review while classmates can still take the same test. */
export function AnswersLockedNotice({ openAt }: { openAt: Date }) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4">
      <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-content-muted" aria-hidden="true" />
      <div>
        <p className="text-sm font-bold text-content-heading">Đáp án mở sau hạn nộp</p>
        <p className="mt-0.5 text-[13px] text-content-muted">
          Bạn khác trong lớp có thể vẫn đang làm bài này. Đáp án từng câu xem được từ {formatVietnamDateTime(openAt.toISOString())}.
        </p>
      </div>
    </div>
  );
}
