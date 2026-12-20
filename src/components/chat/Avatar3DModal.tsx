"use client";

import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { X, FileText, AlertCircle, ExternalLink, Loader2, ChevronDown, ChevronUp } from "lucide-react";

import type { ChatCharacter } from "@/services/chat.service";
import { useVoiceChatRest, type VoiceRestMessage } from "@/features/chat/useVoiceChatRest";
import { useVoiceChatStream } from "@/features/chat/useVoiceChatStream";
import { useVoiceChatWebSpeech } from "@/features/chat/useVoiceChatWebSpeech";
import { queryKeys } from "@/shared/query-key";
import { useAuthStore } from "@/store/auth.store";
import { userService, type UserProfile } from "@/services/user.service";
import { portraitSettingsService } from "@/services/media.service";
import {
  usePublicCharacterDocuments,
  usePublicContextDocuments,
} from "@/features/documents/hooks";
import { findDocumentForQuote, splitContentByQuote } from "@/lib/utils/quote-match";
import { MarkdownMessage } from "./MarkdownMessage";
import type { AnalyserLike } from "./FBXCharacterViewer";
import { cn } from "@/lib/utils/cn";
import { splitAssistantContent } from "@/lib/utils/helpers";

import { preloadPortraitFace } from "./portrait-face";

const TalkingPortrait = dynamic(
  () => import("./talking-portrait").then((m) => ({ default: m.TalkingPortrait })),
  { ssr: false },
);

// ── Helpers ───────────────────────────────────────────────────────────────────

function ModelLoadingPlaceholder() {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-[color-mix(in_srgb,_var(--accent-gold-soft)_70%,_transparent)]">
      <div className="h-10 w-10 animate-spin rounded-full border-[3px] border-[color-mix(in_srgb,_var(--accent-gold)_30%,_transparent)] border-t-[var(--accent-gold)]" />
      <p className="m-0 text-[13px] opacity-70">Đang chuẩn bị chân dung...</p>
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = {
  idle: "Bấm mic để nói",
  listening: "Đang nghe... bấm mic lần nữa để dừng",
  recording: " Đang ghi âm... (click để gửi)",
  confirm: "Kiểm tra lại nội dung trước khi gửi",
  processing: "Đang lần theo dấu vết lịch sử...",
  processing_stt: " Đang nhận dạng giọng nói...",
  processing_chat: "Đang đối chiếu sử liệu...",
  processing_tts: " Đang chuẩn bị nói...",
  speaking: " Đang trả lời...",
  thinking: "Đang ghép lại bức tranh quá khứ...",
  error: " Lỗi — thử lại",
};

const THINKING_LABELS = [
  "Đang lần theo dấu vết lịch sử...",
  "Đang đối chiếu sử liệu...",
  "Đang mở lại một trang biên niên...",
  "Đang ghép lại bức tranh quá khứ...",
  "Đang chọn lời kể dễ hiểu nhất...",
  "Đang hỏi lại các nguồn ký ức...",
];

const UI_SOUNDS = {
  callStart: "/sounds/call-start.mp3",
  callEnd: "/sounds/call-end.mp3",
  micOn: "/sounds/mic-on.mp3",
  micOff: "/sounds/mic-off.mp3",
  thinkingLoop: "/sounds/thinking-loop.mp3",
} as const;

const PROFILE_REFRESH_DELAYS_MS = [300, 1000, 2500, 5000];

function syncProfileUser(profile: UserProfile) {
  useAuthStore.getState().updateUser({
    userName: profile.userName,
    avatarUrl: profile.avatarUrl ?? undefined,
    fullName: profile.fullName,
    tierId: profile.tierId,
    tierTitle: profile.tierTitle,
    token: profile.token,
  });
}

// ── Thinking indicator (typing dots) ───────────────────────────────────────────

function ThinkingIndicator() {
  return (
    <div className="flex justify-start py-1">
      <div className="flex items-center gap-1 rounded-sm border border-[color-mix(in_srgb,_var(--accent-gold)_20%,_transparent)] bg-gradient-to-br from-[color-mix(in_srgb,_var(--accent-gold)_15%,_transparent)] to-[color-mix(in_srgb,_var(--accent-gold)_5%,_transparent)] px-4 py-2">
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-gold)] animate-[thinkingBounce_0.6s_ease-in-out_infinite]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-gold)] animate-[thinkingBounce_0.6s_ease-in-out_infinite] [animation-delay:0.15s]" />
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-gold)] animate-[thinkingBounce_0.6s_ease-in-out_infinite] [animation-delay:0.3s]" />
      </div>
    </div>
  );
}

// ── Transcript feed ───────────────────────────────────────────────────────────

