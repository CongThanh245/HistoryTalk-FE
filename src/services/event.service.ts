import { axiosClient } from "@/configs/axios.client";
import { isBattleMap, type BattleMap } from "@/components/historical-map/battle-map.types";
import { isStoryScript } from "@/features/story/story-script";
import type { StoryScript } from "@/features/story/types";
import {
  type EventEra,
  type EventEraBackend,
  ERA_CONFIG,
  getEraFromYear,
} from "@/constants/eras";

export type { EventEra, EventEraBackend };
export { ERA_CONFIG, getEraFromYear };

export interface HistoricalEvent {
  id: string;
  year: number;
  yearLabel?: string;
  title: string;
  summary: string;
  location?: string;
  imageUrl?: string | null;
  battleMap?: BattleMap | null;
  /**
   * Visual-novel story played instead of the intro video.
   * undefined = the backend does not send the field (not supported yet); null = no story.
   */
  storyScript?: StoryScript | null;
  videoUrl?: string | null;
  era?: EventEraBackend;
  period?: string;
  startYear?: number;
  endYear?: number;
  beforeTCN?: boolean;
  isDraft?: boolean;
  isActive?: boolean;
  isPublished?: boolean;
  status?: string | null;
  createdBy?: {
    uid?: string;
    userName?: string;
  } | null;
  createdDate?: string | null;
  updatedDate?: string | null;
  characterIds?: {
    _id?: string;
    id?: string;
    characterId?: string;
  }[];
  deletedAt?: string | null;
  /**
   * School content only (Kho tư liệu): who sees it and who wrote it, e.g. "Toàn trường · Nguyễn Văn An".
   * Set by the FE from the local item; HistoryTalk events leave it out.
   */
  owner?: { schoolWide: boolean; label: string } | null;
}

export interface CreateEventRequest {
  name: string;
  description: string;
  era: EventEraBackend;
  year: number;
  startYear?: number;
  endYear?: number;
  beforeTCN?: boolean;
  location?: string;
  imageUrl?: string | null;
  battleMap?: BattleMap | null;
  /** null clears the story. */
  storyScript?: StoryScript | null;
  videoUrl?: string | null;
  isActive?: boolean;
  isPublished?: boolean;
}

export type UpdateEventRequest = Partial<CreateEventRequest>;

export interface GetEventsParams {
  search?: string;
  page?: number;
  limit?: number;
  era?: EventEraBackend;
}

