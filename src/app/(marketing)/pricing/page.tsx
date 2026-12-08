"use client";

import type { FeatureCode } from "@/features/payment/features";
import { usePlanFeatures } from "@/features/payment/use-plan-features";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Crown, Gem, Sparkles, Zap } from "lucide-react";
import { Container } from "@/components/marketing/container";
import { MagneticButton } from "@/components/commons/MagneticButton";
import { cn } from "@/lib/utils/cn";
import { queryKeys } from "@/shared/query-key";
import { useAuthStore } from "@/store/auth.store";
import { paymentService, type PaymentTier } from "@/services/payment.service";
import {
  formatVnd,
  groupTierPlans,
  hasYearlyPlans,
  tierForCycle,
  yearlySavingPercent,
  type BillingCycle,
  type TierPlan,
} from "@/features/payment/tier-plans";

interface PlanFeature {
  text: string;
  highlight?: boolean;
}

interface DisplayPlan {
  id: string;
  name: string;
  badge?: string;
  description: string;
  price: string;
  priceSuffix: string;
  periodNote: string;
  ctaLabel: string;
  ctaHref: string;
  ctaStyle: "outline" | "primary" | "gold";
  icon: React.ReactNode;
  features: PlanFeature[];
  popular?: boolean;
}

const planDescriptions = [
  "Bắt đầu khám phá lịch sử với các tính năng cốt lõi và giới hạn phù hợp cho trải nghiệm thử.",
  "Mở rộng lượt trò chuyện, token AI và nhịp học hằng ngày cho người học cá nhân.",
  "Dành cho người học cần đào sâu hơn, lưu nhiều ngữ cảnh hơn và sử dụng AI thường xuyên.",
  "Phù hợp cho lớp học, nhóm học tập hoặc tổ chức cần nhiều tài nguyên hơn.",
];

const planIcons = [
  <Sparkles key="sparkles" className="h-5 w-5" />,
  <Zap key="zap" className="h-5 w-5" />,
  <Crown key="crown" className="h-5 w-5" />,
  <Gem key="gem" className="h-5 w-5" />,
];

const fallbackTiers: PaymentTier[] = [
  { tierId: "fallback-free", title: "Free", amount: 0, noMonth: 1, limitedToken: 1500, isActive: true },
  { tierId: "fallback-plus", title: "Plus", amount: 49000, noMonth: 1, limitedToken: 5000, isActive: true },
  { tierId: "fallback-pro", title: "Pro", amount: 99000, noMonth: 1, limitedToken: 10000, isActive: true },
  { tierId: "fallback-plus-year", title: "Plus", amount: 499000, noMonth: 12, limitedToken: 5000, isActive: true },
  { tierId: "fallback-pro-year", title: "Pro", amount: 999000, noMonth: 12, limitedToken: 10000, isActive: true },
];

function normalizeTierTitle(title: string) {
  const raw = title.trim();
  const trimmed = raw.charAt(0).toUpperCase() + raw.slice(1);
  if (/historytalk/i.test(trimmed)) return trimmed;
  return trimmed.length <= 8 ? `HistoryTalk ${trimmed}` : trimmed;
}

/** One line per tier feature on the pricing card. */
const FEATURE_PITCH: Record<FeatureCode, string> = {
  VIDEO: "Xem video giới thiệu sự kiện lịch sử",
  VISUAL_NOVEL: "Nghe nhân vật kể lại sự kiện (kịch bản kể chuyện)",
  CHAT: "Trò chuyện với nhân vật lịch sử bằng AI",
  EXAM: "Vấn đáp có chấm điểm với nhân vật",
  VOICE: "Gọi thoại với nhân vật",
  VIDEO_CALL: "Gọi video với chân dung nhân vật nhép miệng",
  QUIZ: "Làm câu đố ôn tập",
  MAP: "Bản đồ và diễn biến trận đánh",
};

