/**
 * Backgrounds and speakers of the story editor and player.
 * Stories themselves are stored on the historical context (see story-repo.ts).
 */
import type { StoryBackground, StoryCharacter } from "./types";

export const STORY_BACKGROUNDS: StoryBackground[] = [
  {
    id: "river-dawn",
    name: "Hoàng hôn",
    css: "linear-gradient(180deg,#F7C98B 0%,#E58B5A 34%,#9B5A4A 50%,#2F4A5C 64%,#14232E 100%)",
  },
  {
    id: "river-night",
    name: "Xanh đêm",
    css: "radial-gradient(ellipse at 70% 20%,#3B5670 0%,transparent 45%),linear-gradient(180deg,#0E1824 0%,#1B2C3D 55%,#0A121A 100%)",
  },
  {
    id: "camp",
    name: "Ánh lửa",
    css: "radial-gradient(ellipse at 50% 85%,#E0844A 0%,#7A3A1E 30%,transparent 62%),linear-gradient(180deg,#1E1612 0%,#3A2418 60%,#140E0B 100%)",
  },
  {
    id: "battle",
    name: "Đỏ thẫm",
    css: "radial-gradient(ellipse at 30% 70%,#C2482F 0%,transparent 50%),radial-gradient(ellipse at 80% 30%,#5A2A1E 0%,transparent 55%),linear-gradient(180deg,#2A1410 0%,#16090A 100%)",
  },
  {
    id: "palace",
    name: "Đỏ son",
    css: "radial-gradient(ellipse at 50% 30%,#E8C26A 0%,transparent 55%),linear-gradient(180deg,#7A1F12 0%,#4A120B 70%,#2A0A06 100%)",
  },
  {
    id: "scroll",
    name: "Giấy dó",
    css: "radial-gradient(ellipse at 50% 50%,#F5F2EA 0%,#E2DCCF 70%,#C9BFA8 100%)",
  },
  // The site's own banner images, not of any event: no longer offered.
  { id: "banner", name: "Ảnh banner", css: "url(/banner.png) center/cover no-repeat", hidden: true },
  { id: "war", name: "Ảnh banner 2", css: "url(/war.jpg) center/cover no-repeat", hidden: true },
];

/** Plain colour backgrounds offered in the editor and to the AI (real pictures come from documents or search). */
export const COLOR_BACKGROUNDS = STORY_BACKGROUNDS.filter((b) => !b.hidden);

export const DEFAULT_BACKGROUND = "scroll";

// Speakers are the context's real characters (backend ids). They are kept in memory for the player and in
// localStorage for the editor, so a story still shows its speakers right after a reload.
const CHARACTERS_KEY = "historytalk:story-characters:v1";
const memory = new Map<string, StoryCharacter>();

function readStored(): StoryCharacter[] {
  if (typeof window === "undefined") return [];
  try {
    const list = JSON.parse(localStorage.getItem(CHARACTERS_KEY) ?? "[]");
    // "guide-…" ids are the story guide's demo speakers, stored by an older build: never real characters.
    return Array.isArray(list) ? list.filter((c) => !String(c?.id).startsWith("guide-")) : [];
  } catch {
    return [];
  }
}

/** `persist: false` keeps them for this page only (e.g. the guide's demo speaker, which is not a real character). */
export function registerCharacters(characters: StoryCharacter[], { persist = true }: { persist?: boolean } = {}) {
  for (const c of characters) memory.set(c.id, c);
  if (!persist) return;
  const byId = new Map(readStored().map((c) => [c.id, c]));
  for (const c of characters) byId.set(c.id, c);
  try {
    localStorage.setItem(CHARACTERS_KEY, JSON.stringify([...byId.values()]));
  } catch {
    // Storage full or blocked: the in-memory list still serves this page.
  }
}

/** Characters known to this page; `onlyIds` narrows to one context's cast. */
export function storyCharacters(onlyIds?: Iterable<string>): StoryCharacter[] {
  const byId = new Map(readStored().map((c) => [c.id, c]));
  for (const [id, c] of memory) byId.set(id, c);
  const all = [...byId.values()];
  if (!onlyIds) return all;
  const ids = new Set(onlyIds);
  return all.filter((c) => ids.has(c.id));
}

export function findCharacter(id: string | null | undefined) {
  if (!id) return null;
  return memory.get(id) ?? readStored().find((c) => c.id === id) ?? null;
}

/**
 * A background is a preset id, or the URL of an image: one the author uploaded, or one served by the site itself
 * ("/story/…" pictures of the guide, "/historical-images/…" pictures of the documents).
 */
export const isUploadedBackground = (id: string | null | undefined): boolean => !!id && /^((https?:)?\/\/|\/(?!\/))/.test(id);

export function findBackground(id: string | null | undefined): StoryBackground {
  if (id && isUploadedBackground(id)) return { id, name: "Ảnh tải lên", css: `#111 url("${id.replace(/"/g, "%22")}") center/cover no-repeat` };
  return STORY_BACKGROUNDS.find((b) => b.id === id) ?? STORY_BACKGROUNDS.find((b) => b.id === DEFAULT_BACKGROUND)!;
}

/** An image found in a context's documents (kept when its PDF was read with "Lưu ảnh tư liệu"). */
export type DocumentImage = { url: string; caption: string; docTitle: string };

/** Markdown images of the documents, http(s) only, each URL once. */
export function imagesInDocuments(docs: { title: string; content: string }[]): DocumentImage[] {
  const seen = new Set<string>();
  const out: DocumentImage[] = [];
  for (const doc of docs) {
    for (const m of (doc.content ?? "").matchAll(/!\[([^\]]*)\]\((\S+?)(?:\s+"[^"]*")?\)/g)) {
      const url = m[2];
      if (!/^https?:\/\//.test(url) || seen.has(url)) continue;
      seen.add(url);
      out.push({ url, caption: m[1].trim(), docTitle: doc.title });
    }
  }
  return out;
}
