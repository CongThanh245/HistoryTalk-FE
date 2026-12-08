"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import type { Character } from "@/services/character.service";
import { ArrowLeft, MessageCircle, Pencil, UserRound } from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";
import { ContentSourceTag } from "@/components/saas/content-source-tag";
import { localContextAsEvent } from "@/components/saas/local-context-story";
import { EventDetailModal } from "@/components/event/event-detail-drawer";
import { ChatModeDialog, type ChatModeTarget } from "@/components/chat/chat-mode-dialog";
import { LocalScopeTag, QueryState, lifeYears } from "@/components/saas/local-content-ui";
import { NeutralBadge, Panel, SaasShell } from "@/components/saas/saas-ui";
import { ROUTES } from "@/constants/routes";
import { isBattleMap } from "@/components/historical-map/battle-map.types";
import { useRole } from "@/features/auth/usePermission";
import { useLocalDocuments, useLocalItem, useStudentLocalContent, useStudentLocalItem, useTeacherLocalContent } from "@/features/saas/hooks-local-content";
import type { LocalItem, LocalKind } from "@/services/local-content.service";

/** Đọc sự kiện lịch sử / nhân vật giáo viên soạn đã xuất bản (Sprint 6 API). Students only see published items of their school. */
export default function LocalMaterialPage() {
  const { kind: rawKind, id } = useParams<{ kind: string; id: string }>();
  const kind: LocalKind | null = rawKind === "context" ? "CONTEXT" : rawKind === "character" ? "CHARACTER" : null;
  const role = useRole();
  return (
    <SaasShell variant="app" title="Kho tư liệu" description="Tư liệu do thầy cô hoặc nhà trường biên soạn, tách biệt với thư viện HistoryTalk.">
      {!kind ? (
        <NotFound />
      ) : role === "SCHOOL_STUDENT" ? (
        <StudentView kind={kind} id={id} />
      ) : role === "TEACHER" ? (
        <TeacherView kind={kind} id={id} />
      ) : (
        <EmptyState title="Không có tư liệu lớp" description="Mục này dành cho tài khoản giáo viên và học sinh của trường." />
      )}
    </SaasShell>
  );
}

const back = (
  <Link href={ROUTES.CLASS_MATERIALS} className="archive-link">
    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Kho tư liệu
  </Link>
);

function NotFound() {
  return <EmptyState title="Không xem được tư liệu này" description="Tư liệu không tồn tại, chưa được xuất bản hoặc không thuộc trường của bạn." action={back} />;
}

function StudentView({ kind, id }: { kind: LocalKind; id: string }) {
  const query = useStudentLocalItem(kind, id);
  if (query.isError) return <NotFound />;
  return (
    <QueryState isLoading={query.isLoading} isError={false} error={null} onRetry={query.refetch}>
      {query.data && (query.data.type === "CHARACTER" ? <StudentCharacterCard item={query.data} /> : <MaterialView item={query.data} />)}
    </QueryState>
  );
}

/** Popup card target for a school character, with its school events and the characters sharing them. */
function localCharacterTarget(item: LocalItem, pool: LocalItem[], withRelated = true): ChatModeTarget {
  const events = pool.filter((p) => p.type === "CONTEXT" && item.contextIds?.includes(p.id));
  const eventIds = new Set(events.map((e) => e.id));
  const related = withRelated
    ? pool
        .filter((p) => p.type === "CHARACTER" && p.id !== item.id && p.contextIds?.some((c) => eventIds.has(c)))
        .map((p) => localCharacterTarget(p, pool, false))
    : [];
  return {
    id: item.id,
    name: item.name,
    title: item.title,
    imageUrl: item.imageUrl,
    contextId: events[0]?.id ?? null,
    local: {
      description: item.description,
      years: lifeYears(item),
      events: events.map((e) => ({ id: e.id, name: e.name, href: ROUTES.CLASS_MATERIAL_DETAIL("CONTEXT", e.id) })),
      related,
    },
  };
}

/**
 * Students open a school character in the same card as a HistoryTalk character (Trò chuyện / Gọi, events, related
 * characters) over the library; closing goes back to it.
 */
function StudentCharacterCard({ item }: { item: LocalItem }) {
  const router = useRouter();
  const { items } = useStudentLocalContent();
  const [open, setOpen] = useState(true);
  // Stable between renders: the card keeps a clicked related character only while its opener stays the same object.
  // (`items` is a fresh array each render, so it is keyed by the ids it holds.)
  const itemsKey = items.map((i) => `${i.id}:${i.contextIds?.join(",") ?? ""}`).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- itemsKey stands for items
  const target = useMemo(() => localCharacterTarget(item, items), [item, itemsKey]);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">{back}</div>
      <ChatModeDialog
        target={open ? target : null}
        onOpenChange={setOpen}
        onDismiss={() => router.push(ROUTES.CLASS_MATERIALS)}
      />
    </>
  );
}

function TeacherView({ kind, id }: { kind: LocalKind; id: string }) {
  const query = useLocalItem(kind, id);
  if (query.isError) return <NotFound />;
  return (
    <QueryState isLoading={query.isLoading} isError={false} error={null} onRetry={query.refetch}>
      {query.data && <MaterialView item={query.data} teacher />}
    </QueryState>
  );
}

