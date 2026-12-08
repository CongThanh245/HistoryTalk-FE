"use client";

// Sự kiện lịch sử & nhân vật: API Sprint 6 (đã xuất bản). BE chưa có API câu đố do giáo viên soạn.
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, ClipboardList, FilePenLine } from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";
import { QueryState } from "@/components/saas/local-content-ui";
import { KIND_LABEL, useAssignmentTasks } from "@/components/saas/class-material-card";
import { CharacterTile } from "@/components/character/character-client";
import { EventTimeline } from "@/components/event/event-timeline";
import { ChatModeDialog, type ChatModeTarget } from "@/components/chat/chat-mode-dialog";
import { localCharacterTarget } from "@/components/saas/local-character-target";
import type { EventEra } from "@/constants/eras";
import type { EventView } from "@/lib/catalog-url-state";
import { localContextAsEvent } from "@/components/saas/local-context-story";
import { SaasShell, SearchInput, normalizeText } from "@/components/saas/saas-ui";
import { ROUTES } from "@/constants/routes";
import { useRole } from "@/features/auth/usePermission";
import { useStudentLocalContent, useTeacherLocalContent } from "@/features/saas/hooks-local-content";
import type { LocalItem, LocalKind } from "@/services/local-content.service";


/** Kho tư liệu: everything the class's teachers prepared, kept apart from the official HistoryTalk library. */
export default function ClassMaterialsPage() {
  const role = useRole();
  return (
    <SaasShell
      variant="app"
      // Students land straight on the list ("Sự kiện lịch sử" / "Nhân vật" is the page's title); the sidebar
      // already says "Kho tư liệu".
      hideHeading={role === "SCHOOL_STUDENT"}
      title={role === "TEACHER" ? "Tư liệu học sinh thấy" : "Kho tư liệu"}
      description={
        role === "TEACHER"
          ? "Sự kiện lịch sử và nhân vật học sinh của bạn đang thấy. Soạn và chỉnh sửa ở mục Quản lý tư liệu."
          : "Bài đọc và nhân vật lịch sử thầy cô chuẩn bị cho bạn."
      }
    >
      <React.Suspense fallback={null}>
        <Materials />
      </React.Suspense>
    </SaasShell>
  );
}

