"use client";

import { useQuery } from "@tanstack/react-query";
import { characterService } from "@/services/character.service";
import { queryKeys } from "@/shared/query-key";

// GET /characters/context/:contextId — nhân vật của 1 sự kiện
export function useEventCharacters(contextId: string | null) {
  return useQuery({
    queryKey: queryKeys.characters.byContext(contextId ?? ""),
    queryFn: () => characterService.getByContext(contextId!),
    enabled: !!contextId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(contextId),
  });
}