function planToDisplay(
  plan: TierPlan,
  index: number,
  paidPlanCount: number,
  cycle: BillingCycle,
  /** The tier's features, when the backend serves them; otherwise the older fixed copy. */
  tierFeatures: FeatureCode[] | null,
): DisplayPlan {
  const tier = tierForCycle(plan, cycle)!;
  const isFree = plan.isFree;
  const isPopular = !isFree && index === Math.max(1, Math.ceil(paidPlanCount / 2));
  const isYearly = tier.noMonth >= 12;
  const saving = isYearly ? yearlySavingPercent(plan) : null;
  const tokenText = plan.dailyTokens > 0
    ? `${plan.dailyTokens.toLocaleString("vi-VN")} token AI mỗi ngày`
    : "Token AI theo cấu hình gói";

  return {
    id: plan.key,
    name: normalizeTierTitle(plan.title),
    // The middle paid plan is a fixed pick, not sales data: "recommended", not "popular".
    badge: isPopular ? "Đề xuất" : undefined,
    description: planDescriptions[index] ?? "Gói học lịch sử với quyền truy cập và tài nguyên được mở rộng.",
    price: isFree ? "0đ" : formatVnd(tier.amount),
    priceSuffix: isFree ? "" : isYearly ? "/năm" : "/tháng",
    periodNote: isFree
      ? "Miễn phí"
      : saving
        ? `Tiết kiệm ${saving}% so với trả theo tháng`
        : isYearly ? "12 tháng sử dụng" : `${tier.noMonth} tháng sử dụng`,
    ctaLabel: isFree ? "Bắt đầu" : "Chọn gói",
    ctaHref: isFree ? "/register" : `/register?plan=${encodeURIComponent(tier.tierId)}`,
    ctaStyle: isFree ? "outline" : isPopular ? "gold" : "primary",
    icon: planIcons[index] ?? planIcons[planIcons.length - 1],
    popular: isPopular,
    features: [
      { text: isFree ? "Dùng miễn phí" : isYearly ? "12 tháng sử dụng" : `${tier.noMonth} tháng sử dụng`, highlight: true },
      { text: tokenText, highlight: plan.dailyTokens > 0 },
      ...(tierFeatures
        ? tierFeatures.map((code) => ({ text: FEATURE_PITCH[code] }))
        : [
            { text: "Trò chuyện với nhân vật lịch sử bằng AI" },
            { text: "Khám phá sự kiện lịch sử theo mạch học" },
            { text: "Làm quiz ôn tập sau hành trình" },
            // Sprint 9: Free accounts get exam sessions of at most 2 questions (the backend caps it).
            { text: isFree ? "Vấn đáp với nhân vật, tối đa 2 câu mỗi buổi" : "Vấn đáp và quiz không giới hạn" },
          ]),
      // A paused plan says so; an open one needs no line ("Đang mở đăng ký" read as a feature).
      ...(tier.isActive ? [] : [{ text: "Tạm ngừng đăng ký" }]),
    ],
  };
}

