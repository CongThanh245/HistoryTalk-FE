"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, BookOpen, Link2, Loader2, Plus, Trash2, Unlink } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { useStoryCascadeGuard } from "@/components/saas/story-cascade-warning";
import { GuardedEditorLink } from "@/components/staff/guarded-editor-link";
import { StaffFormSelect } from "@/components/staff/staff-form";
import { Field, IconAction, Panel, SectionHeading, formatDate } from "@/components/saas/saas-ui";
import { ROUTES } from "@/constants/routes";
import { apiErrorMessage } from "@/features/saas/hooks-api";
import { storyStats } from "@/features/story/graph-utils";
import { isPlayableScript, isStoryScript } from "@/features/story/story-script";
import {
  useCharacterContextLinks,
  useCharacterContexts,
  useContextQuizzes,
  useLocalContentMutations,
  useTeacherLocalContent,
} from "@/features/saas/hooks-local-content";
import type { LocalItem } from "@/services/local-content.service";
import { cn } from "@/lib/utils/cn";

/* Sprint 7 additions to the teacher's local content editor: context links, battle map and quizzes. */

/* ───────────────────────── Character ↔ contexts ───────────────────────── */

/**
 * A saved character can join several contexts (POST/DELETE .../characters/{id}/contexts/{contextId}). The picker lists
 * the teacher's own contexts and colleagues' school-wide ones; the API also accepts official HistoryTalk contexts.
 */
