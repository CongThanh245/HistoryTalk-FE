"use client";

import * as React from "react";
import { ArrowUpRight, Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { StaffFormTextarea } from "@/components/staff/staff-form";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, formatDate } from "@/components/saas/saas-ui";
import { apiErrorMessage } from "@/features/saas/hooks-api";
import { useMessageReports, useReviewMessageReport, type ReportViewer } from "@/features/saas/hooks-message-report";
import type { MessageReport, MessageReportReason, MessageReportStatus } from "@/services/message-report.service";
import { cn } from "@/lib/utils/cn";

const PILL = "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[12px] font-semibold";
const PAGE_SIZE = 20;

export const REPORT_REASON_LABELS: Record<MessageReportReason, string> = {
  WRONG_FACT: "Sai kiến thức lịch sử",
  INAPPROPRIATE: "Nội dung không phù hợp",
  TECHNICAL: "Lỗi hiển thị / kỹ thuật",
  OTHER: "Khác",
};

export const REPORT_STATUS_LABELS: Record<MessageReportStatus, string> = {
  PENDING_SCHOOL: "Chờ trường xử lý",
  PENDING_SYSTEM: "Chờ hệ thống xử lý",
  RESOLVED: "Đã xử lý",
  REJECTED: "Không phải lỗi",
};

const REPORT_STATUS_CLASS: Record<MessageReportStatus, string> = {
  PENDING_SCHOOL: "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  PENDING_SYSTEM: "border-[var(--men-lam)] bg-[var(--status-neutral-bg)] text-[var(--men-lam)]",
  RESOLVED: "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
  REJECTED: "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--accent-danger)]",
};

export function MessageReportStatusBadge({ status }: { status: MessageReportStatus }) {
  return <span className={cn(PILL, REPORT_STATUS_CLASS[status])}>{REPORT_STATUS_LABELS[status] ?? status}</span>;
}

/** Status tabs; undefined = every report. The School Admin sees escalated ones as "Chờ hệ thống xử lý". */
const TABS: Record<ReportViewer, (MessageReportStatus | undefined)[]> = {
  MINE: [undefined, "RESOLVED", "REJECTED"],
  SCHOOL_ADMIN: ["PENDING_SCHOOL", "PENDING_SYSTEM", "RESOLVED", "REJECTED"],
  SYSTEM_ADMIN: ["PENDING_SYSTEM", "RESOLVED", "REJECTED"],
};

const tabLabel = (t: MessageReportStatus | undefined) => (t ? REPORT_STATUS_LABELS[t] : "Tất cả");

type Action = "RESOLVE" | "REJECT" | "ESCALATE";

const ROLE_LABELS: Record<string, string> = {
  SCHOOL_STUDENT: "Học sinh",
  TEACHER: "Giáo viên",
  CUSTOMER: "Khách hàng",
};

const ACTION_COPY: Record<Action, { title: string; description: string; confirm: string; done: string }> = {
  RESOLVE: {
    title: "Đánh dấu đã xử lý?",
    description: "Người gửi sẽ thấy báo lỗi đã được xử lý cùng ghi chú của bạn.",
    confirm: "Đã xử lý",
    done: "Đã đánh dấu báo lỗi là đã xử lý",
  },
  REJECT: {
    title: "Đánh dấu không phải lỗi?",
    description: "Dùng khi câu trả lời thực ra không sai. Người gửi sẽ thấy ghi chú của bạn.",
    confirm: "Không phải lỗi",
    done: "Đã đánh dấu báo lỗi là không phải lỗi",
  },
  ESCALATE: {
    title: "Chuyển báo lỗi lên quản trị hệ thống?",
    description: "Dùng khi cần sửa tài liệu hay nhân vật mà trường không tự sửa được. Ghi chú của bạn được gửi kèm.",
    confirm: "Chuyển lên",
    done: "Đã chuyển báo lỗi lên quản trị hệ thống",
  },
};

