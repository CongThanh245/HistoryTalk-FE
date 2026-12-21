"use client";

// Sự kiện lịch sử & nhân vật: API Sprint 6 (local-contents). BE chưa có API câu đố do giáo viên soạn nên màn này không có mục câu đố.
import * as React from "react";
import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { isStoryScript } from "@/features/story/story-script";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowUpRight, BookMarked, BookOpenText, ChevronDown, MoreHorizontal, Globe, Image as ImageIcon, Lock, NotebookPen, Plus, Trash2, UserRound, Volume2 } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils/cn";
import { SaasShell, SearchInput, formatDate, normalizeText } from "@/components/saas/saas-ui";
import { ERA_LABEL, LocalReviewBadge, QueryState, REVIEW_STATE_LABELS, lifeYears, reviewState, type LocalReviewState } from "@/components/saas/local-content-ui";
import { TableShell, TD, TH, TR } from "@/components/saas/teaching-ui";
import { LIST_SEARCH_CLASS, ListHeader } from "@/components/commons/list-header";
import { StaffImageHoverPreview } from "@/components/staff/staff-media-preview";
import { ROUTES } from "@/constants/routes";
import { apiErrorMessage, apiErrorStatus, useMyApiClassrooms } from "@/features/saas/hooks-api";
import { StaffFormSelect } from "@/components/staff/staff-form";
import { academicYearLabel } from "@/components/saas/class-form-dialog";
import { localYears, useLocalContentMutations, useTeacherLocalContent } from "@/features/saas/hooks-local-content";
import { LOCAL_KIND_LABELS } from "@/features/saas/hooks-teaching";
import { StoryCascadeNotice, useStoryCascadeGuard, useStoryUsages } from "@/components/saas/story-cascade-warning";
import type { LocalItem, LocalKind } from "@/services/local-content.service";
import { useAuthStore } from "@/store/auth.store";
import { useEvents } from "@/features/events/hooks";
import { ERA_CONFIG, type EventEra } from "@/services/event.service";
import { useCharacters } from "@/features/characters/hooks";

const STATES: LocalReviewState[] = ["DRAFT", "PUBLISHED", "HIDDEN"];

/**
 * Kho tư liệu (Role Matrix rows 12–14): the teacher's own contexts / characters and colleagues'
 * school-wide ones. Teachers publish their own content; the School Admin only oversees it.
 */
export default function LocalHistoryPage() {
  return (
    <SaasShell
      variant="app"
      title="Soạn tư liệu"
      description="Sự kiện lịch sử và nhân vật bạn soạn cho lớp."
    >
      <React.Suspense fallback={null}>
        <LocalHistoryFromUrl />
      </React.Suspense>
    </SaasShell>
  );
}

/** Which list is shown comes from the URL (?kind=), picked in the sidebar's "Soạn tư liệu" drop-down. */
function LocalHistoryFromUrl() {
  const kind: LocalKind = useSearchParams().get("kind") === "CHARACTER" ? "CHARACTER" : "CONTEXT";
  return <LocalHistory kind={kind} />;
}

function LocalHistory({ kind }: { kind: LocalKind }) {
  const api = useTeacherLocalContent();
  const counts: Record<LocalKind, number> = { CONTEXT: api.contexts.length, CHARACTER: api.characters.length };
  const contextNames = React.useMemo(() => new Map(api.contexts.map((c) => [c.id, c.name])), [api.contexts]);

  return (
    <section className="space-y-4 rounded-sm border border-border-card bg-[var(--bg-surface)] p-4 sm:p-6">
      <ListHeader
        title={`Danh sách ${LOCAL_KIND_LABELS[kind].toLowerCase()}`}
        total={counts[kind]}
        actions={
          <>
            <Link href={ROUTES.TEACHING.LOCAL_TRASH_OF(kind)} className="btn-line w-full sm:w-auto">
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Thùng rác
            </Link>
            <Link href={ROUTES.TEACHING.LOCAL_NEW(kind)} className="btn-crimson w-full sm:w-auto">
              <Plus className="h-4 w-4" aria-hidden="true" /> Soạn {LOCAL_KIND_LABELS[kind].toLowerCase()} mới
            </Link>
          </>
        }
      />

      <QueryState isLoading={api.isLoading} isError={api.isError} error={api.error} onRetry={api.refetch}>
        <ApiList key={kind} kind={kind} items={kind === "CONTEXT" ? api.contexts : api.characters} truncated={api.truncated} contextNames={contextNames} />
      </QueryState>
    </section>
  );
}

const ALL_STATES = "ALL";

