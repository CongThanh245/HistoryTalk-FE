"use client";

import * as React from "react";
import type { ColumnDef, SortingFn } from "@tanstack/react-table";
import { useRouter } from "next/navigation";
import { Scroll, Search, Plus, Trash2, RotateCcw, Undo2, Eye, Image, MoreHorizontal } from "lucide-react";
import { StaffShell } from "@/components/staff/staff-shell";
import { StaffDataTable } from "@/components/staff/staff-data-table";
import { StaffImageHoverPreview } from "@/components/staff/staff-media-preview";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StaffFormSelect } from "@/components/staff/staff-form";
import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { useEvents, useUpdateEvent, useDeleteEvent } from "@/features/events/hooks";
import Link from "next/link";
import { ROUTES } from "@/constants/routes";
import { isStoryScript } from "@/features/story/story-script";
import { isBattleMap } from "@/components/historical-map/battle-map.types";
import {
  useTrashList,
  useTrashContextDetails,
  useTrashRestore,
  useTrashPermanentDelete,
} from "@/features/trash/hooks";
import {
  type HistoricalEvent,
  type EventEraBackend,
  ERA_CONFIG,
  EventEra,
} from "@/services/event.service";
import type { TrashItem } from "@/services/trash.service";

type TrashRow = TrashItem & { detail?: HistoricalEvent };
import { cn } from "@/lib/utils/cn";
import { FetchingBadge } from "@/components/commons/fetching-indicator";
import { eraOptionLabel } from "@/constants/eras";

// Constants for Select Options
const ERA_OPTIONS = [
  { value: "ANCIENT" as const, label: eraOptionLabel("ANCIENT", "Cổ đại") },
  { value: "MEDIEVAL" as const, label: eraOptionLabel("MEDIEVAL", "Trung đại") },
  { value: "MODERN" as const, label: eraOptionLabel("MODERN", "Cận đại") },
  { value: "CONTEMPORARY" as const, label: eraOptionLabel("CONTEMPORARY", "Hiện đại") },
];

const publishStatusSorting: SortingFn<HistoricalEvent> = (rowA, rowB, columnId) => {
  const a = rowA.getValue<boolean>(columnId) ? 1 : 0;
  const b = rowB.getValue<boolean>(columnId) ? 1 : 0;
  return a - b;
};

function formatDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return isNaN(date.getTime()) ? "—" : date.toLocaleDateString("vi-VN");
}

function getCreatorName(value: HistoricalEvent["createdBy"]) {
  if (!value) return "—";
  return value.userName ?? value.uid ?? "—";
}


/** Story of a context (one per context): none yet, a draft, or published for learners. */
type StoryState = "none" | "draft" | "published";
const STORY_STATE_LABEL: Record<StoryState, string> = { none: "Chưa có kịch bản", draft: "Kịch bản nháp", published: "Kịch bản đã xuất bản" };
/** In the table cell an empty story reads as the action that creates it. */
const STORY_CELL_LABEL: Record<StoryState, string> = { none: "+ Soạn kịch bản", draft: "Đang soạn · chưa hiển thị", published: "Đang hiển thị" };
const hasBattleMap = (item: HistoricalEvent) => isBattleMap(item.battleMap) && !!item.battleMap.imageUrl;
const storyStateOf = (item: HistoricalEvent): StoryState =>
  !isStoryScript(item.storyScript) ? "none" : item.storyScript.status === "published" ? "published" : "draft";

