// src/services/local-content.service.ts
// Sprint 6 — Lịch sử địa phương: teacher-authored contexts / characters scoped to a school.
// Contract: BE docs/FE-contract/LocalContent_APIContract.md (v3: teachers self-publish, no School Admin approval)
import { axiosClient } from "@/configs/axios.client";
import type { ApiPage } from "@/services/school.service";
import type { BattleMap } from "@/components/historical-map/battle-map.types";
import type { StoryScript } from "@/features/story/types";

// ─── Enums ─────────────────────────────────────────────────────────────────

export type LocalKind = "CONTEXT" | "CHARACTER";
/** CLASS_ONLY = only the author teacher; SCHOOL_WIDE = every teacher of the school (read-only for others). */
export type LocalScope = "CLASS_ONLY" | "SCHOOL_WIDE";
/**
 * Stored by the backend: DRAFT (teacher editing) ⇄ ACTIVE (published by the teacher themself) ⇄ INACTIVE (hidden by
 * the teacher or the School Admin). PENDING_REVIEW only exists on rows submitted before v3.
 */
export type LocalStatus = "DRAFT" | "PENDING_REVIEW" | "ACTIVE" | "INACTIVE";
export type LocalEra = "ANCIENT" | "MEDIEVAL" | "MODERN" | "CONTEMPORARY";
// Khop enum EventCategory cua BE.
export type LocalCategory = "WAR" | "POLITICS" | "CULTURE" | "SCIENCE" | "RELIGION" | "OTHER";
export type LocalDocumentType = "TEXT" | "PDF" | "URL";

// ─── Shapes ────────────────────────────────────────────────────────────────

export interface LocalAuthor {
  uid: string;
  userName: string;
  fullName: string;
}

export interface LocalItem {
  /** contextId or characterId */
  id: string;
  type: LocalKind;
  name: string;
  /** Context description, or character background. */
  description: string;
  imageUrl?: string | null;
  status: LocalStatus;
  isPublished: boolean;
  contentScope: LocalScope;
  /** School Admin note from the last status change. */
  reviewNote?: string | null;

