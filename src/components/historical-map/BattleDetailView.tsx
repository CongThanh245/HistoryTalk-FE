"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpRight,
  Brain,
  Clock,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  RotateCcw,
  Send,
  SquarePen,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import styles from "./battle-experience.module.css";
import { useChatMessages, useChatSessions, useCreateSession, useSendMessage } from "@/features/chat/hooks";
import { MarkdownMessage } from "@/components/chat/MarkdownMessage";
import { splitAssistantContent } from "@/lib/utils/helpers";
import { isTokenExhaustionError, schoolErrorCode } from "@/lib/utils/api-error";
import { cn } from "@/lib/utils/cn";
import { queryKeys } from "@/shared/query-key";
import { useDeleteEventBattleMap, useUpdateEvent } from "@/features/events/hooks";
import type { GetMessagesResponse } from "@/services/chat.service";
import type { Character } from "@/services/character.service";
import type { HistoricalEvent } from "@/services/event.service";
import type { MapPin } from "@/services/map-pin.service";
import { useAuthStore } from "@/store/auth.store";
import { BattleMapCanvas } from "./BattleMapCanvas";
import { BattleMapEditor, battleMapDraftKey } from "./BattleMapEditor";
import { BattleMapCompareView } from "./BattleMapCompareView";
import { BattleMapLevelPicker, type PracticeLevel } from "./BattleMapLevelPicker";
import { BattleMapPracticeIntro } from "./BattleMapPracticeIntro";
import { practicePieces, practiceStepTargets, scorePlacement, toPracticeMap } from "./battle-map-practice";
import { readPracticeRecord, savePracticeScore, type PracticeRecord } from "./battle-map-practice-progress";
import { isGradableMap, isScoredSymbol, scoreBattleMap, type BattleMapScore } from "./battle-map-scoring";
import { emptyBattleMap, isBattleMap, type BattleMap } from "./battle-map.types";
import { useBattleStory } from "./useBattlePlayback";
import { characterVoiceSupported } from "@/lib/use-character-voice";
import { toast } from "sonner";
import { initialsOf } from "@/lib/utils/initials";

/** Set once the learner has started the easy level of "Thử thách trí nhớ": from then on it skips the explanation. */
const PRACTICE_INTRO_KEY = "ht.battlePractice.intro";

