"use client";

import type { QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { gamificationService } from "@/services/gamification.service";
import { queryKeys } from "@/shared/query-key";
import { useAuthStore } from "@/store/auth.store";

/**
 * "Chuỗi ngày học": the streak only grows through POST /users/me/daily-check-in. The web calls it after the
 * first learning activity of the day (sending a chat message, submitting a quiz, opening a historical
 * context) — not on login — so the streak counts study days.
 */

/**
 * Learners whose study days count. /users/me/daily-check-in accepts any signed-in user, but a Content Admin
 * test-chatting a character is not studying: it showed them "Chuỗi 1 ngày học" and paid check-in tokens.
 */
const CHECK_IN_ROLES = new Set(["CUSTOMER", "SCHOOL_STUDENT"]);
/** The check-in reward lands in the personal token wallet, which only customers spend (students use the school quota). */
const WALLET_ROLES = new Set(["CUSTOMER"]);

let inFlight: Promise<void> | null = null;

const localDateKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const storageKey = (uid: string) => `historytalk:study-check-in:${uid}:${localDateKey()}`;

function alreadyDoneToday(uid: string) {
  try {
    return localStorage.getItem(storageKey(uid)) === "1";
  } catch {
    return false;
  }
}

function markDoneToday(uid: string) {
  try {
    localStorage.setItem(storageKey(uid), "1");
  } catch {
    // Storage unavailable: the backend still answers alreadyCheckedInToday on the next call.
  }
}

/** Fire-and-forget: safe to call after every learning action; it checks in at most once per day. */
export function recordStudyActivity(queryClient: QueryClient) {
  const { user, isAuthenticated, updateUser } = useAuthStore.getState();
  if (!isAuthenticated || !user || !CHECK_IN_ROLES.has(user.role)) return;
  if (alreadyDoneToday(user.uid) || inFlight) return;

  inFlight = gamificationService
    .dailyCheckIn()
    .then((result) => {
      markDoneToday(user.uid);
      if (!result.alreadyCheckedInToday) {
        const usesWallet = WALLET_ROLES.has(user.role);
        const reward = usesWallet && result.rewardTokens > 0;
        // A first day with no reward says nothing new and would pop over the lesson just opened.
        if (reward || result.streakCount >= 2) {
          toast.success(`Chuỗi ${result.streakCount} ngày học liên tiếp`, {
            description: reward ? `+${result.rewardTokens.toLocaleString("vi-VN")} token thưởng điểm danh hôm nay` : undefined,
          });
        }
        if (usesWallet) updateUser({ token: result.tokenBalance });
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.gamification.today });
      queryClient.invalidateQueries({ queryKey: ["gamification", "study-days"] });
      queryClient.invalidateQueries({ queryKey: queryKeys.profile.me });
    })
    .catch((error) => {
      // Never block the learning action because of the streak.
      console.warn("Daily check-in failed", error);
    })
    .finally(() => {
      inFlight = null;
    });
}
