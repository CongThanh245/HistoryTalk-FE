// src/services/admin.tier.service.ts
import { axiosClient } from "@/configs/axios.client";
import { FEATURE_CODES, type FeatureCode } from "@/features/payment/features";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface AdminTier {
  tierId: string;
  title: string;
  amount: number;
  noMonth: number;
  limitedToken: number;
  isActive: boolean;
}

export interface CreateTierPayload {
  title: string;
  amount: number;
  noMonth: number;
  limitedToken: number;
  isActive: boolean;
}

export type UpdateTierPayload = Partial<CreateTierPayload>;

// ─── Tier / plan / feature (contract: payment-tier-feature-api-contract.md) ───────────────────────────
// A tier is a rank (FREE, PLUS, PRO) with its daily tokens and features; a plan is what customers buy: a paid
// tier for 1 or 12 months at a price.

export { FEATURE_CODES, type FeatureCode };

export interface FeatureInfo {
  code: FeatureCode;
  name: string;
  description: string | null;
  displayOrder: number;
}

export interface MembershipPlan {
  planId: string;
  tierId: string;
  /** 1 or 12. */
  durationMonths: number;
  price: number;
  label: string | null;
  displayOrder: number;
  isActive: boolean;
}

export interface MembershipTier {
  tierId: string;
  code: string;
  title: string;
  /** FREE = 0. */
  level: number;
  dailyToken: number;
  isActive: boolean;
  plans: MembershipPlan[];
  features: FeatureCode[];
}

export interface TierPayload {
  code: string;
  title: string;
  level: number;
  dailyToken: number;
  isActive: boolean;
  /** Create: omitted = none. Update: omitted = unchanged, [] = none. */
  featureCodes?: FeatureCode[];
}

export interface PlanPayload {
  tierId: string;
  durationMonths: 1 | 12;
  price: number;
  label?: string | null;
  displayOrder?: number;
  isActive: boolean;
}

/** `GET /system-admin/tiers`: the tier/plan split (tiers carry `plans`), or the older flat rows until it is deployed. */
export type TierCatalog = { kind: "membership"; tiers: MembershipTier[] } | { kind: "legacy"; tiers: AdminTier[] };

export const isFreeTier = (tier: Pick<MembershipTier, "code" | "level">) => tier.code === "FREE" || tier.level === 0;

const PLAN_BASE = "/system-admin/tier-plans";
const unwrap = <T,>(res: { data: unknown }): T => ((res.data as { data?: T } | null)?.data ?? res.data) as T;

export const membershipService = {
  /** The tiers in the shape the backend serves, sorted by level (membership) or price (legacy). */
  listCatalog: async (): Promise<TierCatalog> => {
    const rows = unwrap<unknown[]>(await axiosClient.get(BASE)) ?? [];
    if (rows.some((r) => Array.isArray((r as { plans?: unknown }).plans))) {
      const tiers = (rows as MembershipTier[]).map((t) => ({
        ...t,
        plans: [...(t.plans ?? [])].sort((a, b) => a.durationMonths - b.durationMonths),
        features: t.features ?? [],
      }));
      return { kind: "membership", tiers: tiers.sort((a, b) => a.level - b.level) };
    }
    return { kind: "legacy", tiers: (rows as RawTier[]).map(toTier) };
  },
  listFeatures: async (): Promise<FeatureInfo[]> => unwrap<FeatureInfo[]>(await axiosClient.get("/system-admin/features")) ?? [],
  createTier: async (payload: TierPayload): Promise<MembershipTier> => unwrap(await axiosClient.post(BASE, payload)),
  updateTier: async (id: string, payload: TierPayload): Promise<MembershipTier> => unwrap(await axiosClient.put(`${BASE}/${id}`, payload)),
  setFeatures: async (id: string, featureCodes: FeatureCode[]): Promise<MembershipTier> =>
    unwrap(await axiosClient.put(`${BASE}/${id}/features`, { featureCodes })),
  deleteTier: async (id: string): Promise<void> => {
    await axiosClient.delete(`${BASE}/${id}`);
  },
  createPlan: async (payload: PlanPayload): Promise<MembershipPlan> => unwrap(await axiosClient.post(PLAN_BASE, payload)),
  updatePlan: async (id: string, payload: PlanPayload): Promise<MembershipPlan> => unwrap(await axiosClient.put(`${PLAN_BASE}/${id}`, payload)),
  deletePlan: async (id: string): Promise<void> => {
    await axiosClient.delete(`${PLAN_BASE}/${id}`);
  },
};

// ─── Service (older flat tiers) ──────────────────────────────────────────────

const BASE = "/system-admin/tiers";

/** `/system-admin/tiers` returns the id as `id` (gamification TierResponse); older payloads used `tierId`. */
type RawTier = Omit<AdminTier, "tierId"> & { id?: string; tierId?: string };
const toTier = ({ id, tierId, ...rest }: RawTier): AdminTier => ({ ...rest, tierId: tierId ?? id ?? "" });

export const adminTierService = {
  /** Get all tiers */
  listTiers: async (): Promise<AdminTier[]> => {
    const res = await axiosClient.get(BASE);
    return ((res.data.data ?? res.data) as RawTier[]).map(toTier);
  },

  /** Get tier by ID */
  getTierById: async (id: string): Promise<AdminTier> => {
    const res = await axiosClient.get(`${BASE}/${id}`);
    return toTier((res.data.data ?? res.data) as RawTier);
  },

  /** Create a new tier */
  createTier: async (payload: CreateTierPayload): Promise<AdminTier> => {
    const res = await axiosClient.post(BASE, payload);
    return toTier((res.data.data ?? res.data) as RawTier);
  },

  /** Update an existing tier */
  updateTier: async (id: string, payload: UpdateTierPayload): Promise<AdminTier> => {
    const res = await axiosClient.put(`${BASE}/${id}`, payload);
    return toTier((res.data.data ?? res.data) as RawTier);
  },

  /** Delete a tier */
  deleteTier: async (id: string): Promise<void> => {
    await axiosClient.delete(`${BASE}/${id}`);
  },
};
