import { axiosClient, refreshAccessToken } from "@/configs/axios.client";
import { useAuthStore } from "@/store/auth.store";

export type DocumentType = "TEXT" | "PDF";

export type DocumentEntityType = "context" | "character";

export interface ExtractedPdf {
  /** Supabase storage path (not a signed/public URL) — pass straight through to the create-document call. */
  fileUrl: string;
  rawText: string;
  pageCount: number;
}

export interface DocumentPayload {
  title: string;
  content: string;
  fileUrl?: string;
  type?: DocumentType;
}

/**
 * upload-and-extract only returns the text and the original file name as fileUrl; it does not store the file. Passing
 * the picked PDF here uploads it with POST /documents/{id}/upload-pdf right after the document is created, so
 * "Xem PDF gốc" works.
 */
interface WithPdfFile {
  pdfFile?: File | null;
}

export interface CreateHistoricalDocumentRequest extends DocumentPayload, WithPdfFile {
  contextId: string;
}

export interface CreateCharacterDocumentRequest extends DocumentPayload, WithPdfFile {
  characterId: string;
}

export interface RagDocument {
  id?: string;
  documentId?: string;
  title: string;
  content: string;
  type: DocumentType;
  fileUrl?: string;
  /** Set by create*Document when the document was saved but storing the original PDF failed. */
  pdfUploadFailed?: boolean;
  createdAt?: string;
  updatedAt?: string;
  /** Chủ sở hữu tài liệu (character hoặc historical context). */
  uploadedByUid?: string;
  uploadedByName?: string;
  /** Chỉ 1 trong 2 field này có giá trị, tuỳ tài liệu gắn với nhân vật hay sự kiện lịch sử. */
  characterId?: string;
  contextId?: string;
  deletedAt?: string | null;
}

type RawDocument = Partial<RagDocument> & {
  _id?: string;
  docId?: string;
  id?: string;
  documentId?: string;
  historicalDocumentId?: string;
  characterDocumentId?: string;
  uid?: string;
  userName?: string;
  uploadDate?: string;
  updatedDate?: string;
};

function normalizeDocument(raw: unknown): RagDocument {
  const value = (raw ?? {}) as RawDocument;
  const id =
    value.id ??
    value.documentId ??
    value.docId ??
    value._id ??
    value.historicalDocumentId ??
    value.characterDocumentId;

  return {
    id,
    documentId: id,
    title: value.title ?? "",
    content: value.content ?? "",
    type: value.type ?? "TEXT",
    fileUrl: value.fileUrl,
    createdAt: value.createdAt ?? value.uploadDate,
    updatedAt: value.updatedAt ?? value.updatedDate,
    uploadedByUid: value.uid,
    uploadedByName: value.userName,
    characterId: value.characterId,
    contextId: value.contextId,
    deletedAt: value.deletedAt ?? null,
  };
}

/** Stores the original PDF of a just-created document. A failure keeps the document (no re-create on retry) and is flagged. */
async function attachPdf(doc: RagDocument, file: File | null | undefined): Promise<RagDocument> {
  if (!file || !doc.id) return doc;
  try {
    const formData = new FormData();
    formData.append("file", file);
    const res = await axiosClient.post(`/documents/${doc.id}/upload-pdf`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 15 * 60 * 1000,
    });
    return { ...doc, ...normalizeDocument(res.data.data) };
  } catch {
    return { ...doc, pdfUploadFailed: true };
  }
}

function normalizeDocumentList(raw: unknown): RagDocument[] {
  const envelope = raw as { data?: unknown } | null | undefined;
  const data = envelope?.data ?? raw;
  const contentEnvelope = data as { content?: unknown } | null | undefined;
  const list = Array.isArray(data)
    ? data
    : Array.isArray(contentEnvelope?.content)
      ? contentEnvelope.content
      : [];

  return list.map(normalizeDocument);
}

