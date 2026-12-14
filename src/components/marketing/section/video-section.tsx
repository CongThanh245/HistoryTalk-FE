"use client";

import { useRef, useState } from "react";
import { Play } from "lucide-react";
import { Container } from "../container";

const highlights = [
  "Trò chuyện trực tiếp với nhân vật lịch sử",
  "Khám phá sự kiện qua từng bối cảnh",
  "Củng cố kiến thức bằng câu đố",
];

/**
 * The TVC, shown right on the page instead of behind a ▶ button in the hero (which read as "play the game").
 * Laid out as text + a framed player (not a full-width black box), with our own cover and play button until
 * the visitor presses play; native controls appear only after that. Only the metadata loads up front and
 * "#t=0.5" makes the browser show a real frame as the cover.
 */
export function VideoSection() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  const handlePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    setStarted(true);
    void video.play().catch(() => {
      // Autoplay refused: leave the native controls visible so the visitor can press play themselves.
    });
  };

  return (
    <section aria-labelledby="tvc-title" className="relative py-16 md:py-24">
      <Container>
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div>
            <span className="mb-3 block text-[11px] font-bold uppercase tracking-[0.1em] text-(--gold-on-light)">
              Video giới thiệu
            </span>
            <h2 id="tvc-title" className="archive-title text-[clamp(28px,3.4vw,44px)]">
              Lịch sử khi được trò chuyện
            </h2>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-(--text-secondary) md:text-base">
              Xem cách người học trò chuyện với nhân vật lịch sử và khám phá từng sự kiện trên HistoryTalk.
            </p>
            <ul className="mt-6 space-y-3 border-l-2 border-(--accent-gold) pl-5">
              {highlights.map((item) => (
                <li key={item} className="text-[15px] text-(--text-primary)">
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative">
            {/* Offset paper frame behind the player, same archive look as the cards in the hero. */}
            <div
              aria-hidden="true"
              className="absolute inset-0 translate-x-3 translate-y-3 rounded-sm border border-(--text-primary) bg-(--bg-deep) md:translate-x-4 md:translate-y-4"
            />
            <div className="relative overflow-hidden rounded-sm border border-(--text-primary) bg-black shadow-[var(--shadow-soft)]">
              <video
                ref={videoRef}
                className="block aspect-video w-full bg-black object-contain"
                src="/TVC.mp4#t=0.5"
                controls={started}
                playsInline
                preload="metadata"
                aria-label="Video giới thiệu HistoryTalk"
              >
                Trình duyệt của bạn không hỗ trợ video.
              </video>

              {!started && (
                <button
                  type="button"
                  onClick={handlePlay}
                  aria-label="Phát video giới thiệu HistoryTalk"
                  className="group absolute inset-0 flex items-center justify-center bg-gradient-to-t from-black/60 via-black/15 to-black/10 transition-colors hover:from-black/50"
                >
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-(--accent-gold) text-white shadow-lg ring-8 ring-white/20 transition-transform group-hover:scale-110 md:h-20 md:w-20">
                    <Play className="ml-1 h-7 w-7 fill-current md:h-8 md:w-8" />
                  </span>
                  <span className="absolute bottom-4 left-5 text-xs font-bold uppercase tracking-[0.12em] text-white/90 md:bottom-5 md:left-6">
                    Xem video
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
