"use client";

import { useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowRightIcon, CheckIcon, CrownIcon, SchoolIcon, SparklesIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryKeys } from "@/shared/query-key";
import { paymentService, type PaymentTier, type UpgradeQuote } from "@/services/payment.service";
import { getApiErrorMessage } from "@/lib/utils/api-error";
import { toast } from "sonner";
import { useAuthStore } from "@/store/auth.store";
import { useRouter } from "next/navigation";
import { useProfile } from "@/features/profile/hooks";
import { useEntitlements } from "@/features/saas/entitlements";
import { FEATURE_LABELS, type FeatureCode } from "@/features/payment/features";
import { isStrictSuperset, usePlanFeatures } from "@/features/payment/use-plan-features";
import {
  canUpgradeTo,
  formatVnd,
  groupTierPlans,
  planRank,
  hasYearlyPlans,
  tierForCycle,
  withFreePlan,
  yearlySavingPercent,
  type BillingCycle,
  type TierPlan,
} from "@/features/payment/tier-plans";

function getTierFeatureSummary(planKey: string, features: FeatureCode[] | null): string {
  if (features) return features.map((f) => FEATURE_LABELS[f]).join(", ") || "—";
  if (planKey.includes("pro")) return "Nội dung, chat, call, video call, quiz";
  if (planKey.includes("plus")) return "Nội dung, chat, call, quiz";
  return "Nội dung, chat, quiz";
}

/** Backend 400 messages for upgrades are English; show them in Vietnamese. */
function upgradeErrorMessage(error: unknown, fallback: string): string {
  const message = getApiErrorMessage(error, fallback);
  if (message.startsWith("You can only upgrade")) {
    return "Chỉ có thể nâng lên gói cao hơn, hoặc gói dài hơn cùng hạng với gói hiện tại.";
  }
  if (message.includes("already covers")) {
    return "Số tiền quy đổi từ gói hiện tại đã đủ trả gói này. Vui lòng chọn gói dài hơn.";
  }
  if (message === "Tier is inactive or deleted") return "Gói này hiện không còn được bán.";
  return message;
}

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });
}

function cycleLabel(noMonth: number | null | undefined): string {
  if (!noMonth) return "";
  return noMonth >= 12 ? ` (${noMonth / 12 === 1 ? "năm" : `${noMonth / 12} năm`})` : ` (${noMonth} tháng)`;
}