  // CONTEXT only
  era?: LocalEra | null;
  category?: LocalCategory | null;
  year?: number | null;
  startYear?: number | null;
  endYear?: number | null;
  isBC?: boolean | null;
  location?: string | null;
  videoUrl?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** Battle map overlay (same shape as the official events' battleMap). */
  battleMap?: BattleMap | null;
  /** Visual-novel story (same shape as the official events' storyScript). Students only get a published one. */
  storyScript?: StoryScript | null;

  // CHARACTER only
  title?: string | null;
  personality?: string | null;
  /** TTS voice; null = default voice. */
  voiceId?: string | null;
  /** null = default "ta". */
  selfPronoun?: string | null;
  /** null = default "ngươi". */
  addressPronoun?: string | null;
  modelUrl?: string | null;
  bornYear?: number | null;
  bornMonth?: number | null;
  bornDay?: number | null;
  isBornBc?: boolean | null;
  deathYear?: number | null;
  deathMonth?: number | null;
  deathDay?: number | null;
  isDeathBc?: boolean | null;
  /** Linked local contexts. */
  contextIds?: string[] | null;

  /** Classrooms the item is assigned to; omitted when none. */
  classIds?: string[] | null;

  createdBy?: LocalAuthor | null;
  approvedBy?: LocalAuthor | null;
  /** Set on items in the trash. */
  deletedAt?: string | null;
  schoolId: string;
  schoolName: string;
  createdAt: string;
  updatedAt: string;
}

/** Hidden after publishing. Old rows without a stored status fall back to `approvedBy`. */
export const isHidden = (item: Pick<LocalItem, "status" | "isPublished" | "approvedBy">) =>
  item.status === "INACTIVE" || (!item.status && !item.isPublished && !!item.approvedBy);

export interface LocalContextPayload {
  name: string;
  description: string;
  era?: LocalEra;
  category?: LocalCategory;
  year?: number;
  startYear?: number;
  endYear?: number;
  isBC?: boolean;
  location?: string;
  imageUrl?: string;
  videoUrl?: string;
  latitude?: number;
  longitude?: number;
  /** null clears the battle map. */
  battleMap?: BattleMap | null;
  /** Update only; null deletes the story. */
  storyScript?: StoryScript | null;
  contentScope?: LocalScope;
  /** Replaces the class assignments; an empty list clears them (e.g. when switching to school-wide). */
  classIds?: string[];
  /** Create: defaults to true (published at once), false = draft. Update: true = publish, false = back to draft, omitted = keep. */
  isPublished?: boolean;
}

export interface LocalCharacterPayload {
  name: string;
  title?: string;
  background: string;
  personality?: string;
  /** An id from GET /voices; "" = default voice. Omitted on update = unchanged. */
  voiceId?: string;
  /** "" = default "ta". Omitted on update = unchanged. */
  selfPronoun?: string;
  /** "" = default "ngươi". Omitted on update = unchanged. */
  addressPronoun?: string;
  imageUrl?: string;
  modelUrl?: string;
  bornYear?: number;
  isBornBc?: boolean;
  deathYear?: number;
  isDeathBc?: boolean;
  /** On update: replaces the links; [] clears them. */
  contextIds?: string[];
  contentScope?: LocalScope;
  /** Replaces the class assignments; an empty list clears them (e.g. when switching to school-wide). */
  classIds?: string[];
  /** Create: defaults to true (published at once), false = draft. Update: true = publish, false = back to draft, omitted = keep. */
  isPublished?: boolean;
}

/** A published local story that shows a character (GET .../characters/{id}/published-stories). */
export interface LocalStoryUsage {
  contextId: string;
  contextName: string;
  storyTitle: string;
}

export interface LocalStatusPayload {
  status: LocalStatus;
  note?: string;
}

export interface LocalDocument {
  docId: string;
  /** Id of the owning context or character. */
  contextId: string;
  uid: string | null;
  userName: string | null;
  title: string;
  content: string;
  fileUrl: string | null;
  type: LocalDocumentType;
  uploadDate: string;
  updatedDate: string | null;
}

/** PUT .../documents/{docId}: every field optional; content ≥ 10 characters, title 3–255. */
export type UpdateLocalDocumentPayload = Partial<LocalDocumentPayload>;

export interface LocalDocumentPayload {
  title: string;
  /** At least 10 characters. */
  content: string;
  fileUrl?: string;
  type?: LocalDocumentType;
}

export interface LocalListParams {
  search?: string;
  status?: LocalStatus;
  /** 1-based. */
  page?: number;
  size?: number;
}

export interface SchoolLocalListParams extends LocalListParams {
  scope?: LocalScope;
}

export interface StudentLocalListParams {
  search?: string;
  /** Only items assigned to this classroom. */
  classId?: string;
  /** 1-based. */
  page?: number;
  size?: number;
}

interface SpringPage<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

function toPage<T>(page: SpringPage<T> | undefined): ApiPage<T> {
  const items = page?.content ?? [];
  return {
    items,
    page: page?.currentPage ?? 1,
    size: page?.pageSize ?? items.length,
    totalElements: page?.totalElements ?? items.length,
    totalPages: page?.totalPages ?? 1,
    hasNext: page?.hasNext ?? false,
    hasPrevious: page?.hasPrevious ?? false,
  };
}

const segment = (kind: LocalKind) => (kind === "CONTEXT" ? "contexts" : "characters");
const clean = <T extends object>(params: T) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== "")) as Partial<T>;

// ─── Service ───────────────────────────────────────────────────────────────

