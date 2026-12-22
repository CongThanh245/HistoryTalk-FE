"use client";

import * as React from "react";
import { ReactFlow, ReactFlowProvider, useReactFlow, type Edge } from "@xyflow/react";
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Eye, MousePointerClick, Play, Rocket, Save, Spline, SquarePlus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { draftToStory, type AiStoryDraft } from "@/features/story/ai-draft";
import { registerCharacters } from "@/features/story/story-assets";
import { KIND_META } from "@/features/story/story-meta";
import { ADDABLE_KINDS } from "@/features/story/story-meta";
import type { StoryFlowNode } from "@/features/story/types";
import { cn } from "@/lib/utils/cn";
import { StoryPlayer } from "../player/story-player";
import { ScaledStage } from "../player/scaled-stage";
import { storyNodeTypes } from "./story-nodes";

const SEEN_KEY = "ht-story-guide-seen";

/** First visit to the story editor opens the guide once (per browser). */
export function useStoryGuideFirstRun(ready: boolean) {
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!ready) return;
    try {
      if (localStorage.getItem(SEEN_KEY)) return;
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      return;
    }
    setOpen(true);
  }, [ready]);
  return [open, setOpen] as const;
}

/* ───────────────────────── The worked example (real editor cards + real player) ───────────────────────── */

const GUIDE_SPEAKER = "guide-ngo-quyen";
/** Pictures of the battle itself, shipped with the site so the guide never depends on uploaded documents. */
const GUIDE_IMAGES = {
  battle: "/story/bach-dang-dong-ho.jpg",
  stakes: "/story/bach-dang-coc-ngam.jpg",
  map: "/story/bach-dang-luoc-do.jpg",
};

/** A short Bạch Đằng story with every kind of step, shown with the editor's own cards and the learner's player. */
function buildDemo() {
  registerCharacters([{ id: GUIDE_SPEAKER, name: "Ngô Quyền", title: "Tiết độ sứ", portraitUrl: "/ngo_quyen.png", accent: "#B8321F" }], { persist: false });
  const draft: AiStoryDraft = {
    title: "Trận Bạch Đằng 938",
    startId: "intro",
    warnings: [],
    steps: [
      { id: "intro", type: "line", speaker: GUIDE_SPEAKER, expression: "neutral", background: GUIDE_IMAGES.battle, sources: [], next: "plan",
        text: "Ta là Ngô Quyền. Năm 938, đoàn thuyền chiến Nam Hán tiến vào cửa sông Bạch Đằng." },
      { id: "plan", type: "line", speaker: GUIDE_SPEAKER, expression: "neutral", background: GUIDE_IMAGES.stakes, sources: [], next: "ask",
        text: "Ta đã cho cắm cọc gỗ đầu bịt sắt dưới lòng sông, chờ nước triều." },
      { id: "ask", type: "choice", speaker: GUIDE_SPEAKER, prompt: "Ngươi muốn nghe điều gì?",
        options: [{ label: "Vì sao phải đợi triều?", next: "tide" }, { label: "Quân giặc ra sao?", next: "enemy" }] },
      { id: "tide", type: "line", speaker: GUIDE_SPEAKER, expression: "neutral", background: GUIDE_IMAGES.map, sources: [], next: "quiz",
        text: "Triều rút, thuyền giặc mắc cọc, quân ta từ hai bờ đánh ra." },
      { id: "enemy", type: "line", speaker: GUIDE_SPEAKER, expression: "neutral", background: GUIDE_IMAGES.battle, sources: [], next: "quiz",
        text: "Hoằng Tháo cầm quân, thuyền to nhưng không biết có bãi cọc." },
      { id: "quiz", type: "quiz", speaker: GUIDE_SPEAKER, question: "Quân ta cắm cọc ở đâu?", answers: ["Dưới lòng sông", "Trên núi"],
        correctIndex: 0, explanation: "Cọc cắm dưới lòng sông, chỉ lộ ra khi nước triều rút.", sources: [], next: "end", wrongNext: "again" },
      { id: "again", type: "line", speaker: "narrator", expression: "neutral", background: null, sources: [], next: "end",
        text: "Cọc nằm dưới lòng sông Bạch Đằng, ẩn dưới mặt nước khi triều lên." },
      { id: "end", type: "end", title: "Hoàn thành: Trận Bạch Đằng", summary: "Chiến thắng mở ra nền độc lập lâu dài." },
    ],
  };
  return draftToStory(draft);
}

/** Keeps the card on screen readable: zooms in on it (the whole story at once made the cards unreadably small). */
function FollowCard({ nodes, id }: { nodes: StoryFlowNode[]; id: string | null }) {
  const flow = useReactFlow();
  React.useEffect(() => {
    const node = nodes.find((n) => n.id === id) ?? nodes.find((n) => n.type === "start");
    if (!node) return;
    const frame = requestAnimationFrame(() =>
      flow.setCenter(node.position.x + 120, node.position.y + 50, { zoom: 0.95, duration: id ? 450 : 0 }),
    );
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow the live card only
  }, [id]);
  return null;
}

