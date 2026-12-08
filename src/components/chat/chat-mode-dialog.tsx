"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, FileText, GraduationCap, MessageCircle, MessagesSquare, Phone, ScrollText, Share2 } from "lucide-react";
import { documentService, type RagDocument } from "@/services/document.service";
import { characterService, type Character } from "@/services/character.service";
import { ROUTES } from "@/constants/routes";
import { toast } from "sonner";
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
  /**
   * A school's own character (Kho tư liệu): the public character API does not serve it, so the opener passes what
   * the card shows, and the card has no public link to share.
   */
  local?: {
    description?: string | null;
    years?: string | null;
    events: { id: string; name: string; href: string }[];
    related: ChatModeTarget[];
  };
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
      <p className={sectionLabel}>Nguồn tư liệu</p>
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

/** "1809 – 1865", "? – 43 TCN"; null when neither year is known. */
function lifeYears(c: Character) {
  if (c.bornYear == null && c.deathYear == null) return null;
  const fmt = (y: number | null | undefined, bc: boolean | undefined) => (y == null ? "?" : bc ? `${y} TCN` : String(y));
  return `${fmt(c.bornYear, c.isBornBc)} – ${fmt(c.deathYear, c.isDeathBc)}`;
}

/** Link that opens this card on the characters page: the system share sheet where there is one, else the clipboard. */
async function shareCharacter(target: ChatModeTarget) {
  const url = `${window.location.origin}${ROUTES.CHARACTERS}?character=${encodeURIComponent(target.id)}`;
  const text = `Trò chuyện với ${target.name} trên HistoryTalk`;
  if (navigator.share) {
    try {
      await navigator.share({ title: target.name, text, url });
      return;
    } catch (error) {
      if ((error as Error).name === "AbortError") return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    toast.success("Đã sao chép liên kết", { description: `Gửi cho bạn bè để cùng trò chuyện với ${target.name}.` });
  } catch {
    toast.error("Không sao chép được liên kết", { description: url });
  }
}

const sectionLabel = "mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-content-muted";

/**
 * A character's card before the chat: portrait, life span and biography with Trò chuyện / Gọi on the left, the
 * sources it answers from below; the ways to talk, its historical events and the characters beside it on the right.
 * Vấn đáp then asks how many questions.
 */
export function ChatModeDialog({
  target: opened,
  onOpenChange,
  onDismiss,
}: {
  /** The character to talk to; null closes the popup. */
  target: ChatModeTarget | null;
  onOpenChange: (open: boolean) => void;
  /** The learner closed the card (X, Esc, outside click) rather than picking a way to talk. */
  onDismiss?: () => void;
}) {
  const router = useRouter();
  const [examFor, setExamFor] = useState<ChatModeTarget | null>(null);
  // A related character clicked inside the popup replaces the one it opened with.
  const [switched, setSwitched] = useState<{ from: ChatModeTarget; to: ChatModeTarget } | null>(null);
  const target = switched && switched.from === opened ? switched.to : opened;

  // Details the opener may not have (biography, years, events). A school's own character is not served here: the
  // popup then shows what the opener passed.
  const { data: detail } = useQuery({
    queryKey: ["chat-mode-character", target?.id],
    queryFn: () => characterService.getById(target!.id),
    enabled: !!target && !target.local,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const character = detail && detail.id === target?.id ? detail : undefined;
  const publicEvents = character?.contexts?.filter((c) => c.name?.trim()) ?? [];
  const relatedContextId = target?.contextId ?? publicEvents[0]?.contextId ?? null;
  const { data: sameEvent = [] } = useQuery({
    queryKey: ["chat-mode-related", relatedContextId],
    queryFn: () => characterService.getByContext(relatedContextId!),
    enabled: !!relatedContextId && !target?.local,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const events =
    target?.local?.events ??
    publicEvents.map((e) => ({ id: e.contextId, name: e.name, href: `${ROUTES.EVENTS}?event=${encodeURIComponent(e.contextId)}` }));
  const related =
    target?.local?.related ??
    sameEvent.filter((c) => c.id !== target?.id && c.isPublished !== false).map((c) => chatModeTargetOf(c, relatedContextId));

  const go = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  const modes = target
    ? [
        {
          key: "chat",
          icon: MessagesSquare,
          title: CHAT_MODE_LABELS.CHAT,
          body: `Bạn hỏi, ${target.name} trả lời dựa trên tư liệu và trích dẫn nguồn`,
          onClick: () => go(chatModeHref(target, "chat")),
        },
        {
          key: "exam",
          icon: GraduationCap,
          title: CHAT_MODE_LABELS.EXAM,
          body: `${target.name} hỏi từng câu, nhận xét và chấm điểm trên thang 10`,
          onClick: () => {
            setExamFor(target);
            onOpenChange(false);
          },
        },
      ]
    : [];

  const title = target?.title || character?.role || character?.title;
  const years = target?.local ? target.local.years : character ? lifeYears(character) : null;
  const description = (target?.local ? target.local.description : character?.description)?.trim();

  return (
    <>
      <Dialog
        open={!!target}
        onOpenChange={(open) => {
          onOpenChange(open);
          if (!open) onDismiss?.();
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto p-0 sm:max-w-4xl">
          {target && (
            <div className="grid min-w-0 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
              <div className="min-w-0 space-y-5 p-5 sm:p-7">
                <DialogHeader className="min-w-0 flex-row items-center gap-5 text-left">
                  <div className="h-28 w-28 shrink-0 overflow-hidden rounded-sm border border-border-card bg-[var(--bg-deep)]">
                    {isValidUrl(target.imageUrl) ? (
                      // eslint-disable-next-line @next/next/no-img-element -- character images come from several storage hosts
                      <img src={target.imageUrl!} alt="" className="h-full w-full object-cover object-top" />
                    ) : (
                      <span className="grid h-full w-full place-items-center">
                        <ScrollText className="h-8 w-8 text-content-muted" aria-hidden="true" />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    {title && <p className="truncate text-[11px] font-bold uppercase tracking-[0.1em] text-content-muted">{title}</p>}
                    <DialogTitle className="archive-title is-plain text-[26px] leading-tight">{target.name}</DialogTitle>
                    {years && <p className="mt-1 text-[13px] tabular-nums text-content-muted">{years}</p>}
                  </div>
                </DialogHeader>

                <DialogDescription className={cn("text-[15px] leading-relaxed text-content-text", !description && "sr-only")}>
                  {description || `Trò chuyện với ${target.name}`}
                </DialogDescription>

                <div className={cn("grid gap-3", target.local ? "grid-cols-2" : "grid-cols-[1fr_1fr_auto]")}>
                  <button type="button" onClick={() => go(chatModeHref(target, "chat"))} className="btn-crimson justify-center">
                    <MessageCircle className="h-4 w-4" aria-hidden="true" /> Trò chuyện
                  </button>
                  <button type="button" onClick={() => go(`${chatModeHref(target, "chat")}&call=2d`)} className="btn-line justify-center">
                    <Phone className="h-4 w-4" aria-hidden="true" /> Gọi
                  </button>
                  {!target.local && (
                  <button type="button" onClick={() => shareCharacter(target)} className="btn-line px-3" aria-label={`Chia sẻ ${target.name}`} title="Chia sẻ">
                    <Share2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                  )}
                </div>

                {!target.local && <CharacterSources characterId={target.id} />}
              </div>

              <div className="min-w-0 space-y-6 border-t border-[var(--border-default)] bg-[var(--bg-elevated)] p-5 sm:p-7 md:border-l md:border-t-0">
                <section>
                  <p className={sectionLabel}>Cách trò chuyện</p>
                  <ul className="divide-y divide-[var(--border-default)] rounded-sm border border-border-card bg-[var(--bg-surface)]">
                    {modes.map((mode) => (
                      <li key={mode.key}>
                        <button
                          type="button"
                          onClick={mode.onClick}
                          className="flex w-full min-w-0 items-center gap-3 px-3 py-3 text-left hover:bg-[var(--bg-elevated)]"
                        >
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-sm bg-[var(--bg-elevated)] text-content-heading">
                            <mode.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-semibold text-content-heading">{mode.title}</span>
                            <span className="block text-[13px] leading-snug text-content-muted">{mode.body}</span>
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-content-muted" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>

                {events.length > 0 && (
                  <section>
                    <p className={sectionLabel}>Trong sự kiện lịch sử</p>
                    <div className="flex flex-wrap gap-2">
                      {events.map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          onClick={() => go(e.href)}
                          className="rounded-sm bg-[var(--status-neutral-bg)] px-2.5 py-1 text-[13px] font-medium text-content-heading hover:bg-[var(--border-default)]"
                        >
                          {e.name}
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {related.length > 0 && (
                  <section>
                    <p className={sectionLabel}>Nhân vật liên quan</p>
                    <div className="flex gap-3 overflow-x-auto pb-1">
                      {related.slice(0, 8).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => opened && setSwitched({ from: opened, to: c })}
                          className="group w-[72px] shrink-0 text-left"
                        >
                          <span className="block aspect-[3/4] overflow-hidden rounded-sm border border-border-card bg-[var(--bg-deep)]">
                            {/* eslint-disable-next-line @next/next/no-img-element -- character images come from several storage hosts */}
                            <img
                              src={isValidUrl(c.imageUrl) ? c.imageUrl! : "/card.jpg"}
                              alt=""
                              className="h-full w-full object-cover object-top transition-transform group-hover:scale-105"
                            />
                          </span>
                          <span className="mt-1 line-clamp-2 block text-[12px] font-medium leading-tight text-content-heading">{c.name}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </div>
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
