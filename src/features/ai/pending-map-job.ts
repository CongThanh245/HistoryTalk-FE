import { useSyncExternalStore } from "react";

/**
 * An AI battle-plan job that keeps running while the author works elsewhere (or leaves the map editor). Kept in
 * localStorage per historical event, so reopening that battle's editor picks it up again, and the app-wide
 * watcher (AiJobWatcher) can say when it is done. Placing the landmarks and applying stay the author's call.
 */
export type PendingAiMap = {
  contextId: string;
  jobId: string;
  /** Battle name, for the "done" notice shown on other pages. */
  title: string;
  /** Where the editor was opened (path + query), to come back to it from the notice. */
  returnPath: string;
  startedAt: number;
};

const KEY = "historytalk:map-ai-jobs:v1";
const listeners = new Set<() => void>();
let cache: { raw: string | null; jobs: Record<string, PendingAiMap> } = { raw: null, jobs: {} };

export function readPendingAiMaps(): Record<string, PendingAiMap> {
  if (typeof window === "undefined") return {};
  const raw = window.localStorage.getItem(KEY);
  if (raw === cache.raw) return cache.jobs;
  let jobs: Record<string, PendingAiMap> = {};
  try {
    jobs = raw ? (JSON.parse(raw) as Record<string, PendingAiMap>) : {};
  } catch {
    jobs = {};
  }
  cache = { raw, jobs };
  return jobs;
}

function writeAll(jobs: Record<string, PendingAiMap>) {
  try {
    if (Object.keys(jobs).length) window.localStorage.setItem(KEY, JSON.stringify(jobs));
    else window.localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
  listeners.forEach((l) => l());
}

export function savePendingAiMap(job: PendingAiMap) {
  writeAll({ ...readPendingAiMaps(), [job.contextId]: job });
}

export function clearPendingAiMap(contextId: string) {
  const rest = { ...readPendingAiMaps() };
  delete rest[contextId];
  writeAll(rest);
}

export function subscribePendingAiMaps(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The pending battle-plan job of this event, or null. */
export function usePendingAiMap(contextId: string | null | undefined): PendingAiMap | null {
  return useSyncExternalStore(
    subscribePendingAiMaps,
    () => (contextId ? readPendingAiMaps()[contextId] ?? null : null),
    () => null,
  );
}
