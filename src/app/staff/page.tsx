"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Clapperboard,
  FileText,
  Flame,
  ImageOff,
  Link2Off,
  Map as MapIcon,
  Scroll,
  Shield,
  Users,
  type LucideIcon,
} from "lucide-react";

import { StaffShell } from "@/components/staff/staff-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { ROUTES } from "@/constants/routes";
import { useEvents } from "@/features/events/hooks";
import { useCharacters } from "@/features/characters/hooks";
import { useStaffQuizzes } from "@/features/staff/quiz/hooks";
import { isStoryScript } from "@/features/story/story-script";
import { isBattleMap } from "@/components/historical-map/battle-map.types";
import { isValidUrl } from "@/lib/utils/url";
import { formatVietnamDateTime } from "@/lib/utils/datetime";
import { cn } from "@/lib/utils/cn";

/**
 * Content Admin overview. There is no dashboard endpoint for this role, so everything is counted from the
 * real list APIs (contexts, characters, quiz sets) the other staff pages already use.
 */

const LIST_LIMIT = 200;
/** A quiz set shorter than this is flagged as "too few questions". */
const MIN_QUESTIONS = 5;
const ERA_ORDER = [
  { value: "ANCIENT", label: "Cổ đại" },
  { value: "MEDIEVAL", label: "Trung đại" },
  { value: "MODERN", label: "Cận đại" },
  { value: "CONTEMPORARY", label: "Hiện đại" },
] as const;

const fmt = (n: number) => n.toLocaleString("vi-VN");

function StatTile({
  icon: Icon,
  label,
  total,
  published,
  href,
  note,
  loading,
}: {
  icon: LucideIcon;
  label: string;
  total: number;
  published: number;
  href: string;
  note?: string;
  loading: boolean;
}) {
  const pct = total ? Math.round((published / total) * 100) : 0;
  return (
    <Link
      href={href}
      className="group flex flex-col gap-3 rounded-sm border border-border-card bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--text-primary)]"
    >
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em] text-content-muted">
        <Icon className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
        {label}
        <ChevronRight className="ml-auto h-4 w-4 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
      </div>
      {loading ? (
        <Skeleton className="h-9 w-24" />
      ) : (
        <p className="font-display text-[34px] font-extrabold leading-none tabular-nums text-content-heading">{fmt(total)}</p>
      )}
      <div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--border-default)]" role="img" aria-label={`${published}/${total} đã xuất bản`}>
          <div className="h-full rounded-full bg-[var(--status-success)] transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-content-muted">
          <b className="tabular-nums text-content-text">{fmt(published)}</b> đã xuất bản
          {total - published > 0 ? <> · <span className="tabular-nums">{fmt(total - published)}</span> bản nháp</> : null}
          {note ? <> · {note}</> : null}
        </p>
      </div>
    </Link>
  );
}

type Todo = { key: string; icon: LucideIcon; label: string; items: { id: string; name: string; href: string }[]; allHref: string };

function TodoCard({ todo }: { todo: Todo }) {
  const Icon = todo.icon;
  const count = todo.items.length;
  return (
    <li className="border-b border-[var(--border-default)] py-3 last:border-b-0">
      <div className="flex items-center gap-2">
        <Icon className={cn("h-4 w-4 shrink-0", count ? "text-[var(--status-warning)]" : "text-[var(--status-success)]")} aria-hidden="true" />
        <span className="flex-1 text-sm text-content-text">{todo.label}</span>
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold tabular-nums", count ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)]" : "bg-[var(--status-success-bg)] text-[var(--status-success)]")}>
          {count ? fmt(count) : "Xong"}
        </span>
      </div>
      {count > 0 && (
        <p className="mt-1.5 pl-6 text-xs leading-5 text-content-muted">
          {todo.items.slice(0, 3).map((item, i) => (
            <React.Fragment key={item.id}>
              {i > 0 && ", "}
              <Link href={item.href} className="font-medium text-content-heading underline-offset-2 hover:underline">
                {item.name}
              </Link>
            </React.Fragment>
          ))}
          {count > 3 && (
            <>
              {" "}
              <Link href={todo.allHref} className="text-[var(--accent-gold)] hover:underline">
                và {count - 3} mục khác
              </Link>
            </>
          )}
        </p>
      )}
    </li>
  );
}

