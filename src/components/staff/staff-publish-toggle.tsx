"use client";

import * as React from "react";
import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { cn } from "@/lib/utils/cn";

interface StaffPublishToggleProps {
  isPublished: boolean;
  /** Disables the switch entirely (e.g. not in editing mode) */
  disabled?: boolean;
  /** Whether the entity currently meets the requirements to be published */
  canPublish?: boolean;
  /** Shown instead of the default description when canPublish is false */
  blockedMessage?: string;
  /** Noun used in the confirm-dialog copy, e.g. "nhân vật", "sự kiện lịch sử", "quiz" */
  entityLabel?: string;
  onPublish: () => void;
  /** `saveChanges`: the author ticked "Lưu luôn các thay đổi" (only offered when `unsavedChanges`). */
  onUnpublish: (opts?: { saveChanges: boolean }) => void;
  /** The form has edits not saved yet: hiding asks whether to save them too (ticked by default). */
  unsavedChanges?: boolean;
  /** Fired when the user tries to publish while canPublish is false */
  onBlockedAttempt?: () => void;
  /** Smaller variant with no description text, for embedding in a page header */
  compact?: boolean;
  /**
   * Who sees it once published. HistoryTalk content is public ("người dùng"); a school's content only reaches its
   * students, so its editors say so instead of "công khai cho người dùng".
   */
  audience?: string;
  className?: string;
}

/**
 * Shared publish/unpublish switch for staff detail forms (characters,
 * historical contexts, quizzes, ...). Always confirms before switching in
 * either direction, since turning publish off immediately hides the entity
 * from end users just as turning it on immediately exposes it.
 */
export function StaffPublishToggle({
  isPublished,
  disabled = false,
  canPublish = true,
  blockedMessage,
  entityLabel = "nội dung",
  onPublish,
  onUnpublish,
  onBlockedAttempt,
  compact = false,
  className,
  audience,
  unsavedChanges = false,
}: StaffPublishToggleProps) {
  const shownTo = audience ? `cho ${audience}` : "công khai cho người dùng";
  const hiddenFrom = audience ?? "người dùng";
  const [pendingAction, setPendingAction] = React.useState<"publish" | "unpublish" | null>(null);
  const [saveChanges, setSaveChanges] = React.useState(true);
  // The dialog keeps its text while it fades out: reading pendingAction (null once closed) flashed the
  // "xuất bản" wording after "Hủy" on the hide dialog.
  const [shownAction, setShownAction] = React.useState<"publish" | "unpublish">("publish");
  if (pendingAction && pendingAction !== shownAction) setShownAction(pendingAction);

  const handleConfirm = () => {
    if (pendingAction === "publish") onPublish();
    if (pendingAction === "unpublish") onUnpublish(unsavedChanges ? { saveChanges } : undefined);
    setPendingAction(null);
  };

  const showBlocked = !isPublished && !canPublish;

  return (
    <>
      <div
        className={cn(
          "flex items-center gap-3 rounded-sm border transition-colors",
          compact ? "py-1.5 px-3" : "justify-between py-3 px-4",
          isPublished
            ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)]"
            : showBlocked
              ? "border-[var(--border-strong)] bg-[var(--status-neutral-bg)]"
              : "border-card-light-border bg-[var(--status-neutral-bg)]",
          className,
        )}
      >
        <div className={compact ? undefined : "flex-1"}>
          <p
            className={cn(
              "font-semibold",
              compact ? "text-xs" : "text-sm",
              isPublished ? "text-[var(--status-success)]" : showBlocked ? "text-[var(--text-tertiary)]" : "text-content-heading",
            )}
          >
            {isPublished ? "Đã xuất bản" : "Chưa xuất bản"}
          </p>
          {!compact && (
            <p className="text-xs mt-0.5 text-content-muted">
              {showBlocked
                ? (blockedMessage ?? "⚠ Cần hoàn tất thông tin bắt buộc trước khi xuất bản.")
                : isPublished
                  ? `${entityLabel.charAt(0).toUpperCase()}${entityLabel.slice(1)} đang hiển thị ${shownTo}.`
                  : `Bật để hiển thị ${entityLabel} ${shownTo}.`}
            </p>
          )}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isPublished}
          onClick={() => {
            if (disabled) return;
            if (!isPublished) {
              if (!canPublish) {
                onBlockedAttempt?.();
                return;
              }
              setPendingAction("publish");
            } else {
              setSaveChanges(true);
              setPendingAction("unpublish");
            }
          }}
          disabled={disabled}
          className={cn(
            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed",
            isPublished ? "bg-[var(--status-success)]" : "bg-[var(--border-strong)]",
          )}
        >
          <span
            className="pointer-events-none block h-5 w-5 rounded-full bg-white transition-transform"
            style={{
              transform: isPublished ? "translateX(20px)" : "translateX(0)",
            }}
          />
        </button>
      </div>

      <ConfirmDialog
        open={pendingAction !== null}
        onOpenChange={(open) => !open && setPendingAction(null)}
        title={shownAction === "unpublish" ? `Ẩn ${entityLabel} khỏi ${hiddenFrom}?` : `Xác nhận xuất bản ${entityLabel}?`}
        description={
          shownAction === "unpublish"
            ? `Thao tác này sẽ ẩn ${entityLabel} khỏi ${hiddenFrom}. Bạn có thể xuất bản lại bất cứ lúc nào.`
            : `Khi xuất bản, ${entityLabel} này sẽ được hiển thị ${shownTo}.`
        }
        confirmLabel={shownAction === "unpublish" ? (audience ? "Ẩn với học sinh" : "Ẩn khỏi người dùng") : "Đồng ý, xuất bản"}
        variant={shownAction === "unpublish" ? "warning" : "primary"}
        onConfirm={handleConfirm}
      >
        {shownAction === "unpublish" && unsavedChanges && (
          <label className="flex cursor-pointer items-start gap-2 rounded-sm border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--accent-gold)]" checked={saveChanges} onChange={(e) => setSaveChanges(e.target.checked)} />
            <span>
              <span className="font-semibold text-content-heading">Lưu luôn các thay đổi bạn vừa sửa</span>
              <span className="block text-xs text-content-muted">Bỏ chọn thì chỉ ẩn; phần vừa sửa vẫn còn trên form, bấm «Lưu thay đổi» sau cũng được.</span>
            </span>
          </label>
        )}
      </ConfirmDialog>
    </>
  );
}