function MaterialView({ item, teacher }: { item: LocalItem; teacher?: boolean }) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {back}
        <span className="flex flex-wrap items-center gap-2">
          {/* "Riêng tôi" la goc nhin cua GV; hoc sinh thay "Của lớp" / "Của trường" nhu trang danh sach. */}
          {teacher ? <LocalScopeTag item={item} /> : <ContentSourceTag source={item.contentScope === "SCHOOL_WIDE" ? "SCHOOL" : "CLASS"} />}
          {teacher && !item.isPublished && <NeutralBadge>Chưa xuất bản · học sinh chưa thấy</NeutralBadge>}
        </span>
      </div>

      {item.type === "CONTEXT" ? (
        <LocalContextDetail item={item} teacher={teacher} />
      ) : (
        <LocalCharacterDetail item={item} teacher={teacher} />
      )}
    </div>
  );
}

/**
 * A school's character: portrait beside the name, life span and biography, with the chat right under it
 * (no second card to look for). Teachers also see the AI personality notes and an edit link.
 */
function LocalCharacterDetail({ item, teacher }: { item: LocalItem; teacher?: boolean }) {
  const years = lifeYears(item);
  const canChat = !teacher || item.isPublished;
  return (
    <Panel className="p-0 sm:p-0">
      <div className="grid gap-6 p-4 sm:p-6 md:grid-cols-[240px_minmax(0,1fr)]">
        <div className="relative mx-auto aspect-[3/4] w-full max-w-[240px] overflow-hidden rounded-sm border border-[var(--border-default)] bg-[var(--status-neutral-bg)]">
          {item.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- teacher-provided URL of any host
            <img src={item.imageUrl} alt={item.name} className="h-full w-full object-cover object-top" />
          ) : (
            <span className="grid h-full w-full place-items-center text-content-subtle" aria-hidden="true">
              <UserRound className="h-14 w-14" />
            </span>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          <div className="space-y-2">
            <h2 className="archive-title is-plain text-3xl">{item.name}</h2>
            <div className="flex flex-wrap items-center gap-2 text-[13px] text-content-muted">
              {item.title && <span>{item.title}</span>}
              {item.title && years && <span aria-hidden="true">·</span>}
              {years && <span className="tabular-nums">{years}</span>}
            </div>
          </div>

          {item.description && <p className="whitespace-pre-line text-[15px] leading-relaxed text-content-text">{item.description}</p>}

          {teacher && item.personality && (
            <div className="space-y-1 border-l-2 border-[var(--border-strong)] pl-3">
              <p className="text-[12px] font-semibold text-[var(--text-tertiary)]">Tính cách khi trò chuyện với AI</p>
              <p className="whitespace-pre-line text-sm leading-relaxed text-content-text">{item.personality}</p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-default)] pt-5">
            {canChat ? (
              <Link href={ROUTES.CHAT(item.id)} className="btn-crimson">
                <MessageCircle className="h-4 w-4" aria-hidden="true" /> Trò chuyện với {item.name}
              </Link>
            ) : (
              <p className="text-[13px] text-content-muted">Nhân vật chưa xuất bản nên chưa trò chuyện được. Xuất bản để thử và giao bài cho lớp.</p>
            )}
            {teacher && (
              <Link href={ROUTES.TEACHING.LOCAL_EDIT(item.id, "CHARACTER")} className="btn-line">
                <Pencil className="h-4 w-4" aria-hidden="true" /> Chỉnh sửa
              </Link>
            )}
          </div>
          {canChat && <p className="text-xs text-content-subtle">AI nhập vai nhân vật, nên đối chiếu với sách giáo khoa và tư liệu chính thống.</p>}
        </div>
      </div>
    </Panel>
  );
}

/**
 * A school's context opens in the same detail view as HistoryTalk's contexts for customers: cover → story / video
 * → characters, with the info and documents beside it. Its characters (and, for teachers, documents) come from
 * the school's API; closing goes back to the library.
 */
function LocalContextDetail({ item, teacher }: { item: LocalItem; teacher?: boolean }) {
  const router = useRouter();
  const student = useStudentLocalContent(!teacher);
  const mine = useTeacherLocalContent(!!teacher);
  // Students have no documents endpoint for local content: only a teacher's preview lists them.
  const docs = useLocalDocuments("CONTEXT", teacher ? item.id : undefined);
  const pool = teacher ? mine.characters : student.items.filter((i) => i.type === "CHARACTER");
  const characters: Character[] = pool
    .filter((c) => c.contextIds?.includes(item.id))
    .map((c) => ({ id: c.id, name: c.name, title: c.title ?? "", imageUrl: c.imageUrl ?? null, description: c.description }));
  const documents = (docs.data ?? []).map((d) => ({ id: d.docId, title: d.title, content: d.content }));

  return (
    <EventDetailModal
      event={localContextAsEvent(item)}
      characters={characters}
      documents={documents}
      onSelectCharacter={(id) => router.push(ROUTES.CHAT(id))}
      showQuiz={false}
      mapHref={isBattleMap(item.battleMap) && item.battleMap.imageUrl ? `${ROUTES.CLASS_MAP}?battle=${item.id}&view=detail` : undefined}
      onClose={() => router.push(ROUTES.CLASS_MATERIALS)}
    />
  );
}
