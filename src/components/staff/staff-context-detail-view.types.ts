import type * as React from "react";
import type { RagDocument } from "@/services/document.service";
import type { Character } from "@/services/character.service";
import type { EventEraBackend } from "@/services/event.service";
import type { ContextValidationField } from "@/lib/utils/content-validation";

/** A document added on the form, saved with the page's Save button (several can wait at once). */
export type QueuedDocument = { title: string; content: string; fileUrl?: string; file?: File };

export type ContextDraft = {
  id?: string;
  name: string;
  description: string;
  era: EventEraBackend | "";
  year: string;
  /** Năm trước Công nguyên; `year` luôn là số dương. */
  isBC: boolean;
  location: string;
  imageUrl: string;
  videoUrl: string;
  isPublished: boolean;
  documentId?: string;
  documentTitle: string;
  documentContent: string;
  /** Picked PDF file for create mode — display only (name/size/local preview). */
  pendingPdfFile?: File | null;
  /** Supabase storage path returned by upload-and-extract once pendingPdfFile has been extracted. */
  pendingPdfFileUrl?: string | null;
  pendingPdfPageCount?: number | null;
  pendingImageFile?: File | null;
  pendingVideoFile?: File | null;
  /** Documents added before the one still open in the panel. */
  queuedDocuments?: QueuedDocument[];
};

export const EMPTY_CONTEXT_DRAFT: ContextDraft = {
  name: "",
  description: "",
  era: "",
  year: "",
  isBC: false,
  location: "",
  imageUrl: "",
  videoUrl: "",
  isPublished: false,
  documentId: undefined,
  documentTitle: "",
  documentContent: "",
  pendingPdfFile: null,
  pendingPdfFileUrl: null,
  pendingPdfPageCount: null,
  pendingImageFile: null,
  pendingVideoFile: null,
};

export interface StaffContextDetailViewProps {
  mode: "create" | "edit";
  initialDraft?: ContextDraft;
  /** Resolve to `false` when the save failed: the form then stays editable so the user can fix it and retry. */
  onSave: (draft: ContextDraft) => void | Promise<boolean | void>;
  isPending: boolean;
  /** Overrides the default "Đang lưu..." save-button label while isPending, e.g. "Đang tạo sự kiện lịch sử..." */
  pendingLabel?: string | null;
  /** Create mode: progress (0-100) of media picked before the context existed, uploaded right after it is created. Shown on its own slot. */
  pendingMediaProgress?: { IMAGE_2D?: number | null; VIDEO?: number | null };
  /** If true, start in editing mode immediately (e.g. navigated from Edit button) */
  initialEditing?: boolean;
  /** Tab to show first, e.g. "characters" when linking characters from the battle map */
  initialTab?: FormTabKey;

  documents?: RagDocument[];
  isLoadingDocuments?: boolean;
  onDeleteDocument?: (docId: string) => void;
  isDeleteDocumentPending?: boolean;
  onGetDocumentPdfUrl?: (docId: string) => Promise<{ url: string; expiresIn: number }>;
  isGetDocumentPdfUrlPending?: boolean;

  /** Upload image/video for an existing context (edit mode only) */
  onUploadMedia?: (
    contextId: string,
    file: File,
    mediaType: "IMAGE_2D" | "VIDEO",
    onProgress?: (percent: number) => void,
  ) => Promise<{ viewUrl: string } | void>;
  isUploadMediaPending?: boolean;
  /** Clear one media slot for an existing context (edit mode only) */
  onDeleteMedia?: (contextId: string, mediaType: "IMAGE_2D" | "VIDEO") => Promise<void>;
  isDeleteMediaPending?: boolean;

  /** Create a brand-new text document, independent of the entity's Save button (edit mode only) */
  onCreateTextDocument?: (data: { title: string; content: string }) => Promise<void>;
  isCreateTextDocumentPending?: boolean;
  /** Upload a PDF and extract its text before the document exists — used by both the create-mode PDF picker and the edit-mode "new document" panel. onProgress reports OCR page X/Y for scanned PDFs. signal lets a "Hủy" button cancel a long-running extraction. */
  onExtractPdfDocument?: (
    file: File,
    onProgress?: (page: number, total: number) => void,
    signal?: AbortSignal,
    enableAiVision?: boolean,
    extractImages?: boolean,
  ) => Promise<{ fileUrl: string; rawText: string; pageCount: number }>;
  isExtractPdfDocumentPending?: boolean;
  /** Create a brand-new PDF document in one call, using content + fileUrl already produced by onExtractPdfDocument (edit mode only) */
  onCreatePdfDocument?: (data: { title: string; content: string; fileUrl: string; file: File }) => Promise<void>;
  isCreatePdfDocumentPending?: boolean;
  /** Update an existing document's title/content independently of the entity's Save button (edit mode only) */
  onUpdateDocument?: (docId: string, data: { title: string; content: string }) => Promise<void>;
  isUpdateDocumentPending?: boolean;

  /** Characters already linked to this context (edit mode only) */
  charactersInContext?: Character[];
  isLoadingCharactersInContext?: boolean;
  /** Controlled search box for linking new characters */
  characterSearch?: string;
  onCharacterSearchChange?: (value: string) => void;
  availableCharacters?: Character[];
  isLoadingCharacterSearch?: boolean;
  onMapCharacter?: (characterId: string) => void;
  isMapCharacterPending?: boolean;
  onUnmapCharacter?: (characterId: string) => void;
  isUnmapCharacterPending?: boolean;
}

export type FormTabKey = "basic" | "media" | "rag" | "characters" | "story";

export const FORM_TABS: { key: FormTabKey; label: string }[] = [
  { key: "basic", label: "Cơ bản" },
  { key: "media", label: "Media" },
  { key: "rag", label: "Tài liệu" },
  { key: "characters", label: "Nhân vật" },
  // Optional extra last (same as the teacher's form). Map pin and battle map are edited on the Bản đồ page.
  { key: "story", label: "Kịch bản" },
];

export const TAB_ERROR_FIELDS: Record<FormTabKey, ContextValidationField[]> = {
  basic: ["name", "era", "year", "description", "location"],
  media: ["imageUrl", "videoUrl"],
  story: [],
  rag: [],
  characters: [],
};
