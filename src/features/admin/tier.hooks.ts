// src/features/admin/tier.hooks.ts
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  adminTierService,
  membershipService,
  type AdminTier,
  type CreateTierPayload,
  type FeatureCode,
  type PlanPayload,
  type TierPayload,
  type UpdateTierPayload,
} from "@/services/admin.tier.service";

// Re-export types for consumers
export type { AdminTier, CreateTierPayload, UpdateTierPayload };

const TIER_KEYS = {
  all: ["admin", "tiers"] as const,
  byId: (id: string) => ["admin", "tier", id] as const,
};

/** Get all tiers */
export function useAdminTiers() {
  return useQuery({
    queryKey: TIER_KEYS.all,
    queryFn: adminTierService.listTiers,
    staleTime: 1000 * 60, // 1 minute
  });
}

/** Create a new tier */
export function useAdminCreateTier() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateTierPayload) => adminTierService.createTier(payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: TIER_KEYS.all });
      toast.success("Đã tạo gói dịch vụ");
    },
    onError: (err: unknown) => {
      const error = err as { response?: { data?: { message?: string } }; message?: string } | null;
      toast.error(error?.response?.data?.message ?? error?.message ?? "Tạo gói thất bại");
    },
  });
}

/** Update an existing tier */
export function useAdminUpdateTier() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateTierPayload }) =>
      adminTierService.updateTier(id, payload),
    onSuccess: (_data, { id }) => {
      qc.invalidateQueries({ queryKey: TIER_KEYS.all });
      qc.invalidateQueries({ queryKey: TIER_KEYS.byId(id) });
      toast.success("Đã cập nhật gói dịch vụ");
    },
    onError: (err: unknown) => {
      const error = err as { response?: { data?: { message?: string } }; message?: string } | null;
      toast.error(error?.response?.data?.message ?? error?.message ?? "Cập nhật gói thất bại");
    },
  });
}

/** Delete a tier */
export function useAdminDeleteTier() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => adminTierService.deleteTier(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: TIER_KEYS.all });
      toast.success("Đã xóa gói dịch vụ");
    },
    onError: (err: unknown) => {
      const error = err as { response?: { data?: { message?: string } }; message?: string } | null;
      toast.error(error?.response?.data?.message ?? error?.message ?? "Xóa gói thất bại");
    },
  });
}

// ─── Tier / plan / feature (tier-plan split) ─────────────────────────────────

const CATALOG_KEY = ["admin", "tier-catalog"] as const;
const FEATURES_KEY = ["admin", "features"] as const;

const errorText = (err: unknown, fallback: string) => {
  const error = err as { response?: { data?: { message?: string } }; message?: string } | null;
  return error?.response?.data?.message ?? error?.message ?? fallback;
};

/** Tiers with their plans and features, or the older flat tiers while the backend has not moved yet. */
export function useTierCatalog() {
  return useQuery({ queryKey: CATALOG_KEY, queryFn: membershipService.listCatalog, staleTime: 60_000 });
}

/** Feature names from the catalog; the page falls back to built-in names. */
export function useFeatureCatalog(enabled: boolean) {
  return useQuery({ queryKey: FEATURES_KEY, queryFn: membershipService.listFeatures, enabled, staleTime: 5 * 60_000, retry: false });
}

/** One mutation of the catalog: refreshes the tiers after it and toasts the outcome. */
function useCatalogMutation<V>(fn: (vars: V) => Promise<unknown>, success: string, failure: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: CATALOG_KEY });
      void qc.invalidateQueries({ queryKey: TIER_KEYS.all });
      toast.success(success);
    },
    onError: (err) => toast.error(errorText(err, failure)),
  });
}

export const useCreateMembershipTier = () =>
  useCatalogMutation((p: TierPayload) => membershipService.createTier(p), "Đã tạo hạng gói", "Tạo hạng gói thất bại");
export const useUpdateMembershipTier = () =>
  useCatalogMutation(({ id, payload }: { id: string; payload: TierPayload }) => membershipService.updateTier(id, payload), "Đã lưu hạng gói · áp dụng từ lần dùng kế tiếp của khách hàng", "Lưu hạng gói thất bại");
export const useSetTierFeatures = () =>
  useCatalogMutation(({ id, codes }: { id: string; codes: FeatureCode[] }) => membershipService.setFeatures(id, codes), "Đã lưu tính năng", "Lưu tính năng thất bại");
export const useDeleteMembershipTier = () =>
  useCatalogMutation((id: string) => membershipService.deleteTier(id), "Đã xóa hạng gói", "Xóa hạng gói thất bại");
export const useCreatePlan = () =>
  useCatalogMutation((p: PlanPayload) => membershipService.createPlan(p), "Đã thêm gói thời hạn", "Thêm gói thời hạn thất bại");
export const useUpdatePlan = () =>
  useCatalogMutation(({ id, payload }: { id: string; payload: PlanPayload }) => membershipService.updatePlan(id, payload), "Đã lưu gói thời hạn", "Lưu gói thời hạn thất bại");
export const useDeletePlan = () =>
  useCatalogMutation((id: string) => membershipService.deletePlan(id), "Đã xóa gói thời hạn", "Xóa gói thời hạn thất bại");
