/**
 * useVoiceChatWebSpeech - Web Speech STT + Azure TTS mode
 * 
 * 100% client-side, không gọi cloud API:
 * - STT: Web Speech Recognition (miễn phí, không giới hạn)
 * - Chat: Gửi text xuống BE (nhận text response)
 * - TTS: Web Speech Synthesis (miễn phí, không giới hạn)
 * 
 * Trade-offs:
 * ✅ Không lo quota/API key hết hạn
 * ✅ Không cần audio blob upload → nhanh hơn
 * ⚠️ Chất lượng giọng kém hơn Azure
 * ⚠️ STT tiếng Việt không chính xác bằng
 * ⚠️ Không streaming TTS (phải đợi full response)
 */

"use client";

import { featureLockedMessage, lockedFeatureOf } from "@/features/payment/features";
import { useState, useCallback, useRef, useEffect } from "react";
import {
  createStreamingSpeechPlayer,
  openCharacterSpeechStream,
  splitSpeechSegments,
  type StreamingSpeechPlayer,
} from "@/lib/character-speech";
import { useAuthStore } from "@/store/auth.store";
import { refreshAccessToken } from "@/configs/axios.client";
import { chatService } from "@/services/chat.service";
import { inappropriateMessageFrom } from "@/lib/utils/content-policy";
import { getWebSpeechTTS, WebSpeechTTS } from "@/lib/web-speech-tts";
import { getWebSpeechSTT, WebSpeechSTT } from "@/lib/web-speech-stt";
import { SimulatedAnalyserNode, createSimulatedAnalyser } from "@/lib/text-lipsync";
import type { AnalyserLike } from "@/components/chat/FBXCharacterViewer";

export type WebSpeechVoiceStatus =
  | "idle"
  | "listening"     // Đang nghe (STT active)
  | "processing"    // Đã có text, gửi đi xử lý
  | "thinking"      // BE Hãy đợi tôi 1 chút, tôi đang đào lại quá khứ
  | "speaking"      // Đang phát âm (TTS)
  | "error";

export type WebSpeechMessage = {
  role: "user" | "assistant";
  text: string;
  timestamp: Date;
  quotes?: string[];
};

export type UseVoiceChatWebSpeechOptions = {
  sessionId: string;
  characterId: string;
  onError?: (msg: string) => void;
  onProfileRefresh?: () => void;
  onTokenUpdate?: (remainingTokens: number, promptTokens?: number, completionTokens?: number, messageType?: "TEXT" | "VOICE") => void;
};

