"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, ClipboardList, Landmark, MessagesSquare, UserRound } from "lucide-react";
import { chatModeTargetOf, useChatModePicker } from "@/components/chat/chat-mode-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useCharacters } from "@/features/characters/hooks";
import { isValidUrl } from "@/lib/utils/url";
import { ROUTES } from "@/constants/routes";

/** Fits any figure; the AI answers in character. */
const SAMPLE_QUESTION = "Quyết định khó khăn nhất trong đời ngài là gì?";

/** So nhan vat noi bat lay tu GET /characters cho carousel trang chu. */
const HERO_LIMIT = 5;
const FALLBACK_IMAGE = "/card.jpg";

const features = [
  { href: "/characters", icon: UserRound, title: "Chọn nhân vật", description: "Gặp gỡ nhân vật lịch sử và bắt đầu cuộc trò chuyện của riêng bạn." },
  { href: "/events", icon: Landmark, title: "Mở sự kiện lịch sử", description: "Khám phá sự kiện và tư liệu liên quan đến câu chuyện của nhân vật." },
  { href: "/quiz", icon: ClipboardList, title: "Thử thách trí nhớ", description: "Làm câu đố để ôn lại nhân vật, sự kiện và những điều vừa khám phá." },
];

const pad = (n: number) => String(n).padStart(2, "0");

export function HomeBanner() {
  const { data, isLoading } = useCharacters({ page: 1, limit: HERO_LIMIT });
  const heroes = (data?.content ?? []).map((character) => ({
    character,
    src: isValidUrl(character.imageUrl) ? character.imageUrl! : FALLBACK_IMAGE,
  }));
  const { openChatModes, chatModeDialog } = useChatModePicker();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const activeIndex = heroes.length ? selectedIndex % heroes.length : 0;
  const activeHero = heroes[activeIndex];

  function moveHero(direction: -1 | 1) {
    if (!heroes.length) return;
    setSelectedIndex((activeIndex + direction + heroes.length) % heroes.length);
  }

  return (
    <section className="home-banner-stage" aria-label="Khám phá HistoryTalk">
      <div className="home-banner-inner">

        <div className="home-banner-content">
          <div className="home-banner-discovery">
            <header className="home-banner-heading">
              <h1 className="archive-title">Gặp nhân vật, mở cả một <em>lát cắt lịch sử</em></h1>
              <p>Bắt đầu bằng một cuộc trò chuyện, rồi lần theo sự kiện lịch sử và thử thách để hiểu vì sao lịch sử đã rẽ sang hướng đó.</p>
            </header>

            <ol className="home-banner-features">
              {features.map(({ href, icon: Icon, title, description }, index) => (
                <li key={href}>
                  <Link href={href} className="home-banner-feature">
                    <span className="home-banner-feature-index">{pad(index + 1)}</span>
                    <div className="home-banner-feature-title">
                      <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                      <h2>{title}</h2>
                      <ArrowUpRight size={16} className="home-banner-feature-arrow" aria-hidden="true" />
                    </div>
                    <p>{description}</p>
                  </Link>
                </li>
              ))}
            </ol>

            {heroes.length > 0 ? (
              <div className="home-banner-picker" aria-label="Chọn nhân vật nổi bật">
                <button type="button" className="home-banner-arrow" aria-label="Nhân vật trước" onClick={() => moveHero(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
                <div className="home-banner-heroes">
                  {heroes.map((hero, index) => (
                    <button type="button" key={hero.character.id} className={`home-banner-hero ${index === activeIndex ? "is-active" : ""}`} aria-label={`Chọn ${hero.character.name}`} aria-pressed={index === activeIndex} onClick={() => setSelectedIndex(index)}>
                      <span className="home-banner-hero-image"><Image src={hero.src} alt="" width={120} height={141} sizes="(max-width: 640px) 90px, 120px" loading="eager" className="home-banner-hero-thumbnail archive-photo" /></span>
                      <span className="home-banner-hero-name">{hero.character.name}</span>
                    </button>
                  ))}
                </div>
                <button type="button" className="home-banner-arrow" aria-label="Nhân vật tiếp theo" onClick={() => moveHero(1)}><ChevronRight size={18} aria-hidden="true" /></button>
              </div>
            ) : isLoading ? (
              // Cung khung voi picker that (2 mui ten + 5 o anh + ten) de luc tai xong khong bi nhay bo cuc.
              <div className="home-banner-picker" aria-busy="true" aria-label="Đang tải nhân vật">
                <span className="home-banner-arrow" aria-hidden="true"><ChevronLeft size={18} /></span>
                <div className="home-banner-heroes">
                  {Array.from({ length: HERO_LIMIT }).map((_, i) => (
                    <span key={i} className="home-banner-hero" aria-hidden="true">
                      <Skeleton className="home-banner-hero-image" />
                      <Skeleton variant="text" className="mx-auto mt-1.5 h-3 w-3/4" />
                    </span>
                  ))}
                </div>
                <span className="home-banner-arrow" aria-hidden="true"><ChevronRight size={18} /></span>
              </div>
            ) : null}
          </div>

          {activeHero ? (
            <div className="home-banner-spotlight">
              <div className="home-banner-portrait-frame">
                <div className="home-banner-portrait">
                  <Image src={activeHero.src} alt={`Chân dung ${activeHero.character.name}`} fill priority sizes="(max-width: 768px) 290px, 350px" className="object-cover object-top" />
                </div>
              </div>
              <div className="home-banner-caption">
                <p className="archive-title is-plain home-banner-spotlight-name">{activeHero.character.name}</p>
                <span className="archive-label">{pad(activeIndex + 1)} / {pad(heroes.length)}</span>
              </div>
              <button type="button" onClick={() => openChatModes(chatModeTargetOf(activeHero.character))} className="btn-crimson home-banner-cta">Bắt đầu trò chuyện<MessagesSquare size={17} aria-hidden="true" /></button>
              {/* A ready question, one click into the chat (it lands in the box, not sent). */}
              <Link
                href={`${ROUTES.CHAT(activeHero.character.id)}?q=${encodeURIComponent(SAMPLE_QUESTION)}`}
                className="group flex items-center gap-2 rounded-sm border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-left text-[13px] text-content-text transition-colors hover:border-[var(--accent-gold)]"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--gold-on-light)]">Hỏi thử {activeHero.character.name}</span>
                  <span className="block truncate">{SAMPLE_QUESTION}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-content-muted transition-colors group-hover:text-[var(--accent-gold)]" aria-hidden="true" />
              </Link>
            </div>
          ) : isLoading ? (
            <div className="home-banner-spotlight" aria-hidden="true">
              <div className="home-banner-portrait-frame">
                <Skeleton className="home-banner-portrait" />
              </div>
              <div className="home-banner-caption">
                <Skeleton variant="text" className="h-7 w-1/2" />
                <Skeleton variant="text" className="h-3 w-12" />
              </div>
              <Skeleton className="home-banner-cta h-11" />
            </div>
          ) : null}
        </div>
      </div>
      {chatModeDialog}
    </section>
  );
}