function TranscriptFeed({
  messages,
  isThinking,
  interimText,
  onOpenCitation,
}: {
  messages: VoiceRestMessage[];
  isThinking?: boolean;
  interimText?: string; // Text đang nói (real-time)
  onOpenCitation?: (quote: string) => void;
}) {
  const bottomRef = useRef<HTMLDivElement>(null);
  const [expandedQuotesFor, setExpandedQuotesFor] = useState<number | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, interimText]);

  const hasContent = messages.length > 0 || interimText;
  if (!hasContent) return null;

  return (
    <div className="flex w-full max-h-55 flex-col gap-1.5 overflow-y-auto px-1 [scrollbar-width:none]">
      {messages.slice(-4).map((m, i) => {
        const parts = m.role === "assistant" ? splitAssistantContent(m.text) : [];
        const displayParts = parts.length > 0 ? parts : [m.text];

        return (
        <div
          key={i}
          className={cn(
            "avatar-message-row flex flex-col gap-1",
            m.role === "user" ? "avatar-message-row--user items-end" : "avatar-message-row--assistant items-start",
          )}
        >
          {displayParts.map((part, partIndex) => (
            <div
              key={partIndex}
              className={cn(
                "max-w-[80%] px-3 py-1.5 text-[13px] leading-normal",
                m.role === "user"
                  ? "rounded-sm bg-white/[0.08] text-white/75"
                  : "rounded-sm border border-[color-mix(in_srgb,_var(--accent-gold)_20%,_transparent)] bg-gradient-to-br from-[color-mix(in_srgb,_var(--accent-gold)_15%,_transparent)] to-[color-mix(in_srgb,_var(--accent-gold)_5%,_transparent)] text-white/90 [&_img]:max-h-32 [&_strong]:text-inherit",
              )}
            >
              {m.role === "assistant" ? <MarkdownMessage text={part} /> : part}
            </div>
          ))}
          {m.role === "assistant" && m.quotes && m.quotes.length > 0 && (
            <div className="flex max-w-[80%] flex-col gap-1.5">
              <button
                type="button"
                onClick={() => setExpandedQuotesFor(expandedQuotesFor === i ? null : i)}
                className="flex items-center gap-1 self-start rounded-sm border border-[color-mix(in_srgb,_var(--accent-gold)_35%,_transparent)] bg-[color-mix(in_srgb,_var(--accent-gold)_10%,_transparent)] px-2 py-0.5 text-[12px] text-[color-mix(in_srgb,_var(--accent-gold-soft)_90%,_transparent)]"
              >
                {m.quotes.length} nguồn trích dẫn
                {expandedQuotesFor === i ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
              </button>

              {expandedQuotesFor === i && (
                <div className="flex flex-col gap-2 rounded-sm border border-white/10 bg-white/[0.04] px-2.5 py-2">
                  {m.quotes.map((quote, qi) => (
                    <div key={qi} className="flex flex-col gap-1">
                      <blockquote className="m-0 border-l-2 border-[color-mix(in_srgb,_var(--accent-gold)_40%,_transparent)] pl-2 text-[11.5px] leading-[1.5] text-white/65">
                        <MarkdownMessage text={quote} />
                      </blockquote>
                      <button
                        type="button"
                        onClick={() => onOpenCitation?.(quote)}
                        className="self-start border-none bg-none pl-2 text-[12px] font-semibold text-[var(--accent-gold-soft)]"
                      >
                        Xem trong tài liệu
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        );
      })}

      {/* Hiển thị text đang nói (real-time) với style italic */}
      {interimText && (
        <div className="flex justify-end">
          <div className="max-w-[80%] rounded-sm border border-dashed border-white/20 bg-white/[0.04] px-3 py-1.5 text-[13px] italic leading-normal text-white/50">
            {interimText}
            <span className="ml-1 inline-block h-3.5 w-0.5 animate-[pulse_0.8s_ease-in-out_infinite] bg-white/50" />
          </div>
        </div>
      )}
      
      {isThinking && <ThinkingIndicator />}
      <div ref={bottomRef} />
    </div>
  );
}

function ConversationDock({
  character,
  messages,
  isThinking,
  interimText,
  isRecording,
  onOpenCitation,
}: {
  character: ChatCharacter;
  messages: VoiceRestMessage[];
  isThinking?: boolean;
  interimText?: string;
  isRecording?: boolean;
  onOpenCitation?: (quote: string) => void;
}) {
  const hasContent = messages.length > 0 || Boolean(interimText);

  if (hasContent) {
    return (
      <TranscriptFeed
        messages={messages}
        isThinking={isThinking}
        interimText={interimText}
        onOpenCitation={onOpenCitation}
      />
    );
  }

  return (
    <div className="avatar-call-empty">
      <div className="avatar-call-empty__orb" aria-hidden="true">
        <span />
      </div>
      <div>
        <p className="avatar-call-empty__eyebrow">
          {isRecording ? "Đang nghe" : "Sẵn sàng trò chuyện"}
        </p>
        <h3>Hỏi {character.name} một câu</h3>
        <p>
          Một khoảng lặng trước câu chuyện. Lời thoại sẽ xuất hiện ở đây khi cuộc gọi bắt đầu.
        </p>
      </div>
      <div className="avatar-call-prompts">
        <span>Ông là ai?</span>
        <span>Sự kiện nổi bật?</span>
        <span>Bài học lịch sử?</span>
      </div>
    </div>
  );
}

// ── Citation panel (riêng cho cuộc gọi 2D/3D, không đóng call) ────────────────

function CallCitationPanel({
  quote,
  characterId,
  contextId,
  onClose,
}: {
  quote: string;
  characterId: string;
  contextId?: string;
  onClose: () => void;
}) {
  const { data: characterDocs, isLoading: isLoadingCharacterDocs } =
    usePublicCharacterDocuments(characterId);
  const { data: contextDocs, isLoading: isLoadingContextDocs } =
    usePublicContextDocuments(contextId);

  const isLoading = isLoadingCharacterDocs || isLoadingContextDocs;
  const documents = useMemo(
    () => [...(characterDocs ?? []), ...(contextDocs ?? [])],
    [characterDocs, contextDocs],
  );
  const matchedDocument = useMemo(
    () => findDocumentForQuote(quote, documents),
    [quote, documents],
  );
  const parts = useMemo(
    () => splitContentByQuote(matchedDocument?.content ?? "", quote),
    [matchedDocument, quote],
  );
  const markRef = useRef<HTMLElement>(null);

  useEffect(() => {
    markRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [parts]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <div
      className="absolute inset-0 z-30 flex justify-end bg-[rgba(0,0,0,0.45)]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-[min(380px,100%)] flex-col overflow-hidden border-l border-[color-mix(in_srgb,_var(--accent-gold)_25%,_transparent)] bg-[color-mix(in_srgb,_var(--abyssal-blue)_97%,_transparent)] shadow-[-8px_0_32px_rgba(0,0,0,0.4)]"
      >
        <div className="flex items-center justify-between gap-3 border-b border-[color-mix(in_srgb,_var(--accent-gold)_20%,_transparent)] px-[18px] py-4">
          <div className="flex min-w-0 items-center gap-2">
            <FileText size={18} className="shrink-0 text-[var(--accent-gold-soft)]" />
            <h3 className="truncate text-[13px] font-bold text-white/90">
              {matchedDocument?.title || "Nguồn tham khảo"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-white/[0.12] bg-white/[0.06] text-white/70"
          >
            <X size={13} strokeWidth={2.5} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-[18px] py-4">
          {isLoading ? (
            <div className="flex items-center gap-2 text-[13px] text-white/60">
              <Loader2 size={16} className="animate-spin" />
              Đang tải tài liệu...
            </div>
          ) : matchedDocument ? (
            <>
              <p className="text-[13px] leading-[1.7] whitespace-pre-wrap text-white/85">
                {parts.map((part, i) =>
                  part.matched ? (
                    <mark
                      key={i}
                      ref={markRef}
                      className="rounded-[3px] bg-[color-mix(in_srgb,_var(--accent-gold)_35%,_transparent)] px-0.5 text-inherit"
                    >
                      {part.text}
                    </mark>
                  ) : (
                    <span key={i}>{part.text}</span>
                  ),
                )}
              </p>
              {matchedDocument.fileUrl && (
                <a
                  href={matchedDocument.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-gold-soft)]"
                >
                  <ExternalLink size={14} />
                  Xem file gốc
                </a>
              )}
            </>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-start gap-2 rounded-sm border border-white/[0.12] p-3 text-[13px] text-white/60">
                <AlertCircle size={16} className="mt-0.5 shrink-0" />
                <span>Không tìm thấy vị trí chính xác trong tài liệu. Đây là nội dung AI đã trích dẫn:</span>
              </div>
              <blockquote className="border-l-2 border-[color-mix(in_srgb,_var(--accent-gold)_40%,_transparent)] pl-3 text-[13px] leading-[1.7] text-white/70">
                <MarkdownMessage text={quote} />
              </blockquote>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

type VoiceMode = "rest" | "stream" | "web-speech";

type ActiveVoiceHook = {
  status: string;
  messages: VoiceRestMessage[];
  startRecording: () => Promise<void> | void;
  stopRecording: () => void;
  cancelRecording?: () => void;
  cancel?: () => void;
  ttsAnalyserRef: React.RefObject<AnalyserLike | null>;
  isRecording: boolean;
  interimText?: string;
  currentSentence?: string;
};

interface Avatar3DModalProps {
  variant?: "2d" | "3d";
  character: ChatCharacter;
  sessionId: string;
  onClose: () => void;
  onMessagesChange?: (messages: VoiceRestMessage[]) => void;
  /** @deprecated use mode instead */
  useStream?: boolean; // true = streaming mode, false = REST mode
  mode?: VoiceMode; // "rest" | "stream" | "web-speech" (miễn phí, không API key)
  onTokenUpdate?: (remainingTokens: number, promptTokens?: number, completionTokens?: number, messageType?: "TEXT" | "VOICE") => void;
  contextId?: string;
}

// ── Main component ────────────────────────────────────────────────────────────

export function Avatar3DModal({
  variant = "3d",
  character,
  sessionId,
  onClose,
  onMessagesChange,
  mode: modeProp,
  onTokenUpdate,
  contextId,
}: Avatar3DModalProps) {
  const queryClient = useQueryClient();
  // Video call: fetch the face model while the portrait settings load, so the portrait talks sooner.
  useEffect(() => {
    if (variant !== "2d") void preloadPortraitFace();
  }, [variant]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [voiceVolume, setVoiceVolume] = useState(0);
  const [citationQuote, setCitationQuote] = useState<string | null>(null);
  
  const uiSoundRefs = useRef<Record<keyof typeof UI_SOUNDS, HTMLAudioElement | null>>({
    callStart: null,
    callEnd: null,
    micOn: null,
    micOff: null,
    thinkingLoop: null,
  });
  const thinkingLoopDelayRef = useRef<number | null>(null);

  const playUiSound = useCallback((name: keyof typeof UI_SOUNDS, volume = 0.42) => {
    const sound = uiSoundRefs.current[name];
    if (!sound) return;

    sound.pause();
    sound.currentTime = 0;
    sound.volume = volume;
    void sound.play().catch(() => {
      // Browser autoplay policies can block very early playback; this is non-critical.
    });
  }, []);

  const playDetachedUiSound = useCallback((name: keyof typeof UI_SOUNDS, volume = 0.42) => {
    const sound = new Audio(UI_SOUNDS[name]);
    sound.volume = volume;
    void sound.play().catch(() => {
      // The close action should continue even if the browser blocks the cue.
    });
  }, []);
  
  useEffect(() => {
    const audio = new Audio(UI_SOUNDS.callStart);
    audio.loop = false;
    audio.volume = 0.38;
    uiSoundRefs.current = {
      callStart: new Audio(UI_SOUNDS.callStart),
      callEnd: new Audio(UI_SOUNDS.callEnd),
      micOn: new Audio(UI_SOUNDS.micOn),
      micOff: new Audio(UI_SOUNDS.micOff),
      thinkingLoop: new Audio(UI_SOUNDS.thinkingLoop),
    };

    Object.values(uiSoundRefs.current).forEach((sound) => {
      if (!sound) return;
      sound.preload = "auto";
      sound.volume = 0.35;
    });

    const thinkingLoop = uiSoundRefs.current.thinkingLoop;
    if (thinkingLoop) {
      thinkingLoop.loop = false;
      thinkingLoop.volume = 0.13;
    }

    void audio.play().catch(() => {
      // Browser autoplay policies can block very early playback; this is non-critical.
    });

    return () => {
      audio.pause();
      audio.src = "";
      Object.values(uiSoundRefs.current).forEach((sound) => {
        if (!sound) return;
        sound.pause();
        sound.src = "";
      });
      if (thinkingLoopDelayRef.current !== null) {
        window.clearTimeout(thinkingLoopDelayRef.current);
        thinkingLoopDelayRef.current = null;
      }
    };
  }, []);
  // Internal mode state (can be toggled by user)
  // MVP: Luôn dùng web-speech (free) - ẩn toggle Pro/Free
  const [internalMode] = useState<VoiceMode>("web-speech");
  
  // Determine active mode
  const mode = modeProp ?? internalMode;

  const syncRemainingTokens = useCallback(
    (remainingTokens: number, promptTokens?: number, completionTokens?: number, messageType?: "TEXT" | "VOICE") => {
      queryClient.setQueryData(
        queryKeys.profile.me,
        (old: UserProfile | undefined) =>
          old ? { ...old, token: remainingTokens } : old,
      );
      useAuthStore.getState().updateUser({ token: remainingTokens });
      onTokenUpdate?.(remainingTokens, promptTokens, completionTokens, messageType);
    },
    [queryClient, onTokenUpdate],
  );

  const refreshProfile = useCallback(() => {
    PROFILE_REFRESH_DELAYS_MS.forEach((delay) => {
      window.setTimeout(() => {
        void userService.getProfile().then((profile) => {
          queryClient.setQueryData(queryKeys.profile.me, profile);
          syncProfileUser(profile);
        });
      }, delay);
    });
  }, [queryClient]);

  // Use appropriate hook based on mode
  const restHook = useVoiceChatRest({
    sessionId,
    characterId: character.id,
    onError: (e) => setErrorMsg(e),
  });

  const streamHook = useVoiceChatStream({
    sessionId,
    characterId: character.id,
    onError: (e) => setErrorMsg(e),
  });

  const webSpeechHook = useVoiceChatWebSpeech({
    sessionId,
    characterId: character.id,
    onError: (e) => setErrorMsg(e),
    onProfileRefresh: refreshProfile,
    onTokenUpdate: syncRemainingTokens,
  });

  // Select active hook based on mode
  const activeHook = mode === "web-speech" ? webSpeechHook : 
                     mode === "stream" ? streamHook : 
                     restHook;

  const {
    status,
    messages,
    startRecording,
    stopRecording,
    cancelRecording,
    cancel,
    ttsAnalyserRef,
    isRecording,
    interimText,
    currentSentence,
  } = activeHook as ActiveVoiceHook;

  // A short "Đang gọi…" screen when the call opens (the 3D model loads behind it), then it fades into the call.
  const [dialPhase, setDialPhase] = useState<"dialing" | "leaving" | "done">("dialing");
  useEffect(() => {
    const leave = window.setTimeout(() => setDialPhase("leaving"), 1300);
    const done = window.setTimeout(() => setDialPhase("done"), 1700);
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(done);
    };
  }, []);

  const isSpeaking = status === "speaking";
  const isThinkingStatus = status.startsWith("processing") || status === "thinking";
  const [thinkingLabelIndex, setThinkingLabelIndex] = useState(0);

  useEffect(() => {
    if (!isThinkingStatus) {
      setThinkingLabelIndex(0);
      return;
    }

    const interval = window.setInterval(() => {
      setThinkingLabelIndex((current) => (current + 1) % THINKING_LABELS.length);
    }, 1800);

    return () => window.clearInterval(interval);
  }, [isThinkingStatus]);

  const dynamicStatusLabel =
    errorMsg ??
    (isThinkingStatus
      ? THINKING_LABELS[thinkingLabelIndex]
      : STATUS_LABEL[status] ?? STATUS_LABEL["idle"]);

  // Hiệu ứng âm lượng BGM: Nhỏ đi khi AI đang nói, to lên khi AI đang nghĩ
  useEffect(() => {
    if (!uiSoundRefs.current.thinkingLoop) return;
    uiSoundRefs.current.thinkingLoop.volume = isThinkingStatus ? 1 : 0.15;
  }, [isThinkingStatus]);

  useEffect(() => {
    const thinkingLoop = uiSoundRefs.current.thinkingLoop;
    if (!thinkingLoop) return;

    const clearThinkingDelay = () => {
      if (thinkingLoopDelayRef.current !== null) {
        window.clearTimeout(thinkingLoopDelayRef.current);
        thinkingLoopDelayRef.current = null;
      }
    };

    if (isThinkingStatus) {
      let shouldContinue = true;
      const replayAfterDelay = () => {
        clearThinkingDelay();
        if (!shouldContinue) return;

        thinkingLoopDelayRef.current = window.setTimeout(() => {
          if (!shouldContinue) return;
          thinkingLoop.currentTime = 0;
          void thinkingLoop.play().catch(() => {
            // Browser autoplay policies can block ambience; the UI should continue silently.
          });
        }, 2500);
      };

      clearThinkingDelay();
      thinkingLoop.loop = false;
      thinkingLoop.addEventListener("ended", replayAfterDelay);
      thinkingLoop.currentTime = 0;
      void thinkingLoop.play().catch(() => {
        // Browser autoplay policies can block ambience; the UI should continue silently.
      });
      return () => {
        shouldContinue = false;
        thinkingLoop.removeEventListener("ended", replayAfterDelay);
        clearThinkingDelay();
      };
    }

    clearThinkingDelay();
    thinkingLoop.pause();
    thinkingLoop.currentTime = 0;
  }, [isThinkingStatus]);
  
  // Lấy interim text cho hiển thị real-time (web-speech mode)
  const liveTranscript = interimText || currentSentence || "";

  useEffect(() => {
    onMessagesChange?.(messages);
  }, [messages, onMessagesChange]);

  // ── Toggle Voice Recording handler ────────────────────────────────────────

  const handleMicClick = () => {
    if (isRecording) {
      playUiSound("micOff", 0.42);
      stopRecording();
    } else if (status === "idle" || status === "speaking") {
      // status === "speaking": ngắt lời nhân vật để hỏi câu tiếp theo (barge-in).
      setErrorMsg(null);
      playUiSound("micOn", 0.42);
      startRecording();
    }
  };

  const handleCancelRecording = () => {
    cancelRecording?.();
  };

  const handleClose = () => {
    playDetachedUiSound("callEnd", 0.55);
    cancel?.();
    refreshProfile();
    window.setTimeout(onClose, 180);
  };

  // ── Keyboard shortcut: Space = toggle voice, Enter/Esc = xác nhận khi đang chờ ──
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        if (e.repeat) return;

        if (isRecording) {
          playUiSound("micOff", 0.42);
          stopRecording();
        } else if (status === "idle" || status === "speaking") {
          setErrorMsg(null);
          playUiSound("micOn", 0.42);
          startRecording();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [status, isRecording, startRecording, stopRecording, playUiSound]);

  // ── Render ────────────────────────────────────────────────────────────────

  const isBusy = status.startsWith("processing") || status === "speaking" || status === "thinking";
  // Mic vẫn bấm được lúc đang nói để ngắt lời (barge-in); chỉ khóa khi thực sự
  // đang xử lý mạng (processing/thinking) — lúc đó chưa có gì để ngắt.
  const micDisabled = (isBusy && status !== "speaking");
  const isListeningStatus = status === "listening";
  const is2D = variant === "2d";
  // Video call: the talking portrait's face points and tuning (set by content staff). Waited for, so the
  // portrait doesn't start untuned and then jump. The voice call shows the still portrait and needs none.
  const portraitSettingsQuery = useQuery({
    queryKey: queryKeys.characters.portraitSettings(character.id),
    queryFn: () => portraitSettingsService.get(character.id),
    staleTime: 5 * 60 * 1000,
    retry: false,
    enabled: !is2D,
  });
  const portraitSettings = portraitSettingsQuery.data ?? null;
  // Video call: the portrait talks once its face is found; it stays a still image when no face is found.
  const [portraitFailedUrl, setPortraitFailedUrl] = useState<string | null>(null);
  const portraitImage = character.imageUrl ?? null;

  // Portalled to <body>: inside the app shell the call sat under the sidebar and the top bar (their stacking
  // context wins over z-[1000]), which hid its status bar and close button.
  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      {/* Keyframes */}
      <style>{`
        @keyframes fadeSlideUp {
          from { opacity: 0; transform: translateY(24px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50%       { opacity: 0.4; }
        }
        @keyframes micPulse {
          0%, 100% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--accent-danger) 50%, transparent); }
          50%       { box-shadow: 0 0 0 16px color-mix(in srgb, var(--accent-danger) 0%, transparent); }
        }
        @keyframes avatar2DRipple {
          0%   { transform: scale(0.85); opacity: 0.45; }
          100% { transform: scale(1.25); opacity: 0; }
        }
        @keyframes avatar3DRipple {
          0%, 100% {
            transform: translate(-50%, -50%) scale(calc(0.96 + var(--voice-volume, 0) * 0.08));
            opacity: calc(0.34 + var(--voice-volume, 0) * 0.26);
          }
          50% {
            transform: translate(-50%, -50%) scale(calc(1.03 + var(--voice-volume, 0) * 0.12));
            opacity: calc(0.58 + var(--voice-volume, 0) * 0.28);
          }
        }
        @keyframes thinkingBounce {
          0%, 100% { transform: translateY(0); }
          50%       { transform: translateY(-4px); }
        }
        @keyframes progressShimmer {
          0% { background-position: -200% 0; }
          100% { background-position: 200% 0; }
        }
        @keyframes callAura {
          0%, 100% { opacity: 0.45; transform: translateX(-50%) scaleX(0.92); }
          50% { opacity: 0.82; transform: translateX(-50%) scaleX(1.06); }
        }
        @keyframes gridScanFloor {
          0% { background-position: 0 0, 0 0; }
          100% { background-position: 0 42px, 42px 0; }
        }
        @keyframes gridScanBackfield {
          0% { background-position: 0 0, 0 0; }
          100% { background-position: 58px 58px, -58px 0; }
        }
        @keyframes gridScanBeam {
          0%, 18% { transform: translateX(-34%) skewX(-12deg); opacity: 0; }
          32% { opacity: 0.78; }
          68% { opacity: 0.78; }
          86%, 100% { transform: translateX(34%) skewX(-12deg); opacity: 0; }
        }
        .avatar-call-body {
          width: 100%;
          flex: 1;
          min-height: 0;
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(300px, 360px);
          gap: 28px;
          padding: 20px 28px 0;
          animation: callBodyEnter 0.52s cubic-bezier(0.2, 0.8, 0.2, 1) both;
        }
        .avatar-call-viewport {
          width: 100%;
          min-height: 0;
          position: relative;
          overflow: hidden;
          border-radius: 2px;
          background:
            radial-gradient(ellipse at 50% 72%, color-mix(in srgb, var(--accent-gold) 14%, transparent) 0%, color-mix(in srgb, var(--accent-gold) 4%, transparent) 34%, transparent 62%),
            linear-gradient(180deg, rgba(255,255,255,0.025), rgba(255,255,255,0));
          animation: viewportConnect 0.9s cubic-bezier(0.16, 1, 0.3, 1) both;
        }
        .avatar-call-viewport::after {
          content: "";
          position: absolute;
          left: 50%;
          bottom: 10%;
          width: min(480px, 58%);
          height: 58px;
          transform: translateX(-50%);
          border-radius: 50%;
          background: radial-gradient(ellipse, color-mix(in srgb, var(--accent-gold) 28%, transparent) 0%, color-mix(in srgb, var(--accent-gold) 10%, transparent) 42%, transparent 72%);
          filter: blur(8px);
          animation: callAura 3.4s ease-in-out infinite;
          pointer-events: none;
          z-index: 0;
        }
        .avatar-call-viewport__connect-core {
          position: absolute;
          left: 50%;
          top: 50%;
          width: min(420px, 32vw);
          aspect-ratio: 1;
          border-radius: 50%;
          transform: translate(-50%, -50%);
          pointer-events: none;
          z-index: 0;
          background:
            radial-gradient(circle, color-mix(in srgb, var(--accent-gold-soft) 20%, transparent) 0%, color-mix(in srgb, var(--text-on-dark) 11%, transparent) 32%, transparent 68%);
          filter: blur(18px);
          opacity: 0;
          animation: connectCore 1.1s cubic-bezier(0.16, 1, 0.3, 1) 0.08s both;
        }
        .avatar-call-gridscan {
          position: absolute;
          inset: -8%;
          z-index: 0;
          pointer-events: none;
          overflow: hidden;
          background:
            radial-gradient(circle at 50% 44%, color-mix(in srgb, var(--text-on-dark) 14%, transparent), transparent 28%),
            radial-gradient(ellipse at 50% 82%, color-mix(in srgb, var(--accent-gold-soft) 16%, transparent), transparent 42%),
            linear-gradient(180deg, color-mix(in srgb, var(--abyssal-blue) 32%, transparent), color-mix(in srgb, var(--abyssal-blue) 8%, transparent) 55%, color-mix(in srgb, var(--abyssal-blue) 38%, transparent));
          opacity: 0.92;
          mix-blend-mode: screen;
        }
        .avatar-call-gridscan::before,
        .avatar-call-gridscan::after {
          content: "";
          position: absolute;
          pointer-events: none;
        }
        .avatar-call-gridscan::before {
          left: -18%;
          right: -18%;
          bottom: -34%;
          height: 76%;
          transform-origin: center bottom;
          transform: perspective(760px) rotateX(62deg) scaleX(1.16);
          background-image:
            linear-gradient(color-mix(in srgb, var(--text-on-dark) 18%, transparent) 1px, transparent 1px),
            linear-gradient(90deg, color-mix(in srgb, var(--accent-gold-soft) 16%, transparent) 1px, transparent 1px);
          background-size: 42px 42px;
          filter: drop-shadow(0 0 10px color-mix(in srgb, var(--text-on-dark) 16%, transparent));
          mask-image: linear-gradient(180deg, transparent 0%, #000 22%, #000 76%, transparent 100%);
          animation: gridScanFloor 5.6s linear infinite;
        }
        .avatar-call-gridscan::after {
          inset: -4% -2% 38%;
          background-image:
            linear-gradient(color-mix(in srgb, var(--accent-gold-soft) 8%, transparent) 1px, transparent 1px),
            linear-gradient(90deg, color-mix(in srgb, var(--text-on-dark) 11%, transparent) 1px, transparent 1px);
          background-size: 58px 58px;
          opacity: 0.55;
          transform: perspective(900px) rotateX(10deg) scale(1.08);
          mask-image: radial-gradient(ellipse at 50% 58%, #000 0%, #000 46%, transparent 78%);
          animation: gridScanBackfield 8s linear infinite;
        }
        .avatar-call-gridscan__beam {
          position: absolute;
          inset: -10% -35%;
          pointer-events: none;
          background:
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--text-on-dark) 5%, transparent) 42%, color-mix(in srgb, var(--text-on-dark) 28%, transparent) 49%, color-mix(in srgb, var(--accent-gold-soft) 16%, transparent) 53%, transparent 62%),
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--text-on-dark) 12%, transparent) 48%, transparent 54%);
          filter: blur(0.3px) drop-shadow(0 0 18px color-mix(in srgb, var(--text-on-dark) 24%, transparent));
          opacity: 0.78;
          transform: skewX(-12deg);
          animation: gridScanBeam 1.55s cubic-bezier(0.45, 0, 0.2, 1) 0.25s both;
        }
        .avatar-call-gridscan__beam::after {
          content: "";
          position: absolute;
          left: 0;
          right: 0;
          top: 52%;
          height: 1px;
          background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--text-on-dark) 52%, transparent), transparent);
          box-shadow:
            0 36px 0 color-mix(in srgb, var(--text-on-dark) 24%, transparent),
            0 92px 0 color-mix(in srgb, var(--accent-gold-soft) 18%, transparent),
            0 -44px 0 color-mix(in srgb, var(--text-on-dark) 18%, transparent);
        }
        .avatar-call-viewport--listening .avatar-call-gridscan,
        .avatar-call-viewport--speaking .avatar-call-gridscan {
          opacity: calc(0.96 + var(--voice-volume, 0) * 0.04);
        }
        .avatar-call-viewport--speaking .avatar-call-gridscan__beam {
          opacity: calc(0.78 + var(--voice-volume, 0) * 0.18);
        }
        .avatar-call-ripple {
          position: absolute;
          left: 50%;
          top: 50%;
          width: min(390px, 30vw);
          aspect-ratio: 1;
          border-radius: 50%;
          border: 1px solid color-mix(in srgb, var(--accent-gold) 48%, transparent);
          box-shadow: inset 0 0 64px color-mix(in srgb, var(--accent-gold) 7%, transparent), 0 0 36px color-mix(in srgb, var(--accent-gold) 14%, transparent);
          animation: avatar3DRipple 2.8s ease-in-out infinite;
          animation-name: haloConnect, avatar3DRipple;
          animation-duration: 0.95s, 2.8s;
          animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1), ease-in-out;
          animation-delay: 0.08s, 0.75s;
          animation-fill-mode: both, none;
          pointer-events: none;
          z-index: 0;
          mix-blend-mode: screen;
          transform-origin: center;
        }
        .avatar-call-ripple--listening {
          border-color: color-mix(in srgb, var(--text-on-dark) 70%, transparent);
          box-shadow:
            inset 0 0 86px color-mix(in srgb, var(--text-on-dark) 13%, transparent),
            0 0 56px color-mix(in srgb, var(--text-on-dark) 30%, transparent),
            0 0 112px color-mix(in srgb, var(--accent-gold) 15%, transparent);
          animation-duration: 0.8s, 1.65s;
        }
        .avatar-call-ripple--speaking {
          border-color: color-mix(in srgb, var(--accent-gold-soft) 72%, transparent);
          box-shadow:
            inset 0 0 calc(72px + var(--voice-volume, 0) * 44px) color-mix(in srgb, var(--accent-gold-soft) 11%, transparent),
            0 0 calc(48px + var(--voice-volume, 0) * 64px) color-mix(in srgb, var(--accent-gold-soft) calc((0.22 + var(--voice-volume, 0) * 0.28) * 100%), transparent),
            0 0 calc(96px + var(--voice-volume, 0) * 90px) color-mix(in srgb, var(--accent-gold) calc((0.12 + var(--voice-volume, 0) * 0.18) * 100%), transparent);
        }
        .avatar-call-identity {
          position: absolute;
          left: 28px;
          bottom: 22px;
          z-index: 2;
          max-width: min(420px, calc(100% - 56px));
          pointer-events: none;
          animation: identityEnter 0.72s cubic-bezier(0.16, 1, 0.3, 1) 0.22s both;
        }
        .avatar-call-identity h2 {
          margin: 0;
          color: var(--accent-gold-soft);
          font-family: var(--font-display);
          font-size: 28px;
          font-weight: 700;
          line-height: 1.12;
          letter-spacing: 0;
          text-shadow: 0 8px 30px rgba(0,0,0,0.65);
        }
        .avatar-call-identity p {
          margin: 4px 0 0;
          color: rgba(255,255,255,0.62);
          font-size: 14px;
        }
        .avatar-call-transcript {
          width: 100%;
          min-width: 0;
          align-self: stretch;
          padding: 18px;
          overflow-y: auto;
          border: 1px solid color-mix(in srgb, var(--accent-gold) 16%, transparent);
          border-radius: 2px;
          background:
            linear-gradient(180deg, rgba(255,255,255,0.075), rgba(255,255,255,0.035)),
            color-mix(in srgb, var(--abyssal-blue) 76%, transparent);
          box-shadow: inset 0 1px 0 rgba(255,255,255,0.06), 0 24px 80px rgba(0,0,0,0.28);
          backdrop-filter: blur(18px);
          -webkit-backdrop-filter: blur(18px);
          animation: transcriptEnter 0.72s cubic-bezier(0.16, 1, 0.3, 1) 0.18s both;
        }
        .avatar-call-transcript > div {
          max-height: none !important;
          height: 100%;
        }
        .avatar-message-row {
          animation: messageIn 0.34s cubic-bezier(0.2, 0.8, 0.2, 1) both;
        }
        .avatar-message-row--user {
          transform-origin: right center;
        }
        .avatar-message-row--assistant {
          transform-origin: left center;
        }
        .avatar-call-viewport--thinking::before {
          content: "";
          position: absolute;
          inset: 0 -8%;
          z-index: 0;
          pointer-events: none;
          background:
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--text-on-dark) 34%, transparent) 16%, color-mix(in srgb, var(--accent-gold-soft) 50%, transparent) 50%, color-mix(in srgb, var(--text-on-dark) 26%, transparent) 84%, transparent 100%) 0 16% / 100% 1px no-repeat,
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--text-on-dark) 28%, transparent) 20%, color-mix(in srgb, var(--text-on-dark) 46%, transparent) 52%, color-mix(in srgb, var(--text-on-dark) 18%, transparent) 82%, transparent 100%) 0 25% / 100% 1px no-repeat,
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--accent-gold-soft) 22%, transparent) 18%, color-mix(in srgb, var(--text-on-dark) 42%, transparent) 48%, color-mix(in srgb, var(--accent-gold-soft) 20%, transparent) 78%, transparent 100%) 0 37% / 100% 1px no-repeat,
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--accent-gold) 24%, transparent) 16%, color-mix(in srgb, var(--accent-gold-soft) 40%, transparent) 54%, color-mix(in srgb, var(--accent-gold) 20%, transparent) 84%, transparent 100%) 0 52% / 100% 1px no-repeat,
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--text-on-dark) 18%, transparent) 22%, color-mix(in srgb, var(--text-on-dark) 34%, transparent) 50%, color-mix(in srgb, var(--text-on-dark) 14%, transparent) 80%, transparent 100%) 0 66% / 100% 1px no-repeat,
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--text-on-dark) 18%, transparent) 18%, color-mix(in srgb, var(--accent-gold-soft) 30%, transparent) 48%, color-mix(in srgb, var(--text-on-dark) 12%, transparent) 82%, transparent 100%) 0 80% / 100% 1px no-repeat;
          animation: thinkingTimeBands 2.2s ease-in-out infinite;
          opacity: 0.95;
          mix-blend-mode: screen;
        }
        .avatar-call-viewport--thinking::after {
          content: "";
          position: absolute;
          inset: 0 -12%;
          z-index: 0;
          pointer-events: none;
          background:
            repeating-linear-gradient(
              180deg,
              transparent 0,
              transparent 28px,
              color-mix(in srgb, var(--text-on-dark) 5%, transparent) 29px,
              transparent 31px,
              transparent 58px,
              color-mix(in srgb, var(--text-on-dark) 4%, transparent) 59px,
              transparent 61px
            );
          animation: thinkingScanField 3.4s linear infinite;
          opacity: 0.85;
          mix-blend-mode: screen;
        }
        .avatar-call-time-tunnel {
          position: absolute;
          inset: 0 -12%;
          z-index: 0;
          pointer-events: none;
          background:
            linear-gradient(90deg, transparent, color-mix(in srgb, var(--text-on-dark) 22%, transparent), transparent) 0 20% / 100% 1px no-repeat,
            linear-gradient(90deg, transparent, color-mix(in srgb, var(--text-on-dark) 18%, transparent), transparent) 0 33% / 100% 1px no-repeat,
            linear-gradient(90deg, transparent, color-mix(in srgb, var(--accent-gold-soft) 20%, transparent), transparent) 0 48% / 100% 1px no-repeat,
            linear-gradient(90deg, transparent, color-mix(in srgb, var(--text-on-dark) 16%, transparent), transparent) 0 73% / 100% 1px no-repeat;
          opacity: 0;
          mix-blend-mode: screen;
        }
        .avatar-call-viewport--thinking .avatar-call-time-tunnel {
          opacity: 1;
          animation: timeTunnelRush 1.6s ease-in-out infinite;
        }
        .avatar-call-time-tunnel::before,
        .avatar-call-time-tunnel::after {
          content: "";
          position: absolute;
          left: -8%;
          right: -8%;
          top: 12%;
          height: 1px;
          background: linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--text-on-dark) 62%, transparent) 48%, transparent 100%);
          box-shadow:
            0 44px 0 color-mix(in srgb, var(--text-on-dark) 34%, transparent),
            0 92px 0 color-mix(in srgb, var(--accent-gold-soft) 42%, transparent),
            0 148px 0 color-mix(in srgb, var(--text-on-dark) 28%, transparent),
            0 206px 0 color-mix(in srgb, var(--text-on-dark) 22%, transparent),
            0 278px 0 color-mix(in srgb, var(--accent-gold-soft) 30%, transparent);
          filter: drop-shadow(0 0 8px color-mix(in srgb, var(--accent-gold-soft) 42%, transparent));
          animation: timeTunnelLines 1.45s ease-in-out infinite;
        }
        .avatar-call-time-tunnel::after {
          top: 18%;
          opacity: 0.72;
          animation-delay: 0.45s;
          transform: translateX(16%);
        }
        .avatar-call-viewport--listening {
          box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text-on-dark) 12%, transparent), inset 0 0 80px color-mix(in srgb, var(--text-on-dark) 4%, transparent);
        }
        .avatar-call-viewport--speaking {
          box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent-gold-soft) 12%, transparent), inset 0 0 92px color-mix(in srgb, var(--accent-gold-soft) 5%, transparent);
        }
        .avatar-call-model-layer {
          animation: none;
        }
        .avatar-call-viewport__time-streaks {
          position: absolute;
          inset: 0;
          z-index: 3;
          pointer-events: none;
          background:
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--accent-gold-soft) 22%, transparent) 48%, transparent 100%) 8% 18% / 46% 2px no-repeat,
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--text-on-dark) 18%, transparent) 48%, transparent 100%) 65% 27% / 34% 1px no-repeat,
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--text-on-dark) 22%, transparent) 48%, transparent 100%) 22% 41% / 58% 3px no-repeat,
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--accent-gold) 20%, transparent) 48%, transparent 100%) 72% 56% / 42% 2px no-repeat,
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--text-on-dark) 14%, transparent) 48%, transparent 100%) 14% 69% / 38% 1px no-repeat,
            linear-gradient(90deg, transparent 0%, color-mix(in srgb, var(--accent-gold-soft) 16%, transparent) 48%, transparent 100%) 54% 82% / 50% 2px no-repeat;
          filter: blur(0.3px);
          opacity: 0;
          animation: timeStreaks 1.25s cubic-bezier(0.16, 1, 0.3, 1) 0.1s both;
          mix-blend-mode: screen;
        }
        .avatar-call-viewport__time-streaks::before,
        .avatar-call-viewport__time-streaks::after {
          content: "";
          position: absolute;
          left: -18%;
          right: -18%;
          height: 1px;
          pointer-events: none;
          background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--text-on-dark) 24%, transparent), transparent);
          box-shadow:
            0 28px 0 color-mix(in srgb, var(--text-on-dark) 14%, transparent),
            0 74px 0 color-mix(in srgb, var(--accent-gold-soft) 18%, transparent),
            0 134px 0 color-mix(in srgb, var(--text-on-dark) 13%, transparent),
            0 188px 0 color-mix(in srgb, var(--text-on-dark) 10%, transparent);
          transform: translateX(-18%);
          opacity: 0;
          animation: timeStreakDrift 1.7s ease-out 0.18s both;
        }
        .avatar-call-viewport__time-streaks::before {
          top: 18%;
        }
        .avatar-call-viewport__time-streaks::after {
          top: 38%;
          animation-delay: 0.34s;
          transform: translateX(18%);
        }
        .avatar-mic-wrap {
          position: relative;
          width: 72px;
          height: 72px;
          display: grid;
          place-items: center;
        }
        .avatar-mic-wrap::before,
        .avatar-mic-wrap::after {
          content: "";
          position: absolute;
          inset: -8px;
          border-radius: 50%;
          border: 1px solid color-mix(in srgb, var(--accent-gold) 24%, transparent);
          opacity: 0;
          pointer-events: none;
        }
        .avatar-mic-wrap--idle::before {
          opacity: 0.65;
          animation: micIdleGlow 2.6s ease-in-out infinite;
        }
        .avatar-mic-wrap--recording::before,
        .avatar-mic-wrap--recording::after {
          border-color: color-mix(in srgb, var(--accent-danger) 52%, transparent);
          animation: micWave 1.45s ease-out infinite;
        }
        .avatar-mic-wrap--recording::after {
          animation-delay: 0.55s;
        }
        .avatar-mic-wrap--busy::before {
          opacity: 0.7;
          border-color: color-mix(in srgb, var(--accent-blue) 40%, transparent);
          animation: micBusySpin 1.2s linear infinite;
          border-top-color: transparent;
        }
        .avatar-mic-button {
          position: relative;
          z-index: 1;
        }
        .avatar-mic-button:hover:not(:disabled) {
          transform: translateY(-1px) scale(1.03);
          filter: brightness(1.08);
        }
        .avatar-hangup-button:hover {
          transform: translateY(-1px) scale(1.04);
        }
        @keyframes callBodyEnter {
          from { opacity: 0; transform: translateY(18px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes viewportConnect {
          0% { opacity: 0; transform: scale(0.965); filter: blur(6px) saturate(0.55) brightness(0.7); }
          55% { opacity: 1; transform: scale(1.012); filter: blur(0) saturate(1.18) brightness(1.08); }
          100% { opacity: 1; transform: scale(1); filter: blur(0) saturate(1) brightness(1); }
        }
        @keyframes modelConnect {
          0% { opacity: 0; transform: translateY(44px) scale(0.9); filter: blur(7px) saturate(0.55) brightness(0.75); }
          58% { opacity: 1; transform: translateY(-5px) scale(1.018); filter: blur(0) saturate(1.22) brightness(1.08); }
          100% { opacity: 1; transform: translateY(0) scale(1); filter: blur(0) saturate(1) brightness(1); }
        }
        @keyframes haloConnect {
          0% { opacity: 0; transform: translate(-50%, -50%) scale(0.18) rotate(-22deg); filter: blur(10px); }
          42% { opacity: 0.95; transform: translate(-50%, -50%) scale(1.2) rotate(4deg); filter: blur(0); }
          100% { opacity: 0.5; transform: translate(-50%, -50%) scale(1) rotate(0); filter: blur(0); }
        }
        @keyframes connectCore {
          0% { opacity: 0; transform: translate(-50%, -50%) scale(0.24); }
          34% { opacity: 0.85; transform: translate(-50%, -50%) scale(1.12); }
          100% { opacity: 0.22; transform: translate(-50%, -50%) scale(1); }
        }
        @keyframes timeStreaks {
          0% { opacity: 0; transform: translateX(-18px) scaleX(0.82); filter: blur(2px); }
          18% { opacity: 0.92; }
          72% { opacity: 0.5; filter: blur(0); }
          100% { opacity: 0; transform: translateX(28px) scaleX(1.08); filter: blur(1px); }
        }
        @keyframes timeStreakDrift {
          0% { opacity: 0; transform: translateX(-20%) scaleX(0.7); filter: blur(2px); }
          20% { opacity: 0.78; }
          100% { opacity: 0; transform: translateX(22%) scaleX(1.15); filter: blur(0.6px); }
        }
        @keyframes identityEnter {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes transcriptEnter {
          from { opacity: 0; transform: translateX(18px); }
          to { opacity: 1; transform: translateX(0); }
        }
        @keyframes messageIn {
          from { opacity: 0; transform: translateY(8px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes micIdleGlow {
          0%, 100% { transform: scale(0.94); opacity: 0.25; box-shadow: 0 0 18px color-mix(in srgb, var(--accent-gold) 10%, transparent); }
          50% { transform: scale(1.08); opacity: 0.65; box-shadow: 0 0 34px color-mix(in srgb, var(--accent-gold) 20%, transparent); }
        }
        @keyframes micWave {
          0% { transform: scale(0.84); opacity: 0.72; }
          100% { transform: scale(1.42); opacity: 0; }
        }
        @keyframes micBusySpin {
          to { transform: rotate(360deg); }
        }
        @keyframes thinkingTimeBands {
          0%, 100% {
            transform: translateX(-24px);
            filter: blur(0.8px);
            opacity: 0.58;
            background-position: -12% 16%, 10% 25%, -4% 37%, 14% 52%, -8% 66%, 8% 80%;
          }
          38% {
            transform: translateX(26px);
            filter: blur(0);
            opacity: 1;
            background-position: 18% 16%, -8% 25%, 24% 37%, -6% 52%, 18% 66%, -10% 80%;
          }
          68% {
            transform: translateX(-8px);
            filter: blur(0.4px);
            opacity: 0.76;
            background-position: 6% 16%, 4% 25%, 12% 37%, 2% 52%, 8% 66%, 0 80%;
          }
        }
        @keyframes thinkingScanField {
          from { transform: translateX(-18px) translateY(-12px); }
          to { transform: translateX(18px) translateY(12px); }
        }
        @keyframes timeTunnelRush {
          0%, 100% { transform: translateX(-18px); opacity: 0.52; filter: blur(0.9px); }
          50% { transform: translateX(24px); opacity: 1; filter: blur(0); }
        }
        @keyframes timeTunnelLines {
          0% { transform: translateX(-22%) scaleX(0.8); opacity: 0; }
          18% { opacity: 1; }
          100% { transform: translateX(22%) scaleX(1.08); opacity: 0; }
        }
        .avatar-call-empty {
          min-height: 100%;
          display: flex;
          flex-direction: column;
          justify-content: center;
          gap: 18px;
          color: rgba(255,255,255,0.68);
        }
        .avatar-call-empty__orb {
          width: 54px;
          height: 54px;
          border-radius: 50%;
          display: grid;
          place-items: center;
          border: 1px solid color-mix(in srgb, var(--accent-gold) 34%, transparent);
          background: radial-gradient(circle, color-mix(in srgb, var(--accent-gold) 22%, transparent), color-mix(in srgb, var(--accent-gold) 6%, transparent));
          box-shadow: 0 0 38px color-mix(in srgb, var(--accent-gold) 16%, transparent);
        }
        .avatar-call-empty__orb span {
          width: 12px;
          height: 12px;
          border-radius: 50%;
          background: var(--accent-gold);
          animation: pulse 1.4s ease-in-out infinite;
        }
        .avatar-call-empty__eyebrow {
          margin: 0 0 8px;
          color: var(--accent-gold-soft);
          font-size: 12px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.08em;
        }
        .avatar-call-empty h3 {
          margin: 0;
          color: rgba(255,255,255,0.92);
          font-family: var(--font-display);
          font-size: 24px;
          font-weight: 700;
          line-height: 1.2;
          letter-spacing: 0;
        }
        .avatar-call-empty p {
          margin: 8px 0 0;
          font-size: 14px;
          line-height: 1.65;
        }
        .avatar-call-prompts {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .avatar-call-prompts span {
          padding: 7px 10px;
          border-radius: 2px;
          border: 1px solid color-mix(in srgb, var(--accent-gold) 18%, transparent);
          background: color-mix(in srgb, var(--accent-gold) 8%, transparent);
          color: rgba(255,255,255,0.72);
          font-size: 12px;
          white-space: nowrap;
        }
        .avatar-call-footer {
          width: calc(100% - 416px);
          align-self: flex-start;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 20px;
          padding: 14px 0 14px 28px;
          flex-shrink: 0;
        }
        .avatar-confirm-bar {
          width: calc(100% - 416px);
          align-self: flex-start;
          margin: 10px 0 0;
          padding: 14px 20px;
          border-radius: 2px;
          border: 1px solid color-mix(in srgb, var(--accent-gold) 30%, transparent);
          background: linear-gradient(180deg, color-mix(in srgb, var(--accent-gold) 10%, transparent), color-mix(in srgb, var(--abyssal-blue) 85%, transparent));
          box-shadow: 0 16px 40px rgba(0,0,0,0.3);
          animation: messageIn 0.28s cubic-bezier(0.2, 0.8, 0.2, 1) both;
        }
        .avatar-confirm-bar__label {
          margin: 0 0 4px;
          color: rgba(255,255,255,0.5);
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 0.06em;
        }
        .avatar-confirm-bar__text {
          margin: 0 0 14px;
          color: rgba(255,255,255,0.92);
          font-size: 15px;
          line-height: 1.5;
        }
        .avatar-confirm-bar__actions {
          display: flex;
          gap: 12px;
        }
        .avatar-confirm-bar__btn {
          flex: 1;
          padding: 9px 0;
          border-radius: 2px;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          transition: filter 0.15s, transform 0.15s;
        }
        .avatar-confirm-bar__btn:hover {
          filter: brightness(1.12);
        }
        .avatar-confirm-bar__btn--retry {
          border: 1px solid rgba(255,255,255,0.18);
          background: rgba(255,255,255,0.06);
          color: rgba(255,255,255,0.82);
        }
        .avatar-confirm-bar__btn--send {
          border: 1px solid var(--accent-gold);
          background: var(--accent-gold);
          color: #FFFFFF;
        }
        @media (max-width: 900px) {
          .avatar-confirm-bar {
            width: 100%;
            align-self: center;
          }
        }
        .avatar-call-footer-hint {
          width: calc(100% - 416px);
          align-self: flex-start;
          margin: 0 0 14px;
          padding-left: 28px;
          color: rgba(255,255,255,0.22);
          font-size: 11px;
          letter-spacing: 0.03em;
          text-align: center;
        }
        @media (max-width: 900px) {
          .avatar-call-body {
            display: flex;
            flex-direction: column;
            gap: 12px;
            padding: 12px 16px 0;
          }
          .avatar-call-viewport {
            flex: 1;
          }
          .avatar-call-transcript {
            max-height: 140px;
            padding: 12px;
            border-left: 0;
            border-radius: 2px;
          }
          .avatar-call-transcript > div {
            height: auto;
          }
          .avatar-call-empty {
            min-height: 116px;
          }
          .avatar-call-identity {
            left: 18px;
            bottom: 16px;
          }
          .avatar-call-identity h2 {
            font-size: 22px;
          }
          .avatar-call-ripple {
            width: min(360px, 68vw);
          }
          .avatar-call-footer,
          .avatar-call-footer-hint {
            width: 100%;
            align-self: center;
            padding-left: 0;
          }
        }
      `}</style>

      {/* Backdrop */}
      <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/90">
        {/* Card */}
        <div className="relative flex h-screen w-screen flex-col items-center overflow-hidden bg-gradient-to-b from-[var(--abyssal-blue)] to-[var(--abyssal-blue)] animate-[fadeSlideUp_0.4s_ease_both]">
          {dialPhase !== "done" && (
            <div
              className={cn(
                "absolute inset-0 z-30 flex flex-col items-center justify-center gap-5 bg-[var(--abyssal-blue)] transition-opacity duration-400",
                dialPhase === "leaving" ? "pointer-events-none opacity-0" : "opacity-100",
              )}
              role="status"
              aria-live="polite"
            >
              <div className="relative grid h-40 w-40 place-items-center">
                {/* Rings spreading out, like a call ringing; still for people who prefer less motion. */}
                {[0, 0.5, 1].map((delay) => (
                  <span
                    key={delay}
                    className="absolute inset-0 rounded-full border border-[color-mix(in_srgb,_var(--accent-gold)_45%,_transparent)] motion-safe:animate-ping"
                    style={{ animationDelay: `${delay}s`, animationDuration: "1.6s" }}
                    aria-hidden="true"
                  />
                ))}
                <div className="relative h-32 w-32 overflow-hidden rounded-full border-2 border-[color-mix(in_srgb,_var(--accent-gold)_60%,_transparent)] bg-black/30">
                  {portraitImage ? (
                    // eslint-disable-next-line @next/next/no-img-element -- character portraits come from several hosts
                    <img referrerPolicy="no-referrer" src={portraitImage} alt="" className="h-full w-full object-cover object-top" />
                  ) : (
                    <span className="grid h-full w-full place-items-center text-4xl font-bold text-[var(--accent-gold)]">{character.name.charAt(0)}</span>
                  )}
                </div>
              </div>
              <div className="text-center">
                <p className="text-xl font-semibold text-[var(--accent-gold-soft)]">{character.name}</p>
                <p className="mt-1 text-sm text-white/60">Đang gọi…</p>
              </div>
            </div>
          )}

          {/* ── Header ── */}
          <div className="flex w-full shrink-0 items-center justify-between border-b border-[color-mix(in_srgb,_var(--accent-gold)_12%,_transparent)] px-5 py-3.5">
            {/* Status badge */}
            <div className="flex items-center gap-1.5 rounded-sm border border-[color-mix(in_srgb,_var(--accent-gold)_20%,_transparent)] bg-[color-mix(in_srgb,_var(--accent-gold)_8%,_transparent)] px-3 py-1 text-xs text-[var(--accent-gold-soft)]">
              {(isRecording || isBusy || isListeningStatus) && (
                <span
                  className={cn(
                    "h-1.75 w-1.75 animate-[pulse_1s_ease-in-out_infinite] rounded-full",
                    isRecording
                      ? "bg-[var(--accent-danger)]"
                      : isBusy && !status.includes("speaking")
                        ? "bg-[var(--accent-blue)]"
                        : "bg-[var(--accent-gold)]",
                  )}
                />
              )}
              {dynamicStatusLabel}
            </div>

            {/* Mode Toggle - MVP: đã ẩn, luôn dùng web-speech (free) */}
            <div />

            {/* Close */}
            <button
              type="button"
              onClick={handleClose}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border-none bg-white/[0.06] text-white/50 transition-[background,color] duration-200 hover:bg-white/[0.12] hover:text-white"
              aria-label="Đóng"
            >
              <svg width="12" height="12" viewBox="0 0 14 14" fill="none">
                <path d="M1 1l12 12M13 1L1 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div className="avatar-call-body">
          {/* ── Viewport: still portrait (voice) / talking portrait (video) ── */}
          <div
            className={cn(
              "avatar-call-viewport",
              isThinkingStatus && "avatar-call-viewport--thinking",
              isSpeaking && "avatar-call-viewport--speaking",
              (isListeningStatus || isRecording) && "avatar-call-viewport--listening",
              is2D && "flex items-center justify-center",
            )}
            style={{
              "--voice-volume": isSpeaking ? voiceVolume.toFixed(3) : "0",
            } as CSSProperties}
          >
            <span className="avatar-call-gridscan" aria-hidden="true">
              <span className="avatar-call-gridscan__beam" aria-hidden="true" />
            </span>
            <span className="avatar-call-viewport__connect-core" aria-hidden="true" />
            <span className="avatar-call-viewport__time-streaks" aria-hidden="true" />
            <span className="avatar-call-time-tunnel" aria-hidden="true" />
            {is2D ? (
              <div className="relative flex aspect-square w-[min(54vw,320px)] items-center justify-center rounded-full">
                {(isSpeaking || isListeningStatus || isRecording) && (
                  <>
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="absolute inset-0 rounded-full border border-[color-mix(in_srgb,_var(--accent-gold)_45%,_transparent)] opacity-0"
                        style={{
                          animation: "avatar2DRipple 2.4s ease-out infinite",
                          animationDelay: `${i * 0.45}s`,
                        }}
                      />
                    ))}
                  </>
                )}
                <div className={cn(
                  "relative h-[78%] w-[78%] overflow-hidden rounded-full bg-gradient-to-br from-[color-mix(in_srgb,_var(--accent-gold)_16%,_transparent)] to-white/[0.04] transition-[border-color,box-shadow] duration-[250ms]",
                  isSpeaking
                    ? "border-[3px] border-[color-mix(in_srgb,_var(--accent-gold)_85%,_transparent)] shadow-[0_0_48px_color-mix(in_srgb,_var(--accent-gold)_28%,_transparent)]"
                    : "border-2 border-[color-mix(in_srgb,_var(--accent-gold)_35%,_transparent)] shadow-[0_20px_70px_rgba(0,0,0,0.35)]",
                )}>
                  {portraitImage ? (
                    // eslint-disable-next-line @next/next/no-img-element -- character portrait of any host
                    <img referrerPolicy="no-referrer" src={portraitImage} alt={character.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[72px] font-bold text-[var(--accent-gold-soft)]">
                      {character.name[0]}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="avatar-call-model-layer relative z-[1] h-full w-full">
                {portraitImage && portraitSettingsQuery.isPending ? (
                  <ModelLoadingPlaceholder />
                ) : portraitImage && portraitFailedUrl !== portraitImage ? (
                  <TalkingPortrait
                    key={portraitImage}
                    imageUrl={portraitImage}
                    isSpeaking={isSpeaking}
                    isProcessing={status.startsWith("processing") || status === "thinking"}
                    ttsAnalyserRef={ttsAnalyserRef}
                    onVoiceVolume={setVoiceVolume}
                    onUnavailable={() => setPortraitFailedUrl(portraitImage)}
                    settings={portraitSettings}
                  />
                ) : portraitImage ? (
                  // No face found in the portrait: it stays a still image.
                  // eslint-disable-next-line @next/next/no-img-element -- character portrait of any host
                  <img referrerPolicy="no-referrer" src={portraitImage} alt={character.name} className="h-full w-full object-contain" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-[96px] font-bold text-[var(--accent-gold-soft)]">
                    {character.name[0]}
                  </div>
                )}
              </div>
            )}
            {!is2D && (isSpeaking || isListeningStatus || isRecording) && (
              <span
                className={cn(
                  "avatar-call-ripple",
                  (isListeningStatus || isRecording)
                    ? "avatar-call-ripple--listening"
                    : "avatar-call-ripple--speaking",
                )}
              />
            )}
            <div className="avatar-call-identity">
              <h2>{character.name}</h2>
              {character.title && <p>{character.title}</p>}
            </div>
          </div>

          {/* ── Transcript (right of the portrait on desktop) ── */}
          <div className="avatar-call-transcript">
            <ConversationDock
              character={character}
              messages={messages}
              isThinking={status === "processing_chat" || status === "thinking" || status === "processing"}
              interimText={isRecording ? liveTranscript : ""}
              isRecording={isRecording}
              onOpenCitation={setCitationQuote}
            />
          </div>
          </div>

          {citationQuote && (
            <CallCitationPanel
              quote={citationQuote}
              characterId={character.id}
              contextId={contextId}
              onClose={() => setCitationQuote(null)}
            />
          )}


          {/* ── Controls ── */}
          <div className="avatar-call-footer">
            {/* Toggle mic button */}
            <div
              className={cn(
                "avatar-mic-wrap",
                isRecording && "avatar-mic-wrap--recording",
                micDisabled && "avatar-mic-wrap--busy",
                !isRecording && !micDisabled && "avatar-mic-wrap--idle",
              )}
            >
              <button
                type="button"
                className={cn(
                  "avatar-mic-button flex h-18 w-18 select-none touch-none items-center justify-center rounded-full border-2 bg-gradient-to-br transition-[background,border] duration-200 disabled:cursor-not-allowed disabled:opacity-40",
                  !micDisabled && "cursor-pointer",
                  isRecording
                    ? "animate-[micPulse_1s_ease-in-out_infinite] border-[var(--accent-danger)] from-[var(--accent-danger)] to-[var(--accent-danger)] shadow-[0_0_0_0_color-mix(in_srgb,_var(--accent-danger)_50%,_transparent)]"
                    : "border-[color-mix(in_srgb,_var(--accent-gold)_40%,_transparent)] from-[color-mix(in_srgb,_var(--accent-gold)_30%,_transparent)] to-[color-mix(in_srgb,_var(--accent-gold)_15%,_transparent)] shadow-[0_4px_24px_color-mix(in_srgb,_var(--accent-gold)_20%,_transparent)]",
                )}
                onClick={handleMicClick}
                disabled={micDisabled}
                aria-label={
                  isRecording
                    ? "Dừng ghi âm và gửi"
                    : status === "speaking"
                      ? "Ngắt lời và hỏi câu khác"
                      : "Bắt đầu ghi âm"
                }
                title={
                  isRecording
                    ? "Bấm lần nữa để dừng và gửi"
                    : status === "speaking"
                      ? "Bấm để ngắt lời và hỏi câu khác"
                      : "Bấm để nói"
                }
              >
                {/* Mic icon */}
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" className={isRecording ? "text-white" : "text-[var(--accent-gold-soft)]"}
                  stroke="currentColor"
                  strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" y1="19" x2="12" y2="23" />
                  <line x1="8" y1="23" x2="16" y2="23" />
                </svg>
              </button>

              {/* Hủy ghi âm (nút X) khi đang thu âm */}
              {isRecording && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    playUiSound("micOff", 0.42);
                    handleCancelRecording();
                  }}
                  className="absolute -top-1 -right-1 z-10 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-white/40 bg-[var(--accent-danger)] text-white transition-all hover:scale-110 hover:brightness-110"
                  title="Hủy ghi âm"
                  aria-label="Hủy ghi âm"
                >
                  <X size={12} strokeWidth={2.5} />
                </button>
              )}
            </div>

            {/* End / Close */}
            <button
              type="button"
              className="avatar-hangup-button flex h-14 w-14 cursor-pointer items-center justify-center rounded-full border-none bg-gradient-to-br from-[var(--accent-danger)] to-[var(--accent-danger)] shadow-[0_4px_24px_color-mix(in_srgb,_var(--accent-danger)_45%,_transparent)] transition-[filter] duration-150 hover:brightness-[1.15]"
              onClick={handleClose}
              aria-label="Kết thúc cuộc gọi"
              title="Kết thúc"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="white">
                <path d="M20.01 15.38c-1.23 0-2.42-.2-3.53-.56-.35-.12-.74-.03-1.01.24l-1.57 1.97c-2.83-1.35-5.48-3.9-6.89-6.83l1.95-1.66c.27-.28.35-.67.24-1.02-.37-1.11-.56-2.3-.56-3.53 0-.54-.45-.99-.99-.99H4.19C3.65 3 3 3.24 3 3.99 3 13.28 10.73 21 20.01 21c.71 0 .99-.63.99-1.18v-3.45c0-.54-.45-.99-.99-.99z" />
              </svg>
            </button>
          </div>

          {/* Hint text */}
          <p className="avatar-call-footer-hint">
            {status === "speaking"
              ? "Bấm mic hoặc Space để ngắt lời và hỏi câu khác"
              : "Bấm mic hoặc Space để nói, bấm lần nữa để dừng"}
          </p>
        </div>
      </div>
    </>,
    document.body,
  );
}