function PricingSkeleton() {
  return (
    <div className="grid grid-cols-1 border-t border-l border-[var(--text-primary)] md:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="min-h-[460px] border-r border-b border-[var(--text-primary)] bg-[var(--bg-surface)] p-6">
          <div className="h-5 w-28 animate-pulse bg-[var(--border-default)]" />
          <div className="mt-5 h-12 w-full animate-pulse bg-[var(--border-default)]" />
          <div className="mt-6 h-9 w-36 animate-pulse bg-[var(--border-default)]" />
          <div className="mt-7 h-11 w-full animate-pulse bg-[var(--border-default)]" />
          <div className="mt-8 space-y-3">
            {Array.from({ length: 5 }).map((__, itemIndex) => (
              <div key={itemIndex} className="h-4 w-full animate-pulse bg-[var(--border-default)]" />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function PricingPage() {
  const pageRef = useRef<HTMLDivElement>(null);
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: queryKeys.payments.tiers,
    queryFn: paymentService.getTiers,
  });

  const usingFallback = isError;

  const [cycle, setCycle] = useState<BillingCycle>("month");

  const tierPlans = useMemo(() => {
    const grouped = groupTierPlans(usingFallback ? fallbackTiers : data ?? []);
    if (!data || usingFallback || grouped.some((plan) => plan.isFree)) return grouped;
    // The tier/plan split does not sell Free, so /payments/tiers leaves it out: it still has a card here.
    const free: PaymentTier = { tierId: "free", title: "Free", amount: 0, noMonth: 1, limitedToken: 0, isActive: true };
    return [{ key: "free", title: "Free", isFree: true, monthly: free, dailyTokens: 0 }, ...grouped];
  }, [data, usingFallback]);
  const showCycleToggle = hasYearlyPlans(tierPlans);

  // A signed-in customer cannot open /register (the middleware sends them home and the plan is lost), so their
  // paid-plan buttons open the upgrade dialog on the billing tab instead; Free goes to the app home.
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);
  const signedInCustomer = isAuthenticated && role === "CUSTOMER";
  const featuresOf = usePlanFeatures();
  const plans = useMemo(() => {
    const paidPlanCount = tierPlans.filter((plan) => !plan.isFree).length;
    return tierPlans.map((plan, index) => {
      const display = planToDisplay(plan, index, paidPlanCount, cycle, featuresOf(plan.title));
      if (!signedInCustomer) return display;
      return { ...display, ctaHref: plan.isFree ? "/home" : "/profile?tab=billing&upgrade=1" };
    });
  }, [tierPlans, cycle, signedInCustomer, featuresOf]);
  const maxSaving = Math.max(0, ...tierPlans.map((plan) => yearlySavingPercent(plan) ?? 0));

  useEffect(() => {
    let ctx: ReturnType<typeof import("gsap").gsap.context> | null = null;

    const init = async () => {
      const { gsap } = await import("gsap");
      const { ScrollTrigger } = await import("gsap/ScrollTrigger");
      gsap.registerPlugin(ScrollTrigger);

      if (!pageRef.current) return;

      ctx = gsap.context(() => {
        gsap.fromTo(
          "[data-pricing-hero]",
          { y: 32, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.75, ease: "power3.out", stagger: 0.1 },
        );

        gsap.fromTo(
          "[data-pricing-card]",
          { y: 64, opacity: 0, rotateX: 7 },
          {
            y: 0,
            opacity: 1,
            rotateX: 0,
            duration: 0.8,
            ease: "power3.out",
            stagger: 0.1,
            scrollTrigger: {
              trigger: "[data-pricing-grid]",
              start: "top 78%",
            },
          },
        );

        gsap.fromTo(
          "[data-faq-item]",
          { x: -24, opacity: 0 },
          {
            x: 0,
            opacity: 1,
            duration: 0.6,
            ease: "power3.out",
            stagger: 0.08,
            scrollTrigger: {
              trigger: "[data-faq-list]",
              start: "top 82%",
            },
          },
        );
      }, pageRef);
    };

    init();
    return () => ctx?.revert();
  }, [plans.length]);

  return (
    <div ref={pageRef} className="w-full overflow-hidden">
      <section className="relative overflow-hidden pb-10 pt-8 md:pb-14 md:pt-10">
        <Container className="relative">
          <div data-pricing-hero className="flex items-center justify-between gap-4 border-b border-[var(--text-primary)] pb-3">
            {plans.length > 0 && (
              <span className="archive-label hidden sm:inline-block">{String(plans.length).padStart(2, "0")} gói</span>
            )}
          </div>

          <div className="mt-8 grid items-end gap-8 md:grid-cols-[minmax(0,1fr)_auto]">
            <div>
              <h1 data-pricing-hero className="archive-title max-w-4xl text-[clamp(34px,4.4vw,60px)]">
                Chọn gói học phù hợp
                <br />
                <em>với hành trình lịch sử của bạn</em>
              </h1>

              <p data-pricing-hero className="mt-6 max-w-2xl text-base leading-8 text-[var(--text-secondary)]">
                Mỗi gói ghi rõ giá và lượng token dành cho trò chuyện với nhân vật lịch sử, để bạn chọn đúng nhu cầu học của mình.
              </p>

              <div data-pricing-hero className="mt-8">
                <MagneticButton
                  href="/register"
                  size="lg"
                  className="rounded-sm border border-[var(--accent-gold)] text-base font-bold uppercase tracking-[0.08em]"
                >
                  Bắt đầu ngay
                </MagneticButton>
              </div>
            </div>

          </div>
        </Container>
      </section>

      <section className="relative pb-20 md:pb-28">
        <Container className="max-w-[1320px]">
          {isLoading ? (
            <PricingSkeleton />
          ) : plans.length === 0 ? (
            <div className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-8 text-center text-[var(--text-secondary)]">
              Hiện chưa có gói thanh toán đang hoạt động.
            </div>
          ) : (
            <>
              {usingFallback && (
                <div className="mb-5 rounded-sm border border-[var(--accent-gold)] bg-[var(--accent-gold-active-bg)] p-5 text-left">
                  <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                    <div>
                      <h2 className="archive-title is-plain text-[19px]">
                        Đang hiển thị bảng giá tham khảo
                      </h2>
                      <p className="mt-1 text-sm leading-6 text-[var(--text-secondary)]">
                        Chưa kết nối được API `/payments/tiers`, nên trang tạm dùng dữ liệu fallback để bạn vẫn xem được các gói.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => refetch()}
                      className="btn-line shrink-0"
                    >
                      {isFetching ? "Đang tải lại..." : "Thử tải lại API"}
                    </button>
                  </div>
                </div>
              )}

              {showCycleToggle && (
                <div className="mb-6 flex justify-center">
                  <div role="radiogroup" aria-label="Chu kỳ thanh toán" className="inline-flex border border-[var(--text-primary)]">
                    {([
                      ["month", "Theo tháng"],
                      ["year", maxSaving > 0 ? `Theo năm · tiết kiệm đến ${maxSaving}%` : "Theo năm"],
                    ] as const).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={cycle === value}
                        onClick={() => setCycle(value)}
                        className={cn(
                          "px-5 py-2.5 text-[12px] font-bold uppercase tracking-[0.08em] transition-colors",
                          cycle === value
                            ? "bg-[var(--text-primary)] text-[var(--text-inverse)]"
                            : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Ruled columns: the grid draws the top/left rules, each plan its right/bottom ones. */}
              <div
                data-pricing-grid
                className={cn(
                  "mx-auto grid grid-cols-1 border-t border-l border-[var(--text-primary)] md:grid-cols-2",
                  plans.length <= 1 && "max-w-md xl:grid-cols-1",
                  plans.length === 2 && "max-w-3xl xl:grid-cols-2",
                  plans.length === 3 && "max-w-6xl xl:grid-cols-3",
                  plans.length >= 4 && "max-w-[1320px] xl:grid-cols-4",
                )}
              >
                {plans.map((plan, idx) => {
                  const isInk = !!plan.popular;

                  return (
                    <div
                      key={plan.id}
                      data-pricing-card
                      className={cn(
                        "relative flex min-h-[520px] flex-col border-r border-b border-[var(--text-primary)] p-6 transition-colors duration-200 lg:p-8",
                        isInk
                          ? "bg-[var(--text-primary)] text-[var(--text-inverse)]"
                          : "bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]",
                      )}
                    >
                      {isInk && <div className="absolute left-0 right-0 top-0 h-[3px] bg-[var(--accent-gold)]" />}

                      <div className="mb-4 flex min-h-6 items-center justify-between gap-3">
                        <span className={cn("text-[11px] font-bold tracking-[0.12em]", isInk ? "text-[var(--accent-on-ink)]" : "text-[var(--text-tertiary)]")}>
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        {plan.badge && (
                          <span className="rounded-sm bg-[var(--accent-gold)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#FFFFFF]">
                            {plan.badge}
                          </span>
                        )}
                      </div>

                      <div className="mb-3 flex items-center gap-3">
                        <span className={isInk ? "text-[var(--accent-on-ink)]" : "text-[var(--accent-gold)]"}>{plan.icon}</span>
                        <h3 className={cn("archive-title is-plain text-[22px]", isInk && "text-[var(--text-inverse)]")}>{plan.name}</h3>
                      </div>

                      <p className={cn("min-h-[76px] text-sm leading-relaxed", isInk ? "text-[var(--text-inverse)] opacity-75" : "text-[var(--text-tertiary)]")}>{plan.description}</p>

                      <div className={cn("mb-6 mt-5 border-t pt-5", isInk ? "border-[var(--text-inverse)]/25" : "border-[var(--border-default)]")}>
                        <div className="flex items-baseline gap-1.5">
                          <span className={cn("font-display text-[40px] font-extrabold leading-none", isInk ? "text-[var(--text-inverse)]" : "text-[var(--text-primary)]")}>{plan.price}</span>
                          {plan.priceSuffix && <span className={cn("text-sm", isInk ? "text-[var(--text-inverse)] opacity-70" : "text-[var(--text-muted)]")}>{plan.priceSuffix}</span>}
                        </div>
                        <p className={cn("mt-2 text-[10px] font-bold uppercase tracking-[0.1em]", isInk ? "text-[var(--accent-on-ink)]" : "text-[var(--text-muted)]")}>
                          {plan.periodNote}
                        </p>
                      </div>

                      <MagneticButton
                        href={plan.ctaHref}
                        size="md"
                        magneticStrength={0.09}
                        className={cn(
                          "w-full justify-center rounded-sm border text-[13px] font-bold uppercase tracking-[0.08em]",
                          plan.ctaStyle === "outline" && "border-[var(--text-primary)]",
                          plan.ctaStyle === "primary" && "border-[var(--accent-gold)]",
                          plan.ctaStyle === "gold" && "border-[var(--accent-gold)] [&_span]:text-[var(--text-inverse)]!",
                        )}
                      >
                        {plan.ctaLabel}
                      </MagneticButton>

                      <ul className={cn("mt-6 border-t", isInk ? "border-[var(--text-inverse)]/25" : "border-[var(--border-default)]")}>
                        {plan.features.map((feature) => (
                          <li
                            key={feature.text}
                            className={cn("flex items-start gap-2.5 border-b py-2.5", isInk ? "border-[var(--text-inverse)]/15" : "border-[var(--border-default)]")}
                          >
                            <Check
                              className={cn(
                                "mt-0.5 h-4 w-4 flex-shrink-0",
                                feature.highlight
                                  ? isInk ? "text-[var(--accent-on-ink)]" : "text-[var(--accent-gold)]"
                                  : isInk ? "text-[var(--text-inverse)] opacity-60" : "text-[var(--text-muted)]",
                              )}
                            />
                            <span
                              className={cn(
                                "text-sm leading-relaxed",
                                isInk
                                  ? feature.highlight ? "font-semibold text-[var(--text-inverse)]" : "text-[var(--text-inverse)] opacity-80"
                                  : feature.highlight ? "font-semibold text-[var(--text-primary)]" : "text-[var(--text-secondary)]",
                              )}
                            >
                              {feature.text}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Container>
      </section>

      <section className="relative border-t border-[var(--text-primary)] py-14 md:py-20">
        <Container className="relative max-w-5xl">
          <div className="grid items-center gap-6 border border-[var(--text-primary)] bg-[var(--bg-surface)] p-6 md:grid-cols-[minmax(0,1fr)_auto] md:p-8">
            <div>
              <span className="archive-label">Dành cho trường học</span>
              <h2 className="archive-title is-plain mt-3 text-[clamp(22px,3vw,30px)]">Mua cho cả trường theo số học sinh</h2>
              <p className="mt-2 max-w-2xl text-sm leading-7 text-[var(--text-secondary)]">
                Quỹ token chung cho năm học, kho nội dung lịch sử địa phương, quản lý lớp và giáo viên. Xem giá ngay theo quy
                mô trường và gửi yêu cầu báo giá.
              </p>
            </div>
            <MagneticButton
              href="/for-schools"
              size="md"
              magneticStrength={0.09}
              className="justify-center rounded-sm border border-[var(--accent-gold)] text-[13px] font-bold uppercase tracking-[0.08em]"
            >
              Xem bảng giá trường học
            </MagneticButton>
          </div>
        </Container>
      </section>

      <section className="relative border-t border-[var(--text-primary)] py-16 md:py-24">
        <Container className="relative max-w-3xl">
          <div className="archive-heading">
            <div className="min-w-0">
              <h2 className="archive-title">Câu hỏi thường gặp</h2>
              <p>Chưa tìm được gói phù hợp? Liên hệ với chúng tôi để được tư vấn giải pháp tốt nhất.</p>
            </div>
          </div>

          <div data-faq-list className="text-left">
            {[
              {
                q: "Tôi có thể hủy gói đăng ký bất cứ lúc nào không?",
                a: "Có, bạn có thể hủy đăng ký bất cứ lúc nào. Tài khoản sẽ tiếp tục hoạt động cho đến hết chu kỳ thanh toán hiện tại.",
              },
              {
                q: "Token là gì và mỗi ngày tôi được bao nhiêu?",
                a: "Token là lượng AI bạn dùng khi trò chuyện với nhân vật lịch sử. Mỗi gói có số token mỗi ngày ghi ngay trên thẻ gói, được làm mới lúc 00:00.",
              },
              {
                q: "Tôi có thể nâng cấp hoặc hạ cấp gói không?",
                a: "Có, bạn có thể thay đổi gói bất cứ lúc nào. Phần chênh lệch sẽ được xử lý theo chính sách thanh toán hiện tại.",
              },
            ].map((faq, index) => (
              <details
                key={faq.q}
                data-faq-item
                className="group border-b border-[var(--border-strong)]"
              >
                <summary className="flex cursor-pointer select-none items-center gap-4 px-1 py-4 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:text-[var(--accent-gold)]">
                  <span className="text-[11px] font-bold tracking-[0.12em] text-[var(--text-tertiary)]">{String(index + 1).padStart(2, "0")}</span>
                  <span className="flex-1">{faq.q}</span>
                  <span className="ml-3 text-lg text-[var(--text-muted)] transition-transform duration-200 group-open:rotate-45">
                    +
                  </span>
                </summary>
                <div className="pb-4 pl-12 pr-1 text-sm leading-relaxed text-[var(--text-secondary)]">{faq.a}</div>
              </details>
            ))}
          </div>

        </Container>
      </section>
    </div>
  );
}