export function useVoiceChatWebSpeech({
  sessionId,
  characterId,
  onError,
  onProfileRefresh,
  onTokenUpdate,
}: UseVoiceChatWebSpeechOptions) {
  const [status, setStatus] = useState<WebSpeechVoiceStatus>("idle");
  const statusRef = useRef(status);
  useEffect(() => { statusRef.current = status; }, [status]);
  
  const [isListening, setIsListening] = useState(false);
  const [messages, setMessages] = useState<WebSpeechMessage[]>([]);
  const [interimText, setInterimText] = useState(""); // Text tạm thời khi đang nói

  const sttRef = useRef<WebSpeechSTT | null>(null);
  const ttsRef = useRef<WebSpeechTTS | null>(null);
  const abortRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  // true khi lượt nói hiện tại của AI bị ngắt giữa chừng (barge-in) — khác với
  // abortRef (hangup toàn bộ cuộc gọi): câu trả lời đầy đủ vẫn được giữ lại trong
  // transcript, chỉ dừng phát audio để nhường lượt cho câu hỏi mới của user.
  const bargeInRef = useRef(false);
  const isHoldingRef = useRef(false);
  const shouldSendOnStopRef = useRef(false);
  // true khi người dùng bấm nút "x" để hủy ghi âm hiện tại — không gửi API dù có transcript.
  const cancelRequestedRef = useRef(false);
  const restartListeningRef = useRef<() => void>(() => {});
  const sendTextToChatRef = useRef<(text: string) => Promise<void>>(async () => {});
  const finalTranscriptRef = useRef(""); // Lưu transcript khi stop
  const transcriptBaseRef = useRef("");
  const audioCtxRef = useRef<AudioContext | null>(null);
  const ttsAnalyserRef = useRef<AnalyserNode | null>(null);
  const activeTtsAnalyserRef = useRef<AnalyserLike | null>(null);
  const speechPlayerRef = useRef<{ characterId: string; player: StreamingSpeechPlayer } | null>(null);
  
  // Simulated analyser cho lip-sync (vì Web Speech API không cung cấp audio data)
  const simulatedAnalyserRef = useRef<SimulatedAnalyserNode | null>(null);
  
  // Khởi tạo simulated analyser
  useEffect(() => {
    if (typeof window !== 'undefined') {
      simulatedAnalyserRef.current = createSimulatedAnalyser();
      activeTtsAnalyserRef.current = simulatedAnalyserRef.current;
    }
    return () => {
      simulatedAnalyserRef.current?.stop();
      activeTtsAnalyserRef.current = null;
    };
  }, []);

  // Init Web Speech instances
  useEffect(() => {
    if (typeof window !== 'undefined') {
      sttRef.current = getWebSpeechSTT();
      ttsRef.current = getWebSpeechTTS();
    }
    
    return () => {
      // Closing the call by any way (not only "Kết thúc"): stop the reply on its way and the character's voice.
      abortRef.current = true;
      abortControllerRef.current?.abort();
      speechPlayerRef.current?.player.stop();
      sttRef.current?.abort();
      ttsRef.current?.cancel();
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const ensureAudioContext = useCallback(() => {
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      const AudioContextCtor = window.AudioContext || (window as typeof window & {
        webkitAudioContext?: typeof AudioContext;
      }).webkitAudioContext;

      if (!AudioContextCtor) {
        throw new Error("AudioContext khong kha dung");
      }

      const audioContext = new AudioContextCtor();
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyser.connect(audioContext.destination);
      audioCtxRef.current = audioContext;
      ttsAnalyserRef.current = analyser;
      activeTtsAnalyserRef.current = analyser;
    }

    return audioCtxRef.current;
  }, []);

  const getSpeechPlayer = useCallback((): StreamingSpeechPlayer => {
    if (speechPlayerRef.current?.characterId !== characterId) {
      speechPlayerRef.current?.player.stop();
      speechPlayerRef.current = {
        characterId,
        player: createStreamingSpeechPlayer({
          getContext: async () => {
            const audioContext = ensureAudioContext();
            if (audioContext.state === "suspended") {
              await audioContext.resume();
            }
            return audioContext;
          },
          // Nối qua analyser để avatar 3D nhép môi theo giọng thật
          getDestination: (audioContext) => {
            activeTtsAnalyserRef.current = ttsAnalyserRef.current;
            return ttsAnalyserRef.current ?? audioContext.destination;
          },
          open: (text, signal) => openCharacterSpeechStream(characterId, text, signal),
        }),
      };
    }
    return speechPlayerRef.current.player;
  }, [characterId, ensureAudioContext]);

  /**
   * Đọc câu trả lời bằng giọng của nhân vật do BE tạo. Âm thanh được phát ngay khi về,
   * câu sau được tải trong lúc câu trước đang phát.
   */
  const speakCharacterReply = useCallback(
    async (text: string, signal?: AbortSignal): Promise<void> => {
      if (abortRef.current || bargeInRef.current) return;
      const player = getSpeechPlayer();
      const stopOnAbort = () => player.stop();
      signal?.addEventListener("abort", stopOnAbort);
      try {
        await Promise.all(
          splitSpeechSegments(text, { earlyFirst: true }).map((segment) => player.enqueue(segment)),
        );
      } finally {
        signal?.removeEventListener("abort", stopOnAbort);
      }
    },
    [getSpeechPlayer],
  );

  /** Dừng ngay audio TTS đang phát (Azure buffer source + Web Speech synth + lip-sync giả lập). */
  const stopSpeechPlayback = useCallback(() => {
    ttsRef.current?.cancel();
    speechPlayerRef.current?.player.stop();
    simulatedAnalyserRef.current?.stop();
  }, []);

  /**
   * Bắt đầu nghe (STT)
   * Flow: Listening → [Stop] → Send to BE → Receive response → TTS
   */
  const startListening = useCallback(async () => {
    if (!sttRef.current?.isSupported()) {
      onError?.("Trình duyệt không hỗ trợ Web Speech");
      return;
    }

    if (
      isListening ||
      (statusRef.current !== "idle" && statusRef.current !== "listening" && statusRef.current !== "speaking")
    ) {
      return;
    }

    // Barge-in: user bấm mic trong lúc AI đang nói → ngắt audio ngay, câu trả lời
    // đầy đủ vẫn đã nằm trong `messages` từ trước (được thêm vào trước khi phát TTS).
    if (statusRef.current === "speaking") {
      bargeInRef.current = true;
      stopSpeechPlayback();
    }

    // Helper: Process text and send to chat
    async function processAndSend(text: string) {
      // Hiển thị user message
      setMessages((prev) => [
        ...prev,
        { role: "user", text: text, timestamp: new Date() },
      ]);
      setInterimText("");
      finalTranscriptRef.current = "";

      // Gửi xuống BE
      await sendTextToChatRef.current(text);
    }

    try {
      // Barge-in cũng tính là khởi đầu mới — không được nối vào transcript cũ
      // của phát ngôn nào đó *trước khi* AI trả lời.
      const isFreshStart = statusRef.current === "idle" || statusRef.current === "speaking";
      isHoldingRef.current = true;
      shouldSendOnStopRef.current = false;
      setIsListening(true);
      setStatus("listening");
      setInterimText("");
      if (isFreshStart) {
        finalTranscriptRef.current = "";
        transcriptBaseRef.current = "";
      } else {
        transcriptBaseRef.current = finalTranscriptRef.current.trim();
      }
      abortRef.current = false;

      // Callback cho interim results (hiển thị real-time)
      sttRef.current.onInterimResult = (text) => {
        const transcript = `${transcriptBaseRef.current} ${text}`.trim();
        setInterimText(transcript);
        finalTranscriptRef.current = transcript; // Lưu vào ref để dùng khi stop
      };

      // Bắt đầu nhận dạng. Browser có thể tự onend khi ngắt hơi, nên chỉ gửi khi user thả nút.
      const transcript = await sttRef.current.start({
        continuous: true,
        interimResults: true,
        lang: "vi-VN",
        maxDuration: 60000, // Max 60s
      });

      if (abortRef.current) {
        // Nếu bị abort nhưng có transcript trong ref → vẫn gửi
        const savedText = finalTranscriptRef.current;
        if (savedText.trim()) {
          setIsListening(false); // ← Dừng trạng thái "recording" trước khi gọi API
          await processAndSend(savedText);
        }
        return;
      }

      // Người dùng bấm nút "x" để hủy — bỏ transcript, không gửi API.
      if (cancelRequestedRef.current) {
        cancelRequestedRef.current = false;
        setIsListening(false);
        setInterimText("");
        finalTranscriptRef.current = "";
        transcriptBaseRef.current = "";
        setStatus("idle");
        return;
      }

      const finalText = transcript.trim() || finalTranscriptRef.current.trim();

      if (isHoldingRef.current && !shouldSendOnStopRef.current) {
        if (finalText) {
          finalTranscriptRef.current = finalText;
        }
        setIsListening(false);
        if (statusRef.current === "listening") {
          window.setTimeout(() => {
            if (isHoldingRef.current && statusRef.current === "listening") {
              restartListeningRef.current();
            }
          }, 120);
        }
        return;
      }

      // Có transcript từ STT → gửi xuống BE như bình thường (bấm mic để dừng = gửi).
      if (finalText) {
        setIsListening(false); // ← Dừng trạng thái "recording" trước khi gọi API
        await processAndSend(finalText);
      }
    } catch (err: unknown) {
      if (cancelRequestedRef.current) {
        cancelRequestedRef.current = false;
        setIsListening(false);
        setInterimText("");
        finalTranscriptRef.current = "";
        transcriptBaseRef.current = "";
        setStatus("idle");
        return;
      }
      if (abortRef.current) return;
      const message = err instanceof Error ? err.message : "";
      
      // Bỏ qua lỗi "no-speech" (user không nói gì)
      if (message.includes("No speech")) {
        if (isHoldingRef.current && !shouldSendOnStopRef.current) {
          setIsListening(false);
          setStatus("listening");
          window.setTimeout(() => {
            if (isHoldingRef.current && statusRef.current === "listening") {
              restartListeningRef.current();
            }
          }, 120);
          return;
        }
        setStatus("idle");
        return;
      }
      
      onError?.(message || "Lỗi nhận dạng giọng nói");
      setStatus("error");
      setTimeout(() => setStatus("idle"), 3000);
    } finally {
      if (!isHoldingRef.current) {
        setIsListening(false);
      }
    }
  }, [isListening, onError, stopSpeechPlayback]);

  useEffect(() => {
    restartListeningRef.current = () => {
      void startListening();
    };
  }, [startListening]);

  /**
   * Gửi text xuống BE, nhận response, rồi TTS
   */
  const sendTextToChat = useCallback(async (text: string) => {
    setStatus("processing");
    // Lượt mới bắt đầu — reset cờ ngắt lời của lượt trước đó.
    bargeInRef.current = false;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      // Spoken words are checked like typed ones. A blocked turn is dropped and never sent.
      const contentWarning = await chatService.checkContent(text);
      if (abortRef.current) return;
      if (contentWarning) {
        onError?.(contentWarning);
        setStatus("idle");
        return;
      }

      // BE chỉ cần sessionId và content
      const endpoint = `${process.env.NEXT_PUBLIC_API_BASE_URL ?? ""}${process.env.NEXT_PUBLIC_API_BASE_PATH ?? "/api/v1"}/chat/messages`;
      const payload = JSON.stringify({
        sessionId,
        content: text,
        messageType: "VOICE",
      });
      const doSend = (accessToken?: string) =>
        fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: payload,
          signal: controller.signal,
        });

      let res = await doSend(useAuthStore.getState().tokens?.accessToken);
      if (res.status === 401 && !abortRef.current) {
        const newAccessToken = await refreshAccessToken();
        if (abortRef.current) return;
        res = await doSend(newAccessToken);
      }

      // Cuộc gọi đã bị hủy (hangup) trong lúc chờ mạng — bỏ luôn phản hồi trễ này,
      // không hiện tin nhắn/không phát TTS cho một cuộc gọi đã đóng.
      if (abortRef.current) return;

      if (!res.ok) {
        const errorText = await res.text();
        let userFriendlyError = "Lỗi kết nối máy chủ";
        
        try {
          const errorJson = JSON.parse(errorText);
          const beMessage = errorJson.message || "";
          const locked = lockedFeatureOf({ response: { status: res.status, data: errorJson } });

          // Phân loại lỗi để hiển thị message phù hợp
          if (locked) {
            userFriendlyError = featureLockedMessage(locked);
          } else if (beMessage.includes("Connection refused") || beMessage.includes("I/O error")) {
            userFriendlyError = "Dịch vụ AI đang bảo trì. Vui lòng thử lại sau.";
          } else if (res.status === 503) {
            userFriendlyError = "Dịch vụ tạm thời không khả dụng. Vui lòng thử lại sau.";
          } else if (res.status === 429) {
            userFriendlyError = "Quá nhiều yêu cầu. Vui lòng đợi một chút.";
          } else if (res.status === 401) {
            userFriendlyError = "Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại.";
          } else if (inappropriateMessageFrom(beMessage)) {
            userFriendlyError = inappropriateMessageFrom(beMessage)!;
          } else if (beMessage) {
            userFriendlyError = beMessage;
          }
        } catch {
          // Không parse được JSON, dùng status code
          if (res.status === 500) {
            userFriendlyError = "Lỗi máy chủ nội bộ. Vui lòng thử lại sau.";
          }
        }
        
        throw new Error(userFriendlyError);
      }

      if (abortRef.current) return;

      const resData = await res.json();
      // Response: { success, data: { assistantMessage: { content } } }
      const apiData = resData.data || resData;
      const aiResponse = apiData.assistantMessage?.content || apiData.message || apiData.content || apiData.text || "";
      const quotes: string[] = apiData.assistantMessage?.quotes || [];
      const remainingTokens = apiData.remainingTokens ?? resData.remainingTokens;
      const promptTokens = apiData.promptTokens ?? resData.promptTokens;
      const completionTokens = apiData.completionTokens ?? resData.completionTokens;

      if (typeof remainingTokens === "number") {
        onTokenUpdate?.(remainingTokens, promptTokens, completionTokens, "VOICE");
      }
      onProfileRefresh?.();

      if (!aiResponse) {
        throw new Error("Không nhận được phản hồi từ AI");
      }

      if (abortRef.current) return;

      // Hiển thị AI message
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: aiResponse, timestamp: new Date(), quotes },
      ]);

      if (abortRef.current) return;

      setStatus("speaking");
      await speakCharacterReply(aiResponse, controller.signal);
      // Nếu bị ngắt lời (barge-in), startListening đã tự chuyển sang "listening" —
      // đừng ghi đè lại thành "idle".
      if (abortRef.current || bargeInRef.current) return;
      setStatus("idle");
    } catch (err: unknown) {
      // Hủy có chủ đích (hangup) — không phải lỗi thật, đừng hiện toast lỗi.
      if (abortRef.current || (err instanceof DOMException && err.name === "AbortError")) {
        return;
      }
      const errorMsg = err instanceof Error ? err.message : "Lỗi kết nối";
      onError?.(errorMsg);
      setStatus("error");
      setTimeout(() => setStatus("idle"), 3000);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [sessionId, onError, onProfileRefresh, onTokenUpdate, speakCharacterReply]);

  useEffect(() => {
    sendTextToChatRef.current = sendTextToChat;
  }, [sendTextToChat]);

  /**
   * Dừng nghe và gửi transcript đã thu được
   */
  const stopListening = useCallback(async () => {
    isHoldingRef.current = false;
    shouldSendOnStopRef.current = true;
    sttRef.current?.stop();
  }, []);

  /**
   * Người dùng hủy ghi âm chủ động (bấm nút X) -> không gửi đi
   */
  const cancelRecording = useCallback(() => {
    cancelRequestedRef.current = true;
    sttRef.current?.abort();
    setIsListening(false);
    setInterimText("");
    finalTranscriptRef.current = "";
    transcriptBaseRef.current = "";
    setStatus("idle");
  }, []);

  /**
   * Hủy toàn bộ (nghe + đang phát)
   */
  const cancel = useCallback(() => {
    abortRef.current = true;
    abortControllerRef.current?.abort();
    sttRef.current?.abort();
    stopSpeechPlayback();
    setIsListening(false);
    setInterimText("");
    setStatus("idle");
  }, [stopSpeechPlayback]);

  return {
    status,
    isListening,
    isRecording: isListening, // Alias cho compatibility
    messages,
    interimText,      // Text đang nói (real-time)
    currentSentence: interimText, // Alias cho streaming mode
    // Alias để match interface của các hook khác
    startRecording: startListening,
    stopRecording: stopListening,
    cancelRecording,
    cancel,
    ttsAnalyserRef: activeTtsAnalyserRef,
    // Check support
    isSupported: typeof window !== 'undefined' &&
      ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) &&
      'speechSynthesis' in window,
  };
}
