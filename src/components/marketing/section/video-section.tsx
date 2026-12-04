import { Container } from "../container";

/**
 * The TVC, shown right on the page instead of behind a ▶ button in the hero (which read as "play the game").
 * Only the metadata loads up front; the 6.5 MB file streams once the visitor presses play. "#t=0.5" makes the
 * browser show a real frame instead of a black box before that.
 */
export function VideoSection() {
  return (
    <section aria-labelledby="tvc-title" className="py-14 md:py-20">
      <Container>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3 md:mb-8">
          <div>
            <span className="mb-3 block text-[11px] font-bold uppercase tracking-[0.1em] text-(--gold-on-light)">Video giới thiệu</span>
            <h2 id="tvc-title" className="archive-title text-[clamp(26px,3.4vw,42px)]">Lịch sử khi được trò chuyện</h2>
          </div>
          <p className="max-w-md text-[15px] leading-relaxed text-(--text-secondary)">
            Xem cách người học trò chuyện với nhân vật lịch sử và khám phá từng sự kiện.
          </p>
        </div>
        <div className="overflow-hidden rounded-sm border border-(--text-primary) bg-black shadow-[var(--shadow-soft)]">
          <video
            className="aspect-video w-full bg-black object-cover"
            src="/TVC.mp4#t=0.5"
            controls
            playsInline
            preload="metadata"
            aria-label="Video giới thiệu HistoryTalk"
          >
            Trình duyệt của bạn không hỗ trợ video.
          </video>
        </div>
      </Container>
    </section>
  );
}
