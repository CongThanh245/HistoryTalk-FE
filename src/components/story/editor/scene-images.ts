import type { AiStoryDraft } from "@/features/story/ai-draft";
import { isUploadedBackground } from "@/features/story/story-assets";
import { searchCommons, type CommonsImage } from "./background-search";

/** "Bạch Đằng" → "Bach Dang": Wikimedia's English titles have no Vietnamese marks. */
const plainLatin = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");

/** The event's year, from its name ("Trận Bạch Đằng (938)"). */
const yearOf = (s: string) => Number(/\b(\d{3,4})\b/.exec(s)?.[1] ?? 0) || null;

/** Places of today that share an old battle's name (a stadium, a park, a street…). */
const MODERN_PLACE =
  /\b(stadium|park|street|station|bridge|quay|market|hotel|district|school|university|airport|apartment|building|lakeview|RVNS)\b|sân vận động|công viên|nhà khách|chợ |phố |đường |bến |trường /i;

/** Pictures that show the past even when made today: art, maps, relics, temples, statues, reenactments. */
const OF_THE_PAST =
  /painting|drawing|illustration|engraving|woodcut|print|artwork|art |map|museum|artifact|artefact|relic|archaeolog|temple|pagoda|shrine|tomb|citadel|statue|monument|memorial|stele|diorama|model|reenact|stake|tranh|bản đồ|bảo tàng|di tích|đền|chùa|lăng|tượng|bia|domination|dynasty|battles? |history of|historic|heritage|ancient|mountain pass|\bgate\b|quan\b/i;

/**
 * Wide pictures only, of the event's time: files dated decades after the event ("Bến Bạch Đằng 2022"), Flickr
 * uploads (named by a photo number) and, for older events, places of today are someone's recent photos.
 */
function usable(img: CommonsImage, eventYear: number | null): boolean {
  if (img.width < 800 || img.width < img.height * 1.15) return false;
  if (/\(\d{8,}\)/.test(img.title)) return false;
  const years = [...img.title.matchAll(/\b(1[5-9]\d{2}|20\d{2})\b/g)].map((m) => Number(m[1]));
  if (eventYear && years.some((y) => y > eventYear + 30)) return false;
  if ((!eventYear || eventYear < 1900) && MODERN_PLACE.test(img.title)) return false;
  // An older event: a photo taken in modern times only fits if it shows a trace of the past (a temple, a
  // museum piece, a painting of it); a street or a town of today does not, whatever its title.
  if ((!eventYear || eventYear < 1900) && img.madeYear && img.madeYear >= 1900 && !OF_THE_PAST.test(`${img.title} ${img.categories}`)) return false;
  return true;
}

async function search(query: string, limit: number): Promise<CommonsImage[]> {
  return searchCommons(query, AbortSignal.timeout(8000), limit).catch(() => []);
}

/**
 * Pictures for the AI to set scenes with, found on Wikimedia Commons: by the event's name (plain Latin with its
 * year, which finds the English-titled paintings and models, then Vietnamese) and the storyteller's name. Named by
 * their file title, which is what the AI chooses by. A failing search offers none.
 */
export async function findSceneImages(contextName: string, narratorName: string): Promise<{ url: string; name: string }[]> {
  const event = contextName.split(/\s+[-–(:]/)[0].trim();
  if (!event) return [];
  const year = yearOf(contextName);
  const bare = event.replace(/^(trận|chiến thắng|chiến dịch|khởi nghĩa)\s+/i, "");
  // Other places in the name ("Trận Chi Lăng - Xương Giang (1427)" → "Xương Giang").
  const others = contextName
    .replace(/\(.*?\)/g, "")
    .split(/\s+[-–]\s+/)
    .slice(1)
    .map((s) => s.trim())
    .filter(Boolean);
  const queries = [
    year ? `${plainLatin(bare)} ${year}` : plainLatin(bare),
    event,
    // Without the year too: few files of an old battle carry it (the site's relics, its gate, a museum piece).
    year && plainLatin(bare),
    ...others.map(plainLatin),
    narratorName && `${narratorName} ${bare}`,
  ].filter(Boolean) as string[];
  const results = await Promise.all([...new Set(queries)].map((q) => search(q, 12)));
  const seen = new Set<string>();
  return results
    .flat()
    .filter((img) => usable(img, year) && !seen.has(img.url) && !!seen.add(img.url))
    .slice(0, 12)
    .map((img) => ({ url: img.url, name: img.title }));
}

/** "Bạch Đằng" → "bachdang", to compare names however a file title spaces or marks them. */
const squash = (s: string) => plainLatin(s).toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The AI's scene words, then shorter versions of them (Wikimedia only returns files matching every word). A
 * shortened search drifts ("Southern Han war" finds war memoirs), so its picture must name the event or a person
 * of it.
 */
async function searchScene(query: string, eventYear: number | null, used: Set<string>, anchors: string[]): Promise<string | null> {
  const words = query.split(/\s+/).filter(Boolean);
  const tries = [...new Set([words.join(" "), words.slice(0, 3).join(" "), words.slice(0, 2).join(" ")])].filter(Boolean);
  for (const [i, q] of tries.entries()) {
    const img = (await search(q, 8)).find(
      (c) => usable(c, eventYear) && !used.has(c.url) && (i === 0 || anchors.some((a) => squash(c.title).includes(a))),
    );
    if (img) return img.url;
  }
  return null;
}

/**
 * Steps where the AI described the scene ("sceneQuery") but had no picture for it (kept the previous scene or
 * used a plain colour) get the first fitting Wikimedia picture for those words, else an unused picture of the event
 * (`pool`); pictures are not repeated.
 */
export async function fillSceneImages(
  draft: AiStoryDraft,
  contextName: string,
  people: string[] = [],
  /** The event's pictures offered to the AI: a scene whose own words find nothing gets one it has not used. */
  pool: string[] = [],
): Promise<AiStoryDraft> {
  const year = yearOf(contextName);
  const event = contextName.split(/\s+[-–(:]/)[0].trim().replace(/^(trận|chiến thắng|chiến dịch|khởi nghĩa)\s+/i, "");
  const anchors = [event, ...people].map(squash).filter((a) => a.length >= 4);
  const wanted = draft.steps.filter(
    (st): st is Extract<AiStoryDraft["steps"][number], { type: "line" }> =>
      st.type === "line" && !!st.sceneQuery && !isUploadedBackground(st.background),
  );
  if (!wanted.length) return draft;
  const used = new Set(draft.steps.flatMap((st) => (st.type === "line" && st.background ? [st.background] : [])));
  const picked = new Map<string, string>();
  // One scene at a time (Wikimedia limits bursts of requests), at most 8 scenes per draft.
  for (const st of wanted.slice(0, 8)) {
    const url = (await searchScene(st.sceneQuery!, year, used, anchors)) ?? pool.find((u) => !used.has(u)) ?? null;
    if (!url) continue;
    used.add(url);
    picked.set(st.id, url);
  }
  return { ...draft, steps: draft.steps.map((st) => (picked.has(st.id) ? { ...st, background: picked.get(st.id)! } : st)) };
}
