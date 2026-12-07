"use client";

import * as React from "react";
import { History as HistoryIcon, Loader2 as Loader2Icon, MessageCircleMore as ChatCircleDotsIcon, Plus as PlusIcon, X } from "lucide-react";
import { ChatMain } from "@/components/chat/chat-main";
import { ExamStartDialog } from "@/components/chat/exam-start-dialog";
import { cn } from "@/lib/utils/cn";
import { formatVietnamDateTime } from "@/lib/utils/datetime";
import { CHAT_MODE_LABELS, type ChatCharacter, type ChatSession } from "@/services/chat.service";

/** State of a test chat that can run; the parent owns the sessions (each screen starts them its own way). */
export type TestChatState = {
  character: ChatCharacter;
  contextId: string;
  sessions: ChatSession[];
  sessionId: string | null;
  mode: "CHAT" | "EXAM";
  creating: boolean;
  startingExam: boolean;
  initializingLabel?: string;
  onNew: () => void;
  onSelect: (id: string) => void;
  onSessionCreated: (id: string) => void;
  onInterview: () => void;
  onStartExam: (questionCount: number) => void;
};

/**
 * "Thử trò chuyện" — the right half of a character editor, shared by the Content Admin and the teacher:
 * session picker, Phỏng vấn / Vấn đáp, the student chat itself, or an empty state while the chat cannot run yet.
 */
