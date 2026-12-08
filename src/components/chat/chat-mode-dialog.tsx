"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, FileText, GraduationCap, MessagesSquare, ScrollText } from "lucide-react";
import { documentService, type RagDocument } from "@/services/document.service";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuthRequiredNavigation } from "@/features/auth/use-auth-required-navigation";
import { CHAT_MODE_LABELS } from "@/services/chat.service";
import { isValidUrl } from "@/lib/utils/url";
import { cn } from "@/lib/utils/cn";
import { ExamStartDialog } from "./exam-start-dialog";

export interface ChatModeTarget {
  id: string;
  name: string;
  title?: string | null;
  imageUrl?: string | null;
  /** Event the conversation is about; the chat page picks the character's first one when absent. */
  contextId?: string | null;
}

/** Popup target for a character from the character list or an event. */
export function chatModeTargetOf(
  character: { id: string; name: string; title?: string | null; role?: string | null; imageUrl?: string | null; avatarUrl?: string | null },
  contextId?: string | null,
): ChatModeTarget {
  return {
    id: character.id,
    name: character.name,
    title: character.role || character.title,
    imageUrl: isValidUrl(character.imageUrl) ? character.imageUrl : character.avatarUrl,
    contextId,
  };
}

/** Chat page link that opens straight into a mode: an interview, or an exam with `questions` questions. */
export function chatModeHref(target: ChatModeTarget, mode: "chat" | "exam", questions?: number) {
  const params = new URLSearchParams({ mode });
  if (target.contextId) params.set("contextId", target.contextId);
  if (mode === "exam" && questions) params.set("questions", String(questions));
  return `/chat/${target.id}?${params}`;
}

/** Plain text of a document's start (markdown marks and image links dropped), for a one-line preview. */
const excerpt = (doc: RagDocument, length: number) =>
  doc.content
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/[#*_>`|-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, length);

/**
 * "Nguồn tư liệu": the documents the character answers from, shown before the chat so the learner sees what the
 * answers rest on. Three at first, the rest on demand; a click opens a longer excerpt. Hidden when there are none.
 */
function CharacterSources({ characterId }: { characterId: string }) {
  const { data: docs = [] } = useQuery({
    queryKey: ["character-sources", characterId],
    queryFn: () => documentService.getPublicCharacterDocuments(characterId),
    staleTime: 5 * 60 * 1000,
  });
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = docs.filter((d) => d.title.trim() && !d.deletedAt);
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, 3);
  return (
    <section className="min-w-0">
      <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-content-muted">Nguồn tư liệu</p>
      <ul className="divide-y divide-[var(--border-default)] rounded-sm border border-border-card bg-[var(--bg-surface)]">
        {shown.map((doc, i) => {
          const id = doc.id ?? String(i);
          const open = openId === id;
          return (
            <li key={id}>
              <button
                type="button"
                onClick={() => setOpenId(open ? null : id)}
                aria-expanded={open}
                className="flex w-full min-w-0 items-start gap-3 px-3 py-2.5 text-left hover:bg-[var(--bg-elevated)]"
              >
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-content-heading">{doc.title}</span>
                  <span className="block truncate text-xs text-content-muted">
                    {doc.type === "PDF" ? "PDF" : "Văn bản"}
                    {!open && excerpt(doc, 90) ? ` · ${excerpt(doc, 90)}` : ""}
                  </span>
                  {open && <span className="mt-1.5 block text-[13px] leading-6 text-[var(--text-secondary)]">{excerpt(doc, 600)}…</span>}
                </span>
                <ChevronDown className={cn("mt-0.5 h-4 w-4 shrink-0 text-content-muted transition-transform", open && "rotate-180")} aria-hidden="true" />
              </button>
            </li>
          );
        })}
        {list.length > 3 && (
          <li>
            <button type="button" onClick={() => setAll((v) => !v)} className="w-full px-3 py-2.5 text-left text-sm font-semibold text-content-heading hover:bg-[var(--bg-elevated)]">
              {all ? "Thu gọn" : `Tất cả ${list.length} nguồn tư liệu`}
            </button>
          </li>
        )}
      </ul>
      <p className="mt-1.5 text-xs text-content-muted">Nhân vật trả lời dựa trên các tư liệu này và trích dẫn nguồn trong cuộc trò chuyện.</p>
    </section>
  );
}

/**
 * Popup asking Phỏng vấn (the learner asks) or Vấn đáp (the character asks and grades) before the chat page opens.
 * Vấn đáp then asks how many questions.
 */
