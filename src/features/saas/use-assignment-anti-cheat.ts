"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  assignmentService,
  type AntiCheatEventType,
  type AntiCheatSummary,
} from "@/services/assignment.service";

const GRACE_PERIOD_MS = 2_000;
const HEARTBEAT_INTERVAL_SECONDS = 10;

export interface UseAssignmentAntiCheatOptions {
  assignmentId: string | undefined;
  enabled: boolean;
  initialViolationCount?: number;
  initialTotalAwaySeconds?: number;
  onViolationLogged?: (summary: AntiCheatSummary) => void;
}

/**
 * Giam sat chuyen tab / roi cua so trong luc lam bai tap:
 * - Cho phep tab ra ngoai <= 2 giay (khong ghi log).
 * - Neu roi man hinh > 2 giay -> ghi log + tong thoi gian tinh tu luc bat dau roi tab (leftAt).
 */
export function useAssignmentAntiCheat({
  assignmentId,
  enabled,
  initialViolationCount = 0,
  initialTotalAwaySeconds = 0,
  onViolationLogged,
}: UseAssignmentAntiCheatOptions) {
  const [awayState, setAwayState] = React.useState(false);
  const [loggedCount, setLoggedCount] = React.useState(0);
  const [loggedAwaySeconds, setLoggedAwaySeconds] = React.useState(0);

  const leftAtRef = React.useRef<number | null>(null);
  const eventTypeRef = React.useRef<AntiCheatEventType>("TAB_SWITCH");
  const onLoggedRef = React.useRef(onViolationLogged);

  React.useEffect(() => {
    onLoggedRef.current = onViolationLogged;
  }, [onViolationLogged]);

  React.useEffect(() => {
    if (!enabled || !assignmentId) {
      leftAtRef.current = null;
      return;
    }

    const markLeft = (type: AntiCheatEventType) => {
      if (leftAtRef.current !== null) {
        // Uu tien TAB_SWITCH neu tab thuc su hidden
        if (type === "TAB_SWITCH") eventTypeRef.current = "TAB_SWITCH";
        return;
      }
      leftAtRef.current = Date.now();
      eventTypeRef.current = type;
      setAwayState(true);
    };

    const flushReturn = () => {
      const leftAtMs = leftAtRef.current;
      if (leftAtMs === null) return;
      leftAtRef.current = null;
      setAwayState(false);

      const returnedAtMs = Date.now();
      const awayDurationMs = returnedAtMs - leftAtMs;
      if (awayDurationMs <= GRACE_PERIOD_MS) return;

      const awaySec = Math.max(2, Math.round(awayDurationMs / 1000));
      const payload = {
        eventType: eventTypeRef.current,
        leftAt: new Date(leftAtMs).toISOString(),
        returnedAt: new Date(returnedAtMs).toISOString(),
        awayDurationMs,
      };

      void assignmentService
        .logAntiCheatEvent(assignmentId, payload)
        .then((summary) => {
          if (summary?.logged) {
            setLoggedCount(summary.tabSwitchCount);
            setLoggedAwaySeconds(summary.totalAwaySeconds);
            onLoggedRef.current?.(summary);
            // A short title, the details below it: the whole sentence in bold read like a wall of text.
            toast.warning(`Bạn đã rời màn hình bài làm ${awaySec} giây`, {
              description: `Lần thứ ${summary.tabSwitchCount}. Giáo viên sẽ xem lại báo cáo này.`,
              duration: 5000,
            });
          }
        })
        .catch(() => {
          // Khong lam gian doan bai lam neu mang chap chon
        });
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        markLeft("TAB_SWITCH");
      } else {
        flushReturn();
      }
    };

    const handleBlur = () => {
      markLeft(document.hidden ? "TAB_SWITCH" : "WINDOW_BLUR");
    };

    const handleFocus = () => {
      if (!document.hidden) {
        flushReturn();
      }
    };

    const handlePageHide = () => {
      const leftAtMs = leftAtRef.current;
      if (leftAtMs === null) return;
      const nowMs = Date.now();
      const awayDurationMs = nowMs - leftAtMs;
      if (awayDurationMs <= GRACE_PERIOD_MS) return;
      leftAtRef.current = null;
      assignmentService.logAntiCheatEventKeepalive(assignmentId, {
        eventType: "PAGE_LEAVE",
        leftAt: new Date(leftAtMs).toISOString(),
        returnedAt: null,
        awayDurationMs,
      });
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("focus", handleFocus);
    window.addEventListener("pagehide", handlePageHide);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [assignmentId, enabled]);

  return {
    isAway: enabled ? awayState : false,
    violationCount: Math.max(loggedCount, initialViolationCount),
    totalAwaySeconds: Math.max(loggedAwaySeconds, initialTotalAwaySeconds),
  };
}

export interface UseCourseraReadingTimerOptions {
  assignmentId: string | undefined;
  initialSeconds: number | null | undefined;
  active: boolean;
}

/**
 * Dong ho dem thoi gian doc bai kieu Coursera:
 * - Tab ra ngoai hoac mat focus -> ngung dem ngay lap tuc (0ms delay).
 * - Gui heartbeat dinh ky 10s (va ngay khi tam dung) de server xac thuc & luu tien do.
 */
export function useCourseraReadingTimer({
  assignmentId,
  initialSeconds,
  active,
}: UseCourseraReadingTimerOptions) {
  const safeInitial = Math.max(0, initialSeconds ?? 0);
  const [liveSeconds, setLiveSeconds] = React.useState(safeInitial);
  const [pausedState, setPausedState] = React.useState(false);

  const pendingDeltaRef = React.useRef(0);
  const flushingRef = React.useRef(false);

  const flushHeartbeat = React.useCallback(async () => {
    if (!assignmentId || !active || flushingRef.current) return;
    const delta = pendingDeltaRef.current;
    if (delta <= 0) return;

    pendingDeltaRef.current = 0;
    flushingRef.current = true;
    try {
      const resp = await assignmentService.recordReadingHeartbeat(assignmentId, delta);
      if (typeof resp?.readingDurationSeconds === "number") {
        setLiveSeconds(resp.readingDurationSeconds);
      }
    } catch {
      // Tra lai delta de thu gui o nhip sau neu mang loi tam thoi
      pendingDeltaRef.current = Math.min(20, pendingDeltaRef.current + delta);
    } finally {
      flushingRef.current = false;
    }
  }, [assignmentId, active]);

  React.useEffect(() => {
    if (!active || !assignmentId) {
      return;
    }

    const computePaused = () => document.hidden || !document.hasFocus();

    const syncPauseState = () => {
      const nowPaused = computePaused();
      setPausedState(nowPaused);
      if (nowPaused && pendingDeltaRef.current > 0) {
        void flushHeartbeat();
      }
    };

    document.addEventListener("visibilitychange", syncPauseState);
    window.addEventListener("blur", syncPauseState);
    window.addEventListener("focus", syncPauseState);

    const intervalId = window.setInterval(() => {
      if (computePaused()) {
        setPausedState(true);
        return;
      }
      setPausedState(false);
      setLiveSeconds((prev) => Math.max(prev, safeInitial) + 1);
      pendingDeltaRef.current += 1;
      if (pendingDeltaRef.current >= HEARTBEAT_INTERVAL_SECONDS) {
        void flushHeartbeat();
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", syncPauseState);
      window.removeEventListener("blur", syncPauseState);
      window.removeEventListener("focus", syncPauseState);
      if (pendingDeltaRef.current > 0) {
        void flushHeartbeat();
      }
    };
  }, [active, assignmentId, safeInitial, flushHeartbeat]);

  const consumePendingDelta = React.useCallback(() => {
    const delta = pendingDeltaRef.current;
    pendingDeltaRef.current = 0;
    return delta;
  }, []);

  return {
    elapsedSeconds: Math.max(liveSeconds, safeInitial),
    isPaused: active ? pausedState : false,
    consumePendingDelta,
  };
}
