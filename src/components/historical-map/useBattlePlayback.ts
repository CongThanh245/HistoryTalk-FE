"use client";

// components/historical-map/useBattlePlayback.ts
// Plays a battle scene by scene. Each narration sentence is read in the character's GPU voice and the
// next one starts when that audio really ends, so captions and map phases follow the voice exactly
// instead of an estimated duration. Without a voice (muted, unsupported, TTS down) sentences advance on a timer.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SymbolView } from "./BattleMapCanvas";
import type { BattleMap, BattleSymbol } from "./battle-map.types";
import { useCharacterVoice } from "@/lib/use-character-voice";

export interface PlaybackScene { id: string; text: string }

/** Sentences are the unit of speech, caption highlight and progress. */
export function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?…;])\s+|\n+/).map(s => s.trim()).filter(Boolean);
}

/** Reading time for the silent mode and the progress estimate (~70 ms per character in Vietnamese). */
export const estimateMs = (sentence: string) => Math.max(1800, sentence.length * 70);
/** A scene without narration still holds long enough for its symbols to appear. */
const SILENT_SCENE_MS = 3500;

export const sceneDurationMs = (text: string) => {
  const sentences = splitSentences(text);
  return sentences.length ? sentences.reduce((sum, s) => sum + estimateMs(s), 0) : SILENT_SCENE_MS;
};

interface PlaybackState { scene: number; sentence: number; playing: boolean; started: boolean; finished: boolean }
const INITIAL: PlaybackState = { scene: 0, sentence: 0, playing: false, started: false, finished: false };

/**
 * `characterId` picks whose voice reads the narration; null uses the default narrator voice.
 */