export function TestChatPanel({
  chat,
  emptyTitle = "Hệ thống đối thoại chưa khởi tạo",
  emptyText,
  onClose,
  className,
}: {
  /** null: the chat cannot run yet (character not created, no linked context…); `emptyText` says why. */
  chat: TestChatState | null;
  emptyTitle?: string;
  emptyText: string;
  onClose?: () => void;
  className?: string;
}) {
  const [examDialogOpen, setExamDialogOpen] = React.useState(false);

  return (
    <div className={cn("relative flex min-w-0 flex-1 flex-col bg-[var(--bg-app)]", className)}>
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--border-default)] bg-[var(--bg-main)] px-6 py-2.5">
        <ChatCircleDotsIcon className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
        <p className="whitespace-nowrap text-sm font-semibold text-[var(--content-heading)]">Thử trò chuyện</p>
        <p className="hidden truncate text-xs text-[var(--content-muted)] lg:block">· Kiểm tra cách nhân vật trả lời theo nội dung đã lưu</p>
        {chat && (
          <TestSessionControls
            sessions={chat.sessions}
            activeId={chat.sessionId}
            creating={chat.creating}
            disabled={chat.startingExam}
            onNew={chat.onNew}
            onSelect={chat.onSelect}
          />
        )}
        {chat && (
          <div className="flex shrink-0 overflow-hidden rounded-sm border border-[var(--border-strong)]" role="group" aria-label="Chế độ thử">
            {(["CHAT", "EXAM"] as const).map((mode) => {
              const active = (chat.startingExam ? "EXAM" : chat.mode) === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  disabled={chat.startingExam}
                  title={mode === "CHAT" ? "Bạn hỏi, nhân vật trả lời" : "Nhân vật hỏi, chấm và cho điểm"}
                  onClick={() => (mode === "CHAT" ? chat.onInterview() : setExamDialogOpen(true))}
                  className={cn(
                    "px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-60",
                    active ? "bg-[var(--text-primary)] text-[var(--text-inverse)]" : "text-[var(--content-heading)] hover:bg-[var(--status-neutral-bg)]",
                  )}
                >
                  {CHAT_MODE_LABELS[mode]}
                </button>
              );
            })}
          </div>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thử trò chuyện"
            className={cn(
              "grid h-7 w-7 shrink-0 place-items-center rounded-sm text-[var(--content-muted)] hover:bg-[var(--status-neutral-bg)] hover:text-[var(--content-heading)]",
              !chat && "ml-auto",
            )}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {chat && (
        <ExamStartDialog
          open={examDialogOpen}
          characterName={chat.character.name}
          onOpenChange={setExamDialogOpen}
          onStart={chat.onStartExam}
        />
      )}

      {chat ? (
        <ChatMain
          character={chat.character}
          contextId={chat.contextId}
          sessionId={chat.sessionId}
          onSessionCreated={chat.onSessionCreated}
          initializingLabel={chat.initializingLabel}
          authorPreview
        />
      ) : (
        <div className="relative flex flex-1 flex-col items-center justify-center p-12">
          <div className="relative aspect-[4/3] w-full max-w-2xl overflow-hidden rounded-sm border border-[var(--card-light-border)]">
            {/* Blurred mock-up of a conversation */}
            <div className="absolute inset-0 bg-[var(--bg-elevated)] opacity-60" />
            <div className="absolute inset-0 flex flex-col space-y-6 bg-[var(--bg-deep)] p-8 opacity-20">
              <div className="h-12 w-48 rounded-sm bg-[var(--bg-deep)]" />
              <div className="h-24 w-2/3 rounded-sm bg-[var(--bg-deep)]" />
              <div className="ml-auto h-24 w-1/2 rounded-sm bg-[var(--bg-deep)]" />
              <div className="h-24 w-3/4 rounded-sm bg-[var(--bg-deep)]" />
            </div>
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="space-y-4 px-6 text-center">
                <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-sm border border-[var(--card-light-border)] bg-[var(--bg-elevated)]">
                  <ChatCircleDotsIcon className="h-10 w-10 text-[var(--accent-gold)]" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-[var(--content-heading)]">{emptyTitle}</h3>
                  <p className="mx-auto mt-1 max-w-sm text-sm text-[var(--content-muted)]">{emptyText}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Danh sach phien thu cua boi canh dang chon + nut tao phien moi (lich su trong). */
export function TestSessionControls({
  sessions,
  activeId,
  creating,
  disabled,
  onNew,
  onSelect,
}: {
  sessions: ChatSession[];
  activeId: string | null;
  creating: boolean;
  disabled: boolean;
  onNew: () => void;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const sorted = [...sessions].sort((a, b) => (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""));

  return (
    <div ref={ref} className="relative ml-auto flex shrink-0 items-center gap-1.5">
      {sessions.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          title="Các phiên thử trước"
          className={cn(
            "inline-flex h-7 items-center gap-1 rounded-sm border px-2 text-xs font-semibold transition-colors",
            open
              ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--text-inverse)]"
              : "border-[var(--border-strong)] text-[var(--content-heading)] hover:bg-[var(--status-neutral-bg)]",
          )}
        >
          <HistoryIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {sessions.length}
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          onNew();
        }}
        disabled={creating || disabled}
        title="Bắt đầu phiên thử mới với lịch sử trống"
        className="inline-flex h-7 items-center gap-1 rounded-sm border border-[var(--border-strong)] px-2 text-xs font-semibold text-[var(--content-heading)] transition-colors hover:bg-[var(--status-neutral-bg)] disabled:opacity-50"
      >
        {creating ? <Loader2Icon className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />}
        Phiên mới
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-1 w-72 overflow-hidden rounded-sm border border-[var(--text-primary)] bg-[var(--bg-main)] shadow-[var(--shadow-soft)]">
          <p className="border-b border-[var(--border-default)] px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-[var(--content-muted)]">
            Phiên thử của sự kiện lịch sử này
          </p>
          <ul className="max-h-72 overflow-y-auto">
            {sorted.map((s) => {
              const active = s.id === activeId;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(s.id);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-start gap-2 border-b border-[var(--border-default)] px-3 py-2 text-left transition-colors",
                      active ? "bg-[var(--text-primary)] text-[var(--text-inverse)]" : "hover:bg-[var(--status-neutral-bg)]",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold">{s.title || "Cuộc trò chuyện"}</span>
                      <span className="block truncate text-[10px] opacity-70">
                        {CHAT_MODE_LABELS[s.mode === "EXAM" ? "EXAM" : "CHAT"]} · {s.messageCount} tin
                        {s.lastMessageAt ? ` · ${formatVietnamDateTime(s.lastMessageAt)}` : ""}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
