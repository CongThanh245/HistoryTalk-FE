"use client";

import * as React from "react";
import { EyeOff, FileText, Send, ShieldAlert, Undo2 } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { StoryCascadeNotice, useStoryUsages } from "@/components/saas/story-cascade-warning";
import { StaffFormSelect, StaffFormTextarea } from "@/components/staff/staff-form";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/empty-state";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SaasShell, SearchInput, formatDate, normalizeText } from "@/components/saas/saas-ui";
import {
  LocalItemPreview,
  LocalReviewBadge,
  LocalScopeTag,
  QueryState,
  REVIEW_STATE_LABELS,
  ReviewNote,
  reviewState,
  type LocalReviewState,
} from "@/components/saas/local-content-ui";
import { ContentKindLabel } from "@/components/saas/school-content-review";
import { apiErrorMessage, useApiSchoolClassrooms } from "@/features/saas/hooks-api";
import { LOCAL_SCOPE_LABEL, useSchoolLocalContent, useSchoolLocalDocuments, useSetLocalStatus } from "@/features/saas/hooks-local-content";
import { LOCAL_KIND_LABELS } from "@/features/saas/hooks-teaching";
import type { LocalItem, LocalKind, LocalScope, LocalStatus } from "@/services/local-content.service";
import { cn } from "@/lib/utils/cn";
import { LocalContextStory } from "@/components/saas/local-context-story";
import { LIST_SEARCH_CLASS, ListHeader } from "@/components/commons/list-header";

/** School Admin: oversee the local history content teachers publish themselves (Role Matrix row 13, Sprint 6 API v3). */
export default function SchoolContentPage() {
  return (
    <SaasShell
      title="Nội dung giáo viên"
      description="Nội dung giáo viên đã đăng; ẩn hoặc trả lại nếu không phù hợp."
    >
      <ContentReview />
    </SaasShell>
  );
}

/** Drafts stay with the teacher until they publish them, so they are not listed here. */
type Tab = Exclude<LocalReviewState, "DRAFT">;
const TABS: Tab[] = ["PUBLISHED", "HIDDEN"];

const EMPTY: Record<Tab, string> = {
  PUBLISHED: "Giáo viên chưa xuất bản nội dung nào.",
  HIDDEN: "Không có nội dung nào đang bị ẩn.",
};

type Action = "PUBLISH" | "HIDE" | "RETURN";

const ACTIONS: Record<Tab, Action[]> = {
  PUBLISHED: ["HIDE", "RETURN"],
  HIDDEN: ["PUBLISH", "RETURN"],
};

const ACTION_META: Record<Action, { label: string; status: LocalStatus; icon: typeof Send; className: string; done: string }> = {
  PUBLISH: { label: "Hiển thị lại", status: "ACTIVE", icon: Send, className: "btn-crimson", done: "Đã hiển thị lại" },
  HIDE: { label: "Ẩn với học sinh", status: "INACTIVE", icon: EyeOff, className: "btn-ink", done: "Đã ẩn" },
  RETURN: { label: "Trả lại giáo viên", status: "DRAFT", icon: Undo2, className: "btn-line", done: "Đã trả lại" },
};

/** Confirm dialog copy per action; the note is saved as `reviewNote` and shown to the teacher. */
const ACTION_DIALOG: Record<Action, { title: (name: string) => string; description?: string; notePlaceholder: string }> = {
  PUBLISH: {
    title: (name) => `Hiển thị lại ${name}?`,
    notePlaceholder: "Ghi chú cho giáo viên (không bắt buộc)",
  },
  HIDE: {
    title: (name) => `Ẩn ${name} với học sinh?`,
    description: "Học sinh sẽ không còn thấy nội dung. Giáo viên thấy ghi chú của bạn và có thể chỉnh sửa rồi xuất bản lại.",
    notePlaceholder: "Lý do ẩn (không bắt buộc)",
  },
  RETURN: {
    title: (name) => `Trả lại ${name}?`,
    description: "Nội dung trở về bản nháp, học sinh không còn thấy. Giáo viên chỉnh sửa theo ghi chú rồi xuất bản lại.",
    notePlaceholder: "Bắt buộc: cần chỉnh sửa gì? Giáo viên sẽ thấy ghi chú này.",
  },
};

