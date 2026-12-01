"use client";

import { useEffect, useMemo, useState } from "react";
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
import { aiAuthoringService } from "@/services/ai-authoring.service";
import { savePendingAiStory, usePendingAiStory } from "@/features/story/ai-pending-job";
import type { StoryRepo } from "@/features/story/story-repo";
import { useStoryEditor } from "@/features/story/editor-store";
import { aiWarningsVi, insertSteps, nodeToStep, stepsLeadingTo, type AiStoryDraft } from "@/features/story/ai-draft";
import { COLOR_BACKGROUNDS, registerCharacters, type DocumentImage } from "@/features/story/story-assets";
import type { StoryCharacter } from "@/features/story/types";
import { searchCommons } from "./background-search";

/**
 * Pictures for the AI to set scenes with, found on Wikimedia Commons by the event's name (and the storyteller's):
 * wide images only, named by their file title, which is what the AI chooses by. Failing search = none offered.
 */
async function findSceneImages(contextName: string, narratorName: string): Promise<{ url: string; name: string }[]> {
  const event = contextName.split(/\s+[-–(:]/)[0].trim();
  if (!event) return [];
  const queries = [event, narratorName && `${narratorName} ${event.replace(/^trận\s+/i, "")}`].filter(Boolean);
  const results = await Promise.all(queries.map((q) => searchCommons(q, AbortSignal.timeout(8000), 12).catch(() => [])));
  const seen = new Set<string>();
  return results
    .flat()
    .filter((img) => img.width >= 800 && img.width >= img.height * 1.15 && !seen.has(img.url) && seen.add(img.url))
    .slice(0, 12)
    .map((img) => ({ url: img.url, name: img.title }));
}

type Mode = "full" | "continue" | "quiz" | "rewrite";
type Option = { id: string; name: string };

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "full", label: "Cả kịch bản", hint: "Viết mới toàn bộ, thay cho kịch bản hiện tại." },
  { id: "continue", label: "Viết tiếp", hint: "Thêm vài lời thoại nối tiếp bước đang chọn." },
  { id: "quiz", label: "Thêm câu hỏi", hint: "Một câu hỏi về điều vừa kể, đặt sau bước đang chọn." },
  { id: "rewrite", label: "Viết lại", hint: "Viết lại lời thoại đang chọn, giữ ý, đổi cách nói." },
];
const COUNTS = [0, 1, 2, 3];
const SELECT_HINT = "Chọn một bước trên khung vẽ để dùng.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRESET_BACKGROUNDS = COLOR_BACKGROUNDS.map((b) => ({ id: b.id, name: `Nền màu ${b.name.toLowerCase()} (không có hình)` }));

/**
 * AI drafting for the story editor. The AI writes from the documents of a real historical context, so the story
 * is tied to one (the sample contexts have no documents). Its characters join the editor's character list.
 * `repo` lists the contexts and characters it may write from: HistoryTalk's, or the teacher's local ones.
 */
