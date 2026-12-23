"use client";

import { isValidUrl } from "@/lib/utils/url";
import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { X, Play, SkipForward, MapPin, FileText, ChevronDown, ChevronUp, Trophy, ChevronRight, RotateCcw, Lock, Share2 } from "lucide-react";
import { shareLink } from "@/lib/share-link";
import type { HistoricalEvent } from "@/services/event.service";
import {
  CharacterCarouselCard,
} from "@/components/commons/character-card";
import { characterService, type Character } from "@/services/character.service";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { recordStudyActivity } from "@/features/gamification/study-check-in";
import { queryKeys } from "@/shared/query-key";
import { chatModeTargetOf, useChatModePicker } from "@/components/chat/chat-mode-dialog";
import { MarkdownMessage } from "@/components/chat/MarkdownMessage";
import { usePublicContextDocuments } from "@/features/documents/hooks";
import { getYouTubeEmbedUrl } from "@/lib/utils/video-url";
import { ERA_CONFIG, getEraFromYear, mapEraLabel } from "@/constants/eras";
import { ContextStoryIntro } from "@/components/story/player/context-story-intro";
import { isPlayableScript } from "@/features/story/story-script";
import { ContextIntroCover } from "./context-intro-cover";
import Link from "next/link";
import { useAuthStore } from "@/store/auth.store";
import { FEATURE_LABELS, hasFeature, type FeatureCode } from "@/features/payment/features";

// ── Video Player ─────────────────────────────────────
function ContextVideoPlayer({
  event,
  onFinish,
  autoPlay = false,
}: {
  event: HistoricalEvent;
  onFinish: () => void;
  /** Start playing at once (the learner picked the video on the intro cover). */
  autoPlay?: boolean;
}) {
  const hasVideo = !!event.videoUrl;
  const [playing, setPlaying] = useState(autoPlay && hasVideo);
  const videoRef = useRef<HTMLVideoElement>(null);
  const youtubeEmbedUrl = getYouTubeEmbedUrl(event.videoUrl, { autoplay: playing });
  const isYouTubeVideo = !!youtubeEmbedUrl;

  const start = () => {
    if (!hasVideo) {
      onFinish();
      return;
    }
    setPlaying(true);
    if (!isYouTubeVideo) {
      videoRef.current?.play();
    }
  };

  const skip = () => {
    onFinish();
  };

  return (
    <div className="relative w-full h-full flex flex-col bg-black overflow-hidden">
      <div className="relative flex-1 overflow-hidden">
        {hasVideo && isYouTubeVideo && playing && (
          <iframe
            className="absolute inset-0 w-full h-full"
            src={youtubeEmbedUrl}
            title={`${event.title} video`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        )}

        {hasVideo && !isYouTubeVideo && (
          <video
            ref={videoRef}
            className="absolute inset-0 w-full h-full object-cover"
            src={event.videoUrl ?? undefined}
            controls={playing}
            autoPlay={autoPlay}
            onEnded={onFinish}
          />
        )}

        {/* Overlay gradient — chỉ hiện khi chưa play để không chặn controls video */}
        {!playing && (
          <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(to_bottom,rgba(0,0,0,0.35)_0%,transparent_25%,transparent_55%,rgba(0,0,0,0.75)_100%)]" />
        )}

        {/* Letterbox */}
        {!playing && (
          <>
            <div className="absolute top-0 left-0 right-0 h-8 bg-black pointer-events-none" />
            <div className="absolute bottom-12 left-0 right-0 h-8 bg-black pointer-events-none" />
          </>
        )}

        {/* Play button — chỉ hiện khi chưa play */}
        {!playing && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-5">
            <button
              onClick={start}
              className="w-[72px] h-[72px] rounded-sm flex items-center justify-center transition-all duration-200 hover:scale-110 cursor-pointer bg-[var(--accent-gold)] hover:bg-[var(--accent-bronze)]"
            >
              <Play className="w-8 h-8 text-white ml-1.5 fill-white" />
            </button>
            <p className="text-white/75 text-[12px] font-bold uppercase tracking-[0.16em]">
              {hasVideo ? "Xem video giới thiệu" : "Chưa có video giới thiệu"}
            </p>
          </div>
        )}

        {/* Skip button */}
        {playing && (
          <button
            onClick={skip}
            className="absolute top-10 right-4 flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[12px] font-bold uppercase tracking-[0.1em] cursor-pointer hover:bg-white hover:text-black transition-colors bg-black/60 text-white/90 border border-white/40"
          >
            <SkipForward className="w-3.5 h-3.5" /> Bỏ qua
          </button>
        )}

        {!playing && (
          <div className="absolute bottom-8 left-0 right-0 px-6 pointer-events-none">
            <p className="text-white/50 text-micro font-bold uppercase tracking-[0.2em] mb-1">
              Video giới thiệu
            </p>
            <p className="font-display text-white text-[28px] font-bold leading-[1.1] drop-shadow-lg">
              {event.title}
            </p>
          </div>
        )}
      </div>

      {/* Progress bar bỏ đi vì dùng video player thật */}
    </div>
  );
}