export interface GetEventsResponse {
  content: HistoricalEvent[];
  totalElements: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

type RawHistoricalContext = {
  _id?: string;
  id?: string;
  contextId?: string;
  name?: string;
  title?: string;
  description?: string;
  summary?: string;
  year?: number;
  yearLabel?: string;
  location?: string;
  imageUrl?: string | null;
  battleMap?: BattleMap | null;
  storyScript?: unknown;
  image?: string | null;
  thumbnailUrl?: string | null;
  thumbnail?: string | null;
  coverImageUrl?: string | null;
  coverImage?: string | null;
  bannerUrl?: string | null;
  banner?: string | null;
  videoUrl?: string | null;
  era?: string;
  period?: string;
  startYear?: number;
  endYear?: number;
  beforeTCN?: boolean;
  isBC?: boolean;
  isDraft?: boolean;
  isActive?: boolean;
  isPublished?: boolean;
  status?: string | null;
  createdBy?: {
    uid?: string;
    userName?: string;
  } | null;
  createdDate?: string | null;
  updatedDate?: string | null;
  characterIds?: HistoricalEvent["characterIds"];
  deletedAt?: string | null;
};

export function mapContext(raw: RawHistoricalContext): HistoricalEvent {
  const imageUrl =
    raw.imageUrl ??
    raw.image ??
    raw.thumbnailUrl ??
    raw.thumbnail ??
    raw.coverImageUrl ??
    raw.coverImage ??
    raw.bannerUrl ??
    raw.banner ??
    null;

  return {
    id: raw.contextId ?? raw.id ?? raw._id ?? "",
    title: raw.name ?? raw.title ?? "",
    summary: raw.description ?? raw.summary ?? "",
    year: raw.year ?? 0,
    yearLabel: raw.yearLabel,
    location: raw.location,
    // Backend always resolves these to a directly renderable URL (legacy
    // pasted http(s) link, or a freshly signed URL for private-storage
    // uploads) or null — no client-side URL validation needed here.
    imageUrl: imageUrl ?? null,
    battleMap: isBattleMap(raw.battleMap) ? raw.battleMap : null,
    storyScript: !("storyScript" in raw) ? undefined : isStoryScript(raw.storyScript) ? raw.storyScript : null,
    videoUrl: raw.videoUrl ?? null,
    era: raw.era as EventEraBackend,
    period: raw.period,
    startYear: raw.startYear,
    endYear: raw.endYear,
    beforeTCN: raw.beforeTCN ?? raw.isBC,
    isDraft: raw.isDraft,
    isActive: raw.isActive ?? true,
    isPublished: raw.isPublished ?? false,
    status: raw.status ?? null,
    createdBy: raw.createdBy ?? null,
    createdDate: raw.createdDate ?? null,
    updatedDate: raw.updatedDate ?? null,
    characterIds: raw.characterIds ?? [],
    deletedAt: raw.deletedAt ?? null,
  };
}

export const eventService = {
  getAllClient: async (
    params?: GetEventsParams,
  ): Promise<GetEventsResponse> => {
    const res = await axiosClient.get("/historical-contexts", { params });
    const raw = res.data.data;

    const content = raw.content
      .map(mapContext)
      .sort((a: HistoricalEvent, b: HistoricalEvent) => {
        if (a.year !== b.year) return a.year - b.year;
        return a.title.localeCompare(b.title, "vi");
      });

    return { ...raw, content };
  },

  create: async (data: CreateEventRequest): Promise<HistoricalEvent> => {
    const payload = toContractEventPayload(data);
    const res = await axiosClient.post("/historical-contexts", payload);
    return mapContext(res.data.data);
  },

  update: async (
    id: string,
    data: UpdateEventRequest,
  ): Promise<HistoricalEvent> => {
    const payload = toContractEventPayload(data);
    const res = await axiosClient.put(`/historical-contexts/${id}`, payload);
    return mapContext(res.data.data);
  },

  /** Removes the battle map only; refused while an uncancelled map assignment uses it. */
  deleteBattleMap: async (id: string): Promise<HistoricalEvent> => {
    const res = await axiosClient.delete(`/historical-contexts/${id}/battle-map`);
    return mapContext(res.data.data);
  },

  delete: async (id: string): Promise<void> => {
    await axiosClient.delete(`/historical-contexts/${id}`);
  },

  softDelete: async (id: string): Promise<void> => {
    await axiosClient.patch(`/historical-contexts/${id}/soft-delete`);
  },

  getById: async (id: string): Promise<HistoricalEvent> => {
    const res = await axiosClient.get(`/historical-contexts/${id}`);
    return mapContext(res.data.data);
  },
};

function toContractEventPayload(data: UpdateEventRequest) {
  return {
    ...(data.name !== undefined && { name: data.name }),
    ...(data.description !== undefined && { description: data.description }),
    ...(data.era !== undefined && { era: data.era }),
    ...(data.year !== undefined && { year: data.year }),
    ...(data.beforeTCN !== undefined && { isBC: data.beforeTCN }),
    ...(data.location !== undefined && { location: data.location }),
    ...(data.imageUrl !== undefined && { imageUrl: data.imageUrl }),
    ...(data.battleMap !== undefined && { battleMap: data.battleMap }),
    ...(data.storyScript !== undefined && { storyScript: data.storyScript }),
    ...(data.videoUrl !== undefined && { videoUrl: data.videoUrl }),
    ...(data.isActive !== undefined && { isActive: data.isActive }),
    ...(data.isPublished !== undefined && { isPublished: data.isPublished }),
  };
}