function Materials() {
  const role = useRole();
  const isTeacher = role === "TEACHER";
  const isStudent = role === "SCHOOL_STUDENT";
  const teacher = useTeacherLocalContent(isTeacher);
  const student = useStudentLocalContent(isStudent);
  // Which list is shown comes from the URL (?kind=), picked in the sidebar's "Kho tư liệu" drop-down.
  const kind: LocalKind = useSearchParams().get("kind") === "CHARACTER" ? "CHARACTER" : "CONTEXT";
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  // Same tabs and era chips as HistoryTalk's "Sự kiện lịch sử", the timeline first.
  const [view, setView] = React.useState<EventView>("time");
  const [era, setEra] = React.useState<EventEra>("all");
  // Students open a character's card right here, as on HistoryTalk's "Nhân vật" (no page change).
  const [card, setCard] = React.useState<ChatModeTarget | null>(null);

  const tasks = useAssignmentTasks(isStudent);

  if (!isTeacher && !isStudent) {
    return <EmptyState title="Không có tư liệu lớp" description="Mục này dành cho tài khoản giáo viên và học sinh của trường." />;
  }

  const query = isTeacher ? teacher : student;
  // Teachers also see their own drafts in "Quản lý tư liệu"; here only what students can see.
  const all = (isTeacher ? [...teacher.contexts, ...teacher.characters] : student.items)
    .filter((i) => i.isPublished)
    .sort((a, b) => {
      const ta = tasks.get(a.id);
      const tb = tasks.get(b.id);
      const pa = ta && !ta.done ? 1 : 0;
      const pb = tb && !tb.done ? 1 : 0;
      return pb - pa || b.updatedAt.localeCompare(a.updatedAt);
    });

  const q = normalizeText(search);
  const filtering = Boolean(q);
  const ofKind = all.filter((i) => i.type === kind);
  const shown = ofKind.filter((i) => !q || normalizeText(i.name).includes(q));
  const open = (item: LocalItem) =>
    isStudent && item.type === "CHARACTER"
      ? setCard(localCharacterTarget(item, student.items))
      : router.push(ROUTES.CLASS_MATERIAL_DETAIL(item.type, item.id));
  const pending = all.filter((i) => tasks.get(i.id) && !tasks.get(i.id)!.done).length;

  const manageLink = isTeacher && (
    <Link href={ROUTES.TEACHING.LOCAL} className="btn-ink">
      <FilePenLine className="h-4 w-4" aria-hidden="true" /> {all.length === 0 ? "Soạn tư liệu" : "Quản lý tư liệu"}
    </Link>
  );

  return (
    <QueryState isLoading={query.isLoading} isError={query.isError} error={query.error} onRetry={query.refetch}>
      {all.length === 0 ? (
        <EmptyState
          size="lg"
          icon={BookOpen}
          title="Kho tư liệu đang trống"
          description={
            isTeacher
              ? "Tư liệu bạn soạn và xuất bản sẽ hiện ở đây cho học sinh. Trong lúc đó, lớp vẫn dùng được thư viện HistoryTalk."
              : "Thầy cô chưa đăng tư liệu nào. Trong lúc chờ, bạn có thể khám phá thư viện HistoryTalk."
          }
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {manageLink}
              <Link href={ROUTES.EVENTS} className="btn-line">
                Sự kiện
              </Link>
              <Link href={ROUTES.CHARACTERS} className="btn-line">
                Nhân vật
              </Link>
              <Link href={ROUTES.QUIZ} className="btn-line">
                Câu đố
              </Link>
            </div>
          }
        />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {isStudent ? (
              <h2 className="flex items-baseline gap-2 archive-title is-plain text-[28px]">
                {KIND_LABEL[kind]}
                <span className="text-sm font-normal tabular-nums text-content-subtle">{ofKind.length}</span>
              </h2>
            ) : (
              <h2 className="flex items-baseline gap-2 text-lg font-bold text-content-heading">
                {KIND_LABEL[kind]}
                <span className="text-sm font-normal tabular-nums text-content-subtle">{ofKind.length}</span>
              </h2>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <SearchInput value={search} onChange={setSearch} placeholder="Tìm theo tên..." />
              {manageLink}
            </div>
          </div>

          {pending > 0 && !filtering && (
            <p className="flex items-center gap-2 text-sm text-content-text">
              <ClipboardList className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
              Bạn có <b>{pending}</b> tư liệu cần đọc hoặc trò chuyện để nộp bài. Chúng được xếp lên đầu.
            </p>
          )}

          {kind === "CONTEXT" && ofKind.length > 0 ? (
            <EventTimeline
              era={era}
              view={view}
              onViewChange={(next) => {
                setView(next);
                setEra("all");
              }}
              onEraChange={setEra}
              givenEvents={shown.map(localContextAsEvent)}
              onSelectEvent={(event) => {
                const item = shown.find((i) => i.id === event.id);
                if (item) open(item);
              }}
              badgeFor={(event) => (tasks.get(event.id) && !tasks.get(event.id)!.done ? "Cần làm" : null)}
            />
          ) : shown.length === 0 ? (
            <EmptyState mascot="thinking"
              size="sm"
              title="Không tìm thấy tư liệu"
              description={ofKind.length ? "Thử từ khóa khác." : `Thầy cô chưa đăng ${KIND_LABEL[kind].toLowerCase()} nào.`}
              action={
                <button
                  type="button"
                  className="btn-line"
                  onClick={() => setSearch("")}
                >
                  Xoá bộ lọc
                </button>
              }
            />
          ) : (
            // Same cards as HistoryTalk's "Sự kiện lịch sử" and "Nhân vật" pages; an assigned, unfinished item says so.
            <ul className="grid grid-cols-1 gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {shown.map((item, i) => {
                const todo = tasks.get(item.id) && !tasks.get(item.id)!.done;
                return (
                  // The card is a <button>, which shrinks to its content inside an <li>: stretch it to the grid cell.
                  <li key={`${item.type}-${item.id}`} className="relative [&>button]:w-full">
                    <CharacterTile
                      character={{ id: item.id, name: item.name, title: item.title ?? "", imageUrl: item.imageUrl ?? null, description: item.description }}
                      onClick={() => open(item)}
                      priority={i < 4}
                    />
                    {todo && (
                      <span className="pointer-events-none absolute right-2 top-2 z-10 rounded-full bg-[var(--accent-danger)] px-2.5 py-0.5 text-[11px] font-bold text-white shadow">
                        Cần làm
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

        </div>
      )}
      <ChatModeDialog target={card} onOpenChange={(o) => !o && setCard(null)} />
    </QueryState>
  );
}