// ── Characters Reveal — card dọc giống carousel ───────────

function CharactersReveal({
  event,
  characters,
  onSelect,
  replayLabel,
  onReplay,
}: {
  event: HistoricalEvent;
  characters: Character[];
  onSelect: (id: string) => void;
  /** "Nghe lại kể chuyện" / "Xem lại video": back to the intro cover. */
  replayLabel?: string;
  onReplay?: () => void;
}) {
  return (
    <div className="relative w-full h-full flex flex-col overflow-hidden bg-[var(--abyssal-blue)]">
      {/* Background mờ */}
      <div className="absolute inset-0">
        <Image
          src="/war.jpg"
          alt=""
          fill
          className="object-cover opacity-10"
          sizes="60vw"
        />
        <div
          className="absolute inset-0 bg-[var(--abyssal-blue)]"
        />
      </div>

      {/* Letterbox */}
      <div className="absolute top-0 left-0 right-0 h-8 bg-black z-10" />
      <div className="absolute bottom-0 left-0 right-0 h-8 bg-black z-10" />

      <div className="relative z-10 flex flex-col h-full px-6 pt-12 pb-10 gap-5">
        {/* Header */}
        <div className="shrink-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] mb-1.5 text-accent-gold-soft">
            Nhân vật trong sự kiện
          </p>
          <h3 className="font-display text-[26px] font-bold leading-[1.1] text-[var(--text-on-dark)]">
            {event.title}
          </h3>
          {onReplay && replayLabel && (
            <button
              type="button"
              onClick={onReplay}
              className="mt-2 flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-accent-gold-soft underline-offset-4 hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" /> {replayLabel}
            </button>
          )}
        </div>

        {/* Cards dọc — dùng CharacterCarouselCard thu nhỏ */}
        <div className="flex-1 flex flex-row gap-5 items-center justify-center min-h-0">
          {characters.map((char, i) => (
            <div
              key={char.id}
              className="h-full max-h-[408px] flex-1 max-w-[288px]"
              style={{
                animation: `fadeSlideUp 0.4s ease ${i * 100}ms both`,
              }}
            >
              <CharacterCarouselCard
                character={char}
                priority={i === 0}
                onClick={onSelect}
              />
            </div>
          ))}
        </div>

        <p className="shrink-0 text-center text-[12px] font-medium text-[var(--text-on-dark)]">
          Chọn nhân vật để bắt đầu trò chuyện
        </p>
      </div>

      <style>{`
        @keyframes fadeSlideUp {
          from { opacity: 0; transform: translateY(24px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}

// ── Document Row — click để mở rộng xem nội dung ──────────

function DocumentRow({ title, content }: { title: string; content: string }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="border-b border-[var(--border-default)] last:border-b-0">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="group w-full flex items-center gap-2.5 px-4 py-3 text-left cursor-pointer"
      >
        <FileText className="w-4 h-4 shrink-0 text-accent-gold" />
        <span className="flex-1 text-[15px] font-semibold truncate text-content-heading group-hover:underline underline-offset-4">
          {title}
        </span>
        {isOpen ? (
          <ChevronUp className="w-4 h-4 shrink-0 text-content-muted" />
        ) : (
          <ChevronDown className="w-4 h-4 shrink-0 text-content-muted" />
        )}
      </button>
      {isOpen && (
        // Flows in the panel's own scroll: a short scroll box of its own made a long document hard to read.
        <div className="bg-[var(--bg-elevated)] px-5 py-4">
          <div className="text-[15px] leading-[1.8] text-content-text">
            <MarkdownMessage text={content} />
          </div>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-accent-gold hover:underline underline-offset-4 cursor-pointer"
          >
            <ChevronUp className="w-4 h-4" /> Thu gọn
          </button>
        </div>
      )}
    </div>
  );
}

// ── Main Modal ────────────────────────────────────────────

const SECTION_HEADING =
  "mb-3 text-[12px] font-bold uppercase tracking-[0.12em] text-content-muted";

type IntroStage = "cover" | "story" | "video" | "characters";

interface EventDetailModalProps {
  event?: HistoricalEvent | null;
  onClose?: () => void;
  /**
   * A school's own context (Kho tư liệu) opens in this same view: its characters and documents come from the
   * school's API, so they are passed in and HistoryTalk's catalogue is not queried.
   */
  characters?: Character[];
  documents?: { id: string; title: string; content: string }[];
  /** Opens the chat with a character (defaults to the chat-mode picker of HistoryTalk's characters). */
  onSelectCharacter?: (characterId: string) => void;
  /** HistoryTalk's contexts have quizzes; a school's own context does not. */
  showQuiz?: boolean;
  /** Optional sticky header bar (e.g. AssignmentWorkBar) rendered above the full-screen modal content. */
  topBar?: React.ReactNode;
  /** The context's battle map page, offered on the intro cover. */
  mapHref?: string;
  /** App path that opens this event (e.g. "/events?event=…"): shows a "Chia sẻ" button beside the close button. */
  shareHref?: string;
}

export function EventDetailModal({
  event,
  onClose,
  characters: givenCharacters,
  documents: givenDocuments,
  onSelectCharacter,
  showQuiz = true,
  topBar,
  mapHref,
  shareHref,
}: EventDetailModalProps) {
  const router = useRouter();
  const { openChatModes, chatModeDialog } = useChatModePicker();
  // Where the learner is in this context: choosing (cover), story, video, or the characters.
  const [intro, setIntro] = useState<{ eventId: string; stage: IntroStage } | null>(null);
  // Closing forgets where the learner was: opening the context again starts from its cover, not mid-story.
  if (!event && intro) setIntro(null);
  const queryClient = useQueryClient();
  const authUser = useAuthStore((s) => s.user);

  useEffect(() => {
    if (event?.id) recordStudyActivity(queryClient);
  }, [event?.id, queryClient]);

  const catalogue = !givenCharacters;
  const { data: fetchedCharacters = [], isLoading: isLoadingFetched } = useQuery({
    queryKey: queryKeys.characters.byContext(event?.id ?? ""),
    queryFn: () => characterService.getByContext(event!.id),
    enabled: catalogue && !!event?.id, // chỉ fetch khi có event
  });
  const characters = givenCharacters ?? fetchedCharacters;
  const isLoadingCharacters = catalogue && isLoadingFetched;

  // Tài liệu tham khảo của sự kiện lịch sử — không phải context nào cũng có, nên chỉ hiện khi có dữ liệu
  const { data: fetchedDocuments = [] } = usePublicContextDocuments(catalogue ? event?.id : undefined);
  const documents = givenDocuments ?? fetchedDocuments;

  // createPortal needs the DOM; on the server (deep link to an event) render nothing until hydration.
  if (!event || typeof document === "undefined") return null;

  // The backend blanks videoUrl / storyScript for a customer whose tier lacks VIDEO / VISUAL_NOVEL, but a page
  // rendered on the server fetches as a guest and gets both: gate on the tier here too, or the story shows once
  // and vanishes when the list is refetched signed in.
  // Guests keep the video but not the visual novel: it is a member feature (Plus and up), so logging out must not unlock it.
  const allowed = (code: FeatureCode) => (authUser ? hasFeature(authUser, code) : code !== "VISUAL_NOVEL");
  const script = allowed("VISUAL_NOVEL") && isPlayableScript(event.storyScript) ? event.storyScript : null;
  const hasVideo = allowed("VIDEO") && !!event.videoUrl;
  // Nothing to watch or hear: go straight to the characters.
  const initialStage: IntroStage = script || hasVideo ? "cover" : "characters";
  const stage = intro?.eventId === event.id ? intro.stage : initialStage;
  const goTo = (next: IntroStage) => setIntro({ eventId: event.id, stage: next });
  const lockedIntro = authUser
    ? (["VIDEO", "VISUAL_NOVEL"] as FeatureCode[]).filter((code) => !hasFeature(authUser, code))
    : [];
  const narratorCharacter = script ? characters.find((c) => c.id === script.narratorId) ?? null : null;
  const yearSuffix = event.year < 0 ? "TCN" : "SCN";
  const yearNumber = event.yearLabel
    ? event.yearLabel.replace(/\s*(SCN|TCN)$/i, "")
    : String(Math.abs(event.year));
  const eraLabel = mapEraLabel(event.era) || ERA_CONFIG[getEraFromYear(event.year)].label;

  const handleSelectChar = (charId: string) => {
    if (onSelectCharacter) return onSelectCharacter(charId);
    const character = characters.find((c) => c.id === charId);
    if (character) openChatModes(chatModeTargetOf(character, event.id));
  };

  // Portalled to <body>: the page wrapper animates with a transform, which turns "fixed" into "relative to the page"
  // — the drawer then sat inside the content area, under the site header, with its top (year, Skip, Close) cut off.
  return createPortal(
    <>
      {chatModeDialog}
      <div
        className="fixed inset-0 z-[60] bg-black/70"
        onClick={onClose}
      />

      <div className="fixed inset-0 z-[61] flex flex-col overflow-hidden">
        {topBar && <div className="shrink-0 z-50">{topBar}</div>}
        <div className="relative flex flex-1 min-h-0 flex-col md:flex-row w-full">
          {/* Close */}
          <button
            onClick={onClose}
            aria-label="Đóng"
            className="absolute top-4 right-4 md:top-7 md:right-7 z-50 w-10 h-10 flex items-center justify-center rounded-sm transition-colors duration-200 cursor-pointer active:scale-95 group bg-[var(--bg-surface)] border border-[var(--text-primary)] hover:bg-[var(--text-primary)]"
          >
            <X className="w-5 h-5 transition-transform duration-200 group-hover:rotate-90 text-content-heading group-hover:text-[var(--text-inverse)]" />
          </button>
          {shareHref && (
            <button
              type="button"
              onClick={() =>
                void shareLink({
                  path: shareHref,
                  title: event.title,
                  text: `Cùng tìm hiểu ${event.title} trên HistoryTalk`,
                  copiedHint: `Gửi cho bạn bè hoặc học sinh để cùng xem ${event.title}.`,
                })
              }
              aria-label={`Chia sẻ ${event.title}`}
              title="Chia sẻ"
              className="absolute top-4 right-16 md:top-7 md:right-[4.75rem] z-50 w-10 h-10 flex items-center justify-center rounded-sm transition-colors duration-200 cursor-pointer active:scale-95 group bg-[var(--bg-surface)] border border-[var(--text-primary)] hover:bg-[var(--text-primary)]"
            >
              <Share2 className="w-4 h-4 text-content-heading group-hover:text-[var(--text-inverse)]" aria-hidden="true" />
            </button>
          )}

          {/* ── Left 60% ── */}
          <div className="w-full md:w-[60%] shrink-0 h-[55dvh] md:h-full">
            {stage === "characters" ? (
              <CharactersReveal
                event={event}
                characters={characters}
                onSelect={handleSelectChar}
                replayLabel={script ? "Nghe lại kể chuyện" : hasVideo ? "Xem lại video giới thiệu" : undefined}
                onReplay={script || hasVideo ? () => goTo("cover") : undefined}
              />
            ) : stage === "story" && script ? (
              <ContextStoryIntro
                key={event.id}
                script={script}
                contextTitle={event.title}
                characters={characters}
                onFinish={() => goTo("characters")}
                onOpenChat={handleSelectChar}
                autoStart
              />
            ) : stage === "video" && hasVideo ? (
              <ContextVideoPlayer event={event} onFinish={() => goTo("characters")} autoPlay />
            ) : (
              <ContextIntroCover
                event={event}
                script={script}
                narrator={narratorCharacter ? { name: narratorCharacter.name, imageUrl: narratorCharacter.imageUrl } : null}
                portraitUrl={characters.find((c) => isValidUrl(c.imageUrl))?.imageUrl}
                onStory={() => goTo("story")}
                onVideo={() => goTo("video")}
                onCharacters={() => goTo("characters")}
                mapHref={mapHref}
              />
            )}
          </div>

          {/* ── Right 40% ── Title and place, the summary, then the characters as portraits, the documents, and the
              quiz as the closing action. Small labels instead of ruled headings, so the panel reads as one page. */}
          <div className="flex-1 flex flex-col h-[45dvh] md:h-full overflow-hidden bg-[var(--bg-surface)] border-t md:border-t-0 md:border-l border-[var(--border-strong)]">
            <div className="h-[3px] w-full shrink-0 bg-accent-gold" />

            <div className="flex-1 overflow-y-auto px-5 md:px-8 pt-5 md:pt-8 pb-6 space-y-7">
              <header className="pr-12">
                <div className="flex items-baseline gap-2">
                  <span className="font-display text-[44px] md:text-[52px] font-extrabold leading-[0.9] text-accent-gold">
                    {yearNumber}
                  </span>
                  <span className="text-[13px] font-bold uppercase tracking-[0.12em] text-content-muted">{yearSuffix}</span>
                </div>
                <h2 className="archive-title is-plain live-ink mt-2 text-[26px] md:text-[30px]">{event.title}</h2>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-content-muted">
                  <span className="rounded-sm bg-[var(--status-neutral-bg)] px-2 py-0.5 font-medium text-content-heading">{eraLabel}</span>
                  {event.location && (
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-accent-gold" aria-hidden="true" />
                      {event.location}
                    </span>
                  )}
                </div>
              </header>

              {!authUser && isPlayableScript(event.storyScript) && (
                <div className="flex items-start gap-3 rounded-sm bg-[var(--bg-elevated)] px-4 py-3 text-sm text-content-text">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-accent-brass" />
                  <p>
                    Bối cảnh này có visual novel kể chuyện cho thành viên.{" "}
                    <Link href={`/login?next=${encodeURIComponent(shareHref ?? "/events")}`} className="font-semibold text-accent-brass underline underline-offset-2">
                      Đăng nhập để xem
                    </Link>
                  </p>
                </div>
              )}

              {lockedIntro.length > 0 && (
                <div className="flex items-start gap-3 rounded-sm bg-[var(--bg-elevated)] px-4 py-3 text-sm text-content-text">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-accent-brass" />
                  <p>
                    Gói hiện tại chưa có {lockedIntro.map((code) => FEATURE_LABELS[code].toLowerCase()).join(" và ")}.{" "}
                    <Link href="/pricing" className="font-semibold text-accent-brass underline underline-offset-2">
                      Xem các gói
                    </Link>
                  </p>
                </div>
              )}

              {event.summary && <p className="text-[16px] leading-[1.8] text-content-text">{event.summary}</p>}

              <section>
                <h4 className={SECTION_HEADING}>
                  Nhân vật{characters.length > 0 && <span className="ml-1.5 font-normal tabular-nums">{characters.length}</span>}
                </h4>
                {isLoadingCharacters ? (
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="aspect-[3/4] animate-pulse rounded-sm bg-[var(--bg-elevated)]" />
                    ))}
                  </div>
                ) : characters.length === 0 ? (
                  <p className="text-sm text-content-muted">Chưa có nhân vật nào.</p>
                ) : (
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                    {characters.map((char) => {
                      const portrait = isValidUrl(char.imageUrl) ? char.imageUrl! : isValidUrl(char.avatarUrl) ? char.avatarUrl! : "/card.jpg";
                      return (
                        <button
                          key={char.id}
                          type="button"
                          onClick={() => handleSelectChar(char.id)}
                          className="group min-w-0 cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-gold)]"
                        >
                          <span className="block aspect-[3/4] overflow-hidden rounded-sm bg-[var(--bg-deep)]">
                            {/* eslint-disable-next-line @next/next/no-img-element -- character images come from several storage hosts */}
                            <img referrerPolicy="no-referrer"
                              src={portrait}
                              alt=""
                              className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                            />
                          </span>
                          <span className="mt-1.5 block truncate text-[14px] font-semibold text-content-heading group-hover:text-accent-gold">
                            {char.name}
                          </span>
                          {(char.role || char.title) && (
                            <span className="block truncate text-[12px] text-content-muted">{char.role || char.title}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {documents.length > 0 && (
                <section>
                  <h4 className={SECTION_HEADING}>Tài liệu tham khảo</h4>
                  <div className="rounded-sm border border-[var(--border-strong)]">
                    {documents.map((doc) => (
                      <DocumentRow key={doc.id} title={doc.title} content={doc.content} />
                    ))}
                  </div>
                </section>
              )}
            </div>

            {showQuiz && (
              <div className="shrink-0 border-t border-[var(--border-default)] px-5 md:px-8 py-4">
                <button
                  type="button"
                  onClick={() => router.push(`/quiz?contextId=${event.id}`)}
                  className="group flex w-full cursor-pointer items-center gap-3 rounded-sm px-1 text-left"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-sm bg-accent-gold">
                    <Trophy className="h-5 w-5 text-white" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-semibold text-content-heading">Kiểm tra kiến thức</span>
                    <span className="block text-[13px] text-content-muted">Làm câu đố về {event.title}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-accent-gold transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}