function TierCard({
  plan,
  cycle,
  index,
  featured,
  onCheckout,
  loadingId,
  currentTierId,
  currentTier,
  featuresOf,
}: {
  plan: TierPlan;
  cycle: BillingCycle;
  index: number;
  /** The recommended plan, set as an ink block: the cheapest paid one. */
  featured: boolean;
  onCheckout: (tierId: string) => void;
  loadingId: string | null;
  currentTierId: string | null;
  /** The account's tier row when it is one of the listed tiers. */
  currentTier: PaymentTier | undefined;
  /** Features of a plan by title; null on a backend without tier features. */
  featuresOf: (title: string | null | undefined) => FeatureCode[] | null;
}) {
  const tier = tierForCycle(plan, cycle)!;
  const isFeatured = featured;
  const isLoading = loadingId === tier.tierId;
  const isFree = plan.isFree;
  const isYearly = tier.noMonth >= 12;
  const saving = isYearly ? yearlySavingPercent(plan) : null;
  const hasPaidPlan = !!currentTier && currentTier.amount > 0;
  const isCurrent = currentTierId ? currentTierId === tier.tierId : isFree;
  const features = featuresOf(plan.title);
  const currentFeatures = hasPaidPlan ? featuresOf(currentTier?.title) : null;
  // Tier features known: while a paid plan runs, only a tier with more features can be bought (no renewing ahead).
  const blockedByFeatures =
    hasPaidPlan && !isCurrent && !isFree && features && currentFeatures && !isStrictSuperset(features, currentFeatures)
      ? planRank(currentTier?.title) === planRank(tier.title)
        ? "Mua lại khi gói hiện tại hết hạn"
        : "Đã bao gồm trong gói hiện tại"
      : null;
  // Free is always included; paid plans follow the backend's upgrade rules (no downgrades).
  const blockedLabel = isCurrent
    ? "Gói hiện tại"
    : isFree
      ? hasPaidPlan
        ? "Đã bao gồm"
        : "Gói hiện tại"
      : blockedByFeatures
        ? blockedByFeatures
      : !canUpgradeTo(currentTier, tier)
        ? planRank(currentTier?.title) === planRank(tier.title)
          ? "Đang dùng gói dài hơn"
          : "Đã bao gồm trong gói hiện tại"
        : null;

  const rows: [string, string][] = [
    ["Thời hạn", isFree ? "Miễn phí" : `${tier.noMonth} tháng`],
    ["Token AI", plan.dailyTokens > 0 ? `${plan.dailyTokens.toLocaleString("vi-VN")}/ngày` : "Theo hạn mức miễn phí"],
    ["Tính năng", getTierFeatureSummary(plan.key, features)],
  ];

  return (
    <section
      className={`upgrade-pro-card upgrade-pro-card-${index} ${isFeatured ? "is-featured" : ""}`}
    >
      <div className="upgrade-pro-card-head">
        <CrownIcon className="size-5" />
        <div>
          <h3>{plan.title}</h3>
          <p>{isFree ? "Miễn phí" : saving ? `Tiết kiệm ${saving}% so với trả theo tháng` : `${tier.noMonth} tháng sử dụng`}</p>
        </div>
      </div>

      <div className="upgrade-pro-price">
        <span>{formatVnd(tier.amount)}</span>
        {!isFree && <small>{isYearly ? "/năm" : "/tháng"}</small>}
      </div>

      {blockedLabel ? (
        <div
          className={`upgrade-pro-action is-current cursor-default pointer-events-none ${isFeatured ? "is-featured" : ""}`}
        >
          {blockedLabel}
        </div>
      ) : (
        <button
          type="button"
          disabled={isLoading}
          onClick={() => onCheckout(tier.tierId)}
          className={`upgrade-pro-action ${isFeatured ? "is-featured" : ""} ${isLoading ? "opacity-70 cursor-wait" : "opacity-100 cursor-pointer"}`}
        >
          {isLoading ? "Đang xử lý..." : hasPaidPlan ? "Nâng cấp" : "Đăng ký ngay"}
        </button>
      )}

      <div className="upgrade-pro-features">
        {rows.map(([label, value]) => (
          <div key={label} className="upgrade-pro-feature">
            <span>{label}</span>
            <strong>
              {value}
              {isFeatured ? (
                <SparklesIcon className="size-3.5" />
              ) : (
                <CheckIcon className="size-3.5" />
              )}
            </strong>
          </div>
        ))}
      </div>
    </section>
  );
}

function SkeletonCard({ index }: { index: number }) {
  return (
    <section className={`upgrade-pro-card upgrade-pro-card-${index} opacity-60`}>
      <div className="upgrade-pro-card-head">
        <CrownIcon className="size-5 text-[var(--border-strong)]" />
        <div className="flex-1">
          <div className="h-[18px] w-[60%] bg-[var(--border-default)] rounded-sm mb-2" />
          <div className="h-3.5 w-[80%] bg-[var(--border-default)] rounded-sm" />
        </div>
      </div>
      <div className="h-10 w-1/2 bg-[var(--border-default)] rounded-sm mt-7" />
      <div className="h-11 bg-[var(--border-default)] rounded-sm mt-[22px]" />
    </section>
  );
}

