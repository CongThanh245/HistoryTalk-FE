import { useSyncExternalStore } from "react";
import type { StoryCharacter } from "./types";

/**
 * A full-story AI job that runs while the author keeps working (or leaves the page). Kept in localStorage per
 * historical event, so reopening that story's editor picks it up again; applying the result is the author's call.
 */
export type PendingAiStory = {
  /** The story it belongs to: the editor's event id (the AI's event is usually the same). */
  storyKey: string;
  jobId: string;
  contextId: string;
  contextName: string;
  narratorId: string | null;
  /** Short image ids the AI was given ("tl1", "wm2"…) → their URL. */
  images: Record<string, string>;
  /** The event's characters, so the story's speakers show right after applying. */
  characters: StoryCharacter[];
  startedAt: number;
  /** Where the editor was opened (path + query), so the app-wide notice can lead back to it. */
  returnPath?: string;
};

const KEY = "historytalk:story-ai-jobs:v1";
const listeners = new Set<() => void>();
let cache: { raw: string | null; jobs: Record<string, PendingAiStory> } = { raw: null, jobs: {} };

/** Every pending story job (for the app-wide AiJobWatcher). */
export function readPendingAiStories(): Record<string, PendingAiStory> {
  return readAll();
}

export { subscribe as subscribePendingAiStories };

function readAll(): Record<string, PendingAiStory> {
  if (typeof window === "undefined") return {};
  const raw = window.localStorage.getItem(KEY);
  if (raw === cache.raw) return cache.jobs;
  let jobs: Record<string, PendingAiStory> = {};
  try {
    jobs = raw ? (JSON.parse(raw) as Record<string, PendingAiStory>) : {};
  } catch {
    jobs = {};
  }
  cache = { raw, jobs };
  return jobs;
}

function writeAll(jobs: Record<string, PendingAiStory>) {
  if (Object.keys(jobs).length) window.localStorage.setItem(KEY, JSON.stringify(jobs));
  else window.localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

export function savePendingAiStory(job: PendingAiStory) {
  writeAll({ ...readAll(), [job.storyKey]: job });
}

export function clearPendingAiStory(storyKey: string) {
  const { [storyKey]: _gone, ...rest } = readAll();
  writeAll(rest);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === KEY && listener();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The pending job of this event's story, or null. */
export function usePendingAiStory(storyKey: string | null | undefined): PendingAiStory | null {
  return useSyncExternalStore(
    subscribe,
    () => (storyKey ? readAll()[storyKey] ?? null : null),
    () => null,
  );
}