export function useBattlePlayback(scenes: PlaybackScene[], { voice, characterId = null }: { voice: boolean; characterId?: string | null }) {
  const { speak, stop, timeline } = useCharacterVoice();
  const [state, setState] = useState(INITIAL);
  /** Progress through the current sentence (0–1), for the progress bar only: the voice's own when it speaks. */
  // Tied to the sentence it was measured on: right after a sentence ends, the next one starts at 0 instead of carrying
  // the old sentence's ~100% for a frame (which made the bar jump ahead, then back).
  const [progress, setProgress] = useState({ at: "", value: 0 });
  const scenesRef = useRef(scenes);
  useEffect(() => { scenesRef.current = scenes; });
  const textsKey = scenes.map(s => s.text).join("\u0000");
  // Edits that remove scenes must not leave the cursor past the end.
  const scene = Math.min(state.scene, Math.max(0, scenes.length - 1));
  const at = `${scene}:${state.sentence}`;
  const fraction = progress.at === at ? progress.value : 0;

  const advance = useCallback(() => setState(s => {
    const count = splitSentences(scenesRef.current[s.scene]?.text ?? "").length;
    if (s.sentence + 1 < count) return { ...s, sentence: s.sentence + 1 };
    if (s.scene + 1 < scenesRef.current.length) return { ...s, scene: s.scene + 1, sentence: 0 };
    return { ...s, playing: false, finished: true };
  }), []);

  // Speaks (or times) the current sentence while playing; any change of position cancels it.
  useEffect(() => {
    if (!state.playing) return;
    const sentence = splitSentences(scenesRef.current[scene]?.text ?? "")[state.sentence];
    const duration = sentence ? estimateMs(sentence) : SILENT_SCENE_MS;
    const start = performance.now();
    let done = false;
    let timer: number | undefined;
    const finish = () => { if (!done) { done = true; setProgress({ at, value: 1 }); advance(); } };
    const speaking = voice && !!sentence;
    /** Set when the voice failed and the sentence is timed instead. */
    let timedFrom: number | null = speaking ? null : start;

    // The bar follows the voice, not a guess: it waits while the audio loads, moves with what has been played and
    // reaches the end of the sentence when the voice does. Before all the audio has arrived its length is not known,
    // so the estimate stands in for it (never moving backwards). Silent mode runs on the timer.
    let raf = 0;
    let last = 0;
    const tick = () => {
      let next: number;
      if (timedFrom !== null) next = Math.min(.99, (performance.now() - timedFrom) / duration);
      else {
        const t = timeline();
        const total = t.downloading ? Math.max(duration / 1000, t.scheduled) : t.scheduled;
        next = t.started && total > 0 ? Math.min(.99, t.played / total) : 0;
      }
      last = Math.max(last, next);
      setProgress({ at, value: last });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    if (speaking) {
      void speak(sentence, characterId).then(spoken => {
        if (done) return;
        if (spoken) finish();
        // A voice that fails falls back to the timer instead of stalling the battle.
        else {
          timedFrom = performance.now() - last * duration;
          timer = window.setTimeout(finish, Math.max(0, (1 - last) * duration));
        }
      });
      // Never wait much longer than the sentence could take, even if the TTS server hangs.
      timer = window.setTimeout(finish, duration * 3 + 15000);
    } else {
      timer = window.setTimeout(finish, duration);
    }

    return () => {
      done = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      stop();
    };
  }, [state.playing, scene, state.sentence, at, voice, characterId, textsKey, advance, speak, stop, timeline]);

  const play = useCallback(() => {
    setProgress({ at: "", value: 0 });
    setState(s => s.finished ? { ...INITIAL, playing: true, started: true } : { ...s, playing: true, started: true });
  }, []);
  const pause = useCallback(() => setState(s => ({ ...s, playing: false })), []);
  const toggle = useCallback(() => (state.playing ? pause() : play()), [state.playing, pause, play]);
  const restart = useCallback(() => { setProgress({ at: "", value: 0 }); setState({ ...INITIAL, playing: true, started: true }); }, []);
  /** Jumps to the start of a scene, keeping the play/pause state. */
  const seek = useCallback((scene: number) => {
    setProgress({ at: "", value: 0 });
    setState(s => ({ ...s, scene, sentence: 0, started: true, finished: false }));
  }, []);

  return { ...state, scene, fraction, play, pause, toggle, restart, seek };
}

/**
 * Everything a playback screen needs for one battle map: scenes, the playback cursor and how the
 * map should look right now (symbol states, camera). Shared by the battle page and the editor preview.
 */
export function useBattleStory(
  battleMap: BattleMap,
  legacyNarration: string,
  { voice, characterId = null }: { voice: boolean; characterId?: string | null },
) {
  const phases = useMemo(() => battleMap.phases ?? [], [battleMap.phases]);
  const legacy = legacyNarration.trim();
  // One scene per phase, or the whole map with the old narration for maps without phases.
  const scenes = useMemo(() => phases.length
    ? phases.map(p => ({ id: p.id, title: p.title, text: p.narration }))
    : [{ id: "all", title: "Diễn biến trận đánh", text: legacy }], [phases, legacy]);
  const narration = useBattlePlayback(scenes, { voice, characterId });
  const scene = scenes[narration.scene];
  const sentences = splitSentences(scene?.text ?? "");
  const phaseOf = (symbol: BattleSymbol) => symbol.phaseId ? phases.findIndex(p => p.id === symbol.phaseId) : -1;
  const sceneSymbols = phases.length ? battleMap.symbols.filter(s => phaseOf(s) === narration.scene) : [];
  // Before the first play, and again once the battle has played to the end, the whole map shows at full
  // strength, so the page is complete at rest.
  const inScene = narration.started && !narration.finished;
  const symbolView = phases.length && inScene ? (s: BattleSymbol): SymbolView => {
    const i = phaseOf(s);
    if (i === -1) return {};
    if (i < narration.scene) return { dim: true };
    if (i > narration.scene) return { hidden: true };
    return { enter: { delay: 500 + sceneSymbols.indexOf(s) * 450, key: String(narration.scene) } };
  } : undefined;
  const currentPhase = inScene ? phases[narration.scene] : undefined;
  // The camera always follows the current phase's symbols (per-phase camera settings were dropped from the editor).
  const spotlight = null;
  const focus = !phases.length ? undefined : currentPhase ? sceneSymbols : null;
  const sceneWeights = scenes.map(sc => sceneDurationMs(sc.text));
  // Within a scene each sentence takes its share of the bar by length (as the scene widths do), so the bar keeps one
  // pace instead of rushing through short sentences and crawling through long ones.
  const sentenceMs = sentences.map(estimateMs);
  const sceneMs = sentenceMs.reduce((sum, ms) => sum + ms, 0);
  const doneMs = sentenceMs.slice(0, narration.sentence).reduce((sum, ms) => sum + ms, 0);
  const sceneProgress = (i: number) => i < narration.scene || narration.finished ? 1 : i > narration.scene ? 0
    : !sceneMs ? narration.fraction : Math.min(1, (doneMs + narration.fraction * (sentenceMs[narration.sentence] ?? 0)) / sceneMs);
  return {
    phases, scenes, narration, scene, sentences, symbolView, focus, spotlight, sceneWeights, sceneProgress,
    hasStory: phases.length > 0 || !!legacy,
  };
}