export function ChatModeDialog({
  target,
  onOpenChange,
}: {
  /** The character to talk to; null closes the popup. */
  target: ChatModeTarget | null;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [examFor, setExamFor] = useState<ChatModeTarget | null>(null);

  const cards = target
    ? [
        {
          key: "interview",
          icon: MessagesSquare,
          title: CHAT_MODE_LABELS.CHAT,
          who: `Bạn hỏi, ${target.name} trả lời`,
          body: "Đặt bất cứ câu hỏi nào về cuộc đời, trận đánh hay quyết định của nhân vật. Câu trả lời dựa trên tư liệu và có trích dẫn nguồn.",
          action: "Vào phỏng vấn",
          onClick: () => {
            onOpenChange(false);
            router.push(chatModeHref(target, "chat"));
          },
        },
        {
          key: "exam",
          icon: GraduationCap,
          title: CHAT_MODE_LABELS.EXAM,
          who: `${target.name} hỏi, bạn trả lời`,
          body: "Nhân vật hỏi lần lượt từng câu, nhận xét ngay sau mỗi câu trả lời và cho điểm trên thang 10 khi xong.",
          action: "Chọn số câu",
          onClick: () => {
            setExamFor(target);
            onOpenChange(false);
          },
        },
      ]
    : [];

  return (
    <>
      <Dialog open={!!target} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
          {target && (
            <>
              <DialogHeader className="min-w-0 flex-row items-center gap-4 text-left">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-sm border border-border-card bg-[var(--bg-deep)]">
                  {isValidUrl(target.imageUrl) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- character images come from several storage hosts
                    <img src={target.imageUrl!} alt="" className="h-full w-full object-cover object-top" />
                  ) : (
                    <span className="grid h-full w-full place-items-center">
                      <ScrollText className="h-6 w-6 text-content-muted" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  {target.title && (
                    <p className="truncate text-[11px] font-bold uppercase tracking-[0.1em] text-content-muted">{target.title}</p>
                  )}
                  <DialogTitle className="archive-title is-plain truncate text-[22px]">Gặp {target.name}</DialogTitle>
                  <DialogDescription className="text-sm text-content-text">Bạn muốn trò chuyện theo cách nào?</DialogDescription>
                </div>
              </DialogHeader>

              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                {cards.map((card) => (
                  <button
                    key={card.key}
                    type="button"
                    onClick={card.onClick}
                    className={cn(
                      "group flex min-w-0 flex-col gap-3 rounded-sm border border-[var(--text-primary)] bg-[var(--bg-surface)] p-4 text-left transition-colors",
                      "hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-gold)]",
                    )}
                  >
                    <span className="flex items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-sm border border-current">
                        <card.icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[15px] font-bold uppercase tracking-[0.08em]">{card.title}</span>
                        <span className="block text-xs opacity-75">{card.who}</span>
                      </span>
                    </span>
                    <span className="text-sm leading-relaxed opacity-85">{card.body}</span>
                    <span className="mt-auto pt-1 text-[12px] font-bold uppercase tracking-[0.08em] text-[var(--accent-gold)] group-hover:text-[var(--text-inverse)]">
                      {card.action} →
                    </span>
                  </button>
                ))}
              </div>

              <CharacterSources characterId={target.id} />
            </>
          )}
        </DialogContent>
      </Dialog>

      <ExamStartDialog
        open={!!examFor}
        characterName={examFor?.name ?? ""}
        onOpenChange={(open) => {
          if (!open) setExamFor(null);
        }}
        onStart={(questions) => {
          if (!examFor) return;
          const href = chatModeHref(examFor, "exam", questions);
          setExamFor(null);
          router.push(href);
        }}
      />
    </>
  );
}

/** Opens the mode popup for a character, or the sign-in prompt when nobody is signed in. */
export function useChatModePicker(authPrompt?: Parameters<typeof useAuthRequiredNavigation>[0]) {
  const { authRequiredDialog, runWithAuth } = useAuthRequiredNavigation(authPrompt);
  const [target, setTarget] = useState<ChatModeTarget | null>(null);

  const openChatModes = useCallback((next: ChatModeTarget) => runWithAuth(() => setTarget(next)), [runWithAuth]);

  const chatModeDialog = (
    <>
      {authRequiredDialog}
      <ChatModeDialog target={target} onOpenChange={(open) => !open && setTarget(null)} />
    </>
  );

  return { openChatModes, chatModeDialog };
}