/** One horizontal bar per row, a single hue: the value label sits after the bar (no legend needed). */
function BarList({ rows, unit, empty }: { rows: { key: string; label: string; value: number; href?: string }[]; unit: string; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="py-4 text-sm text-content-muted">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => {
        const label = r.href ? (
          <Link href={r.href} className="truncate hover:text-[var(--accent-gold)] hover:underline">
            {r.label}
          </Link>
        ) : (
          <span className="truncate">{r.label}</span>
        );
        return (
          <li key={r.key} title={`${r.label}: ${fmt(r.value)} ${unit}`} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 text-sm">
            <span className="flex min-w-0 text-content-text">{label}</span>
            <span className="flex items-center gap-2">
              <span className="h-2.5 rounded-r-[4px] bg-[var(--men-lam)]" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} />
              <span className="shrink-0 text-xs tabular-nums text-content-muted">{fmt(r.value)}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Panel({ title, icon: Icon, children, action }: { title: string; icon: LucideIcon; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-5">
      <div className="mb-3 flex items-center gap-2">
        <Icon className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
        <h2 className="text-sm font-bold text-content-heading">{title}</h2>
        <div className="ml-auto">{action}</div>
      </div>
      {children}
    </section>
  );
}

export default function StaffPage() {
  const contextsQ = useEvents({ page: 1, limit: LIST_LIMIT });
  const charactersQ = useCharacters({ page: 1, limit: LIST_LIMIT });
  const quizzesQ = useStaffQuizzes({ page: 0, size: LIST_LIMIT });

  const contexts = React.useMemo(() => (contextsQ.data?.content ?? []).filter((c) => !c.deletedAt), [contextsQ.data]);
  const characters = charactersQ.data?.content ?? [];
  const quizzes = React.useMemo(() => (quizzesQ.data?.content ?? []).filter((q) => !q.deletedAt), [quizzesQ.data]);
  const loading = contextsQ.isLoading || charactersQ.isLoading || quizzesQ.isLoading;
  const failed = contextsQ.isError || charactersQ.isError || quizzesQ.isError;

  const ctxHref = (id: string) => `${ROUTES.STAFF.CONTEXTS}/${id}`;
  const chrHref = (id: string) => `${ROUTES.STAFF.CHARACTERS}/${id}`;
  const stories = contexts.filter((c) => isStoryScript(c.storyScript));
  const storiesPublished = stories.filter((c) => c.storyScript?.status === "published").length;
  const questionTotal = quizzes.reduce((n, q) => n + (q.questions?.length ?? 0), 0);

  const todos: Todo[] = [
    {
      key: "ctx-image", icon: ImageOff, label: "Sự kiện lịch sử chưa có ảnh bìa", allHref: ROUTES.STAFF.CONTEXTS,
      items: contexts.filter((c) => !isValidUrl(c.imageUrl)).map((c) => ({ id: c.id, name: c.title, href: ctxHref(c.id) })),
    },
    {
      key: "ctx-story", icon: Clapperboard, label: "Sự kiện lịch sử chưa có kịch bản kể chuyện", allHref: ROUTES.STAFF.CONTEXTS,
      items: contexts.filter((c) => !isStoryScript(c.storyScript)).map((c) => ({ id: c.id, name: c.title, href: ROUTES.STAFF.CONTEXT_DETAIL(c.id, "story") })),
    },
    {
      key: "ctx-map", icon: MapIcon, label: "Sự kiện lịch sử chưa có lược đồ trận đánh", allHref: ROUTES.STAFF.CONTEXTS,
      items: contexts
        .filter((c) => !(isBattleMap(c.battleMap) && c.battleMap.imageUrl))
        .map((c) => ({ id: c.id, name: c.title, href: ROUTES.STAFF.BATTLE_EDITOR(c.id, ROUTES.STAFF.HOME) })),
    },
    {
      key: "chr-link", icon: Link2Off, label: "Nhân vật chưa liên kết sự kiện lịch sử", allHref: ROUTES.STAFF.CHARACTERS,
      items: characters.filter((c) => !c.contexts?.length).map((c) => ({ id: c.id, name: c.name, href: chrHref(c.id) })),
    },
    {
      key: "chr-image", icon: ImageOff, label: "Nhân vật chưa có ảnh", allHref: ROUTES.STAFF.CHARACTERS,
      items: characters.filter((c) => !isValidUrl(c.imageUrl)).map((c) => ({ id: c.id, name: c.name, href: chrHref(c.id) })),
    },
    {
      key: "quiz-short", icon: ClipboardList, label: `Bộ đề dưới ${MIN_QUESTIONS} câu hỏi`, allHref: ROUTES.STAFF.QUIZZES,
      items: quizzes.filter((q) => (q.questions?.length ?? 0) < MIN_QUESTIONS).map((q) => ({ id: q.quizId, name: q.title, href: ROUTES.STAFF.QUIZZES })),
    },
  ];
  const openTodos = todos.reduce((n, t) => n + t.items.length, 0);

  const eraRows = ERA_ORDER.map((e) => ({ key: e.value, label: e.label, value: contexts.filter((c) => c.era === e.value).length }));
  const topQuizzes = [...quizzes]
    .sort((a, b) => b.playCount - a.playCount)
    .slice(0, 5)
    .filter((q) => q.playCount > 0)
    .map((q) => ({ key: q.quizId, label: q.title, value: q.playCount, href: ROUTES.STAFF.QUIZZES }));

  const recent = [
    ...contexts.map((c) => ({ id: c.id, kind: "Sự kiện lịch sử", name: c.title, at: c.updatedDate ?? c.createdDate ?? "", href: ctxHref(c.id), published: !!c.isPublished })),
    ...quizzes.map((q) => ({ id: q.quizId, kind: "Bộ đề", name: q.title, at: q.updatedDate ?? q.createdDate ?? "", href: ROUTES.STAFF.QUIZZES, published: q.isPublished })),
  ]
    .filter((r) => r.at)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);

  return (
    <StaffShell title="Tổng quan nội dung" label="Content Admin" description="Tình trạng kho nội dung lịch sử và những việc cần hoàn thiện." icon={Shield}>
      {failed && (
        <p role="alert" className="mb-4 flex items-center gap-2 rounded-sm border border-[var(--accent-danger)] bg-[var(--status-danger-bg)] px-4 py-2.5 text-sm text-accent-danger">
          <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Không tải được một phần dữ liệu. Số liệu bên dưới có thể chưa đầy đủ.
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile icon={Scroll} label="Sự kiện lịch sử" total={contexts.length} published={contexts.filter((c) => c.isPublished).length} href={ROUTES.STAFF.CONTEXTS} loading={loading} />
        <StatTile icon={Users} label="Nhân vật" total={characters.length} published={characters.filter((c) => c.isPublished).length} href={ROUTES.STAFF.CHARACTERS} loading={loading} />
        <StatTile
          icon={ClipboardList}
          label="Bộ đề"
          total={quizzes.length}
          published={quizzes.filter((q) => q.isPublished).length}
          href={ROUTES.STAFF.QUIZZES}
          note={`${fmt(questionTotal)} câu hỏi`}
          loading={loading}
        />
        <StatTile icon={Clapperboard} label="Kịch bản kể chuyện" total={stories.length} published={storiesPublished} href={ROUTES.STAFF.CONTEXTS} note={`có ở ${fmt(stories.length)}/${fmt(contexts.length)} sự kiện`} loading={loading} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel
          title="Việc cần hoàn thiện"
          icon={openTodos ? AlertTriangle : CircleCheck}
          action={!loading && <span className="text-xs text-content-muted">{openTodos ? `${fmt(openTodos)} mục` : "Đã đủ hết"}</span>}
        >
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-6 w-full" />
              ))}
            </div>
          ) : (
            <ul>
              {todos.map((t) => (
                <TodoCard key={t.key} todo={t} />
              ))}
            </ul>
          )}
        </Panel>

        <div className="space-y-4">
          <Panel title="Sự kiện lịch sử theo thời đại" icon={BookOpen}>
            {loading ? <Skeleton className="h-28 w-full" /> : <BarList rows={eraRows} unit="sự kiện lịch sử" empty="Chưa có sự kiện lịch sử." />}
          </Panel>
          <Panel title="Bộ đề được làm nhiều nhất" icon={Flame}>
            {loading ? <Skeleton className="h-28 w-full" /> : <BarList rows={topQuizzes} unit="lượt làm" empty="Chưa có lượt làm bài nào." />}
          </Panel>
        </div>
      </div>

      <div className="mt-4">
        <Panel title="Cập nhật gần đây" icon={FileText}>
          {loading ? (
            <Skeleton className="h-32 w-full" />
          ) : recent.length ? (
            <ul className="divide-y divide-[var(--border-default)]">
              {recent.map((r) => (
                <li key={`${r.kind}-${r.id}`} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="w-32 shrink-0 whitespace-nowrap text-xs font-semibold uppercase tracking-[0.06em] text-content-muted">{r.kind}</span>
                  <Link href={r.href} className="min-w-0 flex-1 truncate font-medium text-content-heading hover:text-[var(--accent-gold)]">
                    {r.name}
                  </Link>
                  <span className={cn("shrink-0 text-xs", r.published ? "text-[var(--status-success)]" : "text-content-muted")}>
                    {r.published ? "Đã xuất bản" : "Bản nháp"}
                  </span>
                  <span className="hidden w-36 shrink-0 text-right text-xs tabular-nums text-content-muted sm:block">{formatVietnamDateTime(r.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-content-muted">Chưa có cập nhật nào.</p>
          )}
        </Panel>
      </div>
    </StaffShell>
  );
}
