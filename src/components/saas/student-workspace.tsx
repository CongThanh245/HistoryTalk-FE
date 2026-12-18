"use client";

import * as React from "react";
import Link from "next/link";
import { Archive, ChevronDown, ChevronRight, ChevronUp, LibraryBig } from "lucide-react";
import { DailyQuestsCard } from "@/components/home/daily-quests-card";
import { ApiClassroomSideCard } from "@/components/saas/api-classroom-ui";
import { StudentClassAssignments } from "@/components/saas/student-class-assignments";
import { ROUTES } from "@/constants/routes";
import { useStudentLocalContent } from "@/features/saas/hooks-local-content";
import type { ApiClassroom } from "@/services/school.service";
import { ChatModeDialog, type ChatModeTarget } from "@/components/chat/chat-mode-dialog";
import { localCharacterTarget } from "@/components/saas/local-character-target";
import { localMeta } from "@/components/saas/local-content-ui";
import { isValidUrl } from "@/lib/utils/url";
import { useAuthStore } from "@/store/auth.store";

/**
 * Trang đầu "Không gian lớp học" của học sinh trường (/classes): lớp (GET /classrooms), bài cần làm
 * (GET /student/assignments) và tư liệu trường đã xuất bản (GET /student/local-contents/...).
 */

function greeting(now: Date) {
  const h = now.getHours();
  return h < 11 ? "Chào buổi sáng" : h < 13 ? "Chào buổi trưa" : h < 18 ? "Chào buổi chiều" : "Chào buổi tối";
}

export function StudentWorkspace({ classes }: { classes: ApiClassroom[] }) {
  const user = useAuthStore((s) => s.user);
  const [showArchived, setShowArchived] = React.useState(false);
  const now = new Date();
  const name = user?.fullName || user?.userName || "em";
  const firstName = name.trim().split(/\s+/).pop();
  const activeClasses = classes.filter((c) => c.status === "ACTIVE");
  const archivedClasses = classes.filter((c) => c.status !== "ACTIVE");
  const primaryClasses = activeClasses.length > 0 ? activeClasses : classes;
  const schoolName = primaryClasses.find((c) => c.schoolName)?.schoolName ?? classes.find((c) => c.schoolName)?.schoolName;
  const dateLabel = now.toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" });

  return (
    <div className="space-y-8">
      <div className="min-w-0 space-y-1">
        <p className="text-[13px] font-semibold text-content-muted first-letter:uppercase">{dateLabel}</p>
        <p className="archive-title is-plain text-2xl sm:text-3xl">
          {greeting(now)}, {firstName}!
        </p>
        <p className="text-sm text-content-muted">
          Lớp {primaryClasses.map((c) => c.className).join(", ")}
          {schoolName && <> · {schoolName}</>}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-8 lg:col-span-2">
          <section aria-labelledby="ws-todo" className="space-y-3">
            <h2 id="ws-todo" className="archive-title is-plain text-xl">
              Bài cần làm
            </h2>
            <StudentClassAssignments openOnly limit={5} />
          </section>

          <section aria-labelledby="ws-materials" className="space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="ws-materials" className="archive-title is-plain text-xl">
                Kho tư liệu
              </h2>
              <Link href={ROUTES.CLASS_MATERIALS} className="inline-flex items-center gap-1 text-sm font-semibold text-content-muted hover:text-content-heading">
                Xem tất cả <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            <MaterialsPreview />
          </section>
        </div>

        <div className="grid min-w-0 content-start gap-3 sm:grid-cols-2 lg:grid-cols-1">
          {primaryClasses.map((c) => (
            <ApiClassroomSideCard key={c.id} classroom={c} />
          ))}
          {activeClasses.length > 0 && archivedClasses.length > 0 && (
            <div className="space-y-3 sm:col-span-2 lg:col-span-1">
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="flex w-full items-center justify-between rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-content-muted hover:text-content-heading"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                  Lớp các năm trước ({archivedClasses.length})
                </span>
                {showArchived ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
              </button>
              {showArchived && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                  {archivedClasses.map((c) => (
                    <ApiClassroomSideCard key={c.id} classroom={c} />
                  ))}
                </div>
              )}
            </div>
          )}
          <Link
            href={ROUTES.EVENTS}
            className="group flex items-center gap-3 rounded-sm border border-border-card bg-[var(--bg-surface)] p-4 motion-safe:transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-gold)]"
          >
            <LibraryBig className="h-6 w-6 shrink-0 text-[var(--text-primary)]" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[15px] font-bold text-content-text group-hover:text-[var(--accent-gold)]">Thư viện HistoryTalk</span>
              </span>
              <span className="block text-[12px] text-content-muted">Sự kiện, nhân vật và câu đố do HistoryTalk biên soạn để tự học thêm.</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-content-muted" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <DailyQuestsCard />
    </div>
  );
}

const MATERIALS_PREVIEW = 4;

/**
 * The newest school materials as picture cards, like the library pages: an event opens its page, a character its
 * card right here. The full lists are under "Kho tư liệu".
 */
function MaterialsPreview() {
  const { items, isLoading, isError } = useStudentLocalContent();
  const [card, setCard] = React.useState<ChatModeTarget | null>(null);
  if (isLoading) {
    return (
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {Array.from({ length: MATERIALS_PREVIEW }, (_, i) => (
          <div key={i} className="aspect-[4/5] animate-pulse rounded-sm bg-[var(--bg-elevated)]" />
        ))}
      </div>
    );
  }
  if (isError || items.length === 0) {
    return (
      <p className="rounded-sm border border-dashed border-[var(--border-strong)] px-4 py-3 text-sm text-content-muted">
        Chưa có tư liệu. Thầy cô đăng tư liệu nào sẽ hiện ở đây.
      </p>
    );
  }
  const latest = items
    .slice()
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
    .slice(0, MATERIALS_PREVIEW);
  return (
    <>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {latest.map((item) => {
          const inner = (
            <>
              <span className="relative block aspect-[4/5] overflow-hidden rounded-sm bg-[var(--bg-deep)]">
                {/* eslint-disable-next-line @next/next/no-img-element -- teacher-provided image of any host */}
                <img referrerPolicy="no-referrer"
                  src={isValidUrl(item.imageUrl) ? item.imageUrl! : "/card.jpg"}
                  alt=""
                  className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                />
                <span className="absolute left-2 top-2 rounded-sm bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                  {item.type === "CONTEXT" ? "Sự kiện" : "Nhân vật"}
                </span>
              </span>
              <span className="mt-2 block truncate text-[14px] font-semibold text-content-heading group-hover:text-[var(--accent-gold)]">
                {item.name}
              </span>
              <span className="block truncate text-xs text-content-muted">{localMeta(item)}</span>
            </>
          );
          return (
            <li key={`${item.type}-${item.id}`} className="min-w-0">
              {item.type === "CHARACTER" ? (
                <button type="button" onClick={() => setCard(localCharacterTarget(item, items))} className="group block w-full text-left">
                  {inner}
                </button>
              ) : (
                <Link href={ROUTES.CLASS_MATERIAL_DETAIL(item.type, item.id)} className="group block">
                  {inner}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      <ChatModeDialog target={card} onOpenChange={(o) => !o && setCard(null)} />
    </>
  );
}
