"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Flag, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils/cn";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StaffFormTextarea } from "@/components/staff/staff-form";
import { REPORT_REASON_LABELS } from "@/components/saas/message-report-ui";
import { ROUTES } from "@/constants/routes";
import { apiErrorMessage, apiErrorStatus } from "@/features/saas/hooks-api";
import { useCreateMessageReport } from "@/features/saas/hooks-message-report";
import { chatService } from "@/services/chat.service";
import type { MessageReportReason } from "@/services/message-report.service";

const SAVED_MESSAGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A streamed reply keeps the id the chat gave it ("ai-<time>") until the page reloads the messages. */
const STREAMED_MESSAGE_ID = /^ai-\d+$/;

/** The server's id of a reply that only has the chat's temporary id: the latest saved reply with the same text. */
async function savedReplyId(sessionId: string, content: string): Promise<string | null> {
  const { messages } = await chatService.getMessages(sessionId);
  const text = content.trim();
  const match = [...messages]
    .reverse()
    .find((m) => m.role === "ASSISTANT" && SAVED_MESSAGE_ID.test(m.id) && m.content.trim() === text);
  return match?.id ?? null;
}

const ACK_KEY_PREFIX = "historytalk:ai-notice-ack";

const readAck = (key: string) => {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
};

const writeAck = (key: string) => {
  try {
    window.localStorage.setItem(key, "1");
  } catch {
    // Storage blocked (private mode) — the notice will just show again next time.
  }
};

const subscribeStorage = (onChange: () => void) => {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
};

/** One-line reminder that stays under the chat input at all times. */
export function AiDisclaimerFooter({ className, characterName }: { className?: string; characterName?: string }) {
  const [reporting, setReporting] = useState(false);
  return (
    <>
    <p
      className={cn(
        "flex items-center justify-center gap-1 px-4 pb-2 text-center text-[12px] leading-snug text-content-muted",
        className,
      )}
    >
      <AlertTriangle className="h-3 w-3 shrink-0 text-(--status-warning)" aria-hidden="true" />
      <span>
        Nhân vật do AI nhập vai và có thể sai. Hãy đối chiếu với sách giáo khoa, tư liệu chính thống.{" "}
        <button
          type="button"
          onClick={() => setReporting(true)}
          className="font-semibold underline underline-offset-2 hover:text-content-text"
        >
          Báo lỗi
        </button>
      </span>
    </p>
    <ReportMessageDialog open={reporting} onOpenChange={setReporting} characterName={characterName} />
    </>
  );
}

/**
 * Shown once per user per character before the first conversation, so the student
 * explicitly acknowledges they are talking to an AI role-play, not the real person.
 */
