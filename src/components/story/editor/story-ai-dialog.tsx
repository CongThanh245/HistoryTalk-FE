"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils/cn";
import { getApiErrorMessage } from "@/lib/utils/api-error";
import { AI_STAGE_LABELS, aiAuthoringService, waitForJob, type AiJob } from "@/services/ai-authoring.service";
import type { StoryRepo } from "@/features/story/story-repo";
import { useStoryEditor } from "@/features/story/editor-store";
import { aiWarningsVi, draftToStory, insertSteps, nodeToStep, stepsLeadingTo, type AiStoryDraft } from "@/features/story/ai-draft";
import { STORY_BACKGROUNDS, registerCharacters, type DocumentImage } from "@/features/story/story-assets";
import type { StoryCharacter } from "@/features/story/types";
import { useConfirm } from "@/components/commons/use-confirm";

type Mode = "full" | "continue" | "quiz" | "rewrite";
type Option = { id: string; name: string };

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "full", label: "Tạo cả kịch bản", hint: "Viết mới toàn bộ, thay cho kịch bản hiện tại." },
  { id: "continue", label: "Viết tiếp từ bước đang chọn", hint: "Thêm vài lời thoại nối tiếp, rồi quay lại mạch cũ." },
  { id: "quiz", label: "Thêm câu hỏi sau bước đang chọn", hint: "Một câu hỏi về điều vừa được kể." },
  { id: "rewrite", label: "Viết lại lời thoại đang chọn", hint: "Giữ ý, đổi cách nói theo yêu cầu." },
];
/** 0–3 as buttons, with a sentence that says what the picked number means. */
function CountPicker({
  label,
  value,
  onChange,
  disabled,
  explain,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  disabled?: boolean;
  explain: (n: number) => string;
}) {
  return (
    <div className="grid gap-1.5">
      <span className="font-semibold">{label}</span>
      <div className="flex gap-1.5" role="radiogroup" aria-label={label}>
        {[0, 1, 2, 3].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            disabled={disabled}
            onClick={() => onChange(n)}
            className={cn(
              "h-9 flex-1 cursor-pointer rounded-sm border text-[13px] font-semibold disabled:cursor-not-allowed disabled:opacity-50",
              value === n
                ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--text-inverse)]"
                : "border-[var(--border-strong)] hover:border-[var(--text-primary)]",
            )}
          >
            {n === 0 ? "Không" : n}
          </button>
        ))}
      </div>
      <span className="text-[12px] font-normal leading-snug text-[var(--text-muted)]">{explain(value)}</span>
    </div>
  );
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRESET_BACKGROUNDS = STORY_BACKGROUNDS.map((b) => ({ id: b.id, name: b.name }));

/**
 * AI drafting for the story editor. The AI writes from the documents of a real historical context, so the story
 * is tied to one (the sample contexts have no documents). Its characters join the editor's character list.
 * `repo` lists the contexts and characters it may write from: HistoryTalk's, or the teacher's local ones.
 */
