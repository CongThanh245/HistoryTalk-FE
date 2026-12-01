"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { TestChatPanel, type TestChatState } from "@/components/staff/test-chat-panel";
import { useChatSessions, useCreateSession } from "@/features/chat/hooks";
import type { ChatCharacter } from "@/services/chat.service";
import type { LocalItem } from "@/services/local-content.service";

/**
 * Sessions of the teacher's test chat for a saved character: the same chat the students get, in the character's
 * linked context; opens on the latest interview (or starts one), with a fresh session or a graded Vấn đáp on demand.
 */
function useLocalTestChat(item: LocalItem | null): TestChatState | null {
  const contextId = item?.contextIds?.[0] ?? "";
  const characterId = item?.id ?? "";
  const [sessionId, setSessionId] = React.useState<string | null>(null);
  const sessions = useChatSessions(characterId, contextId);
  const createSession = useCreateSession();
  const startedRef = React.useRef(false);
  const [startingExam, setStartingExam] = React.useState(false);

  // Opens on the latest test chat, or starts one.
  React.useEffect(() => {
    if (!characterId || !contextId || !sessions.isSuccess || sessionId || startedRef.current) return;
    startedRef.current = true;
    const chat = [...(sessions.data ?? [])]
      .filter((s) => s.mode !== "EXAM")
      .sort((a, b) => (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""))[0];
    if (chat) setSessionId(chat.id);
    else createSession.mutateAsync({ characterId, contextId }).then((s) => setSessionId(s.id), () => {});
  }, [characterId, contextId, sessions.isSuccess, sessions.data, sessionId, createSession]);

  if (!item || !contextId) return null;

  const startNew = () => {
    setSessionId(null);
    createSession.mutateAsync({ characterId, contextId }).then((s) => setSessionId(s.id), () => {});
  };
  const character: ChatCharacter = {
    id: item.id,
    name: item.name,
    title: item.title ?? "",
    description: item.description,
    imageUrl: item.imageUrl ?? null,
    modelUrl: item.modelUrl ?? null,
    contextId,
  };

  return {
    character,
    contextId,
    sessions: sessions.data ?? [],
    sessionId,
    mode: sessions.data?.find((x) => x.id === sessionId)?.mode === "EXAM" ? "EXAM" : "CHAT",
    creating: createSession.isPending && !startingExam,
    startingExam,
    initializingLabel: startingExam ? "Đang mở phiên vấn đáp..." : "Đang mở phiên thử...",
    onNew: startNew,
    onSelect: setSessionId,
    onSessionCreated: setSessionId,
    // The interview reopens the latest one.
    onInterview: () => {
      const interview = [...(sessions.data ?? [])]
        .filter((x) => x.mode !== "EXAM")
        .sort((a, b) => (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""))[0];
      if (interview) setSessionId(interview.id);
      else startNew();
    },
    // Vấn đáp: a graded session with the number of questions picked in the dialog.
    onStartExam: (questionCount) => {
      const previous = sessionId;
      setStartingExam(true);
      setSessionId(null);
      createSession
        .mutateAsync({ characterId, contextId, exam: { questionCount } })
        .then((x) => setSessionId(x.id))
        // The hook toasts the reason (e.g. too few documents); back to the previous conversation.
        .catch(() => setSessionId(previous))
        .finally(() => setStartingExam(false));
    },
  };
}

/**
 * The teacher's "Thử trò chuyện" — the same panel as the Content Admin's (`TestChatPanel`).
 * `docked`: the right half of the split editor (wide screens). Otherwise a sheet over the right edge of the screen
 * (portalled: the page wrapper's transform would pin it to the page instead).
 */
export function LocalTestChat({ item, onClose, docked = false }: { item: LocalItem | null; onClose: () => void; docked?: boolean }) {
  const chat = useLocalTestChat(item);
  const panel = (
    <TestChatPanel
      chat={chat}
      onClose={onClose}
      emptyText={
        !item
          ? "Hãy hoàn tất thông tin và 'Tạo nhân vật' để bắt đầu trải nghiệm AI."
          : "Bạn cần liên kết nhân vật với một 'Sự kiện lịch sử' ở khung bên trái rồi lưu để AI có thể trò chuyện trong sự kiện đó."
      }
    />
  );
  if (docked) return panel;
  if (typeof document === "undefined") return null;
  return createPortal(
    <aside
      className="fixed bottom-0 right-0 top-14 z-40 flex w-full max-w-[480px] flex-col border-l border-[var(--border-strong)] shadow-[var(--shadow-strong)]"
      aria-label="Thử trò chuyện"
    >
      {panel}
    </aside>,
    document.body,
  );
}