/** Left: the story as the author builds it (real cards). Right: what the learner sees (real player). They move together. */
function DemoPair() {
  const demo = React.useMemo(() => buildDemo(), []);
  const [liveId, setLiveId] = React.useState<string | null>(null);
  const [run, setRun] = React.useState(0);
  const nodes = React.useMemo(
    () => demo.nodes.map((n) => ({ ...n, draggable: false, selectable: false, ...(n.id === liveId && { className: "story-live" }) })) as StoryFlowNode[],
    [demo.nodes, liveId],
  );

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <figure className="space-y-2">
        <figcaption className="text-[12px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Bạn soạn trên khung vẽ</figcaption>
        <div className="story-flow h-[300px] overflow-hidden rounded-md border border-[var(--border-strong)] bg-[var(--story-canvas)]">
          <ReactFlowProvider>
          <ReactFlow<StoryFlowNode>
            nodes={nodes}
            edges={demo.edges as Edge[]}
            nodeTypes={storyNodeTypes}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            zoomOnScroll={false}
            zoomOnDoubleClick={false}
            preventScrolling={false}
            minZoom={0.15}
            proOptions={{ hideAttribution: true }}
          >
            <FollowCard nodes={nodes} id={liveId} />
          </ReactFlow>
          </ReactFlowProvider>
        </div>
      </figure>
      <figure className="space-y-2">
        <figcaption className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
          Học sinh xem
          <span className="font-normal normal-case tracking-normal">· bấm vào để chơi thử</span>
        </figcaption>
        <div className="h-[300px] overflow-hidden rounded-md border border-[var(--border-strong)] bg-black">
          <ScaledStage>
            <StoryPlayer
              key={run}
              nodes={demo.nodes}
              edges={demo.edges}
              title="Trận Bạch Đằng 938"
              onNodeChange={setLiveId}
              onComplete={() => setRun((r) => r + 1)}
              completeLabel="Chơi lại"
            />
          </ScaledStage>
        </div>
      </figure>
    </div>
  );
}

/* ───────────────────────── Steps ───────────────────────── */

