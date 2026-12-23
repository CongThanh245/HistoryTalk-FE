"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, MapPin, Sparkles, X } from "lucide-react";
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
import type { BattleMap } from "./battle-map.types";
import { compileBattlePlan, type AnchorPositions, type BattlePlan } from "./battle-plan";
import { AI_NOTES_MAX, continuationRequest, notesRoom } from "./battle-plan-continue";
import { clearPendingAiMap, readPendingAiMaps, savePendingAiMap } from "@/features/ai/pending-map-job";

type Step = "options" | "running" | "anchors";

/** What the editor shows while the dialog is closed: the plan keeps running in the background. */
export type BattlePlanAiStatus =
  | { kind: "running"; label: string; progress: number }
  | { kind: "ready"; anchors: number }
  | { kind: "failed" }
  | null;

const PHASE_COUNTS = [3, 4, 5, 6, 7, 8];

/**
 * "Tạo bằng AI": the AI plans sides, landmarks and phases from the context's documents; the author places each
 * landmark on the map (the AI can suggest where), and the symbols are drawn from those positions. The result is
 * added to the map as one undoable step.
 *
 * Planning takes a while: the dialog closes as soon as it starts and the plan keeps running, so the author can go on
 * editing, and `onStatusChange` lets the editor show its progress and reopen the dialog once the plan is ready. The job is
 * also kept in this browser (pending-map-job): leaving the editor does not cancel it, reopening the battle picks
 * it up again, and the app-wide AiJobWatcher says when it is done on any other page. Only "Huỷ" cancels it.
 */
