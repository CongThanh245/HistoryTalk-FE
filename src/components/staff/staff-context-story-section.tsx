"use client";

import { BookOpen, Loader2 } from "lucide-react";
import { ROUTES } from "@/constants/routes";
import { useEventDetail } from "@/features/events/hooks";
import { isPlayableScript, isStoryScript } from "@/features/story/story-script";
import { GuardedEditorLink } from "./guarded-editor-link";

/**
 * The context's visual-novel story (one per context, stored on the context). The node editor needs the whole
 * screen, so it opens on its own page and comes back here.
 */
export function StaffContextStorySection({ contextId, contextPublished, dirty }: { contextId: string; contextPublished: boolean; dirty: boolean }) {
  const { data: event, isLoading } = useEventDetail(contextId);
  const script = isStoryScript(event?.storyScript) ? event!.storyScript! : null;
  const playable = isPlayableScript(script);
  const lines = script ? script.nodes.filter((n) => n.data.kind === "line").length : 0;
  const quizzes = script ? script.nodes.filter((n) => n.data.kind === "quiz").length : 0;

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--content-muted)]">
        Không bắt buộc. Nhân vật lịch sử kể lại sự kiện lịch sử theo kiểu visual novel, xen lựa chọn và câu hỏi. Khi kịch bản đã xuất bản, người học
        xem kịch bản thay cho video giới thiệu.
      </p>
      {isLoading ? (
        <p className="flex items-center gap-2 text-sm text-[var(--content-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Đang tải kịch bản...
        </p>
      ) : script ? (
        <div className="rounded-sm border border-border-card bg-[var(--bg-elevated)] p-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-[var(--content-heading)]">{script.title || "Kịch bản chưa đặt tên"}</p>
            <span
              className={
                script.status === "published"
                  ? "rounded-sm bg-[#3D6B63] px-2 py-0.5 text-[11px] font-semibold text-white"
                  : "rounded-sm border border-[var(--border-strong)] px-2 py-0.5 text-[11px] font-semibold text-[var(--content-muted)]"
              }
            >
              {script.status === "published" ? "Đã xuất bản" : "Bản nháp"}
            </span>
          </div>
          <p className="mt-1 text-[var(--content-muted)]">
            {lines} lời thoại{quizzes ? ` · ${quizzes} câu hỏi` : ""}
            {script.status === "published" && !playable ? " · chưa có nội dung để phát" : ""}
          </p>
          {script.status !== "published" && (
            <p className="mt-1 text-xs text-[var(--content-muted)]">Người học chưa thấy bản nháp. Xuất bản kịch bản trong trình soạn.</p>
          )}
          {!contextPublished && <p className="mt-1 text-xs text-[var(--content-muted)]">Sự kiện lịch sử chưa xuất bản nên người học chưa thấy kịch bản.</p>}
        </div>
      ) : (
        <p className="rounded-sm border border-dashed border-[var(--border-strong)] px-4 py-3 text-sm text-[var(--content-muted)]">
          Sự kiện lịch sử chưa có kịch bản kể chuyện.
        </p>
      )}
      <GuardedEditorLink href={ROUTES.STAFF.STORY_EDITOR(contextId)} dirty={dirty} className="btn-crimson inline-flex">
        <BookOpen className="h-4 w-4" aria-hidden="true" /> {script ? "Mở trình soạn kịch bản" : "Soạn kịch bản"}
      </GuardedEditorLink>
    </div>
  );
}
