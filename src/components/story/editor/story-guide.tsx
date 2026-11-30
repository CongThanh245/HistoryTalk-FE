"use client";

import * as React from "react";
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, Eye, MousePointer2, Play, Rocket, Save } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { KIND_META } from "@/features/story/story-meta";
import type { StoryNodeKind } from "@/features/story/types";
import { cn } from "@/lib/utils/cn";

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

/* ───────────────────────── Mini pieces (drawn with the editor's own colours) ───────────────────────── */

/** A step card as it looks on the canvas, shrunk. */
function MiniNode({ kind, title, children, className }: { kind: StoryNodeKind; title?: string; children?: React.ReactNode; className?: string }) {
  const meta = KIND_META[kind];
  const Icon = meta.icon;
  return (
    <div className={cn("relative w-44 overflow-hidden rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] text-left shadow-sm", className)}>
      <div className="flex items-center gap-1.5 px-2 py-1 text-[10.5px] font-bold uppercase tracking-wide text-white" style={{ background: meta.color }}>
        <Icon className="size-3" aria-hidden="true" /> {meta.label}
      </div>
      <div className="space-y-1 px-2 py-1.5 text-[11px] leading-snug text-[var(--text-secondary)]">
        {title && <p className="font-semibold text-[var(--text-primary)]">{title}</p>}
        {children}
      </div>
      <span className="absolute -right-1.5 top-1/2 size-3 -translate-y-1/2 rounded-full border-2 border-[var(--bg-surface)]" style={{ background: meta.color }} />
    </div>
  );
}

/** What the learner sees: a small visual-novel screen. */
function MiniStage({ children, speaker }: { children: React.ReactNode; speaker?: string }) {
  return (
    <div className="relative h-36 w-56 overflow-hidden rounded-md border border-[var(--border-strong)] bg-[linear-gradient(160deg,#3b4a52,#1f2a30_60%,#14181b)] shadow-sm">
      {speaker && (
        // Character portrait: a silhouette standing behind the dialogue box.
        <div className="absolute bottom-10 left-1/2 h-24 w-16 -translate-x-1/2 rounded-t-full bg-[linear-gradient(#c9a96e,#8a6a3a)] opacity-90" aria-hidden="true">
          <div className="mx-auto mt-2 size-7 rounded-full bg-[#e8d3a8]" />
        </div>
      )}
      <div className="absolute inset-x-2 bottom-2 rounded-sm border border-white/20 bg-black/70 px-2 py-1.5 text-[10.5px] leading-snug text-white">
        {speaker && <span className="mb-0.5 inline-block rounded-sm bg-[var(--accent-gold)] px-1.5 text-[9.5px] font-bold">{speaker}</span>}
        <div>{children}</div>
      </div>
    </div>
  );
}

function Pair({ left, right, caption }: { left: React.ReactNode; right: React.ReactNode; caption?: string }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex items-center gap-3">
        {left}
        <ArrowRight className="size-5 shrink-0 text-[var(--text-tertiary)]" aria-hidden="true" />
        {right}
      </div>
      {caption && <p className="text-[11px] text-[var(--text-muted)]">{caption}</p>}
    </div>
  );
}

/* ───────────────────────── Steps ───────────────────────── */

function StepIdea() {
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="flex items-end gap-6 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
        <span className="w-44 text-center">Bạn soạn trên khung vẽ</span>
        <span className="w-5" />
        <span className="w-56 text-center">Người học xem</span>
      </div>
      <Pair
        left={
          <MiniNode kind="line" title="Ngô Quyền">
            “Quân Nam Hán sẽ theo nước triều mà vào sông Bạch Đằng.”
          </MiniNode>
        }
        right={<MiniStage speaker="Ngô Quyền">Quân Nam Hán sẽ theo nước triều mà vào sông Bạch Đằng.</MiniStage>}
      />
      <p className="max-w-md text-center text-sm text-[var(--text-secondary)]">
        Mỗi <b>thẻ</b> trên khung vẽ là một màn người học xem lần lượt — giống truyện tranh có lời thoại, nhân vật, cảnh nền.
      </p>
    </div>
  );
}

