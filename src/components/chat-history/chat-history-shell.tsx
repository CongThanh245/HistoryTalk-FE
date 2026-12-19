"use client";

import { normalizeText } from "@/lib/utils/normalize-text";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useChatHistory, useDeleteSession } from "@/features/chat/hooks";
import type { ChatHistorySession } from "@/services/chat.service";
import { useAuthStore } from "@/store/auth.store";

import { ChatHistoryEmptyState } from "./chat-history-empty-state";
import { ChatHistoryFilters } from "./chat-history-filters";
import { ChatHistoryHeader } from "./chat-history-header";
import { ChatHistoryList } from "./chat-history-list";
import { ChatHistorySkeleton } from "./chat-history-skeleton";

type ChatHistoryItem = ChatHistorySession;

export function ChatHistoryShell() {
  const router = useRouter();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [search, setSearch] = useState("");
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);

  const { data: allGroups = [], isLoading } = useChatHistory();
  const deleteSession = useDeleteSession();

  const filtered = useMemo(() => {
    const keyword = normalizeText(search);
    if (!keyword) return allGroups;

    return allGroups
      .map((group) => ({
        ...group,
        sessions: group.sessions.filter(
          (session) =>
            normalizeText(session.characterName).includes(keyword) ||
            normalizeText(group.contextName).includes(keyword) ||
            normalizeText(session.lastMessage).includes(keyword),
        ),
      }))
      .filter((group) => group.sessions.length > 0);
  }, [allGroups, search]);

  const totalSessions = filtered.reduce(
    (acc, group) => acc + group.sessions.length,
    0,
  );
  const hasFilter = !!search.trim();

  const handleSelectSession = (session: ChatHistoryItem) => {
    router.push(
      `/chat/${session.characterId}?contextId=${session.contextId}&sessionId=${session.id}`,
    );
  };

  const handleDeleteSession = (sessionId: string) => {
    if (deleteSession.isPending) return;
    setDeletingSessionId(sessionId);
    deleteSession.mutate(sessionId, {
      onSettled: () => setDeletingSessionId(null),
    });
  };

  return (
    // Scrolls with the app's main area like every other page: a scroll box of its own put the scrollbar at the
    // edge of the centred content column instead of the window.
    <div>
      {/* Same padding as SaasShell "app" pages: the layout pads the sides, an extra px-6 shifted the title. */}
      <div className="py-6">
        <ChatHistoryHeader totalSessions={isLoading || !isAuthenticated ? null : totalSessions} />

        {/* Nothing to search until there is at least one conversation. */}
        {(allGroups.length > 0 || hasFilter) && <ChatHistoryFilters search={search} onSearchChange={setSearch} />}

        {!isAuthenticated ? (
          <ChatHistoryEmptyState hasFilter={hasFilter} isNotAuthenticated={true} />
        ) : isLoading ? (
          <ChatHistorySkeleton />
        ) : filtered.length === 0 ? (
          <ChatHistoryEmptyState hasFilter={hasFilter} />
        ) : (
          <ChatHistoryList
            groups={filtered}
            onSelectSession={handleSelectSession}
            onDeleteSession={handleDeleteSession}
            deletingSessionId={deletingSessionId}
          />
        )}
      </div>
    </div>
  );
}
