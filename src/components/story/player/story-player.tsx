"use client";

/* eslint-disable @next/next/no-img-element -- portraits are arbitrary-size cut-outs */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  FastForward,
  Maximize,
  Minimize,
  SkipForward,
  MessageCircle,
  RotateCcw,
  Trophy,
  Unplug,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils/cn";
import { characterVoiceSupported, useCharacterVoice } from "@/lib/use-character-voice";
import { findBackground } from "@/features/story/story-assets";
import { useStoryEngine } from "@/features/story/use-story-engine";
import type { StoryCharacter, StoryFlowEdge, StoryFlowNode } from "@/features/story/types";
import "@/features/story/story.css";
import { initialsOf } from "@/lib/utils/initials";

const CHAR_MS = 26;

const subscribeFullscreen = (onChange: () => void) => {
  document.addEventListener("fullscreenchange", onChange);
  return () => document.removeEventListener("fullscreenchange", onChange);
};
const noSubscription = () => () => undefined;

function useTypewriter(text: string, key: string | null) {
  const [count, setCount] = useState(0);
  const [prevKey, setPrevKey] = useState(key);
  if (prevKey !== key) {
    setPrevKey(key);
    setCount(0);
  }
  useEffect(() => {
    if (count >= text.length) return;
    const t = window.setTimeout(() => setCount((c) => Math.min(text.length, c + 1)), CHAR_MS);
    return () => window.clearTimeout(t);
  }, [count, text]);
  return { shown: text.slice(0, count), done: count >= text.length, complete: () => setCount(text.length) };
}

/**
 * Reads a line aloud in the speaker's own GPU voice; narrator lines (no speaker) use the default voice.
 * A line that fails to play still ends, so auto-play never stalls.
 */
function useSpeech(
  voice: ReturnType<typeof useCharacterVoice>,
  enabled: boolean,
  text: string | null,
  key: string,
  speakerId: string | null,
  onEnd: () => void,
) {
  const onEndRef = useRef(onEnd);
  useEffect(() => {
    onEndRef.current = onEnd;
  });
  const { speak, stop, unlocks } = voice;
  useEffect(() => {
    if (!enabled || !text) return;
    let cancelled = false;
    void speak(text, speakerId).then(() => {
      if (!cancelled) onEndRef.current();
    });
    return () => {
      cancelled = true;
      stop();
    };
    // unlocks: the browser has just allowed audio, so the line on screen is read now.
  }, [speak, stop, enabled, text, key, speakerId, unlocks]);
}

function ControlButton({
  label,
  active,
  highlight,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  highlight?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "flex h-9 cursor-pointer items-center gap-1.5 rounded-sm border px-2.5 text-[12px] font-semibold backdrop-blur-md transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        active
          ? "border-[#F5F2EA] bg-[#F5F2EA] text-[#111]"
          : highlight
            ? "border-[#D9B25C] bg-[#D9B25C]/90 text-[#111] hover:bg-[#D9B25C]"
            : "border-white/25 bg-black/35 text-[#F5F2EA] hover:border-white/60 hover:bg-black/55",
      )}
    >
      {children}
    </button>
  );
}

/**
 * The speaker's portrait in a frame beside the dialogue: head and shoulders only (the top of the art), so posters
 * with a lettered name or a painted backdrop still look right; it rises above the box on wide screens.
 */
function Portrait({ character }: { character: StoryCharacter }) {
  const initials = initialsOf(character.name);
  return (
    <div
      key={character.id}
      className="story-portrait-in pointer-events-none absolute bottom-4 left-4 h-[92px] w-[74px] overflow-hidden rounded-sm border-2 border-[#D9B25C]/70 bg-[#1C1714] shadow-[0_14px_30px_-8px_rgba(0,0,0,0.9)] md:-top-[86px] md:bottom-5 md:left-5 md:h-auto md:w-[168px]"
    >
      {character.portraitUrl ? (
        <img referrerPolicy="no-referrer" src={character.portraitUrl} alt={character.name} className="h-[165%] w-full object-cover object-[50%_8%]" />
      ) : (
        <div className="grid h-full w-full place-items-center text-[28px] font-bold text-[#F5F2EA] md:text-[44px]" style={{ background: character.accent }}>
          {initials}
        </div>
      )}
    </div>
  );
}

