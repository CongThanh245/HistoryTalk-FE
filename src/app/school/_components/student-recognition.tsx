"use client";

import { AlertTriangle, Award, MessageSquare } from "lucide-react";

import { Panel, SectionHeading, formatNumber } from "@/components/saas/saas-ui";
import { formatScore } from "@/components/saas/student-assignment-card";
import { Skeleton } from "@/components/ui/skeleton";
import type { SchoolStudentRecognition } from "@/services/analytics-dashboard.service";

function RecognitionSkeleton() {
  return (
    <div className="space-y-2.5">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

/**
 * Khen thuong va nhac nho hoc sinh toan truong cho School Admin.
 * Hien top hoc sinh cham chi nhat (nop du bai, diem cao, tich cuc dung AI)
 * va nhom hoc sinh can ho tro / phe binh (qua han nhieu, chua nop bai, diem < 5.0).
 */
export function StudentRecognitionPanel({
  diligent,
  attention,
  isPending,
}: {
  diligent: SchoolStudentRecognition[];
  attention: SchoolStudentRecognition[];
  isPending: boolean;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Panel>
        <SectionHeading
          title="Học sinh chăm chỉ nhất (Khen thưởng)"
          description="Xếp theo số bài hoàn thành đúng hạn, điểm trung bình và mức độ học với AI toàn trường."
        />
        {isPending ? (
          <RecognitionSkeleton />
        ) : diligent.length === 0 ? (
          <p className="py-6 text-center text-xs text-content-muted">
            Chưa có học sinh nào hoàn thành bài tập hoặc tương tác AI để xếp hạng.
          </p>
        ) : (
          <ol className="divide-y divide-[var(--border-default)] border-y border-[var(--border-default)]">
            {diligent.map((s, idx) => (
              <li key={s.studentId} className="flex items-center gap-3 py-2.5">
                <span
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-sm text-[11px] font-extrabold text-white"
                  style={{
                    background:
                      idx === 0
                        ? "var(--accent-gold)"
                        : idx === 1
                          ? "var(--text-tertiary)"
                          : idx === 2
                            ? "var(--accent-bronze)"
                            : "var(--content-muted)",
                  }}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    {idx === 0 && <Award className="h-3.5 w-3.5 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />}
                    <span className="truncate text-sm font-semibold text-content-heading">{s.fullName}</span>
                  </div>
                  <p className="truncate text-xs text-content-muted">
                    {s.studentCode || "—"}
                    {s.className ? ` · Lớp ${s.className}` : ""}
                    {s.onTimeAssignments > 0 ? ` · ${formatNumber(s.onTimeAssignments)} đúng hạn` : ""}
                  </p>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <p className="text-xs font-bold text-content-heading">
                    {formatNumber(s.completedAssignments)}/{formatNumber(s.totalAssigned)} bài
                    {s.avgAssignmentScore != null && (
                      <span className="ml-1.5 text-[var(--jade)]">{formatScore(s.avgAssignmentScore)}/10</span>
                    )}
                  </p>
                  <p className="mt-0.5 inline-flex items-center justify-end gap-1 text-[11px] text-content-muted">
                    <MessageSquare className="h-3 w-3 text-[var(--accent-gold)]" aria-hidden="true" />
                    {formatNumber(s.aiMessagesCount)} tin AI
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      <Panel>
        <SectionHeading
          title="Học sinh cần nhắc nhở (Hỗ trợ / Phê bình)"
          description="Các trường hợp có bài quá hạn, chưa nộp bài được giao hoặc điểm trung bình dưới 5,0."
        />
        {isPending ? (
          <RecognitionSkeleton />
        ) : attention.length === 0 ? (
          <p className="py-6 text-center text-xs text-content-muted">
            Không có học sinh nào bị quá hạn hoặc điểm dưới 5,0.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--border-default)] border-y border-[var(--border-default)]">
            {attention.map((s) => {
              const missing = Math.max(0, s.totalAssigned - s.completedAssignments);
              return (
                <li key={s.studentId} className="flex items-center gap-3 py-2.5">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-sm bg-[var(--status-danger-bg)] text-[var(--accent-danger)]">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-content-heading">{s.fullName}</span>
                    <p className="truncate text-xs text-content-muted">
                      {s.studentCode || "—"}
                      {s.className ? ` · Lớp ${s.className}` : ""} · {formatNumber(s.aiMessagesCount)} tin AI
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-1 text-[11px] font-semibold tabular-nums">
                    {s.overduePendingAssignments > 0 && (
                      <span className="rounded-sm bg-[var(--status-danger-bg)] px-2 py-0.5 text-[var(--accent-danger)]">
                        {formatNumber(s.overduePendingAssignments)} quá hạn
                      </span>
                    )}
                    {missing > 0 && s.overduePendingAssignments === 0 && (
                      <span className="rounded-sm bg-[var(--status-warning-bg)] px-2 py-0.5 text-[var(--status-warning)]">
                        {formatNumber(missing)} chưa nộp
                      </span>
                    )}
                    {s.avgAssignmentScore != null && s.avgAssignmentScore < 5 && (
                      <span className="rounded-sm bg-[var(--status-danger-bg)] px-2 py-0.5 text-[var(--accent-danger)]">
                        TB {formatScore(s.avgAssignmentScore)}/10
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