function ApiList({ kind, items, truncated, contextNames }: { kind: LocalKind; items: LocalItem[]; truncated: boolean; contextNames: Map<string, string> }) {
  const myUid = useAuthStore((s) => s.user?.uid);
  const myUserName = useAuthStore((s) => s.user?.userName);
  // userName as a fallback: it is unique and kept in sync from /users/me even when a persisted uid is stale.
  const isMine = (c: LocalItem) => !!c.createdBy && (c.createdBy.uid === myUid || (!!myUserName && c.createdBy.userName === myUserName));
  // Cung nguon lop voi trang soan (useMyApiClassrooms) de ten lop khop.
  const { classes } = useMyApiClassrooms("TEACHER");
  const classNames = React.useMemo(() => classLabels(classes), [classes]);
  const [state, setState] = React.useState<LocalReviewState | typeof ALL_STATES>(ALL_STATES);
  const mine = items.filter(isMine);
  const others = items.filter((c) => !isMine(c));
  // Header counts every item; open on "Giáo viên khác soạn" when only colleagues' items exist so the list isn't empty.
  const [owner, setOwner] = React.useState<Owner>(() => (myUid && !mine.length && others.length ? "OTHERS" : "MINE"));
  const [search, setSearch] = React.useState("");

  const library = useLibrary(kind).data?.totalElements;
  const ofOwner = owner === "MINE" ? mine : others;
  const q = normalizeText(search);
  const rows = ofOwner
    .filter((c) => (state === ALL_STATES || reviewState(c) === state) && (!q || normalizeText(c.name).includes(q)))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <SearchInput value={search} onChange={setSearch} placeholder="Tìm theo tên..." className={LIST_SEARCH_CLASS} />
        <StaffFormSelect
          value={owner}
          onValueChange={(v) => setOwner(v as Owner)}
          className="w-full sm:w-[220px]"
          options={[
            { value: "MINE", label: `Tôi soạn (${mine.length})` },
            { value: "OTHERS", label: `Giáo viên khác soạn (${others.length})` },
            { value: "HISTORYTALK", label: library == null ? "HistoryTalk" : `HistoryTalk (${library})` },
          ]}
        />
        {owner !== "HISTORYTALK" && (
        <StaffFormSelect
          value={state}
          onValueChange={setState}
          className="w-full sm:w-44"
          options={[
            { value: ALL_STATES, label: "Mọi trạng thái" },
            ...STATES.map((s) => ({ value: s, label: `${REVIEW_STATE_LABELS[s]} (${ofOwner.filter((c) => reviewState(c) === s).length})` })),
          ]}
        />
        )}
      </div>

      {truncated && owner !== "HISTORYTALK" && <p className="text-xs text-content-muted">Đang hiển thị 100 mục mới nhất mỗi loại.</p>}

      {owner === "HISTORYTALK" ? (
        <HistoryTalkList kind={kind} search={search} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={BookMarked}
          title={ofOwner.length ? "Không có mục phù hợp" : `Chưa có ${LOCAL_KIND_LABELS[kind].toLowerCase()} nào`}
          description={
            owner === "MINE"
              ? others.length && !ofOwner.length
                ? `Soạn nội dung mới để giao bài cho lớp, hoặc xem ${others.length} mục ở "Giáo viên khác soạn".`
                : "Soạn nội dung mới để giao bài cho lớp."
              : "Giáo viên khác trong trường chưa chia sẻ nội dung nào cho toàn trường."
          }
        />
      ) : (
        // Cung bo cot voi bang noi dung cua Content Admin (staff/contexts, staff/characters), them cot Lop vi noi dung giao vien gan theo lop.
        <TableShell className="[&_td]:px-3 [&_th]:px-3">
          <thead>
            <tr>
              <th className={TH}>{kind === "CONTEXT" ? "Sự kiện lịch sử" : "Nhân vật"}</th>
              <th className={TH}>Trạng thái</th>
              {kind === "CONTEXT" && <th className={TH}>Kịch bản</th>}
              <th className={TH}>Người xem</th>
              {kind === "CHARACTER" && <th className={cn(TH, "hidden xl:table-cell")}>Giọng đọc</th>}
              {/* Merged cells (picture with name, era · year with place, lifespan under the name) keep it in the panel. */}
              <th className={cn(TH, "hidden min-[1400px]:table-cell")}>{kind === "CONTEXT" ? "Thời gian · Địa điểm" : "Sự kiện lịch sử"}</th>
              {owner === "OTHERS" && <th className={TH}>Người tạo</th>}
              {/* Last and pinned right, as in the Content Admin tables: the action stays in view when the row scrolls. */}
              <th className={cn(TH, "sticky right-0 z-10 border-l border-[var(--border-default)] bg-[var(--bg-deep)] shadow-[-10px_0_12px_-10px_rgba(0,0,0,0.25)]")}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const wide = c.contentScope === "SCHOOL_WIDE";
              const cls = (c.classIds ?? []).map((id) => classNames.get(id)).filter(Boolean);
              const href = ROUTES.TEACHING.LOCAL_EDIT(c.id, kind);
              const ctxNames = (c.contextIds ?? []).map((id) => contextNames.get(id)).filter(Boolean);
              const thumb = (
                <StaffImageHoverPreview
                  src={c.imageUrl}
                  alt={c.name}
                  thumbClassName={kind === "CONTEXT" ? "h-11 w-16 rounded-md border" : "h-10 w-10 rounded-full border"}
                  previewClassName={kind === "CONTEXT" ? "h-48 w-72" : "h-64 w-48"}
                  sizes="80px"
                  previewSizes="288px"
                  fallback={kind === "CONTEXT" ? <ImageIcon className="h-5 w-5" /> : <UserRound className="h-5 w-5" />}
                />
              );
              return (
                <tr key={c.id} className={TR}>
                  {kind === "CONTEXT" ? (
                    <td className={TD}>
                      <div className="flex items-center gap-3">
                        {thumb}
                        <div className="w-[160px] min-w-0">
                          <Link href={href} className="block truncate font-semibold text-content-heading hover:text-[var(--accent-gold)]" title={c.name}>
                            {c.name}
                          </Link>
                          <p className="mt-0.5 truncate text-xs text-content-muted" title={c.description}>
                            {c.description || "—"}
                          </p>
                        </div>
                      </div>
                    </td>
                  ) : (
                    <td className={TD}>
                      <div className="flex items-center gap-3">
                        {thumb}
                        <div className="w-[180px] min-w-0">
                          <Link href={href} className="block truncate font-semibold text-content-heading hover:text-[var(--accent-gold)]" title={c.name}>
                            {c.name}
                          </Link>
                          <p className="mt-0.5 truncate text-xs text-content-muted">{[c.title, lifeYears(c)].filter(Boolean).join(" · ") || "—"}</p>
                        </div>
                      </div>
                    </td>
                  )}
                  <td className={TD}>
                    {owner === "MINE" ? <PublishToggle item={c} kind={kind} /> : <LocalReviewBadge item={c} />}
                    {/* Last edit under the status, as in the Content Admin tables. */}
                    <p className="mt-1 whitespace-nowrap text-[12px] tabular-nums text-content-muted">Sửa {formatDate(c.updatedAt)}</p>
                  </td>
                  {kind === "CONTEXT" && (
                    <td className={TD}>
                      <LocalStoryBadge item={c} editable={owner === "MINE"} />
                    </td>
                  )}
                  <td className={TD}>
                    {owner === "MINE" ? (
                      <ClassPicker item={c} classes={classes} />
                    ) : (
                    <span
                      className="inline-flex max-w-[140px] items-center gap-1.5 text-[13px] text-content-text"
                      title={wide ? "Học sinh và giáo viên cả trường đều thấy" : "Chỉ học sinh các lớp được gán thấy"}
                    >
                      {wide ? <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--men-lam)]" aria-hidden="true" /> : <Lock className="h-3.5 w-3.5 shrink-0 text-content-muted" aria-hidden="true" />}
                      <span className="truncate">{wide ? "Toàn trường" : cls.length ? cls.join(", ") : c.classIds?.length ? "Riêng lớp" : "Chưa gán lớp"}</span>
                    </span>
                    )}
                  </td>
                  {kind === "CHARACTER" && (
                    <td className={cn(TD, "hidden xl:table-cell")}>
                      {/* How the character speaks in a chat: its voice and pronouns. */}
                      <p className="flex items-center gap-1.5 whitespace-nowrap text-[13px] text-content-text" title="Giọng đọc">
                        <Volume2 className="h-3.5 w-3.5 shrink-0 text-content-muted" aria-hidden="true" />
                        {c.voiceId || "Giọng mặc định"}
                      </p>
                      <p className="mt-0.5 whitespace-nowrap text-xs text-content-muted">
                        Xưng “{c.selfPronoun || "ta"}” · gọi “{c.addressPronoun || "ngươi"}”
                      </p>
                    </td>
                  )}
                  {kind === "CONTEXT" ? (
                    <td className={cn(TD, "hidden min-[1400px]:table-cell")}>
                      <p className="whitespace-nowrap text-[13px] text-content-text">
                        {[c.era ? ERA_LABEL[c.era] : null, localYears(c)].filter(Boolean).join(" · ") || "—"}
                      </p>
                      <p className="mt-0.5 max-w-[140px] truncate text-xs text-content-muted" title={c.location ?? undefined}>{c.location || "—"}</p>
                    </td>
                  ) : (
                    <td className={cn(TD, "hidden min-[1400px]:table-cell")}>
                      <span className="block max-w-[170px] truncate text-[13px] text-content-text" title={ctxNames.join(", ")}>{ctxNames.length ? ctxNames.join(", ") : "—"}</span>
                    </td>
                  )}
                  {owner === "OTHERS" && <td className={cn(TD, "text-[13px] text-content-muted")}>{c.createdBy?.fullName ?? "—"}</td>}
                  <td className={cn(TD, "sticky right-0 z-10 border-l border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[-10px_0_12px_-10px_rgba(0,0,0,0.25)]")}>
                    <div className="flex items-center gap-1.5">
                      <Link
                        href={href}
                        className="inline-flex h-8 items-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-[13px] font-semibold text-content-heading transition-colors hover:border-[var(--border-strong)]"
                      >
                        {owner === "MINE" ? "Chỉnh sửa" : "Xem"}
                      </Link>
                      {owner === "MINE" && <RowMenu item={c} kind={kind} />}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </TableShell>
      )}
    </div>
  );
}

