"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createStreamingSpeechPlayer,
  openCharacterSpeechStream,
  splitSpeechSegments,
} from "@/lib/character-speech";

export const characterVoiceSupported = () =>
  typeof window !== "undefined" &&
  !!(window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);

/**
 * Đọc lời bằng giọng GPU của nhân vật (POST /chat/tts/stream), dùng cho kể chuyện và bản đồ trận đánh.
 * characterId null là lời người dẫn, BE đọc bằng giọng mặc định.
 */
export function useCharacterVoice() {
  // Created once per component; plain closure state instead of refs, nothing here is read during render.
  const [voice] = useState(() => {
    let context: AudioContext | null = null;
    let characterId: string | null = null;
    const player = createStreamingSpeechPlayer({
      getContext: async () => {
        if (!context || context.state === "closed") {
          const AudioContextCtor = window.AudioContext || (window as typeof window & {
            webkitAudioContext?: typeof AudioContext;
          }).webkitAudioContext;
          if (!AudioContextCtor) throw new Error("AudioContext không khả dụng");
          context = new AudioContextCtor();
        }
        if (context.state === "suspended") await context.resume();
        return context;
      },
      getDestination: (ctx) => ctx.destination,
      open: (text, signal) => openCharacterSpeechStream(characterId, text, signal),
    });
    return {
      player,
      setCharacter: (id: string | null) => {
        characterId = id;
      },
      close: () => {
        player.stop();
        context?.close().catch(() => {});
      },
    };
  });

  const stop = useCallback(() => voice.player.stop(), [voice]);

  /** Dừng lời đang đọc rồi đọc đoạn mới. Resolve true khi đọc hết, false khi lỗi hoặc bị dừng giữa chừng. */
  const speak = useCallback(
    async (text: string, characterId: string | null): Promise<boolean> => {
      voice.player.stop();
      voice.setCharacter(characterId);
      const segments = splitSpeechSegments(text, { earlyFirst: true });
      if (!segments.length) return false;
      const results = await Promise.all(segments.map((segment) => voice.player.enqueue(segment)));
      return results.every(Boolean);
    },
    [voice],
  );

  /** Where the voice is in what speak() was given (see StreamingSpeechPlayer.timeline). */
  const timeline = useCallback(() => voice.player.timeline(), [voice]);

  useEffect(() => voice.close, [voice]);

  return { speak, stop, timeline };
}
