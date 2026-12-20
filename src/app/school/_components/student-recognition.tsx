"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, Award, BookCheck, ChevronDown, ChevronRight, ChevronUp, Coins, Mail, MessageSquare, Sparkles, UserCheck } from "lucide-react";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Panel, SearchInput, SectionHeading, formatNumber, normalizeText } from "@/components/saas/saas-ui";
import { formatScore } from "@/components/saas/student-assignment-card";
import { Skeleton } from "@/components/ui/skeleton";
import { ROUTES } from "@/constants/routes";
import { cn } from "@/lib/utils/cn";
import type { SchoolStudentRecognition } from "@/services/analytics-dashboard.service";

type LeaderboardCriterion = "score" | "diligence" | "ai";
type AttentionFilter = "ALL" | "OVERDUE" | "LOW_SCORE";

const INITIAL_LIMIT = 8;

const CRITERION_META: { value: LeaderboardCriterion; label: string; hint: string }[] = [
  { value: "score", label: "Điểm số", hint: "Xếp riêng theo điểm trung bình bài tập (thang 10) toàn trường." },
  { value: "diligence", label: "Chăm chỉ", hint: "Xếp riêng theo tỷ lệ hoàn thành bài và số bài nộp đúng hạn." },
  { value: "ai", label: "Tương tác AI", hint: "Xếp riêng theo mức độ chủ động học tập với nhân vật AI." },
];