/* ───────────────────────── HistoryTalk library ───────────────────────── */

/** Tôi soạn / Giáo viên khác soạn (giáo viên khác chia sẻ toàn trường) / HistoryTalk (thư viện chính thức, chỉ xem và giao). */
type Owner = "MINE" | "OTHERS" | "HISTORYTALK";

/** Cung tham so voi o chon noi dung cua trang giao bai nen dung chung cache. */
const LIBRARY_PARAMS = { page: 1, limit: 100 };

function useLibrary(kind: LocalKind) {
  const events = useEvents(LIBRARY_PARAMS);
  const characters = useCharacters(LIBRARY_PARAMS, undefined, { enabled: kind === "CHARACTER" });
  return kind === "CONTEXT" ? events : characters;
}

const yearText = (y: number | undefined) => (y == null ? null : y < 0 ? `${-y} TCN` : String(y));

/** Official HistoryTalk contexts / characters: open them in the library, or assign them straight away. */
function HistoryTalkList({ kind, search }: { kind: LocalKind; search: string }) {
  const events = useEvents(LIBRARY_PARAMS);
  const characters = useCharacters(LIBRARY_PARAMS, undefined, { enabled: kind === "CHARACTER" });
  const query = kind === "CONTEXT" ? events : characters;
  const q = normalizeText(search);
  const assignType = kind === "CONTEXT" ? "CONTEXT_READING" : "AI_CHAT_ROLEPLAY";
  const assignHref = (id: string) => `${ROUTES.TEACHING.ASSIGNMENT_NEW}?type=${assignType}&source=library&targetId=${encodeURIComponent(id)}`;
  const shownEvents = (events.data?.content ?? []).filter((e) => !q || normalizeText(`${e.title} ${e.location ?? ""}`).includes(q));
  const shownCharacters = (characters.data?.content ?? []).filter((c) => !q || normalizeText(`${c.name} ${c.title ?? ""}`).includes(q));
  const empty = kind === "CONTEXT" ? shownEvents.length === 0 : shownCharacters.length === 0;

  // Same columns as "Tôi soạn" / "Giáo viên khác soạn"; where those show the draft / published state, the official
  // library shows where the content comes from (always published, read-only for teachers).
  const source = (
    <span
      title="Nội dung chính thức của HistoryTalk: luôn sẵn sàng cho học sinh, bạn xem và giao bài được nhưng không sửa."
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--status-info-border,var(--border-default))] bg-[var(--status-neutral-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--men-lam)]"
    >
      <Globe className="h-3 w-3" aria-hidden="true" /> HistoryTalk
    </span>
  );
  const everyClass = (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[13px] text-content-text" title="Mọi học sinh trên HistoryTalk đều thấy">
      <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--men-lam)]" aria-hidden="true" /> Mọi lớp
    </span>
  );
  const actions = (id: string, viewHref: string) => (
    <div className="flex items-center gap-1.5">
      <Link
        href={assignHref(id)}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-[13px] font-semibold text-content-heading transition-colors hover:border-[var(--border-strong)]"
      >
        <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" /> Giao bài
      </Link>
      <Link
        href={viewHref}
        className="grid h-8 w-8 place-items-center rounded-lg text-content-muted transition-colors hover:bg-[var(--bg-elevated)] hover:text-content-heading"
        aria-label="Xem trong thư viện"
        title="Xem trong thư viện"
      >
        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
  const thumb = (src: string | null | undefined, alt: string) => (
    <StaffImageHoverPreview
      src={src}
      alt={alt}
      thumbClassName={kind === "CONTEXT" ? "h-11 w-16 rounded-md border" : "h-10 w-10 rounded-full border"}
      previewClassName={kind === "CONTEXT" ? "h-48 w-72" : "h-64 w-48"}
      sizes="80px"
      previewSizes="288px"
      fallback={kind === "CONTEXT" ? <ImageIcon className="h-5 w-5" /> : <UserRound className="h-5 w-5" />}
    />
  );

  return (
    <QueryState isLoading={query.isLoading} isError={query.isError} error={query.error} onRetry={() => void query.refetch()}>
      {empty ? (
        <EmptyState icon={BookMarked} title="Không có mục phù hợp" description="Thử từ khóa khác." />
      ) : (
        <TableShell className="[&_td]:px-3 [&_th]:px-3">
          <thead>
            <tr>
              <th className={TH}>{kind === "CONTEXT" ? "Ảnh" : "Nhân vật"}</th>
              {kind === "CONTEXT" && <th className={TH}>Tiêu đề</th>}
              <th className={TH}>Nguồn</th>
              <th className={TH}>Người xem</th>
              {kind === "CONTEXT" ? (
                <>
                  <th className={TH}>Thời đại</th>
                  <th className={TH}>Năm</th>
                  <th className={TH}>Địa điểm</th>
                </>
              ) : (
                <>
                  <th className={TH}>Sự kiện lịch sử</th>
                  <th className={TH}>Thời gian sống</th>
                </>
              )}
              <th className={cn(TH, "sticky right-0 z-10 border-l border-[var(--border-default)] bg-[var(--bg-deep)] shadow-[-10px_0_12px_-10px_rgba(0,0,0,0.25)]")}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {kind === "CONTEXT"
              ? shownEvents.map((e) => (
                  <tr key={e.id} className={TR}>
                    <td className={TD}>{thumb(e.imageUrl, e.title)}</td>
                    <td className={TD}>
                      <Link href={ROUTES.EVENT_DETAIL(e.id)} className="block w-[190px] truncate font-semibold text-content-heading hover:text-[var(--accent-gold)]" title={e.title}>
                        {e.title}
                      </Link>
                      <p className="mt-0.5 w-[190px] truncate text-xs text-content-muted" title={e.summary}>{e.summary || "—"}</p>
                    </td>
                    <td className={TD}>{source}</td>
                    <td className={TD}>{everyClass}</td>
                    <td className={cn(TD, "text-[13px] text-content-text")}>{eraLabel(e.era)}</td>
                    <td className={cn(TD, "whitespace-nowrap text-[13px] tabular-nums text-content-muted")}>{e.yearLabel ?? yearText(e.year) ?? "—"}</td>
                    <td className={TD}>
                      <span className="block max-w-[120px] truncate text-[13px] text-content-muted" title={e.location}>{e.location || "—"}</span>
                    </td>
                    <td className={cn(TD, "sticky right-0 z-10 border-l border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[-10px_0_12px_-10px_rgba(0,0,0,0.25)]")}>{actions(e.id, ROUTES.EVENT_DETAIL(e.id))}</td>
                  </tr>
                ))
              : shownCharacters.map((c) => {
                  const ctx = (c.contexts?.map((x) => x.name) ?? c.events?.map((x) => x.title) ?? []).filter(Boolean);
                  return (
                    <tr key={c.id} className={TR}>
                      <td className={TD}>
                        <div className="flex items-center gap-3">
                          {thumb(c.imageUrl ?? c.avatarUrl, c.name)}
                          <div className="w-[180px] min-w-0">
                            <Link href={ROUTES.CHAT(c.id)} className="block truncate font-semibold text-content-heading hover:text-[var(--accent-gold)]" title={c.name}>
                              {c.name}
                            </Link>
                            <p className="mt-0.5 truncate text-xs text-content-muted">{c.title || "—"}</p>
                          </div>
                        </div>
                      </td>
                      <td className={TD}>{source}</td>
                      <td className={TD}>{everyClass}</td>
                      <td className={TD}>
                        <span className="block max-w-[170px] truncate text-[13px] text-content-text" title={ctx.join(", ")}>{ctx.length ? ctx.join(", ") : "—"}</span>
                      </td>
                      <td className={cn(TD, "whitespace-nowrap text-[13px] tabular-nums text-content-muted")}>{lifeYears(c) ?? "—"}</td>
                      <td className={cn(TD, "sticky right-0 z-10 border-l border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[-10px_0_12px_-10px_rgba(0,0,0,0.25)]")}>{actions(c.id, ROUTES.CHAT(c.id))}</td>
                    </tr>
                  );
                })}
          </tbody>
        </TableShell>
      )}
    </QueryState>
  );
}