const DISCLAIMER =
  "Nhà trường chịu trách nhiệm về tính xác thực của nội dung địa phương do giáo viên đăng tải. HistoryTalk không chịu trách nhiệm với nội dung này.";

const ALL = "ALL";

/** Nhan pham vi theo goc nhin nha truong: "Riêng tôi" (cua GV) doi thanh lop duoc gan. */
function useScopeLabel() {
  const classes = useApiSchoolClassrooms({ page: 0, size: 200 });
  const names = React.useMemo(() => new Map((classes.data?.items ?? []).map((c) => [c.id, c.className])), [classes.data]);
  return React.useCallback(
    (it: Pick<LocalItem, "contentScope" | "classIds">) => {
      if (it.contentScope === "SCHOOL_WIDE") return undefined;
      const cls = (it.classIds ?? []).map((id) => names.get(id)).filter(Boolean);
      return cls.length ? `Riêng lớp ${cls.join(", ")}` : "Riêng giáo viên";
    },
    [names],
  );
}

function ContentReview() {
  const { items, truncated, isLoading, isError, error, refetch } = useSchoolLocalContent();
  const scopeLabel = useScopeLabel();
  const setStatus = useSetLocalStatus();

  const [tab, setTab] = React.useState<Tab>("PUBLISHED");
  const [kind, setKind] = React.useState<LocalKind | typeof ALL>(ALL);
  const [scope, setScope] = React.useState<LocalScope | typeof ALL>(ALL);
  const [author, setAuthor] = React.useState(ALL);
  const [search, setSearch] = React.useState("");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [checked, setChecked] = React.useState<Set<string>>(new Set());
  /** Action waiting for confirmation (and an optional note). */
  const [pending, setPending] = React.useState<{ action: Action; targets: LocalItem[] } | null>(null);
  const [note, setNote] = React.useState("");

  const counts = Object.fromEntries(TABS.map((t) => [t, items.filter((it) => reviewState(it) === t).length])) as Record<Tab, number>;
  const q = normalizeText(search);
  const filtered = items
    .filter(
      (it) =>
        reviewState(it) === tab &&
        (kind === ALL || it.type === kind) &&
        (scope === ALL || it.contentScope === scope) &&
        (author === ALL || it.createdBy?.uid === author) &&
        (!q || normalizeText(it.name).includes(q)),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const selectable = tab === "PUBLISHED";
  const visibleChecked = filtered.filter((it) => checked.has(it.id));
  const allChecked = filtered.length > 0 && visibleChecked.length === filtered.length;
  const selected = selectedId ? items.find((it) => it.id === selectedId) ?? null : null;

  const authors = [...new Map(items.filter((it) => it.createdBy).map((it) => [it.createdBy!.uid, it.createdBy!.fullName])).entries()];
  const authorOptions = [{ value: ALL, label: "Tất cả giáo viên" }, ...authors.map(([value, label]) => ({ value, label }))];
  const kindOptions: { value: LocalKind | typeof ALL; label: string }[] = [
    { value: ALL, label: "Tất cả loại" },
    { value: "CONTEXT", label: LOCAL_KIND_LABELS.CONTEXT },
    { value: "CHARACTER", label: LOCAL_KIND_LABELS.CHARACTER },
  ];
  const scopeOptions: { value: LocalScope | typeof ALL; label: string }[] = [
    { value: ALL, label: "Mọi phạm vi" },
    { value: "CLASS_ONLY", label: "Riêng lớp / giáo viên" },
    { value: "SCHOOL_WIDE", label: LOCAL_SCOPE_LABEL.SCHOOL_WIDE },
  ];

  const changeTab = (next: Tab) => {
    setTab(next);
    setChecked(new Set());
  };

  const toggle = (id: string, on: boolean) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const apply = async (action: Action, targets: LocalItem[], reviewNote?: string) => {
    const meta = ACTION_META[action];
    const results = await Promise.allSettled(
      targets.map((it) => setStatus.mutateAsync({ kind: it.type, id: it.id, payload: { status: meta.status, note: reviewNote } })),
    );
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    const ok = targets.length - failed.length;
    if (ok) toast.success(targets.length === 1 ? `${meta.done} “${targets[0].name}”` : `${meta.done} ${ok} nội dung`);
    if (failed.length) toast.error(apiErrorMessage(failed[0].reason, `Không cập nhật được ${failed.length} nội dung.`));
    setChecked(new Set());
  };

  const ask = (action: Action, targets: LocalItem[]) => {
    setNote("");
    setPending({ action, targets });
  };
  const handleAction = (action: Action, it: LocalItem) => ask(action, [it]);
  const dialog = pending ? ACTION_DIALOG[pending.action] : null;
  // Hiding / returning characters used in published stories moves those stories back to draft.
  const hiddenCharacterIds = pending && pending.action !== "PUBLISH" ? pending.targets.filter((t) => t.type === "CHARACTER").map((t) => t.id) : [];
  const storyUsages = useStoryUsages(hiddenCharacterIds, "school", hiddenCharacterIds.length > 0);
  const dialogName = pending ? (pending.targets.length > 1 ? `${pending.targets.length} nội dung` : `“${pending.targets[0]?.name ?? ""}”`) : "";

  return (
    <div className="space-y-5">
      {/* The school's list layout (as Học sinh / Giáo viên): filters, then the count, then the table. */}
      <section className="space-y-4 rounded-sm border border-border-card bg-[var(--bg-surface)] p-4 sm:p-6">
        <ListHeader
          title="Danh sách nội dung giáo viên"
          count={
            <>
              <b className="tabular-nums text-content-heading">{isLoading ? "…" : filtered.length}</b> nội dung
              {truncated && " · đang hiển thị 100 mục mới nhất mỗi loại"}
            </>
          }
          actions={
            selectable &&
            visibleChecked.length > 0 && (
              <button
                type="button"
                className="btn-ink w-full disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                disabled={setStatus.isPending}
                onClick={() => ask("HIDE", visibleChecked)}
              >
                <EyeOff className="h-4 w-4" aria-hidden="true" /> Ẩn {visibleChecked.length} mục đã chọn
              </button>
            )
          }
        >
          <SearchInput value={search} onChange={setSearch} placeholder="Tìm theo tên sự kiện lịch sử, nhân vật..." className={LIST_SEARCH_CLASS} />
          <StaffFormSelect
            value={tab}
            onValueChange={(v) => changeTab(v as Tab)}
            options={TABS.map((t) => ({ value: t, label: `${REVIEW_STATE_LABELS[t]} (${counts[t]})` }))}
            className="w-full sm:w-[170px]"
          />
          <StaffFormSelect value={kind} onValueChange={setKind} options={kindOptions} className="w-full sm:w-[150px]" />
          <StaffFormSelect value={scope} onValueChange={setScope} options={scopeOptions} className="w-full sm:w-[150px]" />
          <StaffFormSelect value={author} onValueChange={setAuthor} options={authorOptions} className="w-full sm:w-[170px]" />
        </ListHeader>

      <QueryState isLoading={isLoading} isError={isError} error={error} onRetry={refetch}>
        {filtered.length === 0 ? (
          <EmptyState title={EMPTY[tab]} description="Đổi bộ lọc hoặc chọn trạng thái khác." />
        ) : (
          <div className="overflow-x-auto rounded-sm border-b border-border-card">
            <Table className="min-w-[860px]">
              <TableHeader>
                <TableRow className="border-b border-border-card">
                  {selectable && (
                    <TableHead className="w-10 px-4">
                      <Checkbox
                        aria-label="Chọn tất cả"
                        checked={allChecked}
                        onCheckedChange={(v) => setChecked(v ? new Set(filtered.map((it) => it.id)) : new Set())}
                      />
                    </TableHead>
                  )}
                  {["Loại", "Tên", "Giáo viên soạn", "Phạm vi", "Cập nhật", "Trạng thái"].map((h) => (
                    <TableHead key={h} className="px-4 text-[13px] font-semibold text-[var(--text-tertiary)]">
                      {h}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((it) => (
                  <TableRow
                    key={it.id}
                    className={cn(
                      "cursor-pointer border-b border-[var(--border-default)] last:border-b-0 hover:bg-[var(--status-neutral-bg)]!",
                      selectedId === it.id && "bg-[var(--status-neutral-bg)]",
                    )}
                    onClick={() => setSelectedId(it.id)}
                  >
                    {selectable && (
                      <TableCell className="px-4" onClick={(e) => e.stopPropagation()}>
                        <Checkbox aria-label={`Chọn ${it.name}`} checked={checked.has(it.id)} onCheckedChange={(v) => toggle(it.id, !!v)} />
                      </TableCell>
                    )}
                    <TableCell className="px-4">
                      <ContentKindLabel kind={it.type} />
                    </TableCell>
                    <TableCell className="max-w-[320px] px-4">
                      <button
                        type="button"
                        className="block w-full truncate text-left font-semibold text-content-heading hover:text-[var(--accent-gold)]"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedId(it.id);
                        }}
                      >
                        {it.name}
                      </button>
                    </TableCell>
                    <TableCell className="px-4">{it.createdBy?.fullName ?? "—"}</TableCell>
                    <TableCell className="px-4">
                      <LocalScopeTag item={it} label={scopeLabel(it)} />
                    </TableCell>
                    <TableCell className="px-4 tabular-nums">{formatDate(it.updatedAt)}</TableCell>
                    <TableCell className="px-4">
                      <LocalReviewBadge item={it} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </QueryState>
      </section>

      <ReviewSheet item={selected} scopeLabel={selected ? scopeLabel(selected) : undefined} busy={setStatus.isPending} onOpenChange={(o) => !o && setSelectedId(null)} onAction={handleAction} />

      <ConfirmDialog
        open={!!pending}
        onOpenChange={(o) => !o && setPending(null)}
        variant={pending?.action === "PUBLISH" ? "primary" : "warning"}
        title={dialog ? dialog.title(dialogName) : ""}
        description={pending?.action === "PUBLISH" ? "Học sinh của trường sẽ thấy lại nội dung này." : dialog?.description}
        confirmLabel={pending ? ACTION_META[pending.action].label : undefined}
        // Without a note the teacher only sees the item turn into a draft, with no reason why.
        confirmDisabled={pending?.action === "RETURN" && !note.trim()}
        onConfirm={() => {
          if (pending) void apply(pending.action, pending.targets, note.trim() || undefined);
          setPending(null);
        }}
      >
        <StoryCascadeNotice usages={storyUsages} />
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-content-heading">Ghi chú cho giáo viên{pending?.action === "RETURN" && " *"}</span>
          <StaffFormTextarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={dialog?.notePlaceholder}
            maxLength={1000}
            className="min-h-[90px] resize-y"
          />
        </label>
      </ConfirmDialog>
    </div>
  );
}

function ReviewSheet({
  item,
  scopeLabel,
  busy,
  onOpenChange,
  onAction,
}: {
  item: LocalItem | null;
  scopeLabel?: string;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onAction: (action: Action, item: LocalItem) => void;
}) {
  const raw = item ? reviewState(item) : null;
  const state: Tab | null = raw === "DRAFT" ? null : raw;
  return (
    <Sheet open={!!item} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="staff-theme w-full gap-0 border-l border-border-card bg-[var(--bg-surface)] p-0 text-content-text shadow-none sm:max-w-xl"
      >
        {item && state && (
          <>
            <SheetHeader className="space-y-2 border-b border-[var(--border-default)] p-5 pr-12">
              <div className="flex flex-wrap items-center gap-2">
                <span title={item.contentScope === "SCHOOL_WIDE" ? "Học sinh và giáo viên cả trường đều thấy" : "Chỉ học sinh các lớp được gán thấy"}>
                  <LocalScopeTag item={item} label={scopeLabel} />
                </span>
                <ContentKindLabel kind={item.type} />
                <LocalReviewBadge item={item} />
              </div>
              <SheetTitle className="archive-title is-plain text-2xl leading-[1.25]">{item.name}</SheetTitle>
              <SheetDescription className="text-xs text-content-muted">
                {item.createdBy?.fullName ?? "Giáo viên đã rời trường"} · cập nhật {formatDate(item.updatedAt)}
                {item.approvedBy && ` · xuất bản bởi ${item.approvedBy.fullName}`}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              <p className="flex items-start gap-2 text-xs text-content-muted">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]" aria-hidden="true" />
                {DISCLAIMER}
              </p>

              <ReviewNote item={item} />

              {/* The context's story, drafts included, to check it before (or after) students hear it. */}
              {item.type === "CONTEXT" && (
                <section className="space-y-2">
                  <h4 className="text-[13px] font-semibold text-[var(--text-tertiary)]">Học sinh sẽ thấy</h4>
                  <LocalContextStory item={item} viewer="schoolAdmin" includeDraft portal={false} />
                </section>
              )}

              {/* The cover above already shows a context's picture. */}
              <LocalItemPreview item={item} hideImage={item.type === "CONTEXT"} />

              <ReviewDocuments item={item} />
            </div>

            <div className="flex flex-col gap-2 border-t border-border-card p-4 sm:flex-row sm:flex-wrap">
              {ACTIONS[state].map((a) => {
                const meta = ACTION_META[a];
                const Icon = meta.icon;
                return (
                  <button
                    key={a}
                    type="button"
                    disabled={busy}
                    className={cn(meta.className, "w-full disabled:opacity-60 sm:w-auto")}
                    onClick={() => onAction(a, item)}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" /> {meta.label}
                  </button>
                );
              })}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** Documents the teacher attached for the AI, so the admin can check the sources. */
function ReviewDocuments({ item }: { item: LocalItem }) {
  const query = useSchoolLocalDocuments(item.type, item.id);
  const [open, setOpen] = React.useState<string | null>(null);
  const docs = query.data ?? [];
  return (
    <div className="space-y-2">
      <h4 className="text-[13px] font-semibold text-[var(--text-tertiary)]">Tài liệu đính kèm ({docs.length})</h4>
      {query.isLoading ? (
        <p className="text-sm text-content-muted">Đang tải tài liệu...</p>
      ) : query.isError ? (
        <p className="text-sm text-[var(--accent-danger)]">{apiErrorMessage(query.error, "Không tải được tài liệu.")}</p>
      ) : docs.length === 0 ? (
        <p className="text-sm text-content-muted">Giáo viên chưa đính kèm tài liệu nào.</p>
      ) : (
        <ul className="divide-y divide-[var(--border-default)] border-y border-[var(--border-strong)]">
          {docs.map((d) => (
            <li key={d.docId} className="flex items-start gap-3 py-2.5">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-sm [overflow-wrap:anywhere] font-semibold text-content-heading">{d.title}</p>
                <p className={cn("whitespace-pre-line text-content-muted", open === d.docId ? "text-sm leading-relaxed" : "line-clamp-3 text-xs")}>{d.content}</p>
                {d.content && d.content.length > 200 && (
                  <button
                    type="button"
                    onClick={() => setOpen(open === d.docId ? null : d.docId)}
                    aria-expanded={open === d.docId}
                    className="archive-link text-xs"
                  >
                    {open === d.docId ? "Thu gọn" : "Đọc toàn bộ"}
                  </button>
                )}
                {d.fileUrl && (
                  <a href={d.fileUrl} target="_blank" rel="noreferrer" className="archive-link break-all text-xs">
                    {d.fileUrl}
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