interface UpgradeProDialogProps {
  children?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function UpgradeProDialog({
  children,
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
}: UpgradeProDialogProps) {
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [cycle, setCycle] = useState<BillingCycle>("month");
  const [localOpen, setLocalOpen] = useState(false);
  // School accounts never buy plans: the dialog stays closed and the trigger explains who to ask.
  const entitlements = useEntitlements();
  const isSchoolAccount = entitlements.mode === "B2B";
  const open = !isSchoolAccount && (controlledOpen !== undefined ? controlledOpen : localOpen);
  const setOpen = controlledOnOpenChange !== undefined ? controlledOnOpenChange : setLocalOpen;
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const router = useRouter();
  const { data: profile } = useProfile();
  const featuresOf = usePlanFeatures();

  const { data: tiers, isLoading } = useQuery({
    queryKey: queryKeys.payments.tiers,
    queryFn: paymentService.getTiers,
    enabled: open,
  });

  const [quote, setQuote] = useState<UpgradeQuote | null>(null);
  const currentTierId = profile?.tierId ?? null;
  const currentTier = tiers?.find((t) => t.tierId === currentTierId);
  const hasPaidPlan = !!currentTier && currentTier.amount > 0;

  const checkoutMutation = useMutation({
    mutationFn: (tierId: string) => paymentService.checkout(tierId),
    onSuccess: (data) => {
      window.location.href = data.checkoutUrl;
    },
    onError: (error) => {
      toast.error(upgradeErrorMessage(error, "Không thể tạo đơn thanh toán. Vui lòng thử lại."));
      setLoadingId(null);
    },
  });

  // Mid-period upgrade: show the prorated price before sending the user to PayOS.
  const quoteMutation = useMutation({
    mutationFn: (tierId: string) => paymentService.getUpgradeQuote(tierId),
    onSuccess: (data) => {
      setLoadingId(null);
      if (data.upgrade) {
        setQuote(data);
        return;
      }
      setLoadingId(data.targetTierId);
      checkoutMutation.mutate(data.targetTierId);
    },
    onError: (error) => {
      toast.error(upgradeErrorMessage(error, "Không thể tính giá nâng cấp. Vui lòng thử lại."));
      setLoadingId(null);
    },
  });

  const handleTriggerClick = () => {
    if (isSchoolAccount) {
      toast.info(entitlements.upgradeHint);
      return;
    }
    if (!isAuthenticated) {
      toast.error("Vui lòng đăng nhập để nâng cấp Pro.", {
        action: {
          label: "Đăng nhập",
          onClick: () => router.push("/login"),
        },
      });
      return;
    }
    setOpen(true);
  };

  const handleCheckout = (tierId: string) => {
    setLoadingId(tierId);
    if (hasPaidPlan) quoteMutation.mutate(tierId);
    else checkoutMutation.mutate(tierId);
  };

  const confirmUpgrade = () => {
    if (!quote) return;
    setLoadingId(quote.targetTierId);
    checkoutMutation.mutate(quote.targetTierId);
  };

  const isRedirecting = !!quote && checkoutMutation.isPending;

  const plans = tiers ? withFreePlan(groupTierPlans(tiers)) : [];
  const featuredKey = plans.find((plan) => !plan.isFree)?.key;

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuote(null);
        setOpen(next);
      }}
    >
      {children && (
        <div onClick={handleTriggerClick} className="contents">
          {children}
        </div>
      )}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="upgrade-pro-overlay" />
        <DialogPrimitive.Content className="upgrade-pro-content">
          <DialogPrimitive.Title className="sr-only">Nâng cấp HistoryTalk Pro</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Bảng so sánh các gói nâng cấp của HistoryTalk.
          </DialogPrimitive.Description>

          <div className="upgrade-pro-brand">HistoryTalk</div>

          <DialogPrimitive.Close className="upgrade-pro-close" aria-label="Đóng">
            <XIcon className="size-5" />
          </DialogPrimitive.Close>

          {hasYearlyPlans(plans) && (
            <div role="radiogroup" aria-label="Chu kỳ thanh toán" className="mx-auto mt-[60px] flex w-fit border border-[var(--border-strong)]">
              {([
                ["month", "Theo tháng"],
                ["year", "Theo năm"],
              ] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={cycle === value}
                  onClick={() => setCycle(value)}
                  className={`px-4 py-2 text-xs font-bold uppercase tracking-[0.08em] transition-colors ${
                    cycle === value
                      ? "bg-[var(--text-primary)] text-[var(--text-inverse)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className={`upgrade-pro-grid ${hasYearlyPlans(plans) ? "mt-8" : "mt-[60px]"}`}>
            {isLoading
              ? [0, 1, 2].map((i) => <SkeletonCard key={i} index={i} />)
              : plans.map((plan, index) => (
                  <TierCard
                    key={plan.key}
                    plan={plan}
                    cycle={cycle}
                    index={index}
                    featured={plan.key === featuredKey}
                    onCheckout={handleCheckout}
                    loadingId={loadingId}
                    currentTierId={currentTierId}
                    currentTier={currentTier}
                    featuresOf={featuresOf}
                  />
                ))}
          </div>

          {open && quote && (
            <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/50 p-4">
              <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="upgrade-quote-title"
                className="w-full max-w-[440px] rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)] shadow-xl"
              >
                <h3 id="upgrade-quote-title" className="text-lg font-bold">
                  Nâng cấp lên {quote.targetTierTitle}
                  {cycleLabel(quote.targetTierNoMonth)}
                </h3>
                <p className="mt-2 text-sm text-[var(--text-secondary)]">
                  Phần chưa dùng của gói {quote.currentTierTitle}
                  {cycleLabel(quote.currentTierNoMonth)} (hết hạn {formatDateTime(quote.currentEndTime)}) được quy đổi
                  và trừ vào giá gói mới. Gói mới bắt đầu ngay khi thanh toán thành công.
                </p>

                <dl className="mt-5 grid gap-2 border-y border-[var(--border-default)] py-4 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--text-secondary)]">Giá gói mới</dt>
                    <dd>{formatVnd(quote.originalAmount)}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--text-secondary)]">Quy đổi từ gói hiện tại</dt>
                    <dd>−{formatVnd(quote.creditAmount)}</dd>
                  </div>
                  <div className="flex justify-between gap-4 pt-2 text-base font-bold">
                    <dt>Cần thanh toán</dt>
                    <dd className="text-[var(--accent-gold)]">{formatVnd(quote.amountToPay)}</dd>
                  </div>
                </dl>
                <p className="mt-3 text-xs text-[var(--text-tertiary)]">
                  Số tiền lúc thanh toán có thể chênh vài đồng vì phần quy đổi được tính lại theo thời điểm tạo đơn.
                </p>

                <div className="mt-6 flex justify-end gap-3">
                  <button
                    type="button"
                    disabled={isRedirecting}
                    onClick={() => setQuote(null)}
                    className="h-10 rounded-sm border border-[var(--border-strong)] px-4 text-sm font-semibold hover:bg-[var(--bg-elevated)] disabled:opacity-60"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    disabled={isRedirecting}
                    onClick={confirmUpgrade}
                    className="h-10 rounded-sm bg-[var(--accent-gold)] px-4 text-sm font-bold text-white hover:bg-[var(--accent-bronze)] disabled:cursor-wait disabled:opacity-70"
                  >
                    {isRedirecting ? "Đang chuyển tới PayOS..." : "Thanh toán"}
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* Schools buy one plan for everyone; individual plans are not the way for them. */}
          <Link
            href="/for-schools"
            onClick={() => setOpen(false)}
            className="mx-auto mt-8 flex max-w-[1040px] items-center justify-between gap-4 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-4 text-sm transition-colors hover:border-[var(--accent-gold)]"
          >
            <span className="flex items-center gap-4">
              <SchoolIcon className="h-5 w-5 shrink-0 text-[var(--accent-gold)]" aria-hidden="true" />
              <span>
                <strong className="block text-[var(--text-primary)]">Dành cho trường học</strong>
                <span className="mt-1 block text-xs text-[var(--text-secondary)]">
                  Mua cho cả trường theo số học sinh, xem giá ngay và gửi yêu cầu báo giá.
                </span>
              </span>
            </span>
            <ArrowRightIcon className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
          </Link>

          <footer className="upgrade-pro-foot">
            <p>Thanh toán an toàn qua PayOS · Chuyển khoản ngân hàng & QR</p>
            <div>
              <span>FAQ</span>
              <span>Chính sách riêng tư</span>
              <span>Điều khoản dịch vụ</span>
            </div>
          </footer>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