export const localContentService = {
  // Teacher: mine (any scope) + SCHOOL_WIDE items of colleagues.
  list: async (kind: LocalKind, params: LocalListParams = {}): Promise<ApiPage<LocalItem>> => {
    const res = await axiosClient.get(`/teacher/local-contents/${segment(kind)}`, { params: clean(params) });
    return toPage<LocalItem>(res.data.data);
  },
  get: async (kind: LocalKind, id: string): Promise<LocalItem> => {
    const res = await axiosClient.get(`/teacher/local-contents/${segment(kind)}/${id}`);
    return res.data.data;
  },
  createContext: async (payload: LocalContextPayload): Promise<LocalItem> => {
    const res = await axiosClient.post("/teacher/local-contents/contexts", payload);
    return res.data.data;
  },
  /** Partial update; status only changes when `isPublished` is sent. */
  updateContext: async (id: string, payload: Partial<LocalContextPayload>): Promise<LocalItem> => {
    const res = await axiosClient.put(`/teacher/local-contents/contexts/${id}`, payload);
    return res.data.data;
  },
  /** Removes the context's battle map, author only; refused while an uncancelled map assignment uses it. */
  deleteBattleMap: async (id: string): Promise<LocalItem> => {
    const res = await axiosClient.delete(`/teacher/local-contents/contexts/${id}/battle-map`);
    return res.data.data;
  },
  createCharacter: async (payload: LocalCharacterPayload): Promise<LocalItem> => {
    const res = await axiosClient.post("/teacher/local-contents/characters", payload);
    return res.data.data;
  },
  updateCharacter: async (id: string, payload: Partial<LocalCharacterPayload>): Promise<LocalItem> => {
    const res = await axiosClient.put(`/teacher/local-contents/characters/${id}`, payload);
    return res.data.data;
  },
  /** Publish (→ ACTIVE, `approvedBy` = the teacher), author only. */
  publish: async (kind: LocalKind, id: string): Promise<LocalItem> => {
    const res = await axiosClient.put(`/teacher/local-contents/${segment(kind)}/${id}/submit`);
    return res.data.data;
  },
  /** Author sets their own item to ACTIVE (publish), DRAFT or INACTIVE (hide). */
  setMyStatus: async (kind: LocalKind, id: string, payload: LocalStatusPayload): Promise<LocalItem> => {
    const res = await axiosClient.put(`/teacher/local-contents/${segment(kind)}/${id}/status`, payload);
    return res.data.data;
  },
  /** Soft delete, author only. */
  remove: async (kind: LocalKind, id: string): Promise<void> => {
    await axiosClient.delete(`/teacher/local-contents/${segment(kind)}/${id}`);
  },

  // Teacher: RAG documents attached to a context / character.
  listDocuments: async (kind: LocalKind, id: string): Promise<LocalDocument[]> => {
    const res = await axiosClient.get(`/teacher/local-contents/${segment(kind)}/${id}/documents`);
    return res.data.data ?? [];
  },
  addDocument: async (kind: LocalKind, id: string, payload: LocalDocumentPayload): Promise<LocalDocument> => {
    const res = await axiosClient.post(`/teacher/local-contents/${segment(kind)}/${id}/documents`, payload);
    return res.data.data;
  },
  /** Uploader only; the backend re-embeds it for the AI. */
  updateDocument: async (kind: LocalKind, id: string, docId: string, payload: UpdateLocalDocumentPayload): Promise<void> => {
    await axiosClient.put(`/teacher/local-contents/${segment(kind)}/${id}/documents/${docId}`, payload);
  },
  /** Uploader only. */
  removeDocument: async (kind: LocalKind, id: string, docId: string): Promise<void> => {
    await axiosClient.delete(`/teacher/local-contents/${segment(kind)}/${id}/documents/${docId}`);
  },

  // Teacher: contexts linked to a character (local or global)
  /** Published local stories showing the character: hiding, deleting or unlinking it moves them back to draft. */
  characterPublishedStories: async (characterId: string): Promise<LocalStoryUsage[]> => {
    const res = await axiosClient.get(`/teacher/local-contents/characters/${characterId}/published-stories`);
    return res.data.data ?? [];
  },
  listCharacterContexts: async (characterId: string): Promise<LocalItem[]> => {
    const res = await axiosClient.get(`/teacher/local-contents/characters/${characterId}/contexts`);
    return res.data.data ?? [];
  },
  linkCharacterContext: async (characterId: string, contextId: string): Promise<void> => {
    await axiosClient.post(`/teacher/local-contents/characters/${characterId}/contexts/${contextId}`);
  },
  unlinkCharacterContext: async (characterId: string, contextId: string): Promise<void> => {
    await axiosClient.delete(`/teacher/local-contents/characters/${characterId}/contexts/${contextId}`);
  },

  // Teacher: trash (deleted items of the school). Restore is PATCH in the code (the contract says POST).
  listTrash: async (kind: LocalKind, params: { page?: number; size?: number } = {}): Promise<ApiPage<LocalItem>> => {
    const res = await axiosClient.get(`/teacher/local-contents/trash/${segment(kind)}`, { params: clean(params) });
    return toPage<LocalItem>(res.data.data);
  },
  restore: async (kind: LocalKind, id: string): Promise<void> => {
    await axiosClient.patch(`/teacher/local-contents/trash/${segment(kind)}/${id}/restore`);
  },
  /** Hard delete, cannot be undone. */
  purge: async (kind: LocalKind, id: string): Promise<void> => {
    await axiosClient.delete(`/teacher/local-contents/trash/${segment(kind)}/${id}/permanent`);
  },

  // Teacher: uploads (Sprint 7, US-SP7-19)
  /** Image (PNG/JPG/WebP ≤ 10 MB) to the school storage; returns a public URL for imageUrl. Works before the item exists. */
  uploadImage: async (file: File, onProgress?: (percent: number) => void): Promise<string> => {
    const form = new FormData();
    form.append("file", file);
    const res = await axiosClient.post("/teacher/local-contents/media/upload", form, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: (e) => onProgress && e.total && onProgress(Math.round((e.loaded / e.total) * 100)),
    });
    const url = res.data.data?.url;
    if (!url) throw new Error(res.data.message ?? "Tải ảnh thất bại");
    return url;
  },
  /** Video (MP4 / WebM / Ogg / MOV ≤ 50 MB) before the context exists; returns a public URL for videoUrl (contract v5, 27b). */
  uploadVideo: async (file: File, onProgress?: (percent: number) => void): Promise<string> => {
    const form = new FormData();
    form.append("file", file);
    const res = await axiosClient.post("/teacher/local-contents/media/upload-video", form, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 300_000,
      onUploadProgress: (e) => onProgress && e.total && onProgress(Math.round((e.loaded / e.total) * 100)),
    });
    const url = res.data.data?.url;
    if (!url) throw new Error(res.data.message ?? "Tải video thất bại");
    return url;
  },
  /** Video for a saved context: the backend stores it, replaces the old one and updates videoUrl (contract v5, 28). */
  uploadContextVideo: async (contextId: string, file: File, onProgress?: (percent: number) => void): Promise<string> => {
    const form = new FormData();
    form.append("file", file);
    const res = await axiosClient.post(`/teacher/local-contents/contexts/${contextId}/media/upload-direct`, form, {
      params: { mediaType: "VIDEO" },
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 300_000,
      onUploadProgress: (e) => onProgress && e.total && onProgress(Math.round((e.loaded / e.total) * 100)),
    });
    const url = res.data.data?.publicUrl;
    if (!url) throw new Error(res.data.message ?? "Tải video thất bại");
    return url;
  },
  /** Removes only one kind of media (e.g. the video, keeping the cover) and clears its URL (contract v5, 29). */
  deleteContextMedia: async (contextId: string, mediaType: "IMAGE_2D" | "VIDEO"): Promise<void> => {
    await axiosClient.delete(`/teacher/local-contents/contexts/${contextId}/media`, { params: { mediaType } });
  },
  /** 3D model (.glb / .gltf, ≤ 100 MB) for a saved character; returns its URL. */
  uploadCharacterModel: async (characterId: string, file: File, onProgress?: (percent: number) => void): Promise<string> => {
    const form = new FormData();
    form.append("file", file);
    const res = await axiosClient.post(`/teacher/local-contents/characters/${characterId}/media/upload-direct`, form, {
      params: { mediaType: "MODEL_3D" },
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 300_000,
      onUploadProgress: (e) => onProgress && e.total && onProgress(Math.round((e.loaded / e.total) * 100)),
    });
    const url = res.data.data?.url ?? res.data.data?.viewUrl;
    if (!url) throw new Error(res.data.message ?? "Tải mô hình 3D thất bại");
    return url;
  },
  /** PDF document for the AI (RAG); the backend extracts the text. `title` defaults to the file name. */
  uploadDocumentPdf: async (kind: LocalKind, id: string, file: File, title?: string): Promise<LocalDocument> => {
    const form = new FormData();
    form.append("file", file);
    if (title?.trim()) form.append("title", title.trim());
    const res = await axiosClient.post(`/teacher/local-contents/${segment(kind)}/${id}/documents/upload-pdf`, form, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 180_000,
    });
    return res.data.data;
  },

  // School Admin: every item of the school, any status.
  listForSchool: async (kind: LocalKind, params: SchoolLocalListParams = {}): Promise<ApiPage<LocalItem>> => {
    const res = await axiosClient.get(`/school-admin/local-contents/${segment(kind)}`, { params: clean(params) });
    return toPage<LocalItem>(res.data.data);
  },
  /** Oversight: ACTIVE = re-activate, DRAFT = send back to the teacher, INACTIVE = hide. `note` is shown to the teacher. */
  setStatus: async (kind: LocalKind, id: string, payload: LocalStatusPayload): Promise<LocalItem> => {
    const res = await axiosClient.put(`/school-admin/local-contents/${segment(kind)}/${id}/status`, payload);
    return res.data.data;
  },
  /** School Admin: same as `characterPublishedStories`. */
  characterPublishedStoriesForSchool: async (characterId: string): Promise<LocalStoryUsage[]> => {
    const res = await axiosClient.get(`/school-admin/local-contents/characters/${characterId}/published-stories`);
    return res.data.data ?? [];
  },
  listDocumentsForSchool: async (kind: LocalKind, id: string): Promise<LocalDocument[]> => {
    const res = await axiosClient.get(`/school-admin/local-contents/${segment(kind)}/${id}/documents`);
    return res.data.data ?? [];
  },

  // School student: ACTIVE items of the school.
  listPublished: async (kind: LocalKind, params: StudentLocalListParams = {}): Promise<ApiPage<LocalItem>> => {
    const res = await axiosClient.get(`/student/local-contents/${segment(kind)}`, { params: clean(params) });
    return toPage<LocalItem>(res.data.data);
  },
  getPublished: async (kind: LocalKind, id: string): Promise<LocalItem> => {
    const res = await axiosClient.get(`/student/local-contents/${segment(kind)}/${id}`);
    return res.data.data;
  },
};
