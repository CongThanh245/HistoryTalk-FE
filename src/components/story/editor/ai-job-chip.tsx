"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Loader2, Play, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { AI_STAGE_LABELS, aiAuthoringService, waitForJob, type AiJob } from "@/services/ai-authoring.service";
import { useStoryEditor } from "@/features/story/editor-store";
import { aiWarningsVi, draftToStory, type AiStoryDraft } from "@/features/story/ai-draft";
import { registerCharacters } from "@/features/story/story-assets";
import { clearPendingAiStory, usePendingAiStory, type PendingAiStory } from "@/features/story/ai-pending-job";
import { useConfirm } from "@/components/commons/use-confirm";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatDuration, storyStats } from "@/features/story/graph-utils";
import { StoryPlayer } from "../player/story-player";
import { ScaledStage } from "../player/scaled-stage";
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

  // The "AI viết xong" popup (it asks before replacing, so applying needs no second confirm) and its preview.
  const [readyOpen, setReadyOpen] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const readyStory = useMemo(() => (ready ? draftToStory(ready) : null), [ready]);
  const readyStats = readyStory ? storyStats(readyStory.nodes) : null;
  const quizCount = readyStory?.nodes.filter((n) => n.data.kind === "quiz").length ?? 0;
  const choiceCount = readyStory?.nodes.filter((n) => n.data.kind === "choice").length ?? 0;

  const apply = async (p: PendingAiStory, draft: AiStoryDraft) => {
    const editor = useStoryEditor.getState();
    setReadyOpen(false);
    setPreviewing(false);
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
          const draft = await fillSceneImages(withImageUrls(done.result, p.images), p.contextName, p.characters.map((c) => c.name), Object.values(p.images));
          if (controller.signal.aborted) return;
          setReady(draft);
          applyRef.current = () => void apply(p, draft);
          // A popup, not a toast: a toast is easy to miss, and the author should watch the draft before it replaces anything.
          setReadyOpen(true);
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
    const hasStory = useStoryEditor.getState().nodes.length > 1;
    const applyLabel = hasStory ? "Áp dụng, thay thế" : "Áp dụng";
    return (
      <>
        {dialog}
        <Dialog open={readyOpen && !previewing} onOpenChange={setReadyOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Sparkles className="size-5 text-[var(--accent-gold)]" /> AI đã viết xong kịch bản
              </DialogTitle>
              <DialogDescription>
                {ready.title ? <b className="text-[var(--text-primary)]">{ready.title}</b> : "Bản kịch bản mới"}
                {readyStats && (
                  <>
                    {" · "}
                    {readyStats.lines} lời thoại
                    {choiceCount > 0 && `, ${choiceCount} lựa chọn`}
                    {quizCount > 0 && `, ${quizCount} câu hỏi`}
                    {` · khoảng ${formatDuration(readyStats.seconds)}.`}
                  </>
                )}
              </DialogDescription>
            </DialogHeader>
            <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
              Xem thử trước, rồi chọn có dùng bản này không.{" "}
              {hasStory
                ? "Áp dụng sẽ thay các bước đang có trên khung vẽ (hoàn tác được bằng Ctrl Z)."
                : "Áp dụng sẽ đưa kịch bản lên khung vẽ để bạn sửa tiếp."}
            </p>
            <DialogFooter className="gap-2 sm:justify-between">
              <Button type="button" variant="ghost" onClick={() => setReadyOpen(false)} title="Đóng lại; bấm nút trên thanh công cụ để mở lại">
                Để sau
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setPreviewing(true)}>
                  <Play className="size-4" /> Xem thử
                </Button>
                <Button type="button" onClick={() => applyRef.current()}>
                  {applyLabel}
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        {previewing &&
          readyStory &&
          typeof document !== "undefined" &&
          createPortal(
            <div className="fixed inset-0 z-[80] flex flex-col bg-black">
              <div className="absolute left-1/2 top-4 z-[90] flex -translate-x-1/2 items-center gap-2 rounded-sm bg-black/70 p-1.5 pl-3 text-[13px] text-[#F5F2EA] backdrop-blur-sm">
                <span className="font-semibold">Xem thử bản AI viết</span>
                <Button type="button" size="sm" variant="outline" className="h-8 bg-transparent text-[#F5F2EA]" onClick={() => setPreviewing(false)}>
                  Quay lại
                </Button>
                <Button type="button" size="sm" className="h-8" onClick={() => applyRef.current()}>
                  {applyLabel}
                </Button>
              </div>
              <div className="min-h-0 flex-1">
                <ScaledStage fill>
                  <StoryPlayer nodes={readyStory.nodes} edges={readyStory.edges} title={ready.title ?? ""} onClose={() => setPreviewing(false)} />
                </ScaledStage>
              </div>
            </div>,
            document.body,
          )}
        <div className="flex h-9 shrink-0 items-center overflow-hidden rounded-sm border border-[var(--accent-gold)]">
          <button
            type="button"
            onClick={() => setReadyOpen(true)}
            className="flex h-full cursor-pointer items-center gap-1.5 bg-[var(--accent-gold)] px-3 text-[12.5px] font-semibold text-[#1A1410] hover:brightness-105"
            title="Xem thử và áp dụng bản AI vừa viết"
          >
            <Sparkles className="size-4" /> AI viết xong · Xem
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