/** Era of an official event / character ("MEDIEVAL" or "medieval") as its Vietnamese label. */
function eraLabel(raw: string | null | undefined) {
  if (!raw) return "—";
  const key = raw.toLowerCase() as EventEra;
  return key in ERA_CONFIG ? ERA_CONFIG[key].label : raw;
}

/**
 * Bat / tat hien thi ngay tren dong, khoi phai mo trang soan: bat = xuat ban (nhu nut "Lưu & xuất bản"), tat = an voi hoc sinh.
 * Noi dung chi danh cho lop ma chua gan lop nao thi khong bat duoc (hoc sinh khong ai thay).
 */
function PublishToggle({ item, kind }: { item: LocalItem; kind: LocalKind }) {
  const m = useLocalContentMutations();
  const update = item.type === "CONTEXT" ? m.updateContext : m.updateCharacter;
  const on = reviewState(item) === "PUBLISHED";
  const noAudience = !on && item.contentScope !== "SCHOOL_WIDE" && !item.classIds?.length;
  const busy = update.isPending || m.setStatus.isPending;
  const cascade = useStoryCascadeGuard();
  /** The switch asks first: turning it on shows the item to students at once, turning it off hides it. */
  const [pending, setPending] = React.useState<boolean | null>(null);

  const change = (next: boolean) => {
    const onError = (error: unknown) => toast.error(apiErrorMessage(error, next ? "Không xuất bản được. Vui lòng thử lại." : "Không ẩn được nội dung. Vui lòng thử lại."));
    if (next) {
      update.mutate(
        { id: item.id, payload: { isPublished: true } },
        { onSuccess: () => toast.success(`Đã xuất bản “${item.name}”`), onError },
      );
    } else {
      const hide = () =>
        m.setStatus.mutate(
          { kind, id: item.id, payload: { status: "INACTIVE" } },
          { onSuccess: () => toast.success(`Đã ẩn “${item.name}” với học sinh`), onError },
        );
      // Hiding a character used in a published story moves the story back to draft: warn first.
      if (item.type === "CHARACTER") void cascade.guard([item.id], "ẩn", hide);
      else hide();
    }
  };

  return (
    <>
    <label
      className={cn("relative z-10 inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg", noAudience ? "cursor-not-allowed" : "cursor-pointer")}
      title={noAudience ? "Chưa gán lớp nào: mở trang soạn để chọn lớp trước khi xuất bản" : on ? "Học sinh đang thấy. Tắt để ẩn" : "Bật để học sinh thấy"}
    >
      <Switch
        checked={on}
        onCheckedChange={setPending}
        disabled={busy || noAudience}
        aria-label={`Hiển thị “${item.name}” với học sinh`}
        className="h-5 w-9 data-[state=checked]:bg-[var(--status-success)] data-[state=unchecked]:bg-[var(--border-strong)]"
      />
      <span className={cn("text-[13px]", on ? "font-medium text-[var(--status-success)]" : "text-content-muted")}>
        {busy ? "Đang lưu..." : REVIEW_STATE_LABELS[reviewState(item)]}
      </span>
    </label>
    {cascade.dialog}
    <ConfirmDialog
      open={pending !== null}
      onOpenChange={(open) => !open && setPending(null)}
      title={pending ? `Xuất bản “${item.name}”?` : `Ẩn “${item.name}” với học sinh?`}
      description={pending ? "Học sinh các lớp được chọn sẽ thấy nội dung này ngay." : "Học sinh sẽ không thấy nội dung này nữa. Bạn có thể xuất bản lại bất cứ lúc nào."}
      confirmLabel={pending ? "Đồng ý, xuất bản" : "Ẩn với học sinh"}
      variant={pending ? "primary" : "warning"}
      onConfirm={() => {
        if (pending !== null) change(pending);
        setPending(null);
      }}
    />
    </>
  );
}

