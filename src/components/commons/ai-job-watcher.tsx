"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { aiAuthoringService } from "@/services/ai-authoring.service";
import { readPendingAiStories, subscribePendingAiStories } from "@/features/story/ai-pending-job";
import { clearPendingAiMap, readPendingAiMaps, subscribePendingAiMaps } from "@/features/ai/pending-map-job";

const POLL_MS = 5000;
/** Jobs already announced in this tab, so a reload or a new page does not say it twice. */
const SEEN_KEY = "historytalk:ai-jobs-announced";

type Watched = { jobId: string; kind: "story" | "map"; title: string; returnPath?: string; contextId: string };

function seen(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
function markSeen(jobId: string) {
  try {
    sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen(), jobId].slice(-50)));
  } catch {
    /* storage unavailable */
  }
}

const subscribe = (listener: () => void) => {
  const a = subscribePendingAiStories(listener);
  const b = subscribePendingAiMaps(listener);
  return () => { a(); b(); };
};
// A stable string of the pending job ids, so the hook re-renders only when the set of jobs changes.
const snapshot = () =>
  [...Object.values(readPendingAiStories()).map((j) => j.jobId), ...Object.values(readPendingAiMaps()).map((j) => j.jobId)].sort().join(",");

function watchedJobs(): Watched[] {
  return [
    ...Object.values(readPendingAiStories()).map((j) => ({ jobId: j.jobId, kind: "story" as const, title: j.contextName, returnPath: j.returnPath, contextId: j.contextId })),
    ...Object.values(readPendingAiMaps()).map((j) => ({ jobId: j.jobId, kind: "map" as const, title: j.title, returnPath: j.returnPath, contextId: j.contextId })),
  ];
}

/**
 * AI drafts (a whole story, a battle plan) take a while, so they run in the background while the author does
 * something else. This watches the jobs started in this browser and, when one ends, says so with a way back to its
 * editor, wherever the author is. On the editor's own page the editor shows the result itself, so nothing is said.
 */
export function AiJobWatcher() {
  const ids = useSyncExternalStore(subscribe, snapshot, () => "");
  const router = useRouter();

  useEffect(() => {
    if (!ids) return;
    let stopped = false;
    const check = async () => {
      const done = seen();
      for (const job of watchedJobs()) {
        if (stopped || done.has(job.jobId)) continue;
        let status: string;
        let error: string | undefined;
        try {
          ({ status, error } = await aiAuthoringService.getJob(job.jobId));
        } catch (e) {
          // Expired on the AI service: nothing left to report.
          if ((e as { response?: { status?: number } }).response?.status === 404) markSeen(job.jobId);
          continue;
        }
        if (stopped || (status !== "succeeded" && status !== "failed")) continue;
        markSeen(job.jobId);
        // Still on that editor (same page and query, e.g. the same battle): it shows the result itself.
        if (job.returnPath && `${window.location.pathname}${window.location.search}` === job.returnPath) continue;
        const what = job.kind === "story" ? "kịch bản" : "lược đồ";
        const open = job.returnPath ? { label: "Mở", onClick: () => router.push(job.returnPath!) } : undefined;
        if (status === "succeeded") {
          toast.success(`AI đã ${job.kind === "story" ? "viết" : "lập"} xong ${what}`, {
            description: `${job.title}${job.kind === "map" ? ": mở lại để đặt điểm mốc và đưa vào bản đồ." : ": mở lại để xem thử và áp dụng."}`,
            action: open,
            duration: 15000,
          });
        } else {
          // A failed battle plan is dropped here; a failed story is dropped by its editor's chip.
          if (job.kind === "map") clearPendingAiMap(job.contextId);
          toast.error(`AI chưa tạo được ${what}`, { description: error ?? job.title, action: open, duration: 10000 });
        }
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), POLL_MS);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [ids, router]);

  return null;
}