export function StoryAiDialog({ open, onOpenChange, repo }: { open: boolean; onOpenChange: (open: boolean) => void; repo: StoryRepo }) {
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
  const [error, setError] = useState("");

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

  // The whole-story job runs in the background (toolbar chip); one at a time per story.
  const storyKey = meta?.contextId || contextId;
  const pendingJob = usePendingAiStory(storyKey);
  const close = (next: boolean) => onOpenChange(next);

  const contextName = contexts.find((c) => c.id === contextId)?.name ?? meta?.contextName ?? "";
  // Images of the context's documents go to the AI as "tl1", "tl2"… (short ids, not long URLs), named by their
  // caption, and come back as their URL. Other uploaded images are not offered.
  // Pictures found on Wikimedia Commons go as "wm1", "wm2"… the same way (searched when the AI is asked to write).
  const [sceneImages, setSceneImages] = useState<{ url: string; name: string }[]>([]);
  const idToUrl = new Map<string, string>([
    ...docImages.map((img, i) => [`tl${i + 1}`, img.url] as const),
    ...sceneImages.map((img, i) => [`wm${i + 1}`, img.url] as const),
  ]);
  const urlToId = new Map([...idToUrl].map(([id, url]) => [url, id]));
  const backgroundsWith = (found: { url: string; name: string }[]) => [
    ...PRESET_BACKGROUNDS,
    ...docImages.map((img, i) => ({ id: `tl${i + 1}`, name: `Ảnh tư liệu: ${(img.caption || img.docTitle).slice(0, 80)}` })),
    ...found.map((img, i) => ({ id: `wm${i + 1}`, name: `Ảnh Wikimedia: ${img.name.slice(0, 100)}` })),
  ];
  const base = { contextId, narratorId: narratorId || null, backgrounds: backgroundsWith(sceneImages) };
  /** Steps sent to the AI: an image background becomes its short id (or none when it is not a document image). */
  const outgoing = <T extends Record<string, unknown> | null>(step: T): T =>
    step && step.type === "line" && typeof step.background === "string" && /^https?:/.test(step.background)
      ? { ...step, background: urlToId.get(step.background) ?? null }
      : step;
  /** The AI's draft with its "tl…" backgrounds turned back into the image URLs. */
  const incoming = (draft: AiStoryDraft, found = sceneImages): AiStoryDraft => {
    const ids = new Map<string, string>([...idToUrl, ...found.map((img, i) => [`wm${i + 1}`, img.url] as const)]);
    return {
      ...draft,
      steps: draft.steps.map((st) => (st.type === "line" && st.background && ids.has(st.background) ? { ...st, background: ids.get(st.background)! } : st)),
    };
  };

  const finish = (draft: AiStoryDraft, applied: string) => {
    registerCharacters(characters);
    const warnings = aiWarningsVi(draft.warnings);
    if (warnings.length) toast.warning(`${applied}, còn ${warnings.length} chỗ cần xem lại.`, { description: warnings.slice(0, 3).join(" · ") });
    else toast.success(`${applied}. Ctrl Z để hoàn tác.`);
    onOpenChange(false);
  };

  const run = async () => {
    if (!contextId) { setError("Chọn sự kiện lịch sử có tài liệu để AI viết theo."); return; }
    if (mode === "full" && pendingJob) { setError("AI đang viết một kịch bản cho sự kiện này. Chờ xong hoặc huỷ ở thanh công cụ."); return; }
    setBusy(true);
    setError("");
    const editor = useStoryEditor.getState();
    try {
      if (mode === "full") {
        const found = await findSceneImages(contextName, characters.find((c) => c.id === narratorId)?.name ?? "");
        setSceneImages(found);
        const jobId = await aiAuthoringService.startStory({
          ...base, backgrounds: backgroundsWith(found), options: { targetMinutes: minutes, choiceCount, quizCount, notes: notes.trim() || undefined },
        });
        // Hand the job to the toolbar chip: it keeps running when this dialog closes or the page is left.
        savePendingAiStory({
          storyKey,
          jobId,
          contextId,
          contextName,
          narratorId: narratorId || null,
          images: Object.fromEntries([...idToUrl, ...found.map((img, i) => [`wm${i + 1}`, img.url] as const)]),
          characters,
          startedAt: Date.now(),
        });
        toast.info("AI đang viết kịch bản", { description: "Thường mất khoảng 30 giây. Bạn cứ làm việc khác, kể cả rời trang; viết xong sẽ báo để áp dụng." });
        onOpenChange(false);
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
      const found = sceneImages.length ? sceneImages : await findSceneImages(contextName, characters.find((c) => c.id === narratorId)?.name ?? "");
      setSceneImages(found);
      const draft = incoming(await aiAuthoringService.generateStoryPart({
        ...base, backgrounds: backgroundsWith(found), mode, previousSteps: previousSteps.length ? previousSteps : [{ id: "intro", type: "line", speaker: "narrator", text: contextName }],
        ...(mode === "continue" && { count: 4 }),
      }), found);
      // A quiz continues through "correct"; anything else through "next".
      const handle = kind === "quiz" ? "correct" : "next";
      const next = insertSteps(editor.nodes, editor.edges, draft.steps, draft.startId, selected.id, handle);
      editor.commit();
      useStoryEditor.setState({ nodes: next.nodes, edges: next.edges, revision: useStoryEditor.getState().revision + 1 });
      finish(draft, mode === "quiz" ? "Đã thêm câu hỏi" : `Đã viết tiếp ${draft.steps.length} bước`);
    } catch (e) {
      setError(getApiErrorMessage(e, "AI chưa viết được. Vui lòng thử lại."));
    } finally {
      setBusy(false);
    }
  };

  const select = "h-9 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 text-[13px]";

  return (
    <>
    <Dialog open={open} onOpenChange={close}>
      {/* Taller than many screens: capped to the viewport, the body scrolls and the buttons stay in view. */}
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-3 overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5" aria-hidden="true" /> AI soạn kịch bản</DialogTitle>
          <DialogDescription className="text-sm text-content-text">
            AI viết theo tài liệu của sự kiện lịch sử và tự chọn ảnh nền (ảnh trong tài liệu, ảnh tự do trên Wikimedia). Đọc lại trước khi xuất bản.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-[13px]">
          <div>
            <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Việc cần AI làm">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={mode === m.id}
                  disabled={!available[m.id] || busy}
                  title={available[m.id] ? m.hint : SELECT_HINT}
                  onClick={() => setMode(m.id)}
                  className={cn(
                    "h-9 cursor-pointer rounded-sm border px-1 text-[12.5px] font-semibold disabled:cursor-not-allowed disabled:opacity-45",
                    mode === m.id
                      ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--text-inverse)]"
                      : "border-[var(--border-strong)] enabled:hover:border-[var(--text-primary)]",
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[12px] text-[var(--text-muted)]">{MODES.find((m) => m.id === mode)?.hint}</p>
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
            <div className="grid gap-3">
              <div className="grid grid-cols-3 gap-3">
                <label className="grid gap-1 font-semibold">Thời lượng
                  <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={select} disabled={busy}>
                    {[2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} phút</option>)}
                  </select>
                </label>
                <label className="grid gap-1 font-semibold" title="Câu chuyện dừng lại hỏi học sinh muốn nghe gì tiếp. Chọn nhánh nào cuối cùng vẫn nghe hết.">Lượt tự chọn
                  <select value={choiceCount} onChange={(e) => setChoiceCount(Number(e.target.value))} className={select} disabled={busy}>
                    {COUNTS.map((n) => <option key={n} value={n}>{n === 0 ? "Không" : n}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 font-semibold" title="Câu hỏi trắc nghiệm xen giữa câu chuyện. Trả lời sai thì nhân vật giải thích rồi kể tiếp.">Câu hỏi
                  <select value={quizCount} onChange={(e) => setQuizCount(Number(e.target.value))} className={select} disabled={busy}>
                    {COUNTS.map((n) => <option key={n} value={n}>{n === 0 ? "Không" : n}</option>)}
                  </select>
                </label>
              </div>
              <p className="rounded-sm bg-[var(--bg-deep)] px-3 py-2 text-[12.5px] font-normal leading-relaxed text-[var(--text-secondary)]">
                Khoảng <strong>{minutes * 12} lời thoại</strong>
                {choiceCount > 0 && <>, <strong>{choiceCount} lần học sinh chọn hướng nghe tiếp</strong></>}
                {quizCount > 0 && <>, <strong>{quizCount} câu hỏi</strong></>} và 1 màn kết thúc.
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

          {mode === "full" && pendingJob && !error && (
            <p role="status" className="flex items-center gap-2 text-[var(--text-secondary)]">
              <Loader2 className="h-4 w-4 animate-spin" /> AI đang viết một kịch bản cho sự kiện này, xem tiến độ ở thanh công cụ.
            </p>
          )}
          {error && <p role="alert" className="text-[var(--accent-danger)]">{error}</p>}
        </div>

        <DialogFooter className="sticky -bottom-6 -mx-6 -mb-6 border-t border-[var(--border-default)] bg-bg-elevated px-6 py-3">
          <button type="button" className="btn-line" onClick={() => close(false)}>{busy ? "Huỷ" : "Đóng"}</button>
          <button type="button" className="btn-ink" disabled={busy || !available[mode] || (mode === "full" && !!pendingJob)} onClick={() => void run()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {busy ? "AI đang viết…" : "Viết"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