/**
 * Who sees the item, changed right from the list: the whole school, or the ticked classes. Replaces the "…" menu
 * (its "Chỉnh sửa" repeated the button next to it, and "Chia sẻ toàn trường" is the first choice here).
 */
type PickerClass = { id: string; className: string; academicYear?: number | null };

/** Class names for the list; the school year is added to a name shared by classes of different years (10A1 of 2025 and 2026). */
function classLabels(classes: PickerClass[]) {
  const count = new Map<string, number>();
  classes.forEach((c) => count.set(c.className, (count.get(c.className) ?? 0) + 1));
  return new Map(
    classes.map((c) => [c.id, (count.get(c.className) ?? 0) > 1 && c.academicYear != null ? `${c.className} (${academicYearLabel(c.academicYear)})` : c.className]),
  );
}

function ClassPicker({ item, classes: allClasses }: { item: LocalItem; classes: PickerClass[] }) {
  // Newest school year first, then by name, so this year's classes sit on top.
  const classes = React.useMemo(
    () => [...allClasses].sort((a, b) => (b.academicYear ?? 0) - (a.academicYear ?? 0) || a.className.localeCompare(b.className, "vi", { numeric: true })),
    [allClasses],
  );
  const labels = React.useMemo(() => classLabels(classes), [classes]);
  const m = useLocalContentMutations();
  const update = item.type === "CONTEXT" ? m.updateContext : m.updateCharacter;
  const cascade = useStoryCascadeGuard();
  const savedWide = item.contentScope === "SCHOOL_WIDE";
  const savedIds = React.useMemo(() => item.classIds ?? [], [item.classIds]);
  const [open, setOpen] = React.useState(false);
  const [wide, setWide] = React.useState(savedWide);
  const [ids, setIds] = React.useState<string[]>(savedIds);

  const names = savedIds.map((id) => labels.get(id)).filter(Boolean);
  const label = savedWide ? "Toàn trường" : names.length ? names.join(", ") : savedIds.length ? "Riêng lớp" : "Chưa gán lớp";

  const onOpenChange = (next: boolean) => {
    if (next) {
      setWide(savedWide);
      setIds(savedIds);
    }
    setOpen(next);
  };

  const run = () =>
    update.mutate(
      { id: item.id, payload: { contentScope: wide ? "SCHOOL_WIDE" : "CLASS_ONLY", classIds: ids } },
      {
        onSuccess: () => {
          toast.success(`Đã đổi lớp được xem “${item.name}”`);
          setOpen(false);
        },
        onError: (error) => toast.error(apiErrorMessage(error, "Không đổi được lớp được xem. Vui lòng thử lại.")),
      },
    );

  const save = () => {
    // Nothing changed: just close, rather than saving and toasting "Đã đổi…".
    if (wide === savedWide && (wide || (ids.length === savedIds.length && ids.every((id) => savedIds.includes(id))))) {
      setOpen(false);
      return;
    }
    if (!wide && ids.length === 0) {
      toast.error("Chọn ít nhất một lớp, hoặc chọn Toàn trường.");
      return;
    }
    // Narrowing who sees a character can hide it from a published story's students: warn first.
    const narrowing = (savedWide && !wide) || savedIds.some((id) => !ids.includes(id));
    if (narrowing && item.type === "CHARACTER") void cascade.guard([item.id], "đổi lớp được xem", run);
    else run();
  };

  return (
    <>
      <DropdownMenu open={open} onOpenChange={onOpenChange}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={update.isPending}
            title="Đổi lớp được xem"
            className="relative z-10 inline-flex max-w-[170px] items-center gap-1.5 rounded-md border border-transparent px-1.5 py-1 text-[13px] text-content-text transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)]"
          >
            {savedWide ? (
              <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--men-lam)]" aria-hidden="true" />
            ) : (
              <Lock className="h-3.5 w-3.5 shrink-0 text-content-muted" aria-hidden="true" />
            )}
            <span className="truncate">{label}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-content-muted" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          <DropdownMenuLabel>Ai được xem</DropdownMenuLabel>
          <DropdownMenuCheckboxItem checked={wide} onCheckedChange={(v) => setWide(!!v)} onSelect={(e) => e.preventDefault()}>
            <Globe className="h-4 w-4" aria-hidden="true" /> Toàn trường
          </DropdownMenuCheckboxItem>
          <DropdownMenuSeparator />
          {classes.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-content-muted">Bạn chưa có lớp nào.</p>
          ) : (
            classes.map((c) => (
              <DropdownMenuCheckboxItem
                key={c.id}
                // Picking a class while "Toàn trường" is on switches to just that class: the classes used to be
                // greyed out until "Toàn trường" was unticked first, which nobody guessed.
                checked={!wide && ids.includes(c.id)}
                onCheckedChange={(v) => {
                  if (wide) {
                    setWide(false);
                    setIds([c.id]);
                  } else setIds((prev) => (v ? [...prev, c.id] : prev.filter((x) => x !== c.id)));
                }}
                onSelect={(e) => e.preventDefault()}
              >
                <span className="flex-1">Lớp {c.className}</span>
                {c.academicYear != null && <span className="text-xs tabular-nums text-content-muted">{academicYearLabel(c.academicYear)}</span>}
              </DropdownMenuCheckboxItem>
            ))
          )}
          <DropdownMenuSeparator />
          <div className="flex justify-end gap-2 p-1.5">
            <button type="button" className="btn-line h-8 px-3 text-xs" onClick={() => setOpen(false)}>
              Hủy
            </button>
            <button type="button" className="btn-crimson h-8 px-3 text-xs disabled:opacity-60" onClick={save} disabled={update.isPending}>
              {update.isPending ? "Đang lưu..." : "Lưu"}
            </button>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
      {cascade.dialog}
    </>
  );
}

