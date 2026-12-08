import type { ChatModeTarget } from "@/components/chat/chat-mode-dialog";
import { lifeYears } from "@/components/saas/local-content-ui";
import { ROUTES } from "@/constants/routes";
import type { LocalItem } from "@/services/local-content.service";

/** Popup card target for a school character, with its school events and the characters sharing them. */
export function localCharacterTarget(item: LocalItem, pool: LocalItem[], withRelated = true): ChatModeTarget {
  const events = pool.filter((p) => p.type === "CONTEXT" && item.contextIds?.includes(p.id));
  const eventIds = new Set(events.map((e) => e.id));
  const related = withRelated
    ? pool
        .filter((p) => p.type === "CHARACTER" && p.id !== item.id && p.contextIds?.some((c) => eventIds.has(c)))
        .map((p) => localCharacterTarget(p, pool, false))
    : [];
  return {
    id: item.id,
    name: item.name,
    title: item.title,
    imageUrl: item.imageUrl,
    contextId: events[0]?.id ?? null,
    local: {
      description: item.description,
      years: lifeYears(item),
      events: events.map((e) => ({ id: e.id, name: e.name, href: ROUTES.CLASS_MATERIAL_DETAIL("CONTEXT", e.id) })),
      related,
    },
  };
}

