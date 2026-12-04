import { pageMetadata } from "@/lib/seo";
import { SiteSchema } from "@/components/seo/site-schema";
export const metadata = pageMetadata("/", "HistoryTalk - Trò chuyện và khám phá lịch sử Việt Nam", "Khám phá lịch sử Việt Nam qua trò chuyện AI với nhân vật lịch sử, tìm hiểu sự kiện và thử sức cùng câu đố. Bắt đầu hành trình học tương tác với HistoryTalk.");
import nextDynamic from "next/dynamic";
import { Suspense } from "react";
import { HeroSection } from "@/components/marketing/section/hero-section";
import { VideoSection } from "@/components/marketing/section/video-section";
import type { Character } from "@/services/character.service";
import { mapCharacter } from "@/services/character.service";
import { axiosServer } from "@/configs/axios.server";

export const dynamic = "force-dynamic";

// Lazy load sections below the fold để giảm initial bundle size
const ProblemSection = nextDynamic(
  () => import("@/components/marketing/section/problem-section").then((m) => m.ProblemSection),
  { loading: () => <SectionSkeleton /> }
);

const SolutionSection = nextDynamic(
  () => import("@/components/marketing/section/solution-section").then((m) => m.SolutionSection),
  { loading: () => <SectionSkeleton /> }
);

const FeaturesSection = nextDynamic(
  () => import("@/components/marketing/section/features-section").then((m) => m.FeaturesSection),
  { loading: () => <SectionSkeleton /> }
);

// const ImpactSection = nextDynamic(
//   () => import("@/components/marketing/section/impact-section").then((m) => m.ImpactSection),
//   { loading: () => <SectionSkeleton /> }
// );

const ClosingSection = nextDynamic(
  () => import("@/components/marketing/section/closing-section").then((m) => m.ClosingSection),
  { loading: () => <SectionSkeleton /> }
);


// Simple skeleton loader cho sections
function SectionSkeleton() {
  return (
    <div className="w-full min-h-100 flex items-center justify-center">
      <div className="w-full max-w-6xl mx-auto px-4">
        <div className="animate-pulse space-y-8">
          <div className="h-8 w-2/3 bg-(--bg-surface) rounded" />
          <div className="h-4 w-1/2 bg-(--bg-surface) rounded" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-48 bg-(--bg-surface) rounded" />
            <div className="h-48 bg-(--bg-surface) rounded" />
          </div>
        </div>
      </div>
    </div>
  );
}

async function fetchHeroCharacters(): Promise<Character[]> {
  try {
    const res = await axiosServer.get("/characters", {
      params: { limit: 6, isPublished: true },
      timeout: 8000,
    });
    const content = res.data?.data?.content;
    if (Array.isArray(content) && content.length > 0) {
      return content.map(mapCharacter);
    }
    return [];
  } catch {
    // Khong co du lieu gia: de rong, carousel phia client tu goi lai GET /characters.
    return [];
  }
}

export default async function MarketingPage() {
  const heroCharacters = await fetchHeroCharacters();

  return (
    <div data-marketing-scroll className="w-full">
      <SiteSchema />
      <HeroSection initialCharacters={heroCharacters} />
      <VideoSection />
      <Suspense fallback={<SectionSkeleton />}>
        <ProblemSection />
      </Suspense>
      <Suspense fallback={<SectionSkeleton />}>
        <SolutionSection />
      </Suspense>
      <Suspense fallback={<SectionSkeleton />}>
        <FeaturesSection />
      </Suspense>
      <Suspense fallback={<SectionSkeleton />}>
        {/* <ImpactSection /> */}
      </Suspense>
      <Suspense fallback={<SectionSkeleton />}>
        <ClosingSection />
      </Suspense>
    </div>
  );
}