export const documentService = {
  getAllCharacterDocuments: async (): Promise<RagDocument[]> => {
    const res = await axiosClient.get("/character-documents");
    return normalizeDocumentList(res.data);
  },

  getCharacterDocumentById: async (docId: string): Promise<RagDocument> => {
    const res = await axiosClient.get(`/character-documents/${docId}`);
    return normalizeDocument(res.data.data);
  },

  searchCharacterDocuments: async (keyword: string): Promise<RagDocument[]> => {
    const res = await axiosClient.get("/character-documents/search", {
      params: { keyword },
    });
    return normalizeDocumentList(res.data);
  },

  getHistoricalDocuments: async (contextId: string): Promise<RagDocument[]> => {
    const res = await axiosClient.get(`/historical-documents/context/${contextId}`);
    return normalizeDocumentList(res.data);
  },

  getCharacterDocuments: async (characterId: string): Promise<RagDocument[]> => {
    const res = await axiosClient.get(`/character-documents/character/${characterId}`);
    return normalizeDocumentList(res.data);
  },

  // GET /character-documents/character/{id} - public listing, dùng cho chat citation
  getPublicCharacterDocuments: async (characterId: string): Promise<RagDocument[]> => {
    const res = await axiosClient.get(`/character-documents/character/${characterId}`);
    return normalizeDocumentList(res.data);
  },

  // GET /historical-documents/context/{id} - public listing, dùng cho chat citation
  getPublicContextDocuments: async (contextId: string): Promise<RagDocument[]> => {
    const res = await axiosClient.get(`/historical-documents/context/${contextId}`);
    return normalizeDocumentList(res.data);
  },

  createHistoricalDocument: async (
    { pdfFile, ...data }: CreateHistoricalDocumentRequest,
  ): Promise<RagDocument> => {
    const res = await axiosClient.post("/historical-documents", {
      ...data,
      type: data.type ?? "TEXT",
    });
    return attachPdf(normalizeDocument(res.data.data), pdfFile);
  },

  createCharacterDocument: async (
    { pdfFile, ...data }: CreateCharacterDocumentRequest,
  ): Promise<RagDocument> => {
    const res = await axiosClient.post("/character-documents", {
      ...data,
      type: data.type ?? "TEXT",
    });
    return attachPdf(normalizeDocument(res.data.data), pdfFile);
  },

  updateHistoricalDocument: async (
    docId: string,
    data: DocumentPayload,
  ): Promise<RagDocument> => {
    const res = await axiosClient.put(`/historical-documents/${docId}`, {
      ...data,
      type: data.type ?? "TEXT",
    });
    return normalizeDocument(res.data.data);
  },

  updateCharacterDocument: async (
    docId: string,
    data: DocumentPayload,
  ): Promise<RagDocument> => {
    const res = await axiosClient.put(`/character-documents/${docId}`, {
      ...data,
      type: data.type ?? "TEXT",
    });
    return normalizeDocument(res.data.data);
  },

  deleteHistoricalDocument: async (docId: string): Promise<void> => {
    await axiosClient.delete(`/historical-documents/${docId}`);
  },

  deleteCharacterDocument: async (docId: string): Promise<void> => {
    await axiosClient.delete(`/character-documents/${docId}`);
  },

  // POST /documents/{docId}/upload-pdf - Upload PDF file for an existing document
  uploadPdf: async (docId: string, file: File): Promise<RagDocument> => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await axiosClient.post(`/documents/${docId}/upload-pdf`, formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
      // File scan nhieu trang co the phai OCR o backend (~4-5s/trang, file
      // 100+ trang mat toi 9-10 phut) — vuot xa timeout mac dinh 90s cua
      // axiosClient, can noi rong rieng cho request nay.
      timeout: 15 * 60 * 1000,
    });
    return normalizeDocument(res.data.data);
  },

  // GET /documents/{docId}/pdf-url - Create a signed Supabase URL for an existing PDF document
  getPdfUrl: async (docId: string): Promise<{ url: string; expiresIn: number }> => {
    const res = await axiosClient.get(`/documents/${docId}/pdf-url`);
    return {
      url: res.data.data.url,
      expiresIn: res.data.data.expiresIn,
    };
  },

  // POST /documents/pdf/upload-and-extract - Upload a PDF and extract its text
  // before the document record exists (1-step: file in, {fileUrl, rawText,
  // pageCount} out). The caller pre-fills a content editor with rawText, lets
  // staff review/edit it, then creates the document with that content + fileUrl.
  uploadAndExtractPdf: async (
    file: File,
    entityType?: DocumentEntityType,
    entityId?: string,
    signal?: AbortSignal,
    enableAiVision?: boolean,
    extractImages?: boolean,
  ): Promise<ExtractedPdf> => {
    return documentService.uploadAndExtractPdfStream(file, entityType, entityId, undefined, signal, enableAiVision, extractImages);
  },

  // POST /documents/pdf/upload-and-extract/stream - Same as uploadAndExtractPdf
  // but streams per-page progress via SSE (page X/Y) instead of a single
  // silent wait — the BE reports one event per page as it finishes (whether
  // that page's text came straight from the PDF or needed OCR), so a large
  // scan can take a while yet still show incremental progress. Mirrors
  // chat.service.ts's sendMessageStream fetch()+ReadableStream pattern since
  // axios doesn't support reading a streamed response incrementally.
  uploadAndExtractPdfStream: async (
    file: File,
    entityType?: DocumentEntityType,
    entityId?: string,
    onProgress?: (page: number, total: number) => void,
    /** Lets the caller cancel a long OCR run (e.g. a "Hủy" button) — aborting also rejects the in-flight reader.read() loop below with an AbortError. */
    signal?: AbortSignal,
    enableAiVision?: boolean,
    extractImages?: boolean,
  ): Promise<ExtractedPdf> => {
    const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8080";
    const basePath = process.env.NEXT_PUBLIC_API_BASE_PATH ?? "/api/v1";
    const queryParams = new URLSearchParams();
    if (enableAiVision !== undefined) {
      queryParams.append("enableAiVision", String(enableAiVision));
    }
    if (extractImages !== undefined) {
      queryParams.append("extractImages", String(extractImages));
    }
    const queryString = queryParams.toString() ? `?${queryParams.toString()}` : "";
    const url = `${baseUrl}${basePath}/documents/pdf/upload-and-extract${queryString}`;

    const buildFormData = () => {
      const formData = new FormData();
      formData.append("file", file);
      if (entityType) formData.append("entityType", entityType);
      if (entityId) formData.append("entityId", entityId);
      if (enableAiVision !== undefined) formData.append("enableAiVision", String(enableAiVision));
      if (extractImages !== undefined) formData.append("extractImages", String(extractImages));
      return formData;
    };

    const doFetch = (accessToken?: string) => {
      const headers: Record<string, string> = {};
      if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
      // FormData tu set Content-Type (kem boundary) — khong tu set thu cong.
      return fetch(url, { method: "POST", headers, body: buildFormData(), signal });
    };

    let response = await doFetch(useAuthStore.getState().tokens?.accessToken);

    if (response.status === 401) {
      const newAccessToken = await refreshAccessToken();
      response = await doFetch(newAccessToken);
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => null);
      const error: Error & { response?: { status: number; data: unknown } } = new Error(
        errorData?.message || `HTTP error! status: ${response.status}`,
      );
      error.response = { status: response.status, data: errorData };
      throw error;
    }

    if (!response.body) {
      throw new Error("ReadableStream not yet supported in this browser.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffered = "";
    let doneReading = false;
    let result: ExtractedPdf | null = null;
    let streamError: Error | null = null;

    while (!doneReading) {
      const { value, done: readerDone } = await reader.read();
      doneReading = readerDone;
      if (!value) continue;

      buffered += decoder.decode(value, { stream: true });
      const lines = buffered.split("\n");
      // Dong cuoi co the bi cat giua chung boi chunk boundary — giu lai cho lan doc sau.
      buffered = lines.pop() ?? "";

      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const dataStr = line.slice(line.indexOf(":") + 1).trim();
        if (!dataStr) continue;
        try {
          const parsed = JSON.parse(dataStr);
          if (parsed.type === "progress") {
            onProgress?.(parsed.page, parsed.total);
          } else if (parsed.type === "done") {
            result = parsed.data;
          } else if (parsed.type === "error") {
            streamError = new Error(parsed.message || "Trích xuất PDF thất bại");
          }
        } catch {
          console.warn("Failed to parse SSE data line", line);
        }
      }
    }

    if (streamError) throw streamError;
    if (!result) throw new Error("Không nhận được kết quả trích xuất PDF");
    return result;
  },
};