function RecognitionSkeleton() {
  return (
    <div className="space-y-2.5">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

function completionRate(s: SchoolStudentRecognition): number {
  return s.totalAssigned > 0 ? s.completedAssignments / s.totalAssigned : 0;
}

function matchesQuery(s: SchoolStudentRecognition, q: string): boolean {
  if (!q) return true;
  return normalizeText(`${s.fullName} ${s.studentCode ?? ""} ${s.className ?? ""} ${s.email ?? ""}`).includes(q);
}

/**
 * Bảng xếp hạng học sinh & nhóm cần nhắc nhở cho School Admin (/school):
 * - Tách riêng tiêu chí xếp hạng (Điểm số / Chăm chỉ / Tương tác AI), không gộp cứng làm 1.
 * - Có ô tìm kiếm, nút mở rộng xem toàn bộ danh sách phía dưới top 8.
 * - Click từng học sinh để mở modal xem thông tin & số liệu học tập chi tiết.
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
  const [criterion, setCriterion] = React.useState<LeaderboardCriterion>("score");
  const [rankSearch, setRankSearch] = React.useState("");
  const [rankExpanded, setRankExpanded] = React.useState(false);

  const [attentionFilter, setAttentionFilter] = React.useState<AttentionFilter>("ALL");
  const [attentionSearch, setAttentionSearch] = React.useState("");
  const [attentionExpanded, setAttentionExpanded] = React.useState(false);

  const [selected, setSelected] = React.useState<SchoolStudentRecognition | null>(null);

  const rankedList = React.useMemo(() => {
    const q = normalizeText(rankSearch);
    const list = diligent.filter((s) => {
      if (!matchesQuery(s, q)) return false;
      if (criterion === "score") return s.avgAssignmentScore != null;
      if (criterion === "diligence") return s.completedAssignments > 0;
      return s.aiMessagesCount > 0 || s.tokensUsedTotal > 0;
    });

    list.sort((a, b) => {
      if (criterion === "score") {
        return (
          (b.avgAssignmentScore ?? -1) - (a.avgAssignmentScore ?? -1) ||
          completionRate(b) - completionRate(a) ||
          b.completedAssignments - a.completedAssignments ||
          b.onTimeAssignments - a.onTimeAssignments
        );
      }
      if (criterion === "diligence") {
        return (
          completionRate(b) - completionRate(a) ||
          b.onTimeAssignments - a.onTimeAssignments ||
          b.completedAssignments - a.completedAssignments ||
          (b.avgAssignmentScore ?? -1) - (a.avgAssignmentScore ?? -1)
        );
      }
      return (
        b.aiMessagesCount - a.aiMessagesCount ||
        b.tokensUsedTotal - a.tokensUsedTotal ||
        b.completedAssignments - a.completedAssignments
      );
    });
    return list;
  }, [diligent, criterion, rankSearch]);

  const visibleRanked = rankExpanded || rankSearch.trim() ? rankedList : rankedList.slice(0, INITIAL_LIMIT);
  const rankHiddenCount = Math.max(0, rankedList.length - visibleRanked.length);

  const attentionCounts = React.useMemo(() => {
    let overdue = 0;
    let lowScore = 0;
    for (const s of attention) {
      if (s.overduePendingAssignments > 0) overdue++;
      if (s.avgAssignmentScore != null && s.avgAssignmentScore < 5) lowScore++;
    }
    return { all: attention.length, overdue, lowScore };
  }, [attention]);

  const filteredAttention = React.useMemo(() => {
    const q = normalizeText(attentionSearch);
    return attention.filter((s) => {
      if (!matchesQuery(s, q)) return false;
      if (attentionFilter === "OVERDUE") return s.overduePendingAssignments > 0;
      if (attentionFilter === "LOW_SCORE") return s.avgAssignmentScore != null && s.avgAssignmentScore < 5;
      return true;
    });
  }, [attention, attentionFilter, attentionSearch]);

  const visibleAttention =
    attentionExpanded || attentionSearch.trim() ? filteredAttention : filteredAttention.slice(0, INITIAL_LIMIT);
  const attentionHiddenCount = Math.max(0, filteredAttention.length - visibleAttention.length);

  const activeCriterionMeta = CRITERION_META.find((c) => c.value === criterion) ?? CRITERION_META[0];

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <SectionHeading title="Bảng xếp hạng học sinh (Khen thưởng)" description={activeCriterionMeta.hint} />
            <div className="flex shrink-0 flex-wrap gap-1.5" role="tablist" aria-label="Tiêu chí xếp hạng học sinh">
              {CRITERION_META.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="tab"
                  aria-selected={criterion === c.value}
                  onClick={() => {
                    setCriterion(c.value);
                    setRankExpanded(false);
                  }}
                  className={cn(
                    "min-h-8 rounded-sm border px-2.5 text-xs font-semibold transition-colors",
                    criterion === c.value
                      ? "border-[var(--accent-gold)] bg-[var(--accent-gold)] text-white"
                      : "border-[var(--border-default)] bg-[var(--bg-surface)] text-content-muted hover:border-[var(--border-strong)] hover:text-content-heading",
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <SearchInput
              value={rankSearch}
              onChange={(v) => {
                setRankSearch(v);
                setRankExpanded(false);
              }}
              placeholder="Tìm tên, mã HS, lớp..."
              className="sm:w-64"
            />
            {!isPending && rankedList.length > 0 && (
              <span className="text-xs tabular-nums text-content-muted">
                Hiển thị {formatNumber(visibleRanked.length)} / {formatNumber(rankedList.length)} học sinh
              </span>
            )}
          </div>

          {isPending ? (
            <RecognitionSkeleton />
          ) : rankedList.length === 0 ? (
            <p className="py-6 text-center text-xs text-content-muted">
              Chưa có học sinh nào phù hợp với tiêu chí xếp hạng này.
            </p>
          ) : (
            <>
              <ol className="divide-y divide-[var(--border-default)] border-y border-[var(--border-default)]">
                {visibleRanked.map((s, idx) => {
                  const pct = s.totalAssigned > 0 ? Math.round((s.completedAssignments / s.totalAssigned) * 100) : 0;
                  return (
                    <li key={s.studentId}>
                      <button
                        type="button"
                        onClick={() => setSelected(s)}
                        className="flex w-full items-center gap-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-elevated)]"
                      >
                        <span
                          className="grid h-6 w-6 shrink-0 place-items-center rounded-sm text-[12px] font-extrabold text-white"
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
                            {idx === 0 && (
                              <Award className="h-3.5 w-3.5 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
                            )}
                            <span className="truncate text-sm font-semibold text-content-heading">{s.fullName}</span>
                          </div>
                          <p className="truncate text-xs text-content-muted">
                            {s.studentCode || "—"}
                            {s.className ? ` · Lớp ${s.className}` : ""}
                            {criterion === "ai" && s.avgAssignmentScore != null
                              ? ` · TB ${formatScore(s.avgAssignmentScore)}/10`
                              : s.onTimeAssignments > 0
                                ? ` · ${formatNumber(s.onTimeAssignments)} đúng hạn`
                                : ""}
                          </p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          {criterion === "score" && (
                            <>
                              <p className="text-sm font-bold text-[var(--jade)]">
                                {s.avgAssignmentScore != null ? `${formatScore(s.avgAssignmentScore)}/10` : "—"}
                              </p>
                              <p className="text-[12px] text-content-muted">
                                {formatNumber(s.completedAssignments)}/{formatNumber(s.totalAssigned)} bài
                              </p>
                            </>
                          )}
                          {criterion === "diligence" && (
                            <>
                              <p className="text-xs font-bold text-content-heading">
                                {formatNumber(s.completedAssignments)}/{formatNumber(s.totalAssigned)} bài{" "}
                                <span className="text-[var(--jade)]">({pct}%)</span>
                              </p>
                              <p className="text-[12px] text-content-muted">
                                {s.avgAssignmentScore != null ? `TB ${formatScore(s.avgAssignmentScore)}/10` : "Chưa có điểm"}
                              </p>
                            </>
                          )}
                          {criterion === "ai" && (
                            <>
                              <p className="inline-flex items-center justify-end gap-1 text-xs font-bold text-content-heading">
                                <MessageSquare className="h-3 w-3 text-[var(--accent-gold)]" aria-hidden="true" />
                                {formatNumber(s.aiMessagesCount)} tin AI
                              </p>
                              <p className="text-[12px] text-[var(--accent-gold)]">
                                {formatNumber(s.tokensUsedTotal)} token
                              </p>
                            </>
                          )}
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-content-muted" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ol>

              {rankedList.length > INITIAL_LIMIT && !rankSearch.trim() && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setRankExpanded((v) => !v)}
                    className="btn-line min-h-8 gap-1.5 px-3 text-xs"
                  >
                    {rankExpanded ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> Thu gọn về Top {INITIAL_LIMIT}
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> Xem thêm (+{formatNumber(rankHiddenCount)} học sinh)
                      </>
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </Panel>

        <Panel className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <SectionHeading
              title="Học sinh cần nhắc nhở (Hỗ trợ / Phê bình)"
              description="Bao gồm học sinh có bài quá hạn, chưa làm bài tập được giao nào hoặc điểm TB dưới 5,0."
            />
            <div className="flex shrink-0 flex-wrap gap-1.5" role="tablist" aria-label="Lọc học sinh cần nhắc nhở">
              {(
                [
                  { value: "ALL", label: `Tất cả (${formatNumber(attentionCounts.all)})` },
                  { value: "OVERDUE", label: `Quá hạn (${formatNumber(attentionCounts.overdue)})` },
                  { value: "LOW_SCORE", label: `Dưới 5,0 (${formatNumber(attentionCounts.lowScore)})` },
                ] as { value: AttentionFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.value}
                  type="button"
                  role="tab"
                  aria-selected={attentionFilter === f.value}
                  onClick={() => {
                    setAttentionFilter(f.value);
                    setAttentionExpanded(false);
                  }}
                  className={cn(
                    "min-h-8 rounded-sm border px-2.5 text-xs font-semibold transition-colors",
                    attentionFilter === f.value
                      ? "border-[var(--accent-danger)] bg-[var(--accent-danger)] text-white"
                      : "border-[var(--border-default)] bg-[var(--bg-surface)] text-content-muted hover:border-[var(--border-strong)] hover:text-content-heading",
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <SearchInput
              value={attentionSearch}
              onChange={(v) => {
                setAttentionSearch(v);
                setAttentionExpanded(false);
              }}
              placeholder="Tìm tên, mã HS, lớp..."
              className="sm:w-64"
            />
            {!isPending && filteredAttention.length > 0 && (
              <span className="text-xs tabular-nums text-content-muted">
                Hiển thị {formatNumber(visibleAttention.length)} / {formatNumber(filteredAttention.length)} học sinh
              </span>
            )}
          </div>

          {isPending ? (
            <RecognitionSkeleton />
          ) : filteredAttention.length === 0 ? (
            <p className="py-6 text-center text-xs text-content-muted">
              Không có học sinh nào phù hợp với điều kiện lọc hiện tại.
            </p>
          ) : (
            <>
              <ul className="divide-y divide-[var(--border-default)] border-y border-[var(--border-default)]">
                {visibleAttention.map((s) => {
                  const missing = Math.max(0, s.totalAssigned - s.completedAssignments);
                  return (
                    <li key={s.studentId}>
                      <button
                        type="button"
                        onClick={() => setSelected(s)}
                        className="flex w-full items-center gap-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-elevated)]"
                      >
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-sm bg-[var(--status-danger-bg)] text-[var(--accent-danger)]">
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-content-heading">{s.fullName}</span>
                          <p className="truncate text-xs text-content-muted">
                            {s.studentCode || "—"}
                            {s.className ? ` · Lớp ${s.className}` : ""} · {formatNumber(s.completedAssignments)}/{formatNumber(s.totalAssigned)} bài
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap justify-end gap-1 text-[12px] font-semibold tabular-nums">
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
                        <ChevronRight className="h-4 w-4 shrink-0 text-content-muted" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>

              {filteredAttention.length > INITIAL_LIMIT && !attentionSearch.trim() && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setAttentionExpanded((v) => !v)}
                    className="btn-line min-h-8 gap-1.5 px-3 text-xs"
                  >
                    {attentionExpanded ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> Thu gọn về {INITIAL_LIMIT} học sinh
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> Xem thêm (+{formatNumber(attentionHiddenCount)} học sinh)
                      </>
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </Panel>
      </div>

      <StudentRecognitionDetailDialog student={selected} onOpenChange={(open) => !open && setSelected(null)} />
    </>
  );
}

function StudentRecognitionDetailDialog({
  student,
  onOpenChange,
}: {
  student: SchoolStudentRecognition | null;
  onOpenChange: (open: boolean) => void;
}) {
  if (!student) {
    return (
      <Dialog open={false} onOpenChange={onOpenChange}>
        <DialogContent className="rounded-xl" />
      </Dialog>
    );
  }

  const missing = Math.max(0, student.totalAssigned - student.completedAssignments);
  const completionPct = student.totalAssigned > 0 ? Math.round((student.completedAssignments / student.totalAssigned) * 100) : 0;
  const needsSupport =
    student.overduePendingAssignments > 0 ||
    (student.totalAssigned > 0 && student.completedAssignments === 0) ||
    (student.avgAssignmentScore != null && student.avgAssignmentScore < 5);

  return (
    <Dialog open={!!student} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-[var(--accent-gold)]" aria-hidden="true" />
            <span>{student.fullName}</span>
          </DialogTitle>
          <DialogDescription>
            Mã HS: <span className="font-mono font-semibold text-content-heading">{student.studentCode || "—"}</span>
            {student.className ? ` · Lớp ${student.className}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-2.5 text-xs">
            <div className="flex min-w-0 items-center gap-2 text-content-muted">
              <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{student.email || student.userName || "Chưa có email"}</span>
            </div>
            {student.classroomId && (
              <Link
                href={ROUTES.SCHOOL.CLASS_DETAIL(student.classroomId)}
                className="archive-link shrink-0 text-xs"
                onClick={() => onOpenChange(false)}
              >
                Mở lớp {student.className ?? ""} <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-sm border border-[var(--border-default)] p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-content-muted">
                <Award className="h-3.5 w-3.5 text-[var(--jade)]" aria-hidden="true" /> Điểm TB bài tập
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-content-heading">
                {student.avgAssignmentScore != null ? `${formatScore(student.avgAssignmentScore)}/10` : "—"}
              </p>
              <p className="text-[12px] text-content-muted">Chấm tự động thang điểm 10</p>
            </div>

            <div className="rounded-sm border border-[var(--border-default)] p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-content-muted">
                <BookCheck className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" /> Tiến độ nộp bài
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-content-heading">
                {formatNumber(student.completedAssignments)}/{formatNumber(student.totalAssigned)}{" "}
                <span className="text-sm font-semibold text-[var(--jade)]">({completionPct}%)</span>
              </p>
              <p className="text-[12px] text-content-muted tabular-nums">
                {formatNumber(student.onTimeAssignments)} đúng hạn · {formatNumber(student.lateAssignments ?? 0)} muộn ·{" "}
                {formatNumber(missing)} chưa nộp
              </p>
            </div>

            <div className="rounded-sm border border-[var(--border-default)] p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-content-muted">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" /> Quiz đã làm
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-content-heading">
                {formatNumber(student.quizzesAttempted ?? 0)}{" "}
                <span className="text-sm font-normal text-content-muted">lượt</span>
              </p>
              <p className="text-[12px] text-content-muted tabular-nums">
                {student.avgQuizScore != null ? `Điểm TB quiz: ${formatScore(student.avgQuizScore)}/10` : "Chưa có lượt quiz hoàn thành"}
              </p>
            </div>

            <div className="rounded-sm border border-[var(--border-default)] p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-content-muted">
                <Coins className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" /> Tương tác AI
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-content-heading">
                {formatNumber(student.aiMessagesCount)}{" "}
                <span className="text-sm font-normal text-content-muted">tin nhắn</span>
              </p>
              <p className="text-[12px] text-content-muted tabular-nums">
                Đã dùng {formatNumber(student.tokensUsedTotal)} token
              </p>
            </div>
          </div>

          <div
            className={cn(
              "rounded-sm border px-3 py-2.5 text-xs",
              needsSupport
                ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--accent-danger)]"
                : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
            )}
          >
            {needsSupport ? (
              <p className="font-semibold">
                Cần nhắc nhở / hỗ trợ: {student.overduePendingAssignments > 0 ? `${formatNumber(student.overduePendingAssignments)} bài đã quá hạn; ` : ""}
                {student.totalAssigned > 0 && student.completedAssignments === 0 ? "chưa hoàn thành bài tập nào; " : ""}
                {student.avgAssignmentScore != null && student.avgAssignmentScore < 5
                  ? `điểm trung bình hiện đạt ${formatScore(student.avgAssignmentScore)}/10 (< 5,0).`
                  : ""}
              </p>
            ) : (
              <p className="font-semibold">
                Học tập tích cực: hoàn thành {completionPct}% bài được giao và không có bài tập quá hạn.
              </p>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