function StepKinds() {
  return (
    <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
      <Pair
        left={<MiniNode kind="line" title="Người nói">Một câu thoại hoặc lời kể</MiniNode>}
        right={<MiniStage speaker="Nhân vật">Câu thoại hiện trong khung</MiniStage>}
        caption="Lời thoại: nhân vật nói, hoặc người dẫn truyện kể"
      />
      <Pair
        left={
          <MiniNode kind="choice" title="Ngài muốn biết gì?">
            <span className="block">◦ Kế hoạch</span>
            <span className="block">◦ Quân địch</span>
          </MiniNode>
        }
        right={
          <MiniStage>
            <span className="mb-1 block">Ngài muốn biết gì?</span>
            <span className="mr-1 inline-block rounded-sm border border-white/40 px-1.5">Kế hoạch</span>
            <span className="inline-block rounded-sm border border-white/40 px-1.5">Quân địch</span>
          </MiniStage>
        }
        caption="Lựa chọn: mỗi đáp án dẫn sang một nhánh"
      />
      <Pair
        left={
          <MiniNode kind="quiz" title="Trận đánh năm nào?">
            <span className="block">✓ 938 · ✗ 981</span>
          </MiniNode>
        }
        right={
          <MiniStage>
            <span className="mb-1 block">Trận Bạch Đằng diễn ra năm nào?</span>
            <span className="mr-1 inline-block rounded-sm bg-[#3D6B63] px-1.5">938 ✓</span>
            <span className="inline-block rounded-sm border border-white/40 px-1.5">981</span>
          </MiniStage>
        }
        caption="Câu hỏi: đúng đi tiếp, sai đi nhánh giải thích"
      />
      <Pair
        left={<MiniNode kind="end" title="Hoàn thành chặng">+30 XP</MiniNode>}
        right={
          <MiniStage>
            <span className="block text-center font-bold text-[var(--accent-gold)]">🏆 Hoàn thành!</span>
            <span className="block text-center">+30 XP · mở khóa trò chuyện</span>
          </MiniStage>
        }
        caption="Kết thúc: tổng kết, cộng XP"
      />
    </div>
  );
}

function StepConnect() {
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative h-44 w-[460px] max-w-full">
        <div className="absolute left-0 top-6">
          <MiniNode kind="line" title="Ngô Quyền">“Ta sẽ đóng cọc…”</MiniNode>
        </div>
        <div className="absolute right-0 top-20">
          <MiniNode kind="quiz" title="Cọc đóng ở đâu?">✓ Lòng sông</MiniNode>
        </div>
        {/* The connection being dragged from the dot to the next step, looping. */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox="0 0 460 176" preserveAspectRatio="none" aria-hidden="true">
          <path d="M 182 44 C 250 44, 220 118, 284 118" fill="none" stroke="var(--accent-gold)" strokeWidth="2.5" strokeLinecap="round" className="story-guide-draw" />
        </svg>
        <MousePointer2 className="story-guide-cursor absolute size-5 fill-white text-[var(--text-primary)]" aria-hidden="true" />
      </div>
      <p className="max-w-md text-center text-sm text-[var(--text-secondary)]">
        Kéo từ <b className="text-[var(--accent-gold)]">chấm tròn</b> bên phải thẻ sang thẻ khác để nối. Thả ra chỗ trống để tạo luôn bước tiếp theo.
        Bấm vào thẻ để sửa nội dung ở cột bên phải.
      </p>
    </div>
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
          <Eye className="size-3.5" aria-hidden="true" /> Người học thấy
        </span>
      </div>
      <ul className="max-w-md space-y-1.5 text-sm text-[var(--text-secondary)]">
        <li>• Mọi thay đổi <b>tự lưu</b> sau một nhịp, không cần bấm lưu.</li>
        <li>• <b>Xem thử</b> để chạy kịch bản như người học; thẻ đang phát sáng lên trên khung vẽ.</li>
        <li>• Chỉ khi <b>Xuất bản</b> (và bối cảnh cũng đã xuất bản) người học mới thấy kịch bản, thay cho video giới thiệu.</li>
      </ul>
    </div>
  );
}

const STEPS = [
  { title: "Kịch bản kể chuyện là gì?", body: StepIdea },
  { title: "4 loại thẻ", body: StepKinds },
  { title: "Nối các thẻ thành câu chuyện", body: StepConnect },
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
      <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto p-0 sm:max-w-[980px]">
        <div className="border-b border-[var(--border-default)] px-6 py-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-gold)]">
            Hướng dẫn · {step + 1}/{STEPS.length}
          </p>
          <DialogTitle className="mt-0.5 text-lg font-bold">{STEPS[step].title}</DialogTitle>
          <DialogDescription className="sr-only">Hướng dẫn soạn kịch bản kể chuyện, có hình minh họa.</DialogDescription>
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