export default function StaffContextsPage() {
  const router = useRouter();
  const [search, setSearch] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | "published" | "draft">("all");
  const [eraFilter, setEraFilter] = React.useState<"all" | EventEraBackend>("all");
  const [storyFilter, setStoryFilter] = React.useState<"all" | StoryState>("all");
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleteTarget, setDeleteTarget] =
    React.useState<HistoricalEvent | null>(null);
  const [showTrash, setShowTrash] = React.useState(false);
  const [permanentDeleteOpen, setPermanentDeleteOpen] = React.useState(false);
  const [permanentDeleteTarget, setPermanentDeleteTarget] =
    React.useState<{ id: string; title: string } | null>(null);
  const [restoreTarget, setRestoreTarget] =
    React.useState<{ id: string; title: string } | null>(null);
  const [restoreOpen, setRestoreOpen] = React.useState(false);
  const [tablePublishTarget, setTablePublishTarget] =
    React.useState<HistoricalEvent | null>(null);

  const { data, isLoading, isFetching } = useEvents({
    search: search || undefined,
    page: 1,
    limit: 100,
  });
  const updateEvent = useUpdateEvent();
  const deleteEvent = useDeleteEvent();

  const { data: trashItems = [], isLoading: isTrashLoading } = useTrashList("historical-contexts");
  // Details only while the trash is open, so the normal list does not fire one request per trashed item.
  const trashDetails = useTrashContextDetails(showTrash ? trashItems.map((t) => t.id) : []);
  const trashRows = React.useMemo(
    () => trashItems.map((t) => ({ ...t, detail: trashDetails.get(t.id) })),
    [trashItems, trashDetails],
  );
  const restoreContext = useTrashRestore("historical-contexts");
  const permanentDeleteContext = useTrashPermanentDelete("historical-contexts");

  const items = React.useMemo(
    () => (data?.content ?? []).filter((item) => !item.deletedAt),
    [data?.content],
  );
  const displayedItems = React.useMemo(
    () =>
      items.filter((item) => {
        const matchesStatus =
          statusFilter === "all" ||
          (statusFilter === "published" ? item.isPublished : !item.isPublished);
        const matchesEra = eraFilter === "all" || item.era === eraFilter;
        const matchesStory = storyFilter === "all" || storyStateOf(item) === storyFilter;
        return matchesStatus && matchesEra && matchesStory;
      }),
    [eraFilter, items, statusFilter, storyFilter],
  );

  const columns = React.useMemo<ColumnDef<HistoricalEvent>[]>(
    () => [
      // Picture and title in one (pinned) column, as in the character table: a separate picture column cost the
      // room the place / date columns needed.
      {
        accessorKey: "title",
        header: "Sự kiện lịch sử",
        cell: ({ row }) => {
          const summary = row.original.summary || "";
          return (
            <div className="flex w-[280px] items-center gap-3">
              <StaffImageHoverPreview
                src={row.original.imageUrl}
                alt={row.original.title || "Ảnh sự kiện lịch sử"}
                thumbClassName="h-11 w-16 shrink-0 rounded-sm border"
                previewClassName="h-48 w-72"
                sizes="64px"
                previewSizes="288px"
                fallback={<Image className="h-5 w-5" />}
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-content-heading" title={row.original.title}>
                  {row.original.title}
                </p>
                <p className="mt-0.5 truncate text-xs text-content-muted" title={summary}>
                  {summary}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: "isPublished",
        header: "Trạng thái",
        sortDescFirst: false,
        sortingFn: publishStatusSorting,
        cell: ({ row }) => {
          const isDraft = !row.original.isPublished;
          return (
            <div className="space-y-1">
            <div
              className={cn(
                "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold",
                isDraft
                  ? "bg-[var(--status-neutral-bg)] text-[var(--text-tertiary)] border-[var(--border-strong)]"
                  : "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]"
              )}
            >
              <Eye className="h-3 w-3" />
              {isDraft ? "Chưa xuất bản" : "Đã xuất bản"}
            </div>
            {/* Last edit under the status: a separate "Cập nhật" column pushed the table past the panel. */}
            <p className="whitespace-nowrap text-[12px] text-content-muted">
              Sửa {formatDate(row.original.updatedDate)} · {getCreatorName(row.original.createdBy)}
            </p>
            </div>
          );
        },
      },
      // Story and battle map stacked in one column (both are status links to their editors), to keep the table
      // inside the panel.
      {
        id: "story",
        header: "Kịch bản · Lược đồ",
        accessorFn: (row) => storyStateOf(row),
        cell: ({ row }) => {
          const state = storyStateOf(row.original);
          const has = hasBattleMap(row.original);
          const pill = "inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors hover:border-[var(--text-primary)]";
          return (
            <div className="flex flex-col items-start gap-1.5">
              <Link
                href={ROUTES.STAFF.STORY_EDITOR(row.original.id)}
                title={state === "none" ? "Soạn kịch bản kể chuyện" : "Mở trình soạn kịch bản"}
                className={cn(
                  pill,
                  state === "published" && "border-[#3D6B63] bg-[#3D6B63] text-white",
                  state === "draft" && "border-[var(--border-strong)] text-[var(--content-heading)]",
                  state === "none" && "border-dashed border-[var(--border-strong)] text-[var(--text-tertiary)]",
                )}
              >
                {STORY_CELL_LABEL[state]}
              </Link>
              <Link
                href={ROUTES.STAFF.BATTLE_EDITOR(row.original.id, ROUTES.STAFF.CONTEXTS)}
                title={has ? "Mở trình soạn lược đồ" : "Soạn lược đồ trận đánh"}
                className={cn(
                  pill,
                  has ? "border-[var(--border-strong)] text-[var(--content-heading)]" : "border-dashed border-[var(--border-strong)] text-[var(--text-tertiary)]",
                )}
              >
                {has ? "Đã có lược đồ" : "+ Soạn lược đồ"}
              </Link>
            </div>
          );
        },
      },
      {
        id: "actions",
        header: "Thao tác",
        cell: ({ row }) => (
          <div className="flex min-w-[140px] items-center gap-2">
            <Button
              variant="outline"
              className="h-8 rounded-sm px-3 text-xs font-semibold hover:bg-[var(--status-neutral-bg)] hover:text-content-heading border-card-light-border text-content-heading"
              onClick={() => router.push(`/staff/contexts/${row.original.id}`)}
            >
              Chỉnh sửa
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  className="h-8 w-8 rounded-lg p-0 hover:bg-[var(--status-neutral-bg)] hover:text-content-heading border-card-light-border text-content-heading"
                aria-label="Thao tác khác">
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setTablePublishTarget(row.original)}>
                  {row.original.isPublished ? "Ngừng xuất bản" : "Xuất bản"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => {
                    setDeleteTarget(row.original);
                    setDeleteOpen(true);
                  }}
                >
                  <Trash2 className="h-4 w-4" />
                  Chuyển vào thùng rác
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
      // Era, year and place in one column, updated date and author in another: eleven columns overflowed the table.
      {
        accessorKey: "era",
        header: "Thời gian · Địa điểm",
        meta: { wideOnly: true },
        cell: ({ row }) => {
          const eraRaw = row.original.era;
          const era = eraRaw?.toLowerCase() as EventEra | undefined;
          const label = era && era in ERA_CONFIG ? ERA_CONFIG[era]?.label : undefined;
          const year =
            row.original.year < 0 || row.original.beforeTCN ? `${Math.abs(row.original.year)} TCN` : row.original.year;
          return (
            <div className="max-w-[180px] text-xs">
              <p className="font-medium text-content-text">{[label, year].filter((v) => v !== undefined && v !== null && v !== "").join(" · ") || "—"}</p>
              <p className="mt-0.5 truncate text-content-muted" title={row.original.location || undefined}>
                {row.original.location || "—"}
              </p>
            </div>
          );
        },
      },
    ],
    [router],
  );

  // Trash view columns. The trash list only has id + name + deletedAt; details are loaded separately (trashRows).
  const trashColumns = React.useMemo<ColumnDef<TrashRow>[]>(
    () => [
      {
        id: "image",
        header: "Ảnh",
        cell: ({ row }) => (
          <StaffImageHoverPreview
            src={row.original.detail?.imageUrl}
            alt={row.original.title || "Ảnh sự kiện lịch sử"}
            thumbClassName="h-14 w-20 rounded-sm border grayscale"
            previewClassName="h-48 w-72"
            sizes="80px"
            previewSizes="288px"
            fallback={<Image className="h-5 w-5" />}
          />
        ),
      },
      {
        accessorKey: "title",
        header: "Tiêu đề",
        cell: ({ row }) => {
          const summary = row.original.detail?.summary || "";
          return (
            <div className="w-[240px]">
              <p className="truncate text-sm font-semibold text-content-heading" title={row.original.title}>
                {row.original.title}
              </p>
              <p className="mt-0.5 truncate text-xs text-content-muted" title={summary}>
                {summary || "—"}
              </p>
            </div>
          );
        },
      },
      {
        id: "era",
        header: "Thời đại · Năm",
        cell: ({ row }) => {
          const d = row.original.detail;
          if (!d) return <span className="text-xs text-content-muted">—</span>;
          const era = d.era?.toLowerCase() as EventEra | undefined;
          const label = era && era in ERA_CONFIG ? ERA_CONFIG[era]?.label : undefined;
          const year = typeof d.year === "number" ? (d.year < 0 || d.beforeTCN ? `${Math.abs(d.year)} TCN` : String(d.year)) : "";
          return (
            <div className="text-xs">
              <p className="font-medium text-content-text">{label ?? "—"}</p>
              {year && <p className="mt-0.5 text-content-muted">{year}</p>}
            </div>
          );
        },
      },
      {
        id: "location",
        header: "Địa điểm",
        cell: ({ row }) => (
          <span className="block max-w-[140px] truncate text-xs text-content-muted">
            {row.original.detail?.location || "—"}
          </span>
        ),
      },
      {
        id: "status",
        header: "Trước khi xóa",
        cell: ({ row }) => (
          <span className="text-xs text-content-muted">
            {row.original.detail ? (row.original.detail.isPublished ? "Đã xuất bản" : "Bản nháp") : "—"}
          </span>
        ),
      },
      {
        id: "createdBy",
        header: "Người tạo",
        cell: ({ row }) => (
          <div className="text-xs text-content-muted">
            <p>{row.original.detail ? getCreatorName(row.original.detail.createdBy) : "—"}</p>
            {row.original.detail?.createdDate && (
              <p className="mt-0.5 opacity-70">Tạo: {formatDate(row.original.detail.createdDate)}</p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "deletedAt",
        header: "Đã xóa lúc",
        cell: ({ row }) => {
          const date = new Date(row.original.deletedAt);
          return (
            <span className="text-xs text-accent-danger">
              {!isNaN(date.getTime()) ? date.toLocaleString("vi-VN") : "—"}
            </span>
          );
        },
      },
      {
        id: "actions",
        header: () => <div className="text-right pr-4">Thao tác</div>,
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1">
            <Button variant="ghost" size="icon-sm" className="rounded-sm text-accent-blue" title="Khôi phục"
              aria-label={`Khôi phục ${row.original.title}`}
              onClick={() => { setRestoreTarget({ id: row.original.id, title: row.original.title }); setRestoreOpen(true); }}
            >
              <Undo2 className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon-sm" className="rounded-sm text-accent-danger" title="Xóa vĩnh viễn"
              aria-label={`Xóa vĩnh viễn ${row.original.title}`}
              onClick={() => { setPermanentDeleteTarget({ id: row.original.id, title: row.original.title }); setPermanentDeleteOpen(true); }}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <StaffShell
      title="Quản lý sự kiện lịch sử"
      label="Nội dung"
      description="Tạo, cập nhật và kiểm soát sự kiện lịch sử."
      icon={Scroll}
      accent="var(--accent-gold)"
    >
      <section className="rounded-xl border p-6 space-y-5 bg-[var(--bg-surface)] border-border-card">
        {/* Title, count and actions on top; search and filters on their own row, so nothing is squeezed. */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold text-content-heading">
              {showTrash ? "Thùng rác" : "Danh sách sự kiện lịch sử"}
            </h2>
            <p className="text-sm text-content-muted">
              {(showTrash ? isTrashLoading : isLoading) ? (
                "Đang tải..."
              ) : (
                <>
                  {showTrash ? trashItems.length : displayedItems.length} sự kiện lịch sử
                  <FetchingBadge active={isFetching} />
                </>
              )}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className={cn(
                "h-10 rounded-sm px-4 font-semibold",
                showTrash
                  ? "border-accent-danger text-accent-danger bg-[var(--status-danger-bg)]"
                  : "border-card-light-border text-content-heading bg-transparent"
              )}
              onClick={() => setShowTrash(!showTrash)}
            >
              {showTrash ? (
                <><RotateCcw className="h-4 w-4 mr-1.5" /> Danh sách</>
              ) : (
                <><Trash2 className="h-4 w-4 mr-1.5" /> Thùng rác {trashItems.length > 0 && `(${trashItems.length})`}</>
              )}
            </Button>
            {!showTrash && (
              <Button
                className="h-10 rounded-sm px-4 font-semibold border-0 bg-[var(--accent-gold)] text-white hover:bg-[var(--accent-bronze)] transition-all duration-200 active:translate-y-0 cursor-pointer"
                onClick={() => router.push("/staff/contexts/create")}
              >
                <Plus className="h-4 w-4 mr-1.5" /> Tạo sự kiện lịch sử
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="relative w-full sm:min-w-[260px] sm:flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-content-subtle" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm theo tiêu đề..."
                className="pl-10 h-10 rounded-sm border bg-[var(--bg-elevated)] border-[var(--border-strong)]"
              />
            </div>
            <StaffFormSelect
              value={statusFilter}
              onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}
              options={[
                { value: "all", label: "Tất cả" },
                { value: "published", label: "Đã xuất bản" },
                { value: "draft", label: "Chưa xuất bản" },
              ]}
              className="w-full rounded-sm sm:w-[150px]"
            />
            <StaffFormSelect
              value={storyFilter}
              onValueChange={(value) => setStoryFilter(value as typeof storyFilter)}
              options={[
                { value: "all", label: "Mọi kịch bản" },
                { value: "published", label: STORY_STATE_LABEL.published },
                { value: "draft", label: STORY_STATE_LABEL.draft },
                { value: "none", label: STORY_STATE_LABEL.none },
              ]}
              className="w-full rounded-sm sm:w-[170px]"
            />
            <StaffFormSelect
              value={eraFilter}
              onValueChange={(value) => setEraFilter(value as typeof eraFilter)}
              options={[
                { value: "all", label: "Mọi thời đại" },
                ...ERA_OPTIONS,
              ]}
              className="w-full rounded-sm sm:w-[210px]"
            />
        </div>

        {showTrash ? (
          <StaffDataTable columns={trashColumns} data={trashRows} emptyMessage="Thùng rác trống." isLoading={isTrashLoading} />
        ) : (
          <StaffDataTable columns={columns} data={displayedItems} emptyMessage="Không tìm thấy sự kiện lịch sử phù hợp." isLoading={isLoading} isFetching={isFetching} />
        )}
      </section>

      <ConfirmDialog
        open={!!tablePublishTarget}
        onOpenChange={(open) => !open && setTablePublishTarget(null)}
        title={tablePublishTarget?.isPublished ? "Ngừng xuất bản sự kiện lịch sử?" : "Xuất bản sự kiện lịch sử?"}
        description={
          tablePublishTarget?.isPublished
            ? `Sự kiện lịch sử "${tablePublishTarget?.title}" sẽ không hiển thị cho người dùng nữa.`
            : `Sự kiện lịch sử "${tablePublishTarget?.title}" sẽ hiển thị cho người dùng.`
        }
        confirmLabel={tablePublishTarget?.isPublished ? "Ngừng xuất bản" : "Xuất bản"}
        variant="warning"
        isPending={updateEvent.isPending}
        onConfirm={() => {
          if (!tablePublishTarget) return;
          updateEvent.mutate(
            {
              id: tablePublishTarget.id,
              data: { isPublished: !tablePublishTarget.isPublished },
            },
            {
              onSuccess: () => setTablePublishTarget(null),
            },
          );
        }}
      />

      {/* Delete confirm */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Chuyển vào thùng rác?"
        description="Sự kiện lịch sử cùng các bộ đề, phiên chat, ghim bản đồ và bài tập liên quan sẽ được chuyển vào thùng rác. Bạn có thể khôi phục trong mục Thùng rác."
        confirmLabel={deleteEvent.isPending ? "Đang xóa..." : "Chuyển vào thùng rác"}
        variant="danger"
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteEvent.mutate(deleteTarget.id, {
            onSuccess: () => {
              setDeleteOpen(false);
              setDeleteTarget(null);
            },
          });
        }}
        isPending={deleteEvent.isPending}
      />

      {/* Restore confirm */}
      <ConfirmDialog
        open={restoreOpen}
        onOpenChange={setRestoreOpen}
        title="Khôi phục sự kiện lịch sử?"
        description={`Sự kiện lịch sử "${restoreTarget?.title}" sẽ được khôi phục.`}
        confirmLabel="Khôi phục"
        variant="warning"
        onConfirm={() => {
          if (!restoreTarget) return;
          restoreContext.mutate([restoreTarget.id], {
            onSuccess: () => {
              setRestoreOpen(false);
              setRestoreTarget(null);
            },
          });
        }}
        isPending={restoreContext.isPending}
      />

      {/* Permanent Delete confirm */}
      <ConfirmDialog
        open={permanentDeleteOpen}
        onOpenChange={setPermanentDeleteOpen}
        title="Xóa vĩnh viễn sự kiện lịch sử?"
        description="Hành động này không thể hoàn tác. Sự kiện lịch sử sẽ bị xóa hoàn toàn khỏi hệ thống."
        confirmLabel={permanentDeleteContext.isPending ? "Đang xóa..." : "Xóa vĩnh viễn"}
        variant="danger"
        onConfirm={() => {
          if (!permanentDeleteTarget) return;
          permanentDeleteContext.mutate([permanentDeleteTarget.id], {
            onSuccess: () => {
              setPermanentDeleteOpen(false);
              setPermanentDeleteTarget(null);
            },
          });
        }}
        isPending={permanentDeleteContext.isPending}
      />
    </StaffShell>
  );
}
