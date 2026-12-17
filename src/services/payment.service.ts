import { axiosClient } from "@/configs/axios.client";
import { fromServerPage, withServerPage } from "@/lib/utils/pagination";

// ── Types ─────────────────────────────────────────────────

export interface PaymentTier {
  tierId: string;
  title: string;
  amount: number;
  noMonth: number;
  limitedToken: number;
  isActive: boolean;
}

/** `GET /payments/plans`: paid tiers on sale with their features and 1 / 12-month plans (tier/plan split). */
export interface CatalogTier {
  tierId: string;
  code: string;
  title: string;
  level: number;
  dailyToken: number;
  isActive: boolean;
  features: string[];
  plans: { planId: string; durationMonths: number; price: number; label: string | null; isActive: boolean }[];
}

export interface CheckoutRequest {
  tierId: string;
}

export interface CheckoutResponse {
  orderId: string;
  orderCode: number;
  paymentLinkId: string;
  checkoutUrl: string;
  qrCode: string;
  /** Amount actually charged (originalAmount - upgradeCreditAmount). */
  amount: number;
  /** List price of the purchased tier. */
  originalAmount?: number;
  /** Prorated credit from the replaced paid plan; 0 for a plain purchase. */
  upgradeCreditAmount?: number;
  status: string;
  expiredAt: string;
}

/** Price preview for buying a tier; `upgrade` is true when an active paid plan is replaced. */
export interface UpgradeQuote {
  currentTierId: string | null;
  currentTierTitle: string | null;
  currentTierNoMonth: number | null;
  currentEndTime: string | null;
  targetTierId: string;
  targetTierTitle: string;
  targetTierNoMonth: number;
  originalAmount: number;
  creditAmount: number;
  amountToPay: number;
  upgrade: boolean;
  /** Tier/plan split: NEW or UPGRADE (renewals and downgrades are refused while a paid plan runs). */
  kind?: "NEW" | "UPGRADE";
  targetPlanId?: string;
  targetTierCode?: string;
  startTime?: string;
}

export interface PayosReturnRequest {
  code: string;
  id: string;
  cancel: boolean;
  status: string;
  orderCode: number;
}

export interface PayosReturnResponse {
  orderCode: number;
  resolvedStatus: string;
  message: string;
}

export interface PaymentHistoryItem {
  orderId: string;
  orderCode: number;
  tierId: string;
  tierTitle: string;
  amount: number;
  status: string;
  paymentLinkId: string;
  createdAt: string;
  paidAt: string | null;
  expiredAt: string;
  userId?: string;
  userName?: string;
  userEmail?: string;
}

export interface PaymentHistoryPage {
  content: PaymentHistoryItem[];
  totalElements: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

/**
 * One row per plan of the catalog, in the shape the plan screens use: the id is the plan id (what checkout and
 * the upgrade quote take), the title is the tier's, the daily tokens are the tier's. Inactive tiers and plans,
 * and plans without a price or duration, are left out.
 */
export function catalogToPaymentTiers(catalog: CatalogTier[]): PaymentTier[] {
  return catalog
    .filter((tier) => tier.isActive !== false)
    .flatMap((tier) =>
      (tier.plans ?? [])
        .filter((plan) => plan.isActive !== false && plan.price != null && plan.durationMonths > 0)
        .map((plan) => ({
          tierId: plan.planId,
          title: tier.title,
          amount: plan.price,
          noMonth: plan.durationMonths,
          limitedToken: tier.dailyToken ?? 0,
          isActive: true,
        })),
    );
}

// ── Service ──────────────────────────────────────────────

export const paymentService = {
  /** Plans on sale, one row per plan (id = planId), from the `GET /payments/plans` catalog. */
  getTiers: async (): Promise<PaymentTier[]> => {
    const res = await axiosClient.get("/payments/plans");
    return catalogToPaymentTiers(res.data.data ?? []);
  },

  /** Previews the price of a tier, deducting the unused part of an active paid plan. Creates no order. */
  getUpgradeQuote: async (tierId: string): Promise<UpgradeQuote> => {
    const res = await axiosClient.get("/payments/upgrade-quote", { params: { tierId } });
    return res.data.data;
  },

  /** Paid tiers with their features; 404 on a backend without the tier/plan split. */
  getPlanCatalog: async (): Promise<CatalogTier[]> => {
    const res = await axiosClient.get("/payments/plans");
    return res.data.data ?? [];
  },

  /** `id` is the plan (the ids getTiers returns are plan ids): sent as `planId`, and as the older `tierId`. */
  checkout: async (tierId: string): Promise<CheckoutResponse> => {
    const res = await axiosClient.post("/payments/checkout", { planId: tierId, tierId });
    return res.data.data;
  },

  getHistory: async (params?: { status?: string; userId?: string; page?: number; size?: number }): Promise<PaymentHistoryPage> => {
    const res = await axiosClient.get("/payments/history", { params: withServerPage(params) });
    return { ...res.data.data, currentPage: fromServerPage(res.data.data?.currentPage) };
  },

  notifyReturn: async (payload: PayosReturnRequest): Promise<PayosReturnResponse> => {
    const res = await axiosClient.post("/payments/payos/return", payload);
    return res.data.data;
  },

  /** Customer view their own payment history (array response, no pagination) */
  getMyHistory: async (): Promise<PaymentHistoryItem[]> => {
    const res = await axiosClient.get("/payments/me");
    return res.data.data ?? [];
  },
};