/**
 * Story of a local context (one per context): its title, as a link to the story editor for the teacher's own
 * contexts (the arrow says it opens another page). A draft is marked "Nháp"; none invites writing one.
 */
function LocalStoryBadge({ item, editable }: { item: LocalItem; editable: boolean }) {
  const script = isStoryScript(item.storyScript) ? item.storyScript : null;
  const state = !script ? "none" : script.status === "published" ? "published" : "draft";
  const title = script?.title?.trim() || "Kịch bản chưa đặt tên";
  const hint =
    state === "published"
      ? `${title} · đã xuất bản: học sinh xem kịch bản này thay cho video giới thiệu.`
      : state === "draft"
        ? `${title} · bản nháp: học sinh chưa thấy. Mở trình soạn và bấm Xuất bản khi xong.`
        : "Soạn kịch bản kể chuyện cho sự kiện lịch sử này.";
  if (state === "none") {
    const cls = "inline-flex whitespace-nowrap rounded-full border border-dashed border-[var(--border-strong)] px-2.5 py-0.5 text-xs font-semibold text-content-muted";
    return editable ? (
      <Link href={ROUTES.TEACHING.LOCAL_STORY(item.id)} title={hint} className={cn(cls, "transition-colors hover:border-[var(--text-primary)] hover:text-content-heading")}>
        + Soạn kịch bản
      </Link>
    ) : (
      <span className={cls}>Chưa có</span>
    );
  }
  const body = (
    <>
      <BookOpenText className="size-4 shrink-0 text-[var(--text-tertiary)]" aria-hidden="true" />
      <span className="truncate">{title}</span>
      {state === "draft" && (
        <span className="shrink-0 rounded-sm border border-[var(--border-strong)] px-1 text-[12px] font-semibold text-content-muted">Nháp</span>
      )}
      {editable && <ArrowUpRight className="size-3.5 shrink-0 opacity-60 transition-opacity group-hover:opacity-100" aria-hidden="true" />}
    </>
  );
  const cls = "flex max-w-[220px] items-center gap-1.5 text-[13px] font-semibold text-content-heading";
  return editable ? (
    <Link href={ROUTES.TEACHING.LOCAL_STORY(item.id)} title={hint} className={cn(cls, "group hover:text-[var(--accent-gold)] hover:underline underline-offset-4")}>
      {body}
    </Link>
  ) : (
    <span className={cls} title={hint}>{body}</span>
  );
}

