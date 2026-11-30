"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { MessagesSquare, X } from "lucide-react";
import { ChatMain } from "@/components/chat/chat-main";
import { TestSessionControls } from "@/components/staff/staff-character-detail-view";
import { useChatSessions, useCreateSession } from "@/features/chat/hooks";
import type { ChatCharacter } from "@/services/chat.service";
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
        <p className="whitespace-nowrap text-sm font-semibold text-content-heading">Thử trò chuyện</p>
        {contextId && (
          <TestSessionControls
            sessions={(sessions.data ?? []).filter((s) => s.mode !== "EXAM")}
            activeId={sessionId}
            creating={createSession.isPending}
            disabled={false}
            onNew={startNew}
            onSelect={setSessionId}
          />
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
            <p className="mt-1 text-sm text-content-muted">Nhân vật trò chuyện trong một sự kiện lịch sử. Chọn sự kiện lịch sử ở mục “Liên kết sự kiện lịch sử” rồi lưu để thử.</p>
          </div>
        </div>
      )}
    </aside>,
    document.body,
  );
}