export function MessageReportList({ viewer, emptyHint }: { viewer: ReportViewer; emptyHint?: string }) {
  const [status, setStatus] = React.useState<MessageReportStatus | undefined>(TABS[viewer][0]);
  // 0-based like every other FE list; withServerPage() turns it into the BE's 1-based `page`
  const [page, setPage] = React.useState(0);
  const query = useMessageReports(viewer, { status, page, limit: PAGE_SIZE });
  const review = useReviewMessageReport(viewer === "SCHOOL_ADMIN" ? "SCHOOL_ADMIN" : "SYSTEM_ADMIN");
  const [target, setTarget] = React.useState<{ report: MessageReport; action: Action } | null>(null);
  const [note, setNote] = React.useState("");

  const rows = query.data?.items ?? [];
  const pendingStatus: MessageReportStatus | null =
    viewer === "SCHOOL_ADMIN" ? "PENDING_SCHOOL" : viewer === "SYSTEM_ADMIN" ? "PENDING_SYSTEM" : null;

  const ask = (report: MessageReport, action: Action) => {
    setNote("");
    setTarget({ report, action });
  };

  const confirm = () => {
    if (!target) return;
    const { report, action } = target;
    review.mutate(
      { id: report.id, payload: { action, note: note.trim() || undefined } },
      {
        onSuccess: () => toast.success(ACTION_COPY[action].done),
        onError: (err) => toast.error(apiErrorMessage(err, "Không xử lý được báo lỗi. Vui lòng thử lại.")),
      },
    );
    setTarget(null);
  };

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Trạng thái báo lỗi" className="flex gap-6 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--border-default)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TABS[viewer].map((t) => (
          <button
            key={t ?? "ALL"}
            type="button"
            role="tab"
            aria-selected={status === t}
            onClick={() => {
              setStatus(t);
              setPage(0);
            }}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-gold)]",
              status === t
                ? "border-[var(--accent-gold)] font-semibold text-content-heading"
                : "border-transparent font-medium text-[var(--text-tertiary)] hover:text-content-heading",
            )}
          >
            {tabLabel(t)}
            {status === t && query.data && <span className="text-xs font-normal tabular-nums text-content-subtle">{query.data.totalElements}</span>}
          </button>
        ))}
      </div>

      {query.isPending ? (
        <p className="flex items-center gap-2 py-6 text-sm text-content-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Đang tải báo lỗi...
        </p>
      ) : query.isError ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 py-6 text-sm">
          <span className="text-[var(--accent-danger)]">{apiErrorMessage(query.error, "Không tải được báo lỗi.")}</span>
          <button type="button" className="btn-line" onClick={() => void query.refetch()}>
            Thử lại
          </button>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          size="sm"
          className="border-0"
          title={status?.startsWith("PENDING") ? "Không có báo lỗi nào đang chờ" : "Chưa có báo lỗi nào"}
          description={emptyHint}
        />
      ) : (
        <ul className="divide-y divide-[var(--border-default)] border-y border-border-card">
          {rows.map((r) => (
            <li key={r.id} className="flex gap-3 py-4">
              <Avatar size="lg" className="mt-0.5 border border-[var(--border-default)]">
                {r.characterImage && <AvatarImage src={r.characterImage} alt="" className="object-cover object-top" />}
                <AvatarFallback className="bg-[var(--accent-gold-active-bg)] text-sm font-semibold text-gold-on-light">
                  {(r.characterName ?? "?").trim().split(/\s+/).pop()?.charAt(0).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-content-heading">{r.characterName ?? "Báo lỗi chung"}</span>
                  <span className="text-xs text-content-muted">· {REPORT_REASON_LABELS[r.reason] ?? r.reason}</span>
                  <span className="text-xs text-content-muted">· {formatDate(r.createdAt)}</span>
                  <MessageReportStatusBadge status={r.status} />
                </div>
                {viewer !== "MINE" && (
                  <p className="text-xs text-content-muted">
                    Người gửi: <b className="text-content-text">{r.reporterName ?? "—"}</b>
                    {r.reporterRole && ` (${ROLE_LABELS[r.reporterRole] ?? r.reporterRole})`}
                    {r.reporterEmail && ` · ${r.reporterEmail}`}
                    {viewer === "SYSTEM_ADMIN" && r.schoolName && ` · ${r.schoolName}`}
                  </p>
                )}
                <p className="text-xs text-content-muted">
                  {sessionLine(r)}
                </p>
                {r.userQuestion && (
                  <p className="text-sm text-content-text">
                    <span className="text-content-muted">Câu hỏi: </span>
                    {r.userQuestion}
                  </p>
                )}
                {r.reportedContent && <ReportedAnswer text={r.reportedContent} />}
                {r.description && (
                  <p className="whitespace-pre-line break-words text-sm text-content-text">
                    <span className="text-content-muted">Mô tả: </span>
                    {r.description}
                  </p>
                )}
                <HandlingTrail r={r} />
              {pendingStatus && r.status === pendingStatus && (
                <div className="flex flex-wrap justify-end gap-2 pt-1.5 [&>button]:min-h-9 [&>button]:px-3.5 [&>button]:text-[13px]">
                  <button type="button" className="btn-line disabled:opacity-60" disabled={review.isPending} onClick={() => ask(r, "REJECT")}>
                    <X className="h-4 w-4" aria-hidden="true" /> Không phải lỗi
                  </button>
                  {viewer === "SCHOOL_ADMIN" && (
                    <button type="button" className="btn-line disabled:opacity-60" disabled={review.isPending} onClick={() => ask(r, "ESCALATE")}>
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" /> Chuyển lên
                    </button>
                  )}
                  <button type="button" className="btn-crimson disabled:opacity-60" disabled={review.isPending} onClick={() => ask(r, "RESOLVE")}>
                    <Check className="h-4 w-4" aria-hidden="true" /> Đã xử lý
                  </button>
                </div>
              )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {query.data && query.data.totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <button type="button" className="btn-line" disabled={!query.data.hasPrevious} onClick={() => setPage((p) => Math.max(0, p - 1))}>
            Trước
          </button>
          <span className="tabular-nums text-content-muted">
            {page + 1} / {query.data.totalPages}
          </span>
          <button type="button" className="btn-line" disabled={!query.data.hasNext} onClick={() => setPage((p) => p + 1)}>
            Sau
          </button>
        </div>
      )}

      <ConfirmDialog
        open={!!target}
        onOpenChange={(o) => !o && setTarget(null)}
        variant={target?.action === "REJECT" ? "warning" : "primary"}
        title={target ? ACTION_COPY[target.action].title : ""}
        description={target ? ACTION_COPY[target.action].description : undefined}
        confirmLabel={target ? ACTION_COPY[target.action].confirm : ""}
        onConfirm={confirm}
      >
        <Field label="Ghi chú" htmlFor="report-note">
          <StaffFormTextarea id="report-note" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className="min-h-[80px] resize-y" />
        </Field>
      </ConfirmDialog>
    </div>
  );
}

/** The reported answer, folded after a few lines so a long answer does not swamp the list. */
function ReportedAnswer({ text }: { text: string }) {
  const [open, setOpen] = React.useState(false);
  const long = text.length > 280;
  return (
    <div className="rounded-sm border border-[var(--border-default)] bg-[var(--status-neutral-bg)] px-3 py-2 text-sm text-content-text">
      <p className={cn("whitespace-pre-line break-words", !open && long && "line-clamp-4")}>{text}</p>
      {long && (
        <button type="button" className="mt-1 text-xs font-semibold text-content-muted underline underline-offset-2" onClick={() => setOpen((o) => !o)}>
          {open ? "Thu gọn" : "Xem đầy đủ"}
        </button>
      )}
    </div>
  );
}

/** Where the report came from: the chat it was sent in (by title when known), or a note that the chat is gone. */
function sessionLine(r: MessageReport) {
  if (!r.sessionId) return "Phiên chat đã bị xoá";
  const chat = r.sessionTitle?.trim() ? `“${r.sessionTitle.trim()}”` : `#${r.sessionId.slice(0, 8)}`;
  return r.messageId ? `Một câu trả lời trong phiên chat ${chat}` : `Báo lỗi chung về phiên chat ${chat}`;
}

function HandlingTrail({ r }: { r: MessageReport }) {
  const lines: string[] = [];
  if (r.escalatedAt) lines.push(`${r.schoolHandledByName ?? "Quản trị trường"} đã chuyển lên hệ thống${r.schoolNote ? `: ${r.schoolNote}` : ""}`);
  else if (r.schoolHandledAt) lines.push(`${r.schoolHandledByName ?? "Quản trị trường"}${r.schoolNote ? `: ${r.schoolNote}` : " đã xử lý"}`);
  if (r.systemHandledAt) lines.push(`${r.systemHandledByName ?? "Quản trị hệ thống"}${r.systemNote ? `: ${r.systemNote}` : " đã xử lý"}`);
  if (!lines.length) return null;
  return (
    <>
      {lines.map((text, i) => (
        <p key={i} className="text-xs text-[var(--text-secondary)]">
          {text}
        </p>
      ))}
    </>
  );
}