export function LinkedContextsPanel({
  characterId,
  canEdit,
  onLinked,
}: {
  characterId: string;
  canEdit: boolean;
  /** After a new link: every event the character is now linked to (so its audience can follow them). */
  onLinked?: (contexts: LocalItem[]) => void;
}) {
  const linked = useCharacterContexts(characterId);
  const { contexts } = useTeacherLocalContent(canEdit);
  const { link, unlink } = useCharacterContextLinks(characterId);
  const cascade = useStoryCascadeGuard();
  const [pick, setPick] = React.useState("");

  const linkedIds = new Set((linked.data ?? []).map((c) => c.id));
  const options = contexts.filter((c) => !linkedIds.has(c.id)).map((c) => ({ value: c.id, label: c.name }));

  const add = () => {
    if (!pick) return;
    const name = contexts.find((c) => c.id === pick)?.name ?? "sự kiện lịch sử";
    link.mutate(pick, {
      onSuccess: async () => {
        setPick("");
        const fresh = await linked.refetch();
        if (onLinked && fresh.data) onLinked(fresh.data);
        else toast.success(`Đã liên kết với “${name}”`);
      },
      onError: (e) => toast.error(apiErrorMessage(e, "Không liên kết được sự kiện lịch sử.")),
    });
  };

  // Sits under the form's own "Sự kiện lịch sử" section title: no card, no second heading.
  return (
    <div className="space-y-4">
      {linked.isPending ? (
        <p className="text-sm text-content-muted">Đang tải...</p>
      ) : linked.isError ? (
        <p className="text-sm text-[var(--accent-danger)]">{apiErrorMessage(linked.error, "Không tải được sự kiện lịch sử liên kết.")}</p>
      ) : (linked.data ?? []).length === 0 ? (
        <p className="text-sm text-content-muted">Chưa liên kết sự kiện lịch sử nào.</p>
      ) : (
        <ul className="divide-y divide-[var(--border-default)] border-y border-[var(--border-strong)]">
          {(linked.data ?? []).map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2.5">
              <Link2 className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-content-heading">{c.name}</span>
              {c.year != null && <span className="text-xs tabular-nums text-content-muted">{c.year}</span>}
              {canEdit && (
                <IconAction
                  label={`Bỏ liên kết ${c.name}`}
                  tone="danger"
                  onClick={() =>
                    // Only the story of this context is affected by unlinking it.
                    void cascade.guard(
                      [characterId],
                      "bỏ liên kết",
                      () =>
                        unlink.mutate(c.id, {
                          onSuccess: () => toast.success(`Đã bỏ liên kết “${c.name}”`),
                          onError: (e) => toast.error(apiErrorMessage(e, "Không bỏ liên kết được.")),
                        }),
                      (u) => u.contextId === c.id,
                    )
                  }
                >
                  <Unlink className="h-4 w-4" />
                </IconAction>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <Field label="Thêm sự kiện lịch sử" className="flex-1">
            <StaffFormSelect
              value={pick}
              onValueChange={setPick}
              placeholder={options.length ? "Chọn sự kiện lịch sử" : "Không còn sự kiện lịch sử nào để thêm"}
              options={options}
              disabled={!options.length}
              className="w-full"
            />
          </Field>
          <button type="button" className="btn-ink disabled:opacity-60" disabled={!pick || link.isPending} onClick={add}>
            {link.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />} Liên kết
          </button>
        </div>
      )}
      {cascade.dialog}
    </div>
  );
}

/* ───────────────────────── Map: pins & camera focuses ───────────────────────── */

/**
 * The context's visual-novel story, written in the same node editor as HistoryTalk's contexts (own page).
 * Students see it on the context once its status is "Đã xuất bản".
 */
export function LocalStoryPanel({ item, canEdit, dirty = false }: { item: LocalItem; canEdit: boolean; /** Unsaved form changes on the page. */ dirty?: boolean }) {
  const { updateContext } = useLocalContentMutations();
  const [clearOpen, setClearOpen] = React.useState(false);
  const script = isStoryScript(item.storyScript) ? item.storyScript : null;
  const playable = isPlayableScript(script);
  const stats = script ? storyStats(script.nodes) : null;
  const editHref = ROUTES.TEACHING.LOCAL_STORY(item.id);

  // One status per state, so the teacher sees at a glance whether students can watch it and what to do next.
  const status = !script
    ? null
    : script.status !== "published"
      ? { tone: "draft" as const, label: "Bản nháp", hint: "Học sinh chưa xem được. Mở trình soạn và bật Xuất bản." }
      : !item.isPublished
        ? { tone: "draft" as const, label: "Chờ xuất bản sự kiện", hint: "Xuất bản sự kiện lịch sử này để học sinh xem được kịch bản." }
        : !playable
          ? { tone: "draft" as const, label: "Chưa có nội dung", hint: "Kịch bản chưa có bước nào để phát." }
          : { tone: "live" as const, label: "Học sinh đang xem được", hint: null };

  return (
    // Under the form's own "Kịch bản kể chuyện" section title: no card, no second heading.
    <div className="space-y-3">
      {script && status && stats ? (
        <div className="flex flex-col gap-4 rounded-md border border-[var(--border-default)] p-4 sm:flex-row sm:items-center">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-md bg-[var(--accent-blood)]/10 text-[var(--accent-blood)]">
            <BookOpen className="size-6" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-semibold text-content-heading">{script.title || "Kịch bản chưa đặt tên"}</p>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                  status.tone === "live"
                    ? "bg-[var(--accent-teal)]/12 text-[var(--accent-teal)]"
                    : "bg-[var(--accent-gold)]/15 text-[var(--accent-gold)]",
                )}
              >
                <span className={cn("size-1.5 rounded-full", status.tone === "live" ? "bg-[var(--accent-teal)]" : "bg-[var(--accent-gold)]")} />
                {status.label}
              </span>
            </div>
            <p className="text-sm text-content-muted">
              {stats.lines} lời thoại · {stats.interactions} tương tác · khoảng {Math.max(1, Math.round(stats.seconds / 60))} phút
            </p>
            {status.hint && <p className="text-xs text-content-muted">{status.hint}</p>}
          </div>
          {canEdit && (
            <div className="flex shrink-0 gap-2">
              <GuardedEditorLink href={editHref} dirty={dirty} className="btn-crimson">
                <BookOpen className="h-4 w-4" aria-hidden="true" /> Mở trình soạn
              </GuardedEditorLink>
              <button
                type="button"
                title="Xóa kịch bản"
                aria-label="Xóa kịch bản"
                className="btn-line px-3 text-[var(--accent-danger)]"
                onClick={() => setClearOpen(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-md border border-dashed border-[var(--border-default)] px-4 py-6 text-center">
          <BookOpen className="size-6 text-content-muted" aria-hidden="true" />
          <p className="text-sm text-content-muted">Chưa có kịch bản kể chuyện.</p>
          {canEdit && (
            <GuardedEditorLink href={editHref} dirty={dirty} className="btn-crimson">
              <Plus className="h-4 w-4" aria-hidden="true" /> Soạn kịch bản
            </GuardedEditorLink>
          )}
        </div>
      )}

      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        variant="danger"
        title="Xóa kịch bản kể chuyện?"
        description="Toàn bộ lời thoại, lựa chọn và câu hỏi của kịch bản này sẽ bị xóa."
        confirmLabel="Xóa kịch bản"
        onConfirm={() =>
          void updateContext.mutateAsync({ id: item.id, payload: { storyScript: null } }).then(
            () => toast.success("Đã xóa kịch bản"),
            (e) => toast.error(apiErrorMessage(e, "Không xóa được kịch bản.")),
          )
        }
      />
    </div>
  );
}

/* ───────────────────────── Quizzes ───────────────────────── */

/** Quizzes the teacher wrote for one local context (GET/POST .../contexts/{id}/quizzes). */
export function ContextQuizzesPanel({ contextId, canEdit }: { contextId: string; canEdit: boolean }) {
  const quizzes = useContextQuizzes(contextId);

  const rows = quizzes.data?.items ?? [];

  return (
    <Panel>
      <SectionHeading
        title={`Bộ đề (${rows.length})`}
        description="Bộ câu hỏi ôn tập cho sự kiện lịch sử này. Có thể giao cho lớp ở mục Bài tập."
        actions={
          canEdit && (
            // BE bat buoc >= 1 cau hoi khi tao, nen soan o trang rieng roi tao 1 lan.
            <Link href={ROUTES.TEACHING.LOCAL_QUIZ_NEW({ contextId })} className="btn-ink">
              <Plus className="h-4 w-4" aria-hidden="true" /> Tạo bộ đề
            </Link>
          )
        }
      />
      {quizzes.isPending ? (
        <p className="text-sm text-content-muted">Đang tải bộ đề...</p>
      ) : quizzes.isError ? (
        <p className="text-sm text-[var(--accent-danger)]">{apiErrorMessage(quizzes.error, "Không tải được bộ đề.")}</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-content-muted">Chưa có bộ đề nào.</p>
      ) : (
        <ul className="divide-y divide-[var(--border-default)] border-y border-border-card">
          {rows.map((q) => (
            <li key={q.quizId}>
              <Link href={ROUTES.TEACHING.LOCAL_QUIZ(q.quizId)} className="group flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-content-heading group-hover:text-[var(--accent-gold)]">{q.title}</p>
                  <p className="text-xs text-content-muted">
                    {q.questions.length} câu hỏi
                    {q.updatedDate ? ` · cập nhật ${formatDate(q.updatedDate)}` : ""}
                  </p>
                </div>
                <span
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                    q.isPublished
                      ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
                      : "border-[var(--border-strong)] text-[var(--text-secondary)]",
                  )}
                >
                  {q.isPublished ? "Đã xuất bản" : "Nháp"}
                </span>
                <ArrowRight className="h-4 w-4 text-content-muted" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}

    </Panel>
  );
}
