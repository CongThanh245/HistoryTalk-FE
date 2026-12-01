"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { MessagesSquare, X } from "lucide-react";
import { ChatMain } from "@/components/chat/chat-main";
import { ExamStartDialog } from "@/components/chat/exam-start-dialog";
import { cn } from "@/lib/utils/cn";
import { TestSessionControls } from "@/components/staff/staff-character-detail-view";
import { useChatSessions, useCreateSession } from "@/features/chat/hooks";
import { CHAT_MODE_LABELS, type ChatCharacter } from "@/services/chat.service";
import type { LocalItem } from "@/services/local-content.service";

/**
 * The teacher's "Thử trò chuyện" panel for a saved character, like the Content Admin's: the same chat the students
 * get, in the character's linked context, with a fresh session on demand and the earlier test sessions.
 * Docked on the right of the screen (portalled: the page wrapper's transform would pin it to the page instead).
 */
export function LocalTestChat({ item, onClose }: { item: LocalItem; onClose: () => void }) {
  const contextId = item.contextIds?.[0] ?? "";
  const [sessionId, setSessionId] = React.useState<string | null>(null);
  const sessions = useChatSessions(item.id, contextId);
  const createSession = useCreateSession();
  const startedRef = React.useRef(false);

  // Opens on the latest test chat, or starts one.
  React.useEffect(() => {
    if (!contextId || !sessions.isSuccess || sessionId || startedRef.current) return;
    startedRef.current = true;
    const chat = [...(sessions.data ?? [])]
      .filter((s) => s.mode !== "EXAM")
      .sort((a, b) => (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""))[0];
    if (chat) setSessionId(chat.id);
    else createSession.mutateAsync({ characterId: item.id, contextId }).then((s) => setSessionId(s.id), () => {});
  }, [contextId, sessions.isSuccess, sessions.data, sessionId, createSession, item.id]);

  const startNew = () => {
    setSessionId(null);
    createSession.mutateAsync({ characterId: item.id, contextId }).then((s) => setSessionId(s.id), () => {});
  };

  // Phỏng vấn / Vấn đáp, like the Content Admin's test chat: the interview reopens the latest one, Vấn đáp starts a
  // graded session with the number of questions picked in the dialog.
  const [examDialogOpen, setExamDialogOpen] = React.useState(false);
  const [startingExam, setStartingExam] = React.useState(false);
  const mode = sessions.data?.find((x) => x.id === sessionId)?.mode === "EXAM" ? "EXAM" : "CHAT";
  const startInterview = () => {
    const interview = [...(sessions.data ?? [])]
      .filter((x) => x.mode !== "EXAM")
      .sort((a, b) => (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""))[0];
    if (interview) setSessionId(interview.id);
    else startNew();
  };
  const startExam = (questionCount: number) => {
    const previous = sessionId;
    setStartingExam(true);
    setSessionId(null);
    createSession
      .mutateAsync({ characterId: item.id, contextId, exam: { questionCount } })
      .then((x) => setSessionId(x.id))
      // The hook toasts the reason (e.g. too few documents); back to the previous conversation.
      .catch(() => setSessionId(previous))
      .finally(() => setStartingExam(false));
  };

  const character: ChatCharacter = {
    id: item.id,
    name: item.name,
    title: item.title ?? "",
    description: item.description,
    imageUrl: item.imageUrl ?? null,
    modelUrl: item.modelUrl ?? null,
    contextId: contextId || undefined,
  };

  if (typeof document === "undefined") return null;
  return createPortal(
    <aside
      className="fixed bottom-0 right-0 top-14 z-40 flex w-full max-w-[480px] flex-col border-l border-[var(--border-strong)] bg-[var(--bg-app)] shadow-[var(--shadow-strong)]"
      aria-label="Thử trò chuyện"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-[var(--border-default)] bg-[var(--bg-main)] px-4 py-2.5">
        <MessagesSquare className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
        {/* The panel is only 480px: the title gives way to the session and mode controls (the aside is labelled). */}
        <p className={cn("whitespace-nowrap text-sm font-semibold text-content-heading", contextId && "sr-only")}>Thử trò chuyện</p>
        {contextId && (
          <TestSessionControls
            sessions={sessions.data ?? []}
            activeId={sessionId}
            creating={createSession.isPending && !startingExam}
            disabled={startingExam}
            onNew={startNew}
            onSelect={setSessionId}
          />
        )}
        {contextId && (
          <div className="flex shrink-0 overflow-hidden rounded-sm border border-[var(--border-strong)]" role="group" aria-label="Chế độ thử">
            {(["CHAT", "EXAM"] as const).map((m) => {
              const active = (startingExam ? "EXAM" : mode) === m;
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={active}
                  disabled={startingExam}
                  title={m === "CHAT" ? "Bạn hỏi, nhân vật trả lời" : "Nhân vật hỏi, chấm và cho điểm"}
                  onClick={() => (m === "CHAT" ? startInterview() : setExamDialogOpen(true))}
                  className={cn(
                    "px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-60",
                    active ? "bg-[var(--text-primary)] text-[var(--text-inverse)]" : "text-content-heading hover:bg-[var(--status-neutral-bg)]",
                  )}
                >
                  {CHAT_MODE_LABELS[m]}
                </button>
              );
            })}
          </div>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng thử trò chuyện"
          className={`grid h-7 w-7 shrink-0 place-items-center rounded-sm text-content-muted hover:bg-[var(--status-neutral-bg)] hover:text-content-heading ${contextId ? "" : "ml-auto"}`}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <ExamStartDialog open={examDialogOpen} characterName={item.name} onOpenChange={setExamDialogOpen} onStart={startExam} />
      {contextId ? (
        <ChatMain
          character={character}
          contextId={contextId}
          sessionId={sessionId}
          onSessionCreated={setSessionId}
          initializingLabel="Đang mở phiên thử..."
        />
      ) : (
        <div className="grid flex-1 place-items-center p-8 text-center">
          <div>
            <p className="font-semibold text-content-heading">Chưa liên kết sự kiện lịch sử</p>
            <p className="mt-1 text-sm text-content-muted">Nhân vật trò chuyện trong một sự kiện lịch sử. Chọn sự kiện lịch sử ở mục “Sự kiện lịch sử” rồi lưu để thử.</p>
          </div>
        </div>
      )}
    </aside>,
    document.body,
  );
}
