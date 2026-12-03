/**
 * Features a membership tier unlocks (contract: payment-tier-feature-api-contract.md). Only customers are limited by
 * tier; every other role has them all. `GET /users/me` carries the customer's `features`; until the backend sends
 * them, the older plan rules apply (Plus: voice, Pro: video call).
 */

/** The feature catalog, in display order. */
export const FEATURE_CODES = ["VIDEO", "VISUAL_NOVEL", "CHAT", "EXAM", "VOICE", "VIDEO_CALL", "QUIZ", "MAP"] as const;
export type FeatureCode = (typeof FEATURE_CODES)[number];

export const FEATURE_LABELS: Record<FeatureCode, string> = {
  VIDEO: "Xem video",
  VISUAL_NOVEL: "Kịch bản kể chuyện",
  CHAT: "Trò chuyện",
  EXAM: "Vấn đáp",
  VOICE: "Gọi thoại",
  VIDEO_CALL: "Gọi video",
  QUIZ: "Câu đố",
  MAP: "Bản đồ",
};

export const isFeatureCode = (value: unknown): value is FeatureCode =>
  typeof value === "string" && (FEATURE_CODES as readonly string[]).includes(value);

type FeatureHolder = {
  role?: string | null;
  tierId?: string | null;
  tierTitle?: string | null;
  features?: readonly string[] | null;
};

/** The older rules, by plan name, for a backend that does not send `features` yet. */
function legacyHas(user: FeatureHolder, code: FeatureCode) {
  const plan = `${user.tierId ?? ""} ${user.tierTitle ?? ""}`.toLowerCase();
  const pro = plan.includes("pro");
  const plus = pro || plan.includes("plus");
  if (code === "VOICE") return plus;
  if (code === "VIDEO_CALL") return pro;
  return true;
}

/** Whether the signed-in user may use a feature. Signed out: no (calls, chats need an account). */
export function hasFeature(user: FeatureHolder | null | undefined, code: FeatureCode): boolean {
  if (!user) return false;
  if (user.role && user.role !== "CUSTOMER") return true;
  if (Array.isArray(user.features)) return user.features.includes(code);
  return legacyHas(user, code);
}

/** The plain message for a feature the tier lacks. */
export const featureLockedMessage = (code: FeatureCode) =>
  `Gói hiện tại của bạn chưa có tính năng ${FEATURE_LABELS[code]}. Nâng cấp gói để dùng.`;

/** A 403 `FEATURE_LOCKED` from the backend: the feature the customer's tier lacks, or null for any other error. */
export function lockedFeatureOf(error: unknown): FeatureCode | null {
  const res = (error as { response?: { status?: number; data?: { message?: string; errors?: { feature?: string } } } } | null)?.response;
  if (res?.status !== 403) return null;
  const feature = res.data?.errors?.feature ?? res.data?.message?.match(/^FEATURE_LOCKED:([A-Z_]+)/)?.[1];
  return isFeatureCode(feature) ? feature : null;
}