// ── Main component ────────────────────────────────────────────
export function BattleDetailView({
  event,
  pin,
  characters,
  onBack,
  onClose,
  initialCharacterId,
  editing = false,
  onOpenEditor,
  onCloseEditor,
  practicing = false,
  onOpenPractice,
  onClosePractice,
  previewAsLearner = false,
  canEdit,
  onSaveBattleMap,
  onDeleteBattleMap,
}: {
  event: HistoricalEvent;
  pin: MapPin | null;
  characters: Character[];
  onBack: () => void;
  onClose: () => void;
  initialCharacterId?: string;
  /** Show the lược đồ editor (admins only) instead of the battle page. */
  editing?: boolean;
  onOpenEditor: () => void;
  onCloseEditor: () => void;
  /**
   * Show a learner's sheet (any role) instead of the battle page, both compared with the original map:
   * "challenge" is the easy level (put the given symbols in place), "sketch" the hard one (draw it all from scratch).
   */
  practicing?: "challenge" | "sketch" | false;
  onOpenPractice?: (kind: "challenge" | "sketch") => void;
  onClosePractice?: () => void;
  /** Content Admin previews the page as a learner: no editor entry point. */
  previewAsLearner?: boolean;
  /** Who may edit the battle map (defaults to Content / System Admins). */
  canEdit?: boolean;
  /** Saves the battle map elsewhere (e.g. a school's local context) instead of the event API. */
  onSaveBattleMap?: (map: BattleMap) => Promise<BattleMap | null | undefined>;
  /** With `onSaveBattleMap`: removes the battle map there. Omitted = it cannot be removed. */
  onDeleteBattleMap?: () => Promise<void>;
}) {
  const [chatOpen, setChatOpen] = useState(!!initialCharacterId);
  const [chatMounted, setChatMounted] = useState(!!initialCharacterId);
  const [characterId, setCharacterId] = useState(initialCharacterId ?? characters[0]?.id ?? "");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  const [muted, setMuted] = useState(false);
  const user = useAuthStore(state => state.user);
  // Sprint 9: only Content Admins edit official battles; System Admins are read-only.
  const isAdmin = (canEdit ?? user?.role === "CONTENT_ADMIN") && !previewAsLearner;
  const editingMap = editing && isAdmin;
  const updateEvent = useUpdateEvent();
  const deleteEventMap = useDeleteEventBattleMap();
  const deleteMap = onSaveBattleMap ? onDeleteBattleMap : async () => { await deleteEventMap.mutateAsync(event.id); };
  // Before the server stored lược đồ, the editor kept drafts in localStorage; offer one only while the server has none.
  const legacyDraftKey = `historytalk:battle-map:v1:${user?.uid ?? "anonymous"}:${event.id}`;
  const [legacyDraft] = useState<BattleMap | null>(() => {
    if (!isAdmin || event.battleMap || typeof window === "undefined") return null;
    try {
      const value: unknown = JSON.parse(localStorage.getItem(legacyDraftKey) ?? "null");
      return isBattleMap(value) ? value : null;
    } catch { return null; }
  });
  /** Last map saved in this view, shown until the refetched event list catches up. */
  const [savedMap, setSavedMap] = useState<BattleMap | null>(null);
  const battleMap = savedMap ?? event.battleMap ?? emptyBattleMap();
  // Learners redraw the map and compare it with this one; graded in the browser, nothing is stored on the server.
  // Not for Content Admins (they author the map); "Xem như người học" brings it back for checking.
  const canPractice = isGradableMap(battleMap) && !!onOpenPractice && !isAdmin;
  const practiceMap = practicing === "challenge" && canPractice && !editingMap;
  const sketchMap = practicing === "sketch" && canPractice && !editingMap;
  const practiceDraftId = `practice-pieces:${event.id}`;
  const hardDraftId = `sketch:${event.id}`;
  const hardRecordId = `${event.id}:hard`;
  const [pickingLevel, setPickingLevel] = useState(false);
  const practiceTarget = battleMap.symbols.filter(isScoredSymbol).length;
  /** The explanation shown before drawing; `hasDraft` is read when it opens. */
  const [practiceIntro, setPracticeIntro] = useState<{ hasDraft: boolean } | null>(null);
  /** The invitation after the story: closed with "Để sau" or once the learner has taken it up. */
  const [inviteDismissed, setInviteDismissed] = useState(false);
  const [practiceRun, setPracticeRun] = useState(0);
  const [practiceResult, setPracticeResult] = useState<{
    attempt: BattleMap;
    score: BattleMapScore;
    progress: { previous: PracticeRecord | null; record: PracticeRecord };
  } | null>(null);
  /** Best score of each level in this browser. */
  // The page renders nothing on the server (see below), so reading the browser here is safe.
  const [practiceRecord, setPracticeRecord] = useState<PracticeRecord | null>(() =>
    typeof window === "undefined" ? null : readPracticeRecord(user?.uid, event.id));
  const [hardRecord, setHardRecord] = useState<PracticeRecord | null>(() =>
    typeof window === "undefined" ? null : readPracticeRecord(user?.uid, hardRecordId));
  /** On the button: the easy level's best, or the hard one's when only that was tried. */
  const shownRecord = practiceRecord ?? hardRecord;
  /** Width / height of the background, so vertical distances count like horizontal ones. */
  const imageAspect = useRef<{ url: string; value: number } | null>(null);
  const loadAspect = (url: string) => new Promise<number>(resolve => {
    if (imageAspect.current?.url === url) { resolve(imageAspect.current.value); return; }
    const image = new window.Image();
    const done = (value: number) => { imageAspect.current = { url, value }; resolve(value); };
    image.onload = () => done(image.naturalWidth > 0 && image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 1);
    image.onerror = () => done(1);
    image.src = url;
  });
  const comparePractice = async (attempt: BattleMap) => {
    const aspect = await loadAspect(battleMap.imageUrl);
    const score = scorePlacement(scoreBattleMap(battleMap, attempt, aspect));
    const progress = savePracticeScore(user?.uid, event.id, score.percent);
    setPracticeRecord(progress.record);
    setPracticeResult({ attempt, score, progress });
  };
  const compareHard = async (attempt: BattleMap) => {
    const aspect = await loadAspect(battleMap.imageUrl);
    const score = scorePlacement(scoreBattleMap(battleMap, attempt, aspect), { steps: true });
    const progress = savePracticeScore(user?.uid, hardRecordId, score.percent);
    setHardRecord(progress.record);
    setPracticeResult({ attempt, score, progress });
  };
  const restartPractice = () => {
    try { localStorage.removeItem(battleMapDraftKey(user?.uid, sketchMap ? hardDraftId : practiceDraftId)); } catch { /* storage unavailable */ }
    setPracticeResult(null);
    setPracticeRun(n => n + 1);
  };
  const closePractice = () => {
    setPracticeResult(null);
    onClosePractice?.();
  };
  const startPractice = () => {
    setPracticeIntro(null);
    setInviteDismissed(true);
    try { localStorage.setItem(PRACTICE_INTRO_KEY, "seen"); } catch { /* storage unavailable */ }
    onOpenPractice?.("challenge");
  };
  const openLevels = () => {
    narration.pause();
    setPickingLevel(true);
  };
  const pickLevel = (level: PracticeLevel) => {
    setPickingLevel(false);
    if (level === "easy") { openEasy(); return; }
    setInviteDismissed(true);
    onOpenPractice?.("sketch");
  };
  /** The explanation is shown until the learner has started the easy level once; after that it goes straight in. */
  const openEasy = () => {
    let seen = false, hasDraft = false;
    try {
      seen = localStorage.getItem(PRACTICE_INTRO_KEY) !== null;
      hasDraft = localStorage.getItem(battleMapDraftKey(user?.uid, practiceDraftId)) !== null;
    } catch { /* storage unavailable */ }
    if (seen || practiceRecord) startPractice();
    else setPracticeIntro({ hasDraft });
  };
  const speechSupported = characterVoiceSupported();

  const character = characters.find((item) => item.id === characterId) ?? characters[0];
  const year = event.year < 0 ? `${Math.abs(event.year)} TCN` : String(event.year);

  // Maps without phases still read the old pin narration (read-only) until they are split.
  // The narration is read in the voice of the character shown beside the map.
  const story = useBattleStory(battleMap, pin?.description ?? "", { voice: !muted && speechSupported, characterId: character?.id ?? null });
  const { narration, phases, scenes, scene, sentences, hasStory, sceneWeights, sceneProgress } = story;

  const openChat = (question?: string) => {
    if (!character) return;
    if (question && chatBusy) return;
    if (question) setChatDraft(question);
    setChatMounted(true);
    setChatOpen(true);
  };

  const closeChat = () => {
    setChatOpen(false);
  };

  // The current sentence restarts with or without the voice; captions keep running when muted.
  const handleMuteToggle = () => setMuted((m) => !m);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      // The editors handle Esc themselves.
      if (e.key === "Escape" && !editingMap && !practiceMap && !sketchMap) {
        e.stopImmediatePropagation();
        if (pickingLevel) setPickingLevel(false);
        else if (practiceIntro) setPracticeIntro(null);
        else if (chatOpen) setChatOpen(false);
        else onBack();
      }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [chatOpen, editingMap, practiceMap, sketchMap, pickingLevel, practiceIntro, onBack]);

  // Portalled to <body>: inside the app shell the full-screen views sat under the sidebar and header (their stacking
  // context), so the map edges, zoom bar and narration card were cut off.
  if (typeof document === "undefined") return null;

  if (practiceMap) return createPortal(<>
    <BattleMapEditor
      key={practiceRun}
      mode="practice"
      initialValue={toPracticeMap(battleMap, { story: true })}
      title={event.title} year={event.year}
      draftId={practiceDraftId}
      onClose={closePractice}
      onSave={comparePractice}
      practiceTarget={practiceTarget}
      practiceSteps={practiceStepTargets(battleMap)}
      practicePieces={practicePieces(battleMap)}
    />
    {practiceResult && <BattleMapCompareView
      title={event.title}
      answer={battleMap}
      attempt={practiceResult.attempt}
      score={practiceResult.score}
      progress={practiceResult.progress}
      onContinue={() => setPracticeResult(null)}
      onRestart={restartPractice}
      onClose={closePractice}
    />}
  </>, document.body);

  // Hard level: a blank copy of the background, sides and steps of the battle; every symbol is drawn by the learner.
  if (sketchMap) return createPortal(<>
    <BattleMapEditor
      key={practiceRun}
      mode="sketch"
      initialValue={toPracticeMap(battleMap, { story: true })}
      title={event.title} year={event.year}
      draftId={hardDraftId}
      onClose={closePractice}
      onSave={compareHard}
      practiceTarget={practiceTarget}
      practiceSteps={practiceStepTargets(battleMap)}
    />
    {practiceResult && <BattleMapCompareView
      drawn
      title={event.title}
      answer={battleMap}
      attempt={practiceResult.attempt}
      score={practiceResult.score}
      progress={practiceResult.progress}
      onContinue={() => setPracticeResult(null)}
      onRestart={restartPractice}
      onClose={closePractice}
    />}
  </>, document.body);

  if (editingMap) return createPortal(<BattleMapEditor
    key={pin?.pinId ?? "no-pin"}
    initialValue={savedMap ?? event.battleMap ?? legacyDraft ?? emptyBattleMap()}
    title={event.title} year={event.year}
    draftId={`event:${event.id}`}
    aiContextId={event.id}
    onClose={onCloseEditor}
    legacyNarration={pin?.description ?? ""}
    onSave={async value => {
      const saved = onSaveBattleMap
        ? await onSaveBattleMap(value)
        : (await updateEvent.mutateAsync({ id: event.id, data: { battleMap: value } })).battleMap;
      setSavedMap(saved ?? value);
      try { localStorage.removeItem(legacyDraftKey); } catch { /* storage unavailable */ }
      toast.success("Đã lưu lược đồ trận đánh");
    }}
    onDelete={deleteMap && (async () => {
      await deleteMap();
      // Shown until the refetched event list catches up, instead of the map just removed.
      setSavedMap(emptyBattleMap());
      try { localStorage.removeItem(legacyDraftKey); } catch { /* storage unavailable */ }
      toast.success("Đã xóa lược đồ trận đánh");
    })}
  />, document.body);

  return createPortal(
    <div className={cn(styles.immersive, chatOpen && styles.immersiveChatShown)}>
      {/* ── Top navigation bar ── */}
      <header className={styles.immersiveBar}>
        <button
          type="button"
          onClick={onBack}
          className={styles.immersiveNavBtn}
          aria-label="Quay lại bản đồ"
        >
          <ArrowLeft size={18} />
        </button>

        <div className={styles.immersiveMeta}>
          <h1>{event.title}</h1>
          <p>
            <span className={styles.immersiveYearBadge}>{year}</span>
            {event.location && <span className={styles.immersivePlace} title={event.location}>{event.location}</span>}
          </p>
        </div>

        {canPractice && <button type="button" className={cn(styles.mapEditButton, styles.challengeButton)} data-fresh={!shownRecord || undefined}
          title="Dựng lại lược đồ theo trí nhớ, mức dễ hoặc khó, rồi xem bạn nhớ đúng bao nhiêu"
          onClick={openLevels}>
          <Brain size={16} aria-hidden="true" />
          <span>Thử thách<span className={styles.challengeMore}> trí nhớ</span></span>
          {shownRecord && <span className={styles.practiceBest} title={`Đã thử ${shownRecord.attempts} lần`}>
            <Trophy size={12} aria-hidden="true" />{shownRecord.best.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%
          </span>}
        </button>}
        {isAdmin && <button type="button" className={styles.mapEditButton} onClick={() => { narration.pause(); onOpenEditor(); }}>
          <SquarePen size={16} /> Chỉnh sửa lược đồ
        </button>}
        <button
          type="button"
          onClick={onClose}
          className={styles.immersiveNavBtn}
          aria-label="Đóng"
        >
          <X size={18} />
        </button>
      </header>

      {/* ── Full-screen battle image ── */}
      <div className={styles.immersiveScene}>
        <BattleMapCanvas value={battleMap} title={`Lược đồ ${event.title}`} legendTitle={`${event.title} – ${year}`}
          symbolView={story.symbolView} focus={story.focus} spotlight={story.spotlight} />

        {/* Scene caption: the sentence being read is highlighted */}
        {narration.started && phases.length > 0 && scene && <section className={styles.sceneCaption} aria-live="polite">
          <span className={styles.sceneEyebrow}>Giai đoạn {narration.scene + 1} / {phases.length}</span>
          <h2>{scene.title}</h2>
          {sentences.length > 0 && <p>{sentences.map((text, i) => <span key={i} data-state={i < narration.sentence || narration.finished ? "done" : i === narration.sentence ? "now" : undefined}>{text} </span>)}</p>}
        </section>}

        {/* The story just ended: the moment to find out how much of it stuck. */}
        {canPractice && narration.finished && !inviteDismissed && !practiceIntro && !pickingLevel && <aside className={styles.challengeInvite} aria-label="Thử thách trí nhớ">
          <span className={styles.challengeInviteIcon} aria-hidden="true"><Brain size={26} /></span>
          <p className={styles.sceneEyebrow}>Bạn vừa xem xong trận đánh</p>
          <h2>{shownRecord
            ? `Kỷ lục của bạn là ${shownRecord.best.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%. Phá được không?`
            : "Bạn có tự tin vào trí nhớ của mình?"}</h2>
          <p>Lược đồ sẽ tạm ẩn đi. Thử dựng lại {practiceTarget} ký hiệu theo trí nhớ và xem bạn đúng bao nhiêu phần trăm.</p>
          <div className={styles.challengeInviteActions}>
            <button type="button" className={styles.challengeInvitePrimary} onClick={openLevels}>Thử ngay</button>
            <button type="button" onClick={() => setInviteDismissed(true)}>Để sau</button>
          </div>
        </aside>}

        {/* Character avatar — bottom right corner */}
        {character && (
          <div className={styles.immersiveCharWrap}>
            <button
              type="button"
              onClick={() => (chatOpen ? closeChat() : openChat())}
              aria-label={`Trò chuyện với ${character.name}`}
              aria-expanded={chatOpen}
              aria-controls="battle-chat"
              className={styles.immersiveCharBtn}
            >
              <span className={styles.immersiveCharAvatar}>
                {character.avatarUrl ? (
                  <Image
                    src={character.avatarUrl}
                    alt=""
                    fill
                    sizes="88px"
                    className="object-cover"
                  />
                ) : (
                  <span className={styles.immersiveCharInitial}>
                    {initialsOf(character.name)}
                  </span>
                )}
                {/* Live pulse indicator */}
                <span className={styles.immersiveCharPulse} aria-hidden="true" />
                {/* Chat icon badge */}
                <span className={styles.immersiveCharBadge} aria-hidden="true">
                  <MessageCircle size={13} />
                </span>
              </span>
            </button>
            <p className={styles.immersiveCharName}>{character.name}</p>
            <p className={styles.immersiveCharAction}>
              Trò chuyện <ArrowUpRight size={10} />
            </p>
          </div>
        )}
      </div>

      {/* ── Audio player bar ── */}
      <div className={styles.immersiveAudio}>
        {/* Controls */}
        <div className={styles.audioControls}>
          <button
            type="button"
            onClick={narration.restart}
            className={styles.audioIconBtn}
            title="Nghe lại từ đầu"
            aria-label="Nghe lại từ đầu"
          >
            <RotateCcw size={14} />
          </button>
          <button
            type="button"
            onClick={narration.toggle}
            disabled={!hasStory}
            className={styles.audioPlayBtn}
            aria-label={narration.playing ? "Dừng" : "Phát"}
          >
            {narration.playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
          </button>
          <button
            type="button"
            onClick={handleMuteToggle}
            className={styles.audioIconBtn}
            title={muted ? "Bật âm thanh" : "Tắt âm thanh"}
            aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
        </div>

        {/* Content */}
        <div className={styles.audioContent}>
          <div className={styles.audioHeader}>
            <span className={styles.audioTitle}>Diễn biến trận đánh</span>
            {narration.playing && (
              <span className={styles.audioLive} aria-live="polite">
                <span className={styles.audioLiveDot} />
                Đang phát
              </span>
            )}
            {!narration.playing && !narration.started && (
              <span className={styles.audioHint}>{!hasStory ? "Trận đánh này chưa có thuyết minh" : !speechSupported ? "Trình duyệt không đọc được thành tiếng, phụ đề sẽ tự chạy" : phases.length ? "Bấm phát để xem diễn biến từng giai đoạn" : "Bấm phát để nghe thuyết minh"}</span>
            )}
            {muted && (
              <span className={styles.audioHint}>Đã tắt tiếng · phụ đề vẫn chạy</span>
            )}
          </div>

          {/* Progress: one segment per phase, sized by its reading time; click to jump */}
          <div className={styles.audioSegments}>
            {scenes.map((sc, i) => <button key={sc.id} type="button" className={styles.audioSegment} style={{ flexGrow: sceneWeights[i] }}
              aria-current={narration.started && i === narration.scene ? "step" : undefined}
              aria-label={scenes.length > 1 ? `Giai đoạn ${i + 1}: ${sc.title}` : "Từ đầu"} title={sc.title}
              disabled={!hasStory} onClick={() => narration.seek(i)}>
              <span className={styles.audioTrack}><span className={styles.audioFill} style={{ width: `${sceneProgress(i) * 100}%` }} /></span>
              {scenes.length > 1 && <small>{sc.title}</small>}
            </button>)}
          </div>

          {/* Live caption (maps without phases; with phases the caption sits on the map) */}
          {narration.started && phases.length === 0 && sentences[narration.sentence] && (
            <p className={styles.audioCaption} aria-live="polite">{sentences[narration.sentence]}</p>
          )}
        </div>

        {/* Animated waveform */}
        <div className={styles.audioWave} aria-hidden="true">
          {Array.from({ length: 28 }, (_, i) => (
            <span
              key={i}
              className={cn(styles.audioBar, narration.playing && styles.audioBarActive)}
              style={{
                animationDelay: `${(i * 43) % 500}ms`,
                height: `${10 + ((i * 17 + 5) % 22)}px`,
              }}
            />
          ))}
        </div>
      </div>

      {/* ── Chat drawer ── */}
      {chatMounted && character && (
        <aside
          id="battle-chat"
          aria-label="Trò chuyện với nhân vật"
          className={cn(styles.chatDrawer, !chatOpen && styles.chatHidden)}
        >
          <BattleChat
            key={`${event.id}:${character.id}`}
            character={character}
            characters={characters}
            contextId={event.id}
            onSelectCharacter={(id) => {
              setCharacterId(id);
              setChatDraft("");
            }}
            onClose={closeChat}
            open={chatOpen}
            draft={chatDraft}
            onDraftChange={setChatDraft}
            onBusyChange={setChatBusy}
          />
        </aside>
      )}

      {pickingLevel && <BattleMapLevelPicker title={event.title} records={{ easy: practiceRecord, hard: hardRecord }}
        onPick={pickLevel} onClose={() => setPickingLevel(false)} />}

      {practiceIntro && <BattleMapPracticeIntro
        title={event.title}
        map={battleMap}
        symbolCount={practiceTarget}
        record={practiceRecord}
        hasDraft={practiceIntro.hasDraft}
        canReplay={hasStory}
        onStart={startPractice}
        onReplay={() => { setPracticeIntro(null); setInviteDismissed(false); narration.restart(); }}
        onClose={() => setPracticeIntro(null)}
      />}
    </div>,
    document.body,
  );
}

// ── Character avatar helper ───────────────────────────────────
function CharacterAvatar({ character, large = false }: { character?: Character; large?: boolean }) {
  return (
    <span className={cn(styles.avatar, large && styles.avatarLarge)}>
      {character?.avatarUrl ? (
        <Image src={character.avatarUrl} alt="" fill sizes={large ? "112px" : "56px"} className="object-cover" />
      ) : character ? initialsOf(character.name) : (
        <MessageCircle size={22} />
      )}
    </span>
  );
}

// ── Chat component ────────────────────────────────────────────
function BattleChat({
  character,
  characters,
  contextId,
  onSelectCharacter,
  onClose,
  open,
  draft,
  onDraftChange: setDraft,
  onBusyChange,
}: {
  character: Character;
  characters: Character[];
  contextId: string;
  onSelectCharacter: (id: string) => void;
  onClose: () => void;
  open: boolean;
  draft: string;
  onDraftChange: (draft: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const qc = useQueryClient();
  const sessions = useChatSessions(character.id, contextId);
  // null = dùng session mới nhất, string = session cụ thể đã chọn
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const sessionId = activeSessionId ?? sessions.data?.[0]?.id ?? null;
  const history = useChatMessages(sessionId);
  const createSession = useCreateSession();
  const sendMessage = useSendMessage();
  const [pendingText, setPendingText] = useState("");
  const [error, setError] = useState("");
  const sendingRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busy = createSession.isPending || sendMessage.isPending;
  const loading = sessions.isPending || (!!sessionId && history.isPending);
  const loadError = sessions.isError || history.isError;
  const sessionList = sessions.data ?? [];
  const [historyOpen, setHistoryOpen] = useState(false);
  const suggestedQuestions = history.data?.suggestedQuestions ?? [];
  const lastMessage = history.data?.messages.at(-1);
  const showSuggestions = suggestedQuestions.length > 0 && lastMessage?.role === "ASSISTANT" && !pendingText && !busy;

  useEffect(() => {
    onBusyChange(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ block: "end" });
  }, [history.data, pendingText, open]);

  const send = (e: FormEvent) => {
    e.preventDefault();
    void sendText(draft);
  };

  const sendText = async (text: string) => {
    const content = text.trim();
    if (!content || sendingRef.current || loading || loadError) return;
    sendingRef.current = true;
    setError("");
    setPendingText(content);
    setDraft("");
    try {
      const id =
        sessionId ??
        (await createSession.mutateAsync({ characterId: character.id, contextId })).id;
      setActiveSessionId(id);
      const result = await sendMessage.mutateAsync({ sessionId: id, content });
      await qc.cancelQueries({ queryKey: queryKeys.chat.messages(id) });
      qc.setQueryData<GetMessagesResponse>(queryKeys.chat.messages(id), (previous) => ({
        messages: [
          ...(previous?.messages ?? []).filter(
            (message) =>
              message.id !== result.userMessage.id &&
              message.id !== result.assistantMessage.id,
          ),
          result.userMessage,
          result.assistantMessage,
        ],
        suggestedQuestions: result.suggestedQuestions ?? [],
      }));
      void qc.invalidateQueries({ queryKey: queryKeys.chat.sessions(character.id, contextId) });
      void qc.invalidateQueries({ queryKey: queryKeys.chat.history });
      void qc.invalidateQueries({ queryKey: queryKeys.chatHistory.all });
    } catch (err) {
      setDraft(content);
      setError(
        schoolErrorCode(err) === "AI_QUOTA_EXCEEDED"
          ? "Đã hết hạn mức token AI hôm nay. Vào trang Hồ sơ để xin thêm token, hoặc chờ làm mới lúc 00:00."
          : isTokenExhaustionError(err)
            ? "Bạn đã hết token. Vui lòng nạp thêm để tiếp tục trò chuyện."
            : "Không gửi được tin nhắn. Vui lòng thử lại.",
      );
    } finally {
      sendingRef.current = false;
      setPendingText("");
    }
  };

  const handleNewSession = async () => {
    if (busy || createSession.isPending) return;
    try {
      const newSession = await createSession.mutateAsync({
        characterId: character.id,
        contextId,
      });
      setActiveSessionId(newSession.id);
      setError("");
      setPendingText("");
      setTimeout(() => inputRef.current?.focus(), 100);
    } catch {
      // toast shown by hook
    }
  };

  const handleSelectSession = (id: string) => {
    setActiveSessionId(id);
    setError("");
    setPendingText("");
    setHistoryOpen(false);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--bg-surface)]">

      {/* ── Header ── */}
      <header className="flex shrink-0 items-center gap-2 border-b border-[var(--text-primary)] px-3 py-2.5">
        <CharacterAvatar character={character} />
        <div className="min-w-0 flex-1">
          {characters.length > 1 ? (
            <select
              aria-label="Nhân vật trò chuyện"
              value={character.id}
              disabled={busy}
              onChange={(e) => onSelectCharacter(e.target.value)}
              className="w-full bg-[var(--bg-surface)] text-sm font-bold"
            >
              {characters.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          ) : (
            <h2 className="archive-title is-plain text-[17px]">{character.name}</h2>
          )}
          <p className="truncate text-xs text-[var(--text-tertiary)]">{character.title}</p>
        </div>

        {/* Lịch sử trò chuyện */}
        {sessionList.length > 0 && (
          <button
            type="button"
            onClick={() => setHistoryOpen((o) => !o)}
            title="Lịch sử trò chuyện"
            aria-label="Lịch sử trò chuyện"
            aria-expanded={historyOpen}
            className={cn(
              "grid h-9 w-9 shrink-0 place-items-center rounded-sm border transition",
              historyOpen
                ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--text-inverse)]"
                : "border-[var(--border-strong)] text-[var(--text-secondary)] hover:border-[var(--text-primary)] hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)]",
            )}
          >
            <Clock size={14} />
          </button>
        )}

        {/* Trò chuyện mới */}
        <button
          type="button"
          onClick={handleNewSession}
          disabled={busy}
          title="Trò chuyện mới"
          aria-label="Bắt đầu trò chuyện mới"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-sm border border-[var(--border-strong)] text-[var(--text-secondary)] transition hover:border-[var(--text-primary)] hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)] disabled:opacity-40"
        >
          {createSession.isPending ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <SquarePen size={14} />
          )}
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Thu gọn trò chuyện"
          title="Thu gọn trò chuyện"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition hover:border-[var(--text-primary)] hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)]"
        >
          <X size={18} />
        </button>
      </header>

      {/* ── Dropdown lịch sử (toggle) ── */}
      {historyOpen && sessionList.length > 0 && (
        <div className="shrink-0 border-b border-[var(--border-default)] bg-[var(--bg-main)] animate-[slideDown_180ms_ease-out]">
          <p className="px-4 pt-2 pb-1 text-[11px] font-bold uppercase tracking-widest text-[var(--text-tertiary)]">
            Lịch sử trò chuyện
          </p>
          <div className="flex flex-col overflow-y-auto px-2 pb-2" style={{ maxHeight: 200 }}>
            {sessionList.map((s) => {
              const isActive = s.id === sessionId;
              return (
                <div key={s.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => handleSelectSession(s.id)}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-sm border-b border-[var(--border-default)] px-3 py-2 pr-8 text-left transition-colors",
                      isActive
                        ? "bg-[var(--text-primary)] text-[var(--text-inverse)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--sidebar-hover-bg)]",
                    )}
                  >
                    <MessageCircle
                      size={13}
                      className={cn(
                        "mt-0.5 shrink-0",
                        isActive ? "text-[var(--accent-on-ink)]" : "text-[var(--text-tertiary)]",
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold">
                        {s.title || "Cuộc trò chuyện"}
                      </p>
                      {s.lastMessage && (
                        <p className="mt-0.5 truncate text-[11px] opacity-60">{s.lastMessage}</p>
                      )}
                    </div>
                    {s.messageCount > 0 && (
                      <span className="shrink-0 text-[11px] opacity-50 group-hover:opacity-0">{s.messageCount} tin</span>
                    )}
                  </button>
                  {/* Trash — sibling, absolutely positioned, không lồng trong button */}
                  <button
                    type="button"
                    aria-label="Xóa cuộc trò chuyện"
                    title="Xóa cuộc trò chuyện"
                    onClick={() => {
                      if (activeSessionId === s.id) setActiveSessionId(null);
                    }}
                    className={cn(
                      "absolute right-2 top-1/2 -translate-y-1/2 hidden place-items-center rounded-sm p-1 transition group-hover:grid",
                      isActive
                        ? "text-[var(--text-inverse)] hover:text-[var(--accent-on-ink)]"
                        : "text-[var(--text-tertiary)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--accent-danger)]",
                    )}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
          </div>

        </div>
      )}



      {/* ── Danh sách tin nhắn ── */}
      <div
        role="log"
        aria-label="Tin nhắn"
        aria-live="polite"
        className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4"
      >
        {loading && (
          <p role="status" className="flex items-center gap-2 text-sm">
            <Loader2 size={16} className="animate-spin" /> Đang tải cuộc trò chuyện...
          </p>
        )}
        {loadError && (
          <div role="alert" className="text-sm">
            <p>Không tải được cuộc trò chuyện.</p>
            <button
              type="button"
              onClick={() => void (sessions.isError ? sessions.refetch() : history.refetch())}
              className="mt-2 underline"
            >
              Thử lại
            </button>
          </div>
        )}
        {!loading && !loadError && !history.data?.messages.length && !pendingText && (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <div className="grid h-12 w-12 place-items-center rounded-sm border border-[var(--accent-gold)] bg-[var(--accent-gold-active-bg)]">
              <MessageCircle size={20} className="text-[var(--gold-on-light)]" />
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              Bắt đầu trò chuyện với <strong>{character.name}</strong> về trận đánh này.
            </p>
          </div>
        )}
        {history.data?.messages.map((message) => {
          const isUser = message.role === "USER";
          const parts = isUser
            ? [message.content]
            : splitAssistantContent(message.content);
          return (
            <div key={message.id} className={cn("flex flex-col gap-1.5", isUser && "items-end")}>
              {parts.map((part, i) => (
                <div
                  key={i}
                  className={cn(
                    "max-w-[90%] min-w-0 overflow-x-auto break-words rounded-sm px-3 py-2 text-sm leading-6",
                    isUser
                      ? "bg-[var(--text-primary)] text-[var(--text-inverse)]"
                      : "border-[var(--accent-gold)] bg-[var(--bg-main)] text-[var(--text-secondary)]",
                  )}
                >
                  <MarkdownMessage text={part} />
                </div>
              ))}
            </div>
          );
        })}
        {/* Cau hoi goi y tu API (giong trang chat): chi hien duoi cau tra loi moi nhat cua nhan vat. */}
        {showSuggestions && (
          <div className="flex flex-wrap gap-2">
            {suggestedQuestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => void sendText(q)}
                className="rounded-sm border border-[var(--border-strong)] bg-transparent px-3 py-1.5 text-left text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--text-primary)] hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)]"
              >
                {q}
              </button>
            ))}
          </div>
        )}
        {pendingText && (
          <>
            <div className="flex justify-end">
              <p className="max-w-[90%] break-words rounded-sm bg-[var(--text-primary)] px-3 py-2 text-sm text-[var(--text-inverse)]">
                {pendingText}
              </p>
            </div>
            <p role="status" className="flex items-center gap-2 text-xs text-[var(--text-tertiary)]">
              <Loader2 size={14} className="animate-spin" /> Đang trả lời...
            </p>
          </>
        )}
        <div ref={bottomRef} />
      </div>

      {/* ── Input ── */}
      <form onSubmit={send} className="shrink-0 border-t border-[var(--text-primary)] p-3">
        {error && (
          <p role="alert" className="mb-2 text-xs text-[var(--accent-danger)]">
            {error}
          </p>
        )}
        <div className="flex items-end gap-2 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2 focus-within:border-[var(--accent-gold)]">
          <textarea
            ref={inputRef}
            aria-label="Tin nhắn"
            placeholder="Nhập câu hỏi..."
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={busy}
            rows={2}
            className="min-w-0 flex-1 resize-none bg-transparent p-1 text-sm outline-none"
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
          <button
            type="submit"
            disabled={!draft.trim() || busy || loading || loadError}
            aria-label="Gửi tin nhắn"
            title="Gửi tin nhắn"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-sm bg-[var(--accent-gold)] text-white transition-colors hover:bg-[var(--accent-bronze)] disabled:opacity-40"
          >
            {busy ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
          </button>
        </div>
      </form>
    </div>
  );
}