export function StoryAiDialog({ open, onOpenChange, repo }: { open: boolean; onOpenChange: (open: boolean) => void; repo: StoryRepo }) {
  const { confirm, dialog: confirmDialog } = useConfirm();
  const meta = useStoryEditor((s) => s.meta);
  const nodes = useStoryEditor((s) => s.nodes);
  const selected = nodes.find((n) => n.selected) ?? null;
  const kind = selected?.data.kind;

  const available = useMemo<Record<Mode, boolean>>(() => ({
    full: true,
    continue: kind === "start" || kind === "line" || kind === "quiz",
    quiz: kind === "start" || kind === "line" || kind === "quiz",
    rewrite: kind === "line",
  }), [kind]);

  const [mode, setMode] = useState<Mode>("full");
  const [contexts, setContexts] = useState<Option[]>([]);
  const [contextId, setContextId] = useState("");
  const [characters, setCharacters] = useState<StoryCharacter[]>([]);
  const [docImages, setDocImages] = useState<DocumentImage[]>([]);
  const [narratorId, setNarratorId] = useState("");
  const [minutes, setMinutes] = useState(3);
  const [choiceCount, setChoiceCount] = useState(1);
  const [quizCount, setQuizCount] = useState(1);
  const [notes, setNotes] = useState("");
  const [instruction, setInstruction] = useState("ngắn hơn, đúng giọng nhân vật");
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<AiJob<AiStoryDraft> | null>(null);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const jobIdRef = useRef<string | null>(null);

  // Opening picks the best mode for the selection and the story's own context when it is a real one.
  useEffect(() => {
    if (!open) return;
    setError("");
    setMode(kind === "line" || kind === "quiz" || kind === "start" ? "continue" : "full");
    // A story belongs to its context: only offer a choice when the editor has none (it always has one today).
    if (meta && UUID.test(meta.contextId)) {
      setContextId(meta.contextId);
      return;
    }
    repo.listContexts()
      .then(setContexts)
      .catch(() => setError("Không tải được danh sách sự kiện lịch sử."));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [open]);

  useEffect(() => {
    if (!contextId) return;
    repo.listCharacters(contextId)
      .then((mapped) => {
        setCharacters(mapped);
        setNarratorId((current) => (mapped.some((c) => c.id === current) ? current
          : mapped.find((c) => c.id === meta?.narratorId)?.id ?? mapped[0]?.id ?? ""));
      })
      .catch(() => setCharacters([]));
    repo.listDocumentImages(contextId).then(setDocImages).catch(() => setDocImages([]));
  }, [contextId, meta?.narratorId, repo]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const close = (next: boolean) => {
    if (!next && jobIdRef.current) {
      abortRef.current?.abort();
      void aiAuthoringService.cancelJob(jobIdRef.current).catch(() => {});
      jobIdRef.current = null;
    }
    onOpenChange(next);
  };

  const contextName = contexts.find((c) => c.id === contextId)?.name ?? meta?.contextName ?? "";
  // Images of the context's documents go to the AI as "tl1", "tl2"… (short ids, not long URLs), named by their
  // caption, and come back as their URL. Other uploaded images are not offered.
  const idToUrl = new Map(docImages.map((img, i) => [`tl${i + 1}`, img.url]));
  const urlToId = new Map([...idToUrl].map(([id, url]) => [url, id]));
  const backgrounds = [
    ...PRESET_BACKGROUNDS,
    ...docImages.map((img, i) => ({ id: `tl${i + 1}`, name: `Ảnh tư liệu: ${(img.caption || img.docTitle).slice(0, 80)}` })),
  ];
  const base = { contextId, narratorId: narratorId || null, backgrounds };
  /** Steps sent to the AI: an image background becomes its short id (or none when it is not a document image). */
  const outgoing = <T extends Record<string, unknown> | null>(step: T): T =>
    step && step.type === "line" && typeof step.background === "string" && /^https?:/.test(step.background)
      ? { ...step, background: urlToId.get(step.background) ?? null }
      : step;
  /** The AI's draft with its "tl…" backgrounds turned back into the image URLs. */
  const incoming = (draft: AiStoryDraft): AiStoryDraft => ({
    ...draft,
    steps: draft.steps.map((st) => (st.type === "line" && st.background && idToUrl.has(st.background) ? { ...st, background: idToUrl.get(st.background)! } : st)),
  });

  const finish = (draft: AiStoryDraft, applied: string) => {
    registerCharacters(characters);
    const warnings = aiWarningsVi(draft.warnings);
    if (warnings.length) toast.warning(`${applied}, còn ${warnings.length} chỗ cần xem lại.`, { description: warnings.slice(0, 3).join(" · ") });
    else toast.success(`${applied}. Ctrl Z để hoàn tác.`);
    onOpenChange(false);
  };

  const run = async () => {
    if (!contextId) { setError("Chọn sự kiện lịch sử có tài liệu để AI viết theo."); return; }
    if (
      mode === "full" &&
      useStoryEditor.getState().nodes.length > 1 &&
      !(await confirm({
        title: "Thay kịch bản hiện tại bằng bản AI viết?",
        description: "Toàn bộ các bước đang có trên khung vẽ sẽ được thay bằng kịch bản AI viết. Bạn có thể hoàn tác bằng Ctrl Z.",
        confirmLabel: "Thay bằng bản AI",
        cancelLabel: "Giữ kịch bản hiện tại",
        variant: "warning",
      }))
    )
      return;
    setBusy(true);
    setError("");
    setJob(null);
    const editor = useStoryEditor.getState();
    try {
      if (mode === "full") {
        const controller = new AbortController();
        abortRef.current = controller;
        const jobId = await aiAuthoringService.startStory({
          ...base, options: { targetMinutes: minutes, choiceCount, quizCount, notes: notes.trim() || undefined },
        });
        jobIdRef.current = jobId;
        const done = await waitForJob<AiStoryDraft>(jobId, setJob, controller.signal);
        jobIdRef.current = null;
        if (done.status !== "succeeded" || !done.result) { setError(done.error ?? "Không tạo được kịch bản."); return; }
        const story = draftToStory(incoming(done.result));
        editor.commit();
        useStoryEditor.setState({ nodes: story.nodes, edges: story.edges, revision: useStoryEditor.getState().revision + 1 });
        editor.updateMeta({ contextId, contextName, narratorId: narratorId || null, ...(done.result.title && { title: done.result.title }) });
        finish(done.result, "Đã tạo kịch bản");
        return;
      }

      if (!selected) return;
      if (mode === "rewrite") {
        const draft = await aiAuthoringService.generateStoryPart({ ...base, mode, step: outgoing(nodeToStep(selected)), instruction });
        const step = draft.steps[0];
        if (step?.type !== "line") { setError("AI không trả về lời thoại."); return; }
        editor.updateData(selected.id, { text: step.text });
        finish(draft, "Đã viết lại lời thoại");
        return;
      }

      const previousSteps = stepsLeadingTo(editor.nodes, editor.edges, selected.id).map(outgoing);
      const draft = incoming(await aiAuthoringService.generateStoryPart({
        ...base, mode, previousSteps: previousSteps.length ? previousSteps : [{ id: "intro", type: "line", speaker: "narrator", text: contextName }],
        ...(mode === "continue" && { count: 4 }),
      }));
      // A quiz continues through "correct"; anything else through "next".
      const handle = kind === "quiz" ? "correct" : "next";
      const next = insertSteps(editor.nodes, editor.edges, draft.steps, draft.startId, selected.id, handle);
      editor.commit();
      useStoryEditor.setState({ nodes: next.nodes, edges: next.edges, revision: useStoryEditor.getState().revision + 1 });
      finish(draft, mode === "quiz" ? "Đã thêm câu hỏi" : `Đã viết tiếp ${draft.steps.length} bước`);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError((e as { response?: { status?: number } }).response?.status === 404 && mode === "full"
        ? "Phiên tạo đã hết hạn. Vui lòng tạo lại."
        : getApiErrorMessage(e, "AI chưa viết được. Vui lòng thử lại."));
    } finally {
      setBusy(false);
    }
  };

  const select = "h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 text-[13px]";

  return (
    <>
    {confirmDialog}
    <Dialog open={open} onOpenChange={close}>
      {/* Taller than many screens: capped to the viewport, the body scrolls and the buttons stay in view. */}
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5" aria-hidden="true" /> AI soạn kịch bản</DialogTitle>
          <DialogDescription className="text-sm text-content-text">
            AI chỉ viết theo tài liệu của sự kiện lịch sử. Bản AI viết là bản nháp: hãy đọc lại trước khi xuất bản.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-[13px]">
          <div className="grid gap-1.5">
            {MODES.map((m) => (
              <label key={m.id} className={cn("flex cursor-pointer items-start gap-2 rounded-sm border px-3 py-2",
                mode === m.id ? "border-[var(--text-primary)]" : "border-[var(--border-default)]",
                !available[m.id] && "cursor-not-allowed opacity-50")}>
                <input type="radio" name="story-ai-mode" checked={mode === m.id} disabled={!available[m.id] || busy} onChange={() => setMode(m.id)} className="mt-1" />
                <span><strong className="block">{m.label}</strong><span className="text-[12px] text-[var(--text-muted)]">{m.hint}</span></span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Nothing to pick from a single option: show it as text. */}
            {contexts.length > 1 || !contextName ? (
              <label className="grid gap-1 font-semibold">Sự kiện lịch sử
                <select value={contextId} onChange={(e) => setContextId(e.target.value)} className={select} disabled={busy}>
                  <option value="">Chọn sự kiện lịch sử…</option>
                  {contexts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            ) : (
              <div className="grid gap-1">
                <span className="font-semibold">Sự kiện lịch sử</span>
                <p className="truncate py-2 text-[var(--text-secondary)]" title={contextName}>{contextName}</p>
              </div>
            )}
            {characters.length ? (
              <label className="grid gap-1 font-semibold">Nhân vật kể
                <select value={narratorId} onChange={(e) => setNarratorId(e.target.value)} className={select} disabled={busy}>
                  <option value="">Người dẫn truyện</option>
                  {characters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            ) : (
              <div className="grid gap-1">
                <span className="font-semibold">Nhân vật kể</span>
                <p className="py-2 text-[var(--text-secondary)]">Người dẫn truyện</p>
              </div>
            )}
          </div>

          {mode === "full" && (
            <div className="grid gap-4">
              <label className="grid gap-1 font-semibold">Thời lượng đọc
                <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={select} disabled={busy}>
                  {[2, 3, 4, 5, 6].map((n) => (
                    <option key={n} value={n}>
                      {n} phút · khoảng {n * 12} lời thoại{n <= 2 ? " (ngắn)" : n >= 5 ? " (dài)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <CountPicker
                label="Số lần học sinh được tự chọn"
                value={choiceCount}
                onChange={setChoiceCount}
                disabled={busy}
                explain={(n) =>
                  n === 0
                    ? "Nhân vật kể một mạch từ đầu đến cuối, học sinh chỉ bấm để nghe tiếp."
                    : `Có ${n} lần câu chuyện dừng lại hỏi học sinh muốn nghe gì tiếp, ví dụ: “Nghe về kế cắm cọc” hay “Vì sao giặc kéo sang”. Chọn cách nào thì cuối cùng vẫn nghe hết câu chuyện.`
                }
              />
              <CountPicker
                label="Số câu hỏi kiểm tra"
                value={quizCount}
                onChange={setQuizCount}
                disabled={busy}
                explain={(n) =>
                  n === 0
                    ? "Không hỏi gì trong lúc kể."
                    : `${n} câu hỏi trắc nghiệm xen giữa câu chuyện, hỏi lại điều vừa kể. Trả lời sai thì nhân vật giải thích rồi mới kể tiếp.`
                }
              />
              <p className="rounded-sm bg-[var(--bg-deep)] px-3 py-2 text-[12.5px] font-normal text-[var(--text-secondary)]">
                AI sẽ viết khoảng <strong>{minutes * 12} lời thoại</strong>
                {choiceCount > 0 && <>, <strong>{choiceCount} lần cho học sinh tự chọn</strong></>}
                {quizCount > 0 && <>, <strong>{quizCount} câu hỏi</strong></>} và 1 màn kết thúc, dựa trên tài liệu của sự kiện lịch sử. Bạn sửa lại được mọi thứ sau đó.
              </p>
              <label className="grid gap-1 font-semibold"><span>Ghi chú cho AI <span className="text-[12px] font-normal text-[var(--text-muted)]">(không bắt buộc)</span></span>
                <textarea value={notes} maxLength={500} rows={2} onChange={(e) => setNotes(e.target.value)} disabled={busy}
                  placeholder="Ví dụ: Nhấn mạnh vai trò của thuỷ triều" className="rounded-sm border border-[var(--border-strong)] bg-transparent p-2 font-normal" />
              </label>
            </div>
          )}
          {mode === "rewrite" && (
            <label className="grid gap-1 font-semibold">Yêu cầu
              <input value={instruction} maxLength={300} onChange={(e) => setInstruction(e.target.value)} className={select} disabled={busy} />
            </label>
          )}

          {busy && mode === "full" && (
            <div role="status" className="space-y-1.5">
              <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> {job ? AI_STAGE_LABELS[job.stage] : "Đang gửi yêu cầu"}… (thường khoảng 30 giây)</span>
              <div className="h-1.5 bg-[var(--border-default)]"><div className="h-full bg-[var(--text-primary)] transition-all" style={{ width: `${job?.progress ?? 5}%` }} /></div>
            </div>
          )}
          {error && <p role="alert" className="text-[var(--accent-danger)]">{error}</p>}
        </div>

        <DialogFooter className="sticky -bottom-6 -mx-6 -mb-6 border-t border-[var(--border-default)] bg-bg-elevated px-6 py-3">
          <button type="button" className="btn-line" onClick={() => close(false)}>{busy ? "Huỷ" : "Đóng"}</button>
          <button type="button" className="btn-ink" disabled={busy || !available[mode]} onClick={() => void run()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {busy ? "AI đang viết…" : "Viết"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