export function BattlePlanAiDialog({ open, onOpenChange, contextId, title, map, onApply, onStatusChange }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contextId: string;
  /** Battle name, for the "done" notice on other pages. */
  title: string;
  map: BattleMap;
  onApply: (map: BattleMap, skipped: number) => void;
  onStatusChange?: (status: BattlePlanAiStatus) => void;
}) {
  // A job started earlier (maybe before leaving the editor) is followed again from the start.
  const [resumeJobId] = useState(() => readPendingAiMaps()[contextId]?.jobId ?? null);
  const [step, setStep] = useState<Step>(resumeJobId ? "running" : "options");
  const [phaseCount, setPhaseCount] = useState(5);
  const [notes, setNotes] = useState("");
  // A map that already has phases: by default the AI goes on from the last one instead of starting over.
  const existingPhases = map.phases ?? [];
  const [continueStory, setContinueStory] = useState(true);
  const continuing = continueStory && existingPhases.length > 0;
  const notesMax = continuing ? notesRoom(existingPhases) : AI_NOTES_MAX;
  const [job, setJob] = useState<AiJob<BattlePlan> | null>(null);
  const [plan, setPlan] = useState<BattlePlan | null>(null);
  const [positions, setPositions] = useState<AnchorPositions>({});
  const [activeAnchor, setActiveAnchor] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  /** A background run failed while the dialog was closed: the editor says so until the dialog is opened again. */
  const [failedUnseen, setFailedUnseen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const jobIdRef = useRef<string | null>(null);
  const openRef = useRef(open);
  const statusRef = useRef(onStatusChange);
  useEffect(() => {
    openRef.current = open;
    statusRef.current = onStatusChange;
  });
  // Opening the dialog shows the error itself, so the editor's notice goes away (state adjusted during render).
  if (open && failedUnseen) setFailedUnseen(false);

  // Leaving the editor only stops watching: the job goes on and is picked up again next time.
  useEffect(() => () => abortRef.current?.abort(), []);

  const runningLabel = job ? AI_STAGE_LABELS[job.stage] : "Đang gửi yêu cầu";
  const runningProgress = job?.progress ?? 5;
  useEffect(() => {
    statusRef.current?.(
      step === "running" ? { kind: "running", label: runningLabel, progress: runningProgress }
        : step === "anchors" && plan ? { kind: "ready", anchors: plan.anchors.length }
          : failedUnseen ? { kind: "failed" } : null,
    );
  }, [step, plan, runningLabel, runningProgress, failedUnseen]);

  const cancelRunning = () => {
    abortRef.current?.abort();
    if (jobIdRef.current) void aiAuthoringService.cancelJob(jobIdRef.current).catch(() => {});
    jobIdRef.current = null;
    clearPendingAiMap(contextId);
  };

  // Closing never cancels: a running plan goes on in the background, a finished one waits to be placed.
  const close = (next: boolean) => onOpenChange(next);
  const failed = (message: string) => {
    clearPendingAiMap(contextId);
    setError(message);
    setStep("options");
    if (!openRef.current) setFailedUnseen(true);
  };
  const failedFrom = (e: unknown) => {
    if ((e as Error).name === "AbortError") return;
    failed((e as { response?: { status?: number } }).response?.status === 404
      ? "Phiên tạo đã hết hạn. Vui lòng tạo lại."
      : getApiErrorMessage(e, "Không tạo được kế hoạch lược đồ."));
  };

  /** Watches a job until it ends; a finished plan stays pending (in the browser) until it is applied or dropped. */
  const follow = async (jobId: string) => {
    const controller = new AbortController();
    abortRef.current = controller;
    jobIdRef.current = jobId;
    const done = await waitForJob<BattlePlan>(jobId, setJob, controller.signal);
    jobIdRef.current = null;
    if (done.status !== "succeeded" || !done.result) {
      failed(done.error ?? "Không tạo được kế hoạch lược đồ.");
      return;
    }
    setPlan(done.result);
    setPositions({});
    setActiveAnchor(done.result.anchors[0]?.id ?? null);
    setStep("anchors");
  };

  useEffect(() => {
    // follow() only sets state once the AI service answers (asynchronously), never during this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (resumeJobId) follow(resumeJobId).catch(failedFrom);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for the job found on opening
  }, [resumeJobId]);

  const startPlan = async () => {
    setError("");
    setStep("running");
    setJob(null);
    try {
      const next = continuing ? continuationRequest(existingPhases, notes) : null;
      const jobId = await aiAuthoringService.startBattlePlan({
        contextId,
        options: { phaseCount, notes: next ? next.notes : notes.trim() || undefined },
        existingFactions: map.factions.map(f => ({ id: f.id, name: f.name, color: f.color })),
        ...(next && { storySummary: next.storySummary }),
      });
      savePendingAiMap({ contextId, jobId, title, returnPath: `${window.location.pathname}${window.location.search}`, startedAt: Date.now() });
      // Runs in the background straight away (like the story AI): the toolbar chip shows its progress and reopens it.
      close(false);
      await follow(jobId);
    } catch (e) {
      failedFrom(e);
    }
  };

  const locate = async () => {
    if (!plan || !map.imageUrl) return;
    setLocating(true);
    setError("");
    try {
      const found = await aiAuthoringService.locateAnchors(map.imageUrl, plan.anchors.map(a => ({ id: a.id, name: a.name, hint: a.hint })));
      const suggested = Object.fromEntries(found.filter(a => a.found && a.x !== undefined && a.y !== undefined).map(a => [a.id, { x: a.x!, y: a.y! }]));
      // Positions the author already set win over the suggestion.
      setPositions(p => ({ ...suggested, ...p }));
      const missing = found.filter(a => !a.found).length;
      if (missing) setError(`AI chưa tìm được ${missing} điểm mốc, hãy tự bấm lên ảnh để đặt.`);
    } catch (e) {
      setError(getApiErrorMessage(e, "Chưa đoán được vị trí. Hãy tự đặt các điểm mốc."));
    } finally {
      setLocating(false);
    }
  };

  const placeAt = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!plan || !activeAnchor) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.round(((event.clientX - rect.left) / rect.width) * 1000) / 10;
    const y = Math.round(((event.clientY - rect.top) / rect.height) * 1000) / 10;
    setPositions(p => ({ ...p, [activeAnchor]: { x, y } }));
    // Move on to the next landmark that still has no place.
    const next = plan.anchors.find(a => a.id !== activeAnchor && !positions[a.id]);
    setActiveAnchor(next?.id ?? activeAnchor);
  };

  const apply = () => {
    if (!plan) return;
    const { map: next, skipped } = compileBattlePlan(plan, positions, map);
    clearPendingAiMap(contextId);
    onApply(next, skipped);
    onOpenChange(false);
    setStep("options");
    setPlan(null);
  };

  const placed = plan ? plan.anchors.filter(a => positions[a.id]).length : 0;
  const symbolCount = plan?.phases.reduce((n, p) => n + p.symbols.length, 0) ?? 0;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className={cn("max-h-[calc(100dvh-2rem)] overflow-y-auto overflow-x-hidden", step === "anchors" ? "sm:max-w-5xl" : "sm:max-w-md")}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 shrink-0" aria-hidden="true" /> Tạo lược đồ bằng AI
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed text-content-text">
            {step === "anchors"
              ? "Đặt từng điểm mốc lên ảnh: chọn điểm mốc ở danh sách rồi bấm vào vị trí trên ảnh. Ký hiệu sẽ được vẽ từ các điểm này."
              : "AI đọc tài liệu của trận đánh để lập các phe, điểm mốc và diễn biến từng giai đoạn. Bạn chỉ cần đặt điểm mốc lên ảnh."}
          </DialogDescription>
        </DialogHeader>

        {step === "options" && (
          <div className="space-y-4">
            <label className="block text-sm font-semibold text-content-heading">
              Số giai đoạn
              <span className="mt-2 flex flex-wrap gap-2">
                {PHASE_COUNTS.map(n => (
                  <button key={n} type="button" onClick={() => setPhaseCount(n)} aria-pressed={phaseCount === n}
                    className={cn("h-9 w-9 border text-sm cursor-pointer", phaseCount === n
                      ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--text-inverse)]"
                      : "border-[var(--border-strong)] text-content-text")}>
                    {n}
                  </button>
                ))}
              </span>
            </label>
            {existingPhases.length > 0 && (
              <label className="flex cursor-pointer items-start gap-2 text-sm text-content-text">
                <input type="checkbox" className="mt-1" checked={continueStory} onChange={e => setContinueStory(e.target.checked)} />
                <span>
                  <span className="font-semibold text-content-heading">Tiếp tục từ {existingPhases.length} giai đoạn có sẵn</span>
                  <span className="block text-xs text-content-muted">
                    {continueStory
                      ? `AI đọc tên và lời kể các giai đoạn đã có rồi viết phần diễn ra sau “${existingPhases[existingPhases.length - 1].title || `Giai đoạn ${existingPhases.length}`}”, không kể lại từ đầu.`
                      : "AI lập lại trận đánh từ đầu. Kết quả vẫn được thêm vào sau các giai đoạn đã có."}
                  </span>
                </span>
              </label>
            )}
            <label className="block text-sm font-semibold text-content-heading">
              Ghi chú cho AI (không bắt buộc)
              <textarea value={notes.slice(0, notesMax)} maxLength={notesMax} rows={3} onChange={e => setNotes(e.target.value)}
                placeholder={continuing ? "Ví dụ: Kể tới lúc quân Tống rút về nước" : "Ví dụ: Nhấn mạnh việc nhử địch vào lúc triều lên"}
                className="mt-2 w-full border border-[var(--border-strong)] bg-transparent p-2 text-sm font-normal" />
            </label>
            {!map.imageUrl && <p className="text-xs text-content-muted">Chưa có ảnh nền: vẫn tạo được kế hoạch, nhưng cần ảnh để đặt điểm mốc.</p>}
          </div>
        )}

        {step === "running" && (
          <div className="space-y-3 py-2" role="status">
            <div className="flex items-center gap-2 text-sm text-content-text">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {runningLabel}…
            </div>
            <div className="h-1.5 w-full bg-[var(--border-default)]">
              <div className="h-full bg-[var(--text-primary)] transition-all" style={{ width: `${runningProgress}%` }} />
            </div>
            <p className="text-xs text-content-muted">
              Thường mất khoảng 30 giây. AI chạy trong nền, bạn cứ làm việc khác, kể cả rời trang này: khi AI xong sẽ có thông báo để quay lại.
            </p>
          </div>
        )}

        {step === "anchors" && plan && (
          <div className="grid min-w-0 gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
            {/* The list scrolls by itself, so a long list never pushes the picture off screen. */}
            <div className="space-y-3 md:max-h-[70dvh] md:overflow-y-auto md:pr-1">
              <p className="text-xs text-content-muted">
                {plan.factions.length} phe · {plan.phases.length} giai đoạn · {symbolCount} ký hiệu · đã đặt {placed}/{plan.anchors.length} điểm mốc
              </p>
              <p className="text-xs text-content-muted">
                Không rõ một điểm ở đâu? Bấm <b>AI đoán vị trí</b>, đặt gần đúng (kéo lại sau được), hoặc bỏ qua: chỉ những ký hiệu dựa vào
                điểm đó là không được vẽ.
              </p>
              <ul className="space-y-1.5">
                {plan.anchors.map(a => (
                  <li key={a.id}>
                    <button type="button" onClick={() => setActiveAnchor(a.id)} aria-pressed={activeAnchor === a.id}
                      className={cn("w-full border px-2.5 py-2 text-left text-sm cursor-pointer", activeAnchor === a.id
                        ? "border-[var(--text-primary)] bg-[var(--status-neutral-bg)]" : "border-[var(--border-default)]")}>
                      <span className="flex items-center gap-1.5 font-semibold text-content-heading">
                        {positions[a.id] ? <Check className="h-3.5 w-3.5 text-[var(--status-success)]" aria-label="Đã đặt" /> : <MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
                        {a.name}
                        {positions[a.id] && (
                          <X className="ml-auto h-3.5 w-3.5 opacity-60 hover:opacity-100" aria-label={`Bỏ vị trí ${a.name}`}
                            onClick={e => { e.stopPropagation(); setPositions(p => { const rest = { ...p }; delete rest[a.id]; return rest; }); }} />
                        )}
                      </span>
                      {a.hint && <span className="mt-0.5 block text-xs text-content-muted">{a.hint}</span>}
                    </button>
                  </li>
                ))}
              </ul>
              {map.imageUrl && (
                <button type="button" onClick={() => void locate()} disabled={locating} className="btn-line w-full justify-center">
                  {locating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
                  {locating ? "AI đang tìm trên ảnh…" : "AI đoán vị trí"}
                </button>
              )}
            </div>

            {map.imageUrl ? (
              // The picture fits the screen (a tall map no longer runs off it); the frame hugs it so clicks map to it.
              <div className="relative mx-auto w-fit max-w-full cursor-crosshair select-none self-start overflow-hidden border border-[var(--border-default)]" onClick={placeAt}>
                {/* eslint-disable-next-line @next/next/no-img-element -- any URL or data: URL the author picked */}
                <img referrerPolicy="no-referrer" src={map.imageUrl} alt="Ảnh nền lược đồ" className="block max-h-[70dvh] w-auto max-w-full" draggable={false} />
                {plan.anchors.filter(a => positions[a.id]).map(a => {
                  const { x, y } = positions[a.id];
                  const active = a.id === activeAnchor;
                  // A dot sits exactly on the clicked spot; the name goes beside it, on the side with room,
                  // so it never hangs past the picture's edge (which scrolled the whole dialog sideways).
                  return (
                    <span key={a.id} style={{ left: `${x}%`, top: `${y}%` }} className="pointer-events-none absolute h-0 w-0">
                      <span className={cn("absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow",
                        active ? "bg-[var(--text-primary)]" : "bg-[var(--accent-danger)]")} />
                      <span className={cn("absolute top-0 -translate-y-1/2 whitespace-nowrap px-1.5 py-0.5 text-[12px] font-semibold leading-tight shadow-sm",
                        x > 60 ? "right-2" : "left-2",
                        y < 6 && "translate-y-0", y > 94 && "-translate-y-full",
                        active ? "bg-[var(--text-primary)] text-[var(--text-inverse)]" : "bg-white/90 text-black")}>
                        {a.name}
                      </span>
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className="self-center text-sm text-content-muted">Thêm ảnh nền ở thẻ “Ảnh nền” rồi tạo lại để đặt điểm mốc.</p>
            )}
          </div>
        )}

        {error && <p className="text-sm text-[var(--accent-danger)]" role="alert">{error}</p>}

        <DialogFooter>
          {step === "options" && (
            <button type="button" className="btn-ink" onClick={() => void startPlan()}>
              <Sparkles className="h-4 w-4" aria-hidden="true" /> Lập kế hoạch
            </button>
          )}
          {step === "running" && (
            <>
              <button type="button" className="btn-line" onClick={() => { cancelRunning(); setStep("options"); }}>Huỷ</button>
              <button type="button" className="btn-ink" onClick={() => close(false)}>Đóng</button>
            </>
          )}
          {step === "anchors" && (
            <>
              <button type="button" className="btn-line" onClick={() => { clearPendingAiMap(contextId); setPlan(null); setStep("options"); }}>Tạo lại</button>
              <button type="button" className="btn-ink" disabled={placed === 0} onClick={apply}>
                Đưa vào bản đồ
              </button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
