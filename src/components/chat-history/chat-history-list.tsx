// components/chat-history/chat-history-list.tsx
// ✅ Không cần "use client" — nhận data đã filtered từ Shell
// Nếu EventGroup dùng onClick thì nó tự khai báo "use client" bên trong

import { EventGroup } from "@/components/commons/event-group";
import type { ChatHistoryGroup, ChatHistorySession } from "@/services/chat.service";

// Alias cho nhất quán với codebase cũ
type ChatHistoryItem = ChatHistorySession;

interface ChatHistoryListProps {
  groups: ChatHistoryGroup[];
  onSelectSession: (session: ChatHistoryItem) => void;
  onDeleteSession: (sessionId: string) => void;
  deletingSessionId?: string | null;
}

export function ChatHistoryList({
  groups,
  onSelectSession,
  onDeleteSession,
  deletingSessionId = null,
}: ChatHistoryListProps) {
  // Groups are per character; two characters may share a name (a school's own and HistoryTalk's).
  const nameCount = new Map<string, number>();
  groups.forEach((g) => nameCount.set(g.contextName, (nameCount.get(g.contextName) ?? 0) + 1));
  return (
    <div className="space-y-6 pb-10 md:space-y-8 md:pb-16">
      {groups.map((group) => (
        <EventGroup
          key={group.contextId}
          showContext={(nameCount.get(group.contextName) ?? 0) > 1}
          group={group}
          onSelectSession={onSelectSession}
          onDeleteSession={onDeleteSession}
          deletingSessionId={deletingSessionId}
        />
      ))}
    </div>
  );
}