function NamePlate({ name, accent, framed }: { name: string; accent?: string; framed: boolean }) {
  return (
    <span
      className={cn("absolute -top-4 rounded-sm", framed ? "left-[102px] md:left-[206px]" : "left-5")}
      style={{ background: accent ?? "#2E2C29" }}
    >
      <span className="block px-3 py-1 font-display text-[15px] font-bold uppercase tracking-[0.08em] text-[#F5F2EA] shadow-lg">{name}</span>
    </span>
  );
}

export interface StoryProgressSnapshot {
  visitedNodeIds: string[];
  quizAnswers: Record<string, string>;
  reachedEnd: boolean;
  nodeId: string | null;
}

export function StoryPlayer({
  nodes,
  edges,
  title,
  startAt,
  onClose,
  onNodeChange,
  onProgressChange,
  onOpenChat,
  onComplete,
  completeLabel = "Tiếp tục",
  allowSkip = true,
  assignmentMode = false,
  initialProgress = null,
  reserveTopRight = false,
}: {
  nodes: StoryFlowNode[];
  edges: StoryFlowEdge[];
  title: string;
  startAt?: string | null;
  onClose?: () => void;
  onNodeChange?: (id: string | null) => void;
  onProgressChange?: (snapshot: StoryProgressSnapshot) => void;
  /**
   * Opens the existing chat with a character. Free questions are not a story
   * step: the learner can ask whoever is on screen at any time, then come back.
   */
  onOpenChat?: (character: StoryCharacter) => void;
  /** Learner screen: leave the story (skip, or the end screen's main button). */
  onComplete?: () => void;
  completeLabel?: string;
  /** Hide the top-bar skip button in graded assignment mode so learners finish reading. */
  allowSkip?: boolean;
  /** Graded assignment mode: lock quiz answers, hide restart & demo chat buttons, persist progress. */
  assignmentMode?: boolean;
  /** Saved progress to resume where the learner left off. */
  initialProgress?: StoryProgressSnapshot | null;
  /** Leave room at the top right for a close button laid over the player (mobile drawer). */
  reserveTopRight?: boolean;
}) {
  const engine = useStoryEngine(nodes, edges, startAt, initialProgress);
  const { node, speaker, speakerName } = engine;
  const d = node?.data ?? null;

  const [auto, setAuto] = useState(false);
  // On by default: the story is meant to be heard (a browser without Web Audio starts muted).
  const [voice, setVoice] = useState(characterVoiceSupported);

  // Full screen is the player itself, so the scene fills the screen whatever page or dialog it sits in.
  const rootRef = useRef<HTMLDivElement>(null);
  // iPhone Safari has no full screen for page elements, so the button is left out there (and on the server)
  const canFullscreen = useSyncExternalStore(noSubscription, () => Boolean(document.fullscreenEnabled), () => false);
  const fullscreen = useSyncExternalStore(
    subscribeFullscreen,
    () => !!rootRef.current && document.fullscreenElement === rootRef.current,
    () => false,
  );
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void rootRef.current?.requestFullscreen().catch(() => toast.error("Trình duyệt không cho mở toàn màn hình."));
  };

  // The character to chat with: whoever spoke last (the end screen has no speaker).
  const [chatCharacter, setChatCharacter] = useState<StoryCharacter | null>(speaker);
  if (speaker && speaker.id !== chatCharacter?.id) setChatCharacter(speaker);

  const characterVoice = useCharacterVoice();
  const canOpenChat = Boolean(chatCharacter && (!assignmentMode || onOpenChat));

  const goBack = () => {
    if (!engine.canGoBack) return;
    setAuto(false);
    characterVoice.stop();
    engine.back();
  };

  const openChat = () => {
    if (!canOpenChat || !chatCharacter) return;
    setAuto(false);
    characterVoice.stop();
    if (onOpenChat) onOpenChat(chatCharacter);
    else toast.info(`Bản thật sẽ mở khung chat với ${chatCharacter.name}`, { description: "Đóng chat là quay lại đúng đoạn đang xem." });
  };

  const lineText = d?.kind === "line" ? d.text : d?.kind === "choice" ? d.prompt : d?.kind === "quiz" ? d.question : "";
  const stepKey = `${node?.id}-${engine.steps}`;
  const typer = useTypewriter(lineText, stepKey);
  const [spoken, setSpoken] = useState<string | null>(null);
  useSpeech(characterVoice, voice, lineText || null, stepKey, speaker?.id ?? null, () => setSpoken(stepKey));

  useEffect(() => {
    onNodeChange?.(node?.id ?? null);
  }, [node?.id, onNodeChange]);

  useEffect(() => {
    onProgressChange?.({
      visitedNodeIds: engine.visitedNodeIds,
      quizAnswers: engine.quizAnswers,
      reachedEnd: engine.reachedEnd,
      nodeId: node?.id ?? null,
    });
  }, [engine.visitedNodeIds, engine.quizAnswers, engine.reachedEnd, node?.id, onProgressChange]);

  // Auto-play: after the line is fully shown (and read, when the voice is on), move on.
  const speechDone = !voice || spoken === stepKey;
  useEffect(() => {
    if (!auto || d?.kind !== "line" || !typer.done || !speechDone) return;
    const t = window.setTimeout(engine.advance, voice ? 500 : 900 + lineText.length * 18);
    return () => window.clearTimeout(t);
  }, [auto, d?.kind, typer.done, speechDone, voice, lineText.length, engine.advance]);

  const proceed = () => {
    if (d?.kind !== "line") return;
    if (!typer.done) typer.complete();
    else engine.advance();
  };

  // Keyboard: Space/Enter/→ advance, number keys pick, A auto, Esc close.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea")) return;
      if (e.key === "Escape") {
        // Esc first leaves full screen (the browser does that itself); only then does it close the story
        if (document.fullscreenElement) return;
        if (assignmentMode || document.querySelector('[data-slot="alert-dialog-content"]')) return;
        onClose?.();
        return;
      }
      if (e.key === "a" || e.key === "A") return setAuto((v) => !v);
      if (e.key === "h" || e.key === "H") return openChat();
      if ((e.key === "f" || e.key === "F") && canFullscreen) return toggleFullscreen();
      if (e.key === "ArrowLeft" || e.key === "Backspace") {
        e.preventDefault();
        return goBack();
      }
      if ([" ", "Enter", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        if (d?.kind === "line") proceed();
        else if (d?.kind === "quiz" && engine.quiz) engine.continueAfterQuiz();
        else if (!typer.done) typer.complete();
        return;
      }
      const n = Number(e.key);
      if (n >= 1 && n <= 9 && typer.done) {
        if (d?.kind === "choice" && d.options[n - 1]) engine.choose(d.options[n - 1].id);
        if (d?.kind === "quiz" && !engine.quiz && d.answers[n - 1]) engine.answerQuiz(d.answers[n - 1].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const bg = findBackground(engine.background);
  const showDialogue = d && d.kind !== "end";

  return (
    <div ref={rootRef} className="relative h-full w-full select-none overflow-hidden bg-black text-[#F5F2EA]" onClick={proceed}>
      {/* Scene */}
      <div className="story-stage-bg absolute inset-0" style={{ background: bg.css }} />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_40%,rgba(0,0,0,0.55)_100%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />

      {/* Top bar */}
      <div className={cn("absolute inset-x-0 top-0 z-30 flex items-center gap-2 p-3 md:p-4", reserveTopRight && "max-md:pr-16")}>
        <div className="min-w-0 rounded-sm bg-black/35 px-3 py-1.5 backdrop-blur-md">
          <p className="truncate text-[12px] font-bold uppercase tracking-[0.14em] text-white/60">Kể chuyện</p>
          <p className="truncate text-[13px] font-semibold">{title}</p>
        </div>
        <div className="ml-auto flex flex-wrap justify-end gap-1.5">
          {canOpenChat && chatCharacter && (
            <ControlButton label={`Hỏi ${chatCharacter.name} trong khung chat (H)`} highlight onClick={openChat}>
              <MessageCircle className="size-4" />
              <span className="max-sm:hidden">Hỏi {chatCharacter.name}</span>
            </ControlButton>
          )}
          <ControlButton label="Quay lại đoạn trước (←)" disabled={!engine.canGoBack} onClick={goBack}>
            <ChevronLeft className="size-4" />
            <span className="max-sm:hidden">Quay lại</span>
          </ControlButton>
          <ControlButton label="Tự động chạy (A)" active={auto} onClick={() => setAuto((v) => !v)}>
            <FastForward className="size-4" />
            <span className="max-sm:hidden">Tự động</span>
          </ControlButton>
          <ControlButton label="Đọc lời thoại" active={voice} onClick={() => setVoice((v) => !v)}>
            {voice ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
            <span className="max-sm:hidden">Giọng đọc</span>
          </ControlButton>
          {!assignmentMode && (
            <ControlButton label="Xem lại từ đầu" onClick={engine.restart}>
              <RotateCcw className="size-4" />
            </ControlButton>
          )}
          {onComplete && allowSkip && (
            <ControlButton label="Bỏ qua phần kể chuyện" onClick={onComplete}>
              <SkipForward className="size-4" />
              <span className="max-sm:hidden">Bỏ qua</span>
            </ControlButton>
          )}
          {canFullscreen && (
            <ControlButton label={fullscreen ? "Thoát toàn màn hình (F)" : "Toàn màn hình (F)"} active={fullscreen} onClick={toggleFullscreen}>
              {fullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
            </ControlButton>
          )}
          {onClose && !assignmentMode && (
            <ControlButton label="Đóng (Esc)" onClick={onClose}>
              <X className="size-4" />
            </ControlButton>
          )}
        </div>
      </div>

      {/* Dialogue box */}
      {showDialogue && (
        // Above the choice/quiz dimmer so the question stays readable.
        <div className="absolute inset-x-3 bottom-3 z-[25] md:inset-x-[6%] md:bottom-8">
          <div
            key={stepKey}
            className={cn(
              "story-fade-in relative mx-auto min-h-[124px] max-w-[1000px] rounded-md border border-white/15 bg-[rgba(14,12,11,0.82)] px-5 pb-7 pt-7 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] backdrop-blur-md md:px-8",
              speaker && "pl-[102px] md:pl-[212px]",
            )}
          >
            {speaker && <Portrait character={speaker} />}
            <NamePlate name={speakerName} accent={speaker?.accent} framed={!!speaker} />
            <p
              className={cn(
                "text-[17px] leading-[1.6] md:text-[21px]",
                !speaker && "italic text-[#E8E2D4]",
              )}
            >
              {typer.shown}
              {!typer.done && <span className="story-caret ml-0.5 inline-block h-[1.1em] w-[2px] translate-y-[3px] bg-current" />}
            </p>
            {d?.kind === "line" && typer.done && (
              <ChevronDown className="story-next-hint absolute bottom-3 right-4 size-5 text-[#D9B25C]" />
            )}
          </div>
        </div>
      )}

      {/* Choice */}
      {d?.kind === "choice" && typer.done && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/30 p-4 pb-48" onClick={(e) => e.stopPropagation()}>
          <div className="w-full max-w-md space-y-2.5">
            {d.options.map((o, i) => (
              <button
                key={o.id}
                type="button"
                onClick={() => engine.choose(o.id)}
                style={{ animationDelay: `${i * 70}ms` }}
                className="story-fade-in group flex w-full cursor-pointer items-center gap-3 rounded-md border border-[#D9B25C]/50 bg-[rgba(14,12,11,0.85)] px-4 py-3.5 text-left text-[15px] font-semibold backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-[#D9B25C] hover:bg-[#D9B25C] hover:text-[#111]"
              >
                <span className="grid size-6 shrink-0 place-items-center rounded-sm border border-current text-[12px]">{i + 1}</span>
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Quiz */}
      {d?.kind === "quiz" && typer.done && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/35 p-4 pb-48" onClick={(e) => e.stopPropagation()}>
          <div className="story-fade-in w-full max-w-md space-y-2.5">
            {d.answers.map((a, i) => {
              const picked = engine.quiz?.pickedId === a.id;
              const isCorrect = a.id === d.correctId;
              const reveal = !!engine.quiz;
              return (
                <button
                  key={a.id}
                  type="button"
                  disabled={reveal}
                  onClick={() => engine.answerQuiz(a.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-md border px-4 py-3 text-left text-[15px] font-semibold backdrop-blur-md transition-all",
                    !reveal && "cursor-pointer border-white/30 bg-[rgba(14,12,11,0.85)] hover:-translate-y-0.5 hover:border-white",
                    reveal && isCorrect && "border-[#7FB0A6] bg-[#3D6B63] text-white",
                    reveal && picked && !isCorrect && "border-[#E0644A] bg-[#7A1F12] text-white",
                    reveal && !picked && !isCorrect && "border-white/10 bg-[rgba(14,12,11,0.7)] opacity-50",
                  )}
                >
                  <span className="grid size-6 shrink-0 place-items-center rounded-sm border border-current text-[12px]">
                    {reveal && isCorrect ? <Check className="size-3.5" strokeWidth={3} /> : reveal && picked ? <X className="size-3.5" strokeWidth={3} /> : String.fromCharCode(65 + i)}
                  </span>
                  {a.label}
                </button>
              );
            })}
            {engine.quiz && (
              <div className="story-fade-in rounded-md border border-white/15 bg-[rgba(14,12,11,0.9)] p-4 backdrop-blur-md">
                <p className={cn("mb-1 text-[13px] font-bold uppercase tracking-wider", engine.quiz.correct ? "text-[#7FB0A6]" : "text-[#F08C74]")}>
                  {engine.quiz.correct ? "Chính xác!" : "Chưa đúng"}
                </p>
                {d.explanation && <p className="text-[14px] leading-relaxed text-white/85">{d.explanation}</p>}
                <button
                  type="button"
                  autoFocus
                  onClick={engine.continueAfterQuiz}
                  className="mt-3 w-full cursor-pointer rounded-sm bg-[#F5F2EA] py-2.5 text-[14px] font-bold text-[#111] hover:bg-white"
                >
                  Tiếp tục
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* End */}
      {d?.kind === "end" && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/55 p-4" onClick={(e) => e.stopPropagation()}>
          <div className="story-fade-in w-full max-w-md rounded-md border border-[#D9B25C]/40 bg-[rgba(14,12,11,0.92)] p-6 text-center shadow-2xl">
            <span className="mx-auto mb-3 grid size-14 place-items-center rounded-full bg-[#D9B25C] text-[#111]">
              <Trophy className="size-7" />
            </span>
            <p className="text-[12px] font-bold uppercase tracking-[0.16em] text-white/55">Hoàn thành câu chuyện</p>
            <h2 className="mt-1 font-display text-[28px] font-extrabold leading-tight">{d.title}</h2>
            {d.summary && <p className="mt-3 text-[14.5px] leading-relaxed text-white/80">{d.summary}</p>}
            {engine.score.total > 0 && (
              <div className="mx-auto mt-5 w-40 rounded-sm border border-white/10 py-2.5">
                <p className="font-display text-[22px] font-bold text-[#D9B25C]">
                  {engine.score.correct}/{engine.score.total}
                </p>
                <p className="text-[12px] uppercase tracking-wider text-white/50">Câu đúng</p>
              </div>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              {!assignmentMode && (
                <button type="button" onClick={engine.restart} className="flex-1 cursor-pointer rounded-sm border border-white/30 py-2.5 text-[14px] font-semibold hover:border-white">
                  Xem lại
                </button>
              )}
              {d.unlockCharacters && canOpenChat && chatCharacter && (
                <button
                  type="button"
                  onClick={openChat}
                  className={cn(
                    "flex-1 cursor-pointer rounded-sm py-2.5 text-[14px] font-bold",
                    onComplete ? "border border-[#D9B25C] text-[#D9B25C] hover:bg-[#D9B25C] hover:text-[#111]" : "bg-[#F5F2EA] text-[#111] hover:bg-white",
                  )}
                >
                  Trò chuyện ngay
                </button>
              )}
              {onComplete && (
                <button
                  type="button"
                  autoFocus
                  onClick={onComplete}
                  className="w-full cursor-pointer rounded-sm bg-[#F5F2EA] py-2.5 text-[14px] font-bold text-[#111] hover:bg-white"
                >
                  {completeLabel}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dead end (preview only: an unlinked branch) */}
      {engine.isDeadEnd && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 p-4" onClick={(e) => e.stopPropagation()}>
          <div className="story-fade-in w-full max-w-sm rounded-md border border-white/15 bg-[rgba(14,12,11,0.92)] p-6 text-center">
            <Unplug className="mx-auto mb-3 size-8 text-[#F08C74]" />
            <p className="text-[16px] font-bold">Nhánh này chưa được nối tiếp</p>
            <p className="mt-1.5 text-[13.5px] text-white/70">Học sinh sẽ bị kẹt ở đây. Hãy nối bước này tới một bước khác trên khung vẽ.</p>
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={engine.restart} className="flex-1 cursor-pointer rounded-sm border border-white/30 py-2 text-[13.5px] font-semibold hover:border-white">
                Chạy lại
              </button>
              {onClose && (
                <button type="button" onClick={onClose} className="flex-1 cursor-pointer rounded-sm bg-[#F5F2EA] py-2 text-[13.5px] font-bold text-[#111]">
                  Về chỉnh sửa
                </button>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
