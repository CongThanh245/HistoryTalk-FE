"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { AI_STAGE_LABELS, aiAuthoringService, waitForJob, type AiJob } from "@/services/ai-authoring.service";
import { useStoryEditor } from "@/features/story/editor-store";
import { aiWarningsVi, draftToStory, type AiStoryDraft } from "@/features/story/ai-draft";
import { registerCharacters } from "@/features/story/story-assets";
import { clearPendingAiStory, usePendingAiStory, type PendingAiStory } from "@/features/story/ai-pending-job";
import { useConfirm } from "@/components/commons/use-confirm";
import { fillSceneImages } from "./scene-images";

/** The AI's "tl…"/"wm…" backgrounds turned back into the image URLs. */
function withImageUrls(draft: AiStoryDraft, images: Record<string, string>): AiStoryDraft {
  return {
    ...draft,
    steps: draft.steps.map((st) => (st.type === "line" && st.background && images[st.background] ? { ...st, background: images[st.background] } : st)),
  };
}

/**
 * Toolbar chip for a full-story AI job running in the background: progress while it writes, then "Áp dụng".
 * The job outlives the dialog and the page (see ai-pending-job); nothing replaces the story until the author applies.
 */
export function AiJobChip({ storyKey }: { storyKey: string | null | undefined }) {
  const pending = usePendingAiStory(storyKey);
  const [job, setJob] = useState<AiJob<AiStoryDraft> | null>(null);
  const [ready, setReady] = useState<AiStoryDraft | null>(null);
  const applyRef = useRef<() => void>(() => {});
  const { confirm, dialog } = useConfirm();

  const apply = async (p: PendingAiStory, draft: AiStoryDraft) => {
    const editor = useStoryEditor.getState();
    if (
      editor.nodes.length > 1 &&
      !(await confirm({
        title: "Thay kịch bản hiện tại bằng bản AI viết?",
        description: "Các bước đang có trên khung vẽ sẽ được thay bằng kịch bản AI viết. Bạn có thể hoàn tác bằng Ctrl Z.",
        confirmLabel: "Thay bằng bản AI",
        cancelLabel: "Chưa",
        variant: "warning",
      }))
    )
      return;
    const story = draftToStory(draft);
    registerCharacters(p.characters);
    editor.commit();
    useStoryEditor.setState({ nodes: story.nodes, edges: story.edges, revision: useStoryEditor.getState().revision + 1 });
    editor.updateMeta({ contextId: p.contextId, contextName: p.contextName, narratorId: p.narratorId, ...(draft.title && { title: draft.title }) });
    clearPendingAiStory(p.storyKey);
    const warnings = aiWarningsVi(draft.warnings);
    if (warnings.length) toast.warning(`Đã áp dụng kịch bản AI, còn ${warnings.length} chỗ cần xem lại.`, { description: warnings.slice(0, 3).join(" · ") });
    else toast.success("Đã áp dụng kịch bản AI. Ctrl Z để hoàn tác.");
  };

  useEffect(() => {
    setJob(null);
    setReady(null);
    if (!pending) return;
    const controller = new AbortController();
    const p = pending;
    waitForJob<AiStoryDraft>(p.jobId, setJob, controller.signal)
      .then(async (done) => {
        if (done.status === "succeeded" && done.result) {
          // Image ids back to URLs, then a picture for each scene the AI described but had none for.
          const draft = await fillSceneImages(withImageUrls(done.result, p.images), p.contextName, p.characters.map((c) => c.name));
          if (controller.signal.aborted) return;
          setReady(draft);
          applyRef.current = () => void apply(p, draft);
          toast.success("AI đã viết xong kịch bản", {
            description: "Bấm Áp dụng để thay vào khung vẽ.",
            duration: 15000,
            action: { label: "Áp dụng", onClick: () => applyRef.current() },
          });
          return;
        }
        clearPendingAiStory(p.storyKey);
        if (done.status !== "cancelled") toast.error(done.error ?? "AI không viết được kịch bản. Vui lòng thử lại.");
      })
      .catch((e) => {
        if ((e as Error).name === "AbortError") return;
        clearPendingAiStory(p.storyKey);
        toast.error(
          (e as { response?: { status?: number } }).response?.status === 404
            ? "Phiên AI viết kịch bản đã hết hạn. Vui lòng tạo lại."
            : "Không theo dõi được việc AI viết kịch bản. Vui lòng tạo lại.",
        );
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one watch per job
  }, [pending?.jobId]);

  if (!pending) return dialog;

  if (ready) {
    return (
      <>
        {dialog}
        <div className="flex h-9 shrink-0 items-center overflow-hidden rounded-sm border border-[var(--accent-gold)]">
          <button
            type="button"
            onClick={() => applyRef.current()}
            className="flex h-full cursor-pointer items-center gap-1.5 bg-[var(--accent-gold)] px-3 text-[12.5px] font-semibold text-[#1A1410] hover:brightness-105"
            title="Thay kịch bản trên khung vẽ bằng bản AI vừa viết"
          >
            <Sparkles className="size-4" /> AI viết xong · Áp dụng
          </button>
          <button
            type="button"
            aria-label="Bỏ bản AI viết"
            title="Bỏ bản AI viết"
            onClick={() => clearPendingAiStory(pending.storyKey)}
            className="grid h-full w-8 cursor-pointer place-items-center hover:bg-[var(--bg-deep)]"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {dialog}
      <div
        className="flex h-9 shrink-0 items-center gap-1.5 rounded-sm border border-[var(--border-strong)] pl-2.5 text-[12.5px] font-semibold"
        role="status"
        title="AI đang viết kịch bản. Bạn cứ làm việc khác, kể cả rời trang; viết xong sẽ báo để áp dụng."
      >
        <Loader2 className="size-4 animate-spin" />
        <span className="max-sm:hidden">{job ? AI_STAGE_LABELS[job.stage] : "AI đang viết"}…</span>
        <span className="tabular-nums text-[var(--text-muted)]">{job?.progress ?? 0}%</span>
        <button
          type="button"
          aria-label="Huỷ việc AI đang viết"
          title="Huỷ việc AI đang viết"
          onClick={async () => {
            if (!(await confirm({ title: "Huỷ việc AI đang viết?", description: "Bản AI đang viết sẽ bị bỏ.", confirmLabel: "Huỷ việc này", cancelLabel: "Để AI viết tiếp", variant: "warning" }))) return;
            void aiAuthoringService.cancelJob(pending.jobId).catch(() => {});
            clearPendingAiStory(pending.storyKey);
          }}
          className="grid h-full w-8 cursor-pointer place-items-center rounded-r-sm hover:bg-[var(--bg-deep)]"
        >
          <X className="size-3.5" />
        </button>
      </div>
    </>
  );
}