/** The row's "…" menu, as on the content admin's lists: move the item to the trash (same confirmation as the editor). */
function RowMenu({ item, kind }: { item: LocalItem; kind: LocalKind }) {
  const m = useLocalContentMutations();
  const [open, setOpen] = React.useState(false);
  // Deleting a character used in a published story puts that story back to draft: say so in the dialog.
  const usages = useStoryUsages(kind === "CHARACTER" ? [item.id] : [], "teacher", open);
  const label = LOCAL_KIND_LABELS[kind].toLowerCase();
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={m.remove.isPending}
            aria-label={`Thao tác với ${item.name}`}
            className="relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-sm text-content-muted hover:bg-[var(--bg-elevated)] hover:text-content-heading disabled:opacity-50"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem className="text-[var(--accent-danger)] focus:text-[var(--accent-danger)]" onSelect={() => setOpen(true)}>
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Chuyển vào thùng rác
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        variant="danger"
        title={`Xóa ${label}?`}
        description={`“${item.name}” cùng các dữ liệu con (tài liệu, bộ đề, phiên chat, bài tập đang giao) sẽ được chuyển vào thùng rác, học sinh không còn thấy. Có thể khôi phục trong Thùng rác.`}
        confirmLabel="Xóa"
        // Busy while the delete runs (it also trashes documents, chats and assignments, so it takes a moment): a
        // second click on "Xóa" sent a second DELETE, which found the character already gone and showed
        // "Không tìm thấy nhân vật địa phương".
        isPending={m.remove.isPending}
        onConfirm={() =>
          m.remove.mutate(
            { kind, id: item.id },
            {
              onSuccess: () => {
                setOpen(false);
                toast.success(`Đã chuyển “${item.name}” vào thùng rác`);
              },
              onError: (error) => {
                setOpen(false);
                if (apiErrorStatus(error) === 404) toast.info(`“${item.name}” đã được xóa trước đó`);
                else toast.error(apiErrorMessage(error, "Không xóa được. Vui lòng thử lại."));
              },
            },
          )
        }
      >
        <StoryCascadeNotice usages={usages} />
      </ConfirmDialog>
    </>
  );
}
