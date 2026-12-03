"use client";

import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { FEATURE_CODES, isFeatureCode, type FeatureCode } from "@/features/payment/features";
import { planKey } from "@/features/payment/tier-plans";
import { paymentService } from "@/services/payment.service";
import { queryKeys } from "@/shared/query-key";

/** Free is not sold, so /payments/plans leaves it out: its default features (System Admin may change them). */
const FREE_FEATURES: FeatureCode[] = ["VIDEO", "CHAT", "QUIZ", "MAP"];

/**
 * Features of a plan by its title ("plus", "PRO"), from `GET /payments/plans`. Returns null on a backend without
 * the tier/plan split, where the screens keep their older copy.
 */
export function usePlanFeatures() {
  const catalog = useQuery({
    queryKey: queryKeys.payments.plans,
    queryFn: paymentService.getPlanCatalog,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const tiers = catalog.data;
  return useCallback(
    (title: string | null | undefined): FeatureCode[] | null => {
      if (!tiers) return null;
      const key = planKey(title);
      if (key === "free" || key === "") return FREE_FEATURES;
      const tier = tiers.find((t) => planKey(t.title) === key || t.code.toLowerCase() === key);
      return tier ? FEATURE_CODES.filter((c) => tier.features.filter(isFeatureCode).includes(c)) : null;
    },
    [tiers],
  );
}

/** Whether `target` has every feature of `current` and at least one more: the only purchase allowed mid-plan. */
export const isStrictSuperset = (target: readonly string[], current: readonly string[]) =>
  current.every((c) => target.includes(c)) && target.some((t) => !current.includes(t));