export function AiFirstChatNotice({
  characterId,
  characterName,
  userId,
}: {
  characterId: string;
  characterName: string;
  userId?: string | null;
}) {
  const storageKey = `${ACK_KEY_PREFIX}:${userId ?? "guest"}:${characterId}`;
  // Server snapshot = "acknowledged" so SSR never renders the dialog (no hydration mismatch).
  const acknowledged = useSyncExternalStore(
    subscribeStorage,
    () => readAck(storageKey),
    () => true,
  );
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const open = !acknowledged && dismissedKey !== storageKey;

  const acknowledge = () => {
    writeAck(storageKey);
    setDismissedKey(storageKey);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !next && acknowledge()}>
      <DialogContent className="rounded-sm border border-border-card bg-bg-surface sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="archive-title is-plain flex items-center gap-2 text-xl">
            <AlertTriangle className="h-5 w-5 shrink-0 text-(--status-warning)" aria-hidden="true" />
            Trước khi trò chuyện
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-content-text">
            Bạn sắp trò chuyện với <strong className="text-content-heading">AI nhập vai {characterName}</strong>,
            không phải nhân vật thật.
          </DialogDescription>
        </DialogHeader>

        <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-content-text">
          <li>Lời thoại do AI tạo ra để phục vụ học tập, không phải phát ngôn hay quan điểm thật của nhân vật.</li>
          <li>AI có thể sai về sự kiện, mốc thời gian, số liệu hoặc cách đánh giá.</li>
          <li>Ưu tiên câu trả lời có nguồn trích dẫn và luôn đối chiếu với sách giáo khoa.</li>
          <li>Không chia sẻ thông tin cá nhân (số điện thoại, địa chỉ, mật khẩu) trong cuộc trò chuyện.</li>
          <li>Thấy câu trả lời sai hoặc không phù hợp? Bấm biểu tượng cờ dưới câu trả lời để báo lỗi.</li>
        </ul>

        <DialogFooter>
          <button
            type="button"
            onClick={acknowledge}
            className="w-full rounded-sm border border-accent-gold bg-accent-gold px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:border-accent-bronze hover:bg-accent-bronze"
          >
            Tôi đã hiểu, bắt đầu trò chuyện
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Per-answer report button; it shows "Đã báo lỗi" for the rest of the visit once the answer has been reported.
 * The server lets the answer be reported again after that report is closed, since a fix may not have worked.
 */
export function ReportAnswerButton({
  messageId,
  sessionId,
  characterName,
  content,
}: {
  messageId: string;
  sessionId: string;
  characterName: string;
  content: string;
}) {
  const [open, setOpen] = useState(false);
  const [reported, setReported] = useState(false);
  // The bubble still streaming and voice-call drafts have no saved reply behind them yet
  if (!SAVED_MESSAGE_ID.test(messageId) && !STREAMED_MESSAGE_ID.test(messageId)) return null;

  if (reported) {
    return (
      <span className="inline-flex items-center gap-1 text-[12px] tracking-[0.06em] text-content-muted">
        <Flag className="h-3 w-3 fill-current" aria-hidden="true" />
        Đã báo lỗi
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Báo lỗi câu trả lời này"
        title="Báo lỗi câu trả lời này"
        className="inline-flex items-center gap-1 text-[12px] tracking-[0.06em] text-content-muted transition-colors hover:text-(--status-warning)"
      >
        <Flag className="h-3 w-3" aria-hidden="true" />
        Báo lỗi
      </button>
      <ReportMessageDialog
        open={open}
        onOpenChange={setOpen}
        messageId={messageId}
        sessionId={sessionId}
        characterName={characterName}
        content={content}
        onReported={() => setReported(true)}
      />
    </>
  );
}

const REASONS = Object.keys(REPORT_REASON_LABELS) as MessageReportReason[];

/**
 * Sends a report to the people who can act on it: a student's or teacher's goes to their School Admin, a
 * customer's to the System Admin. Without a messageId it is a report about the chat as a whole.
 */
export function ReportMessageDialog({
  open,
  onOpenChange,
  messageId,
  sessionId,
  characterName,
  content,
  onReported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  messageId?: string;
  /** Needed to find the saved id of a reply that was just streamed. */
  sessionId?: string;
  characterName?: string;
  content?: string;
  onReported?: () => void;
}) {
  const router = useRouter();
  const create = useCreateMessageReport();
  const [reason, setReason] = useState<MessageReportReason>("WRONG_FACT");
  const [description, setDescription] = useState("");
  const [resolving, setResolving] = useState(false);
  const sending = create.isPending || resolving;
  // A general report has no answer to point at, so it needs the user's own words
  const missingDescription = !messageId && !description.trim();

  const close = (next: boolean) => {
    if (!next) {
      setReason("WRONG_FACT");
      setDescription("");
    }
    onOpenChange(next);
  };

  const submit = async () => {
    if (missingDescription) return;
    let id = messageId;
    if (id && !SAVED_MESSAGE_ID.test(id)) {
      setResolving(true);
      try {
        id = sessionId && content ? ((await savedReplyId(sessionId, content)) ?? undefined) : undefined;
      } catch {
        id = undefined;
      } finally {
        setResolving(false);
      }
      if (!id) {
        toast.error("Câu trả lời đang được lưu. Vui lòng thử lại sau giây lát.");
        return;
      }
    }
    create.mutate(
      { messageId: id, reason, description: description.trim() || undefined },
      {
        onSuccess: (report) => {
          onReported?.();
          close(false);
          toast.success(
            report.status === "PENDING_SCHOOL"
              ? "Đã gửi báo lỗi tới quản trị trường. Cảm ơn bạn!"
              : "Đã gửi báo lỗi tới quản trị hệ thống. Cảm ơn bạn!",
            { action: { label: "Xem báo lỗi", onClick: () => router.push(ROUTES.MY_REPORTS) } },
          );
        },
        onError: (err) => {
          if (apiErrorStatus(err) === 409) {
            onReported?.();
            close(false);
            // Only an open report blocks a new one; once it is closed the answer can be reported again
            toast.info(apiErrorMessage(err, "Báo lỗi trước của bạn cho câu trả lời này vẫn đang chờ xử lý."));
            return;
          }
          toast.error(apiErrorMessage(err, "Không gửi được báo lỗi. Vui lòng thử lại."));
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="rounded-sm border border-border-card bg-bg-surface sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="archive-title is-plain flex items-center gap-2 text-xl">
            <Flag className="h-5 w-5 shrink-0 text-(--status-warning)" aria-hidden="true" />
            {messageId ? "Báo lỗi câu trả lời" : "Báo lỗi cuộc trò chuyện"}
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-content-text">
            Báo lỗi được gửi tới quản trị viên để kiểm tra và sửa tư liệu của nhân vật.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {content && (
            <div className="max-h-32 overflow-y-auto rounded-sm border border-[var(--border-default)] bg-[var(--status-neutral-bg)] px-3 py-2 text-sm text-content-text">
              {characterName && <p className="mb-1 text-xs font-semibold text-content-muted">{characterName}</p>}
              <p className="whitespace-pre-line break-words">{content}</p>
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold text-content-heading">Loại lỗi</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {REASONS.map((r) => (
                <label
                  key={r}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded-sm border px-3 py-2 text-sm transition-colors",
                    reason === r
                      ? "border-[var(--accent-gold)] bg-[var(--status-warning-bg)] font-semibold text-content-heading"
                      : "border-[var(--border-default)] text-content-text hover:border-[var(--border-strong)]",
                  )}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    value={r}
                    checked={reason === r}
                    onChange={() => setReason(r)}
                    className="accent-[var(--accent-gold)]"
                  />
                  {REPORT_REASON_LABELS[r]}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="space-y-1.5">
            <label htmlFor="report-description" className="text-sm font-semibold text-content-heading">
              Mô tả {messageId ? <span className="font-normal text-content-muted">(không bắt buộc)</span> : <span className="text-[var(--accent-danger)]">*</span>}
            </label>
            <StaffFormTextarea
              id="report-description"
              value={description}
              maxLength={1000}
              placeholder={messageId ? "Ví dụ: Ngô Quyền sinh năm 898, không phải năm 1000." : "Mô tả lỗi bạn gặp khi trò chuyện."}
              onChange={(e) => setDescription(e.target.value)}
              className="min-h-[90px] resize-y"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <button type="button" className="btn-line" onClick={() => close(false)} disabled={sending}>
            Hủy
          </button>
          <button
            type="button"
            className="btn-crimson disabled:opacity-60"
            onClick={submit}
            disabled={sending || missingDescription}
          >
            {sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Gửi báo lỗi
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