function StepIdea() {
  return (
    <div className="w-full space-y-4">
      <p className="text-center text-[15px] text-[var(--text-secondary)]">
        Mỗi <b>thẻ</b> bên trái là <b>một màn</b> học sinh xem bên phải. Màn đang chiếu thì thẻ của nó <b>sáng lên</b>.
      </p>
      <DemoPair />
      <ul className="grid gap-2 text-[13px] sm:grid-cols-2">
        {ADDABLE_KINDS.map((kind) => {
          const meta = KIND_META[kind];
          const Icon = meta.icon;
          return (
            <li key={kind} className="flex items-center gap-2">
              <span className="flex h-6 shrink-0 items-center gap-1 rounded-sm px-2 text-[12px] font-bold uppercase text-white" style={{ background: meta.color }}>
                <Icon className="size-3" aria-hidden="true" /> {meta.label}
              </span>
              <span className="text-[var(--text-secondary)]">{KIND_PLAIN[kind]}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** One plain sentence per kind of card. */
const KIND_PLAIN: Record<(typeof ADDABLE_KINDS)[number], string> = {
  line: "một câu nói của nhân vật (hoặc lời kể)",
  choice: "học sinh chọn hỏi tiếp điều gì",
  quiz: "câu hỏi nhanh, đúng thì đi tiếp",
  end: "màn kết, tổng kết bài học",
};

function StepHow() {
  const steps = [
    { icon: SquarePlus, title: "Thêm thẻ", text: "Kéo một thẻ từ cột bên trái vào khung vẽ (hoặc nhấp đúp vào chỗ trống)." },
    { icon: MousePointerClick, title: "Viết nội dung", text: "Bấm vào thẻ, rồi điền ở cột bên phải: ai nói, nói gì, cảnh nền nào." },
    { icon: Spline, title: "Nối thẻ", text: "Kéo từ chấm tròn ở mép phải thẻ sang thẻ tiếp theo. Câu chuyện chạy theo đường nối." },
  ];
  return (
    <ol className="grid w-full gap-3 sm:grid-cols-3">
      {steps.map(({ icon: Icon, title, text }, i) => (
        <li key={title} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <span className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-full bg-[var(--text-primary)] text-[13px] font-bold text-[var(--text-inverse)]">{i + 1}</span>
            <Icon className="size-5 text-[var(--accent-gold)]" aria-hidden="true" />
          </span>
          <p className="mt-3 text-[15px] font-bold text-[var(--text-primary)]">{title}</p>
          <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">{text}</p>
        </li>
      ))}
    </ol>
  );
}

function StepPublish() {
  const pill = "flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-[12px] font-semibold";
  return (
    <div className="flex flex-col items-center gap-5">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className={cn(pill, "border-[var(--border-strong)] text-[var(--text-muted)]")}>
          <Save className="size-3.5" aria-hidden="true" /> Tự lưu
        </span>
        <ArrowRight className="size-4 text-[var(--text-tertiary)]" aria-hidden="true" />
        <span className={cn(pill, "border-[var(--text-primary)]")}>
          <Play className="size-3.5" aria-hidden="true" /> Xem thử
        </span>
        <ArrowRight className="size-4 text-[var(--text-tertiary)]" aria-hidden="true" />
        <span className={cn(pill, "border-transparent bg-[var(--accent-gold)] text-[var(--text-inverse)]")}>
          <Rocket className="size-3.5" aria-hidden="true" /> Xuất bản
        </span>
        <ArrowRight className="size-4 text-[var(--text-tertiary)]" aria-hidden="true" />
        <span className={cn(pill, "border-[#3D6B63] text-[#3D6B63]")}>
          <Eye className="size-3.5" aria-hidden="true" /> Học sinh thấy
        </span>
      </div>
      <ul className="max-w-md space-y-1.5 text-sm text-[var(--text-secondary)]">
        <li>• Bạn không cần bấm lưu: mọi thay đổi <b>tự lưu</b>.</li>
        <li>• Bấm <b>Xem thử</b> để chơi kịch bản giống học sinh.</li>
        <li>• Bật nút gạt <b>Xuất bản</b> cạnh tên kịch bản khi đã xong. Học sinh xem kịch bản này thay cho video giới thiệu (sự kiện lịch sử cũng phải đang xuất bản).</li>
      </ul>
    </div>
  );
}

const STEPS = [
  { title: "Bạn soạn gì, học sinh thấy gì", body: StepIdea },
  { title: "Soạn trong 3 thao tác", body: StepHow },
  { title: "Xem thử rồi xuất bản", body: StepPublish },
];

export function StoryGuide({
  open,
  onOpenChange,
  onUseSample,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Offered at the end when the story is still (almost) empty. */
  onUseSample?: () => void;
}) {
  const [step, setStep] = React.useState(0);
  React.useEffect(() => {
    if (open) setStep(0);
  }, [open]);
  const Body = STEPS[step].body;
  const last = step === STEPS.length - 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto p-0 sm:max-w-[1040px]">
        <div className="border-b border-[var(--border-default)] px-6 py-4">
          <p className="text-[12px] font-bold uppercase tracking-wider text-[var(--accent-gold)]">
            Hướng dẫn · {step + 1}/{STEPS.length}
          </p>
          <DialogTitle className="mt-0.5 text-lg font-bold">{STEPS[step].title}</DialogTitle>
          <DialogDescription className="sr-only">Hướng dẫn soạn kịch bản kể chuyện, có ví dụ chạy thử.</DialogDescription>
        </div>

        <div key={step} className="story-fade-in grid min-h-[300px] place-items-center bg-[var(--story-canvas)] px-6 py-6">
          <Body />
        </div>

        <div className="flex items-center gap-2 border-t border-[var(--border-default)] px-6 py-3">
          <div className="flex gap-1.5" aria-hidden="true">
            {STEPS.map((_, i) => (
              <span key={i} className={cn("h-1.5 rounded-full transition-all", i === step ? "w-5 bg-[var(--accent-gold)]" : "w-1.5 bg-[var(--border-strong)]")} />
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            {step > 0 && (
              <button type="button" onClick={() => setStep(step - 1)} className="flex h-9 items-center gap-1 rounded-sm px-3 text-[13px] font-semibold hover:bg-[var(--bg-deep)]">
                <ChevronLeft className="size-4" /> Trước
              </button>
            )}
            {!last ? (
              <button type="button" onClick={() => setStep(step + 1)} className="flex h-9 items-center gap-1 rounded-sm bg-[var(--text-primary)] px-4 text-[13px] font-semibold text-[var(--text-inverse)]">
                Tiếp <ChevronRight className="size-4" />
              </button>
            ) : (
              <>
                {onUseSample && (
                  <button
                    type="button"
                    onClick={() => {
                      onUseSample();
                      onOpenChange(false);
                    }}
                    className="flex h-9 items-center gap-1.5 rounded-sm border border-[var(--text-primary)] px-3 text-[13px] font-semibold hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)]"
                  >
                    <BookOpen className="size-4" /> Mở kịch bản mẫu
                  </button>
                )}
                <button type="button" onClick={() => onOpenChange(false)} className="flex h-9 items-center rounded-sm bg-[var(--accent-gold)] px-4 text-[13px] font-semibold text-[var(--text-inverse)]">
                  Bắt đầu soạn
                </button>
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
