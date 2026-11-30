import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import {
  documentService,
  type CreateCharacterDocumentRequest,
  type CreateHistoricalDocumentRequest,
  type DocumentEntityType,
  type DocumentPayload,
} from "@/services/document.service";
import { toast } from "sonner";
import { queryKeys } from "@/shared/query-key";

function getErrorMessage(error: unknown, fallback: string) {
  if (
    typeof error === "object" &&
    error !== null &&
    "response" in error
  ) {
    const response = (error as { response?: { data?: { message?: string } } })
      .response;
    return response?.data?.message ?? fallback;
  }

  return fallback;
}

export function useHistoricalDocuments(contextId?: string) {
  return useQuery({
    queryKey: queryKeys.documents.historicalByContext(contextId || ""),
    queryFn: () => documentService.getHistoricalDocuments(contextId!),
    enabled: !!contextId,
    staleTime: 1000 * 60 * 5,
  });
}

export function useCharacterDocuments(characterId?: string) {
  return useQuery({
    queryKey: queryKeys.documents.characterByCharacter(characterId || ""),
    queryFn: () => documentService.getCharacterDocuments(characterId!),
    enabled: !!characterId,
    staleTime: 1000 * 60 * 5,
  });
}

// Public listing (auth optional) — dùng để hiển thị nguồn tài liệu trong chat
export function usePublicCharacterDocuments(characterId?: string) {
  return useQuery({
    queryKey: queryKeys.documents.publicByCharacter(characterId || ""),
    queryFn: () => documentService.getPublicCharacterDocuments(characterId!),
    enabled: !!characterId,
    staleTime: 1000 * 60 * 5,
  });
}

export function usePublicContextDocuments(contextId?: string) {
  return useQuery({
    queryKey: queryKeys.documents.publicByContext(contextId || ""),
    queryFn: () => documentService.getPublicContextDocuments(contextId!),
    enabled: !!contextId,
    staleTime: 1000 * 60 * 5,
  });
}

// Một nhân vật có thể liên kết nhiều sự kiện lịch sử, mỗi sự kiện lịch sử có tài liệu
// riêng — khi đối chiếu trích dẫn của AI phải gộp tài liệu của TẤT CẢ sự kiện lịch sử
// đó lại, không chỉ sự kiện lịch sử đang active của phiên chat hiện tại.
export function usePublicContextsDocuments(contextIds: string[]) {
  const uniqueIds = Array.from(new Set(contextIds.filter(Boolean)));

  const results = useQueries({
    queries: uniqueIds.map((contextId) => ({
      queryKey: queryKeys.documents.publicByContext(contextId),
      queryFn: () => documentService.getPublicContextDocuments(contextId),
      staleTime: 1000 * 60 * 5,
    })),
  });

  return {
    data: results.flatMap((r) => r.data ?? []),
    isLoading: results.some((r) => r.isLoading),
  };
}

export function useAllCharacterDocuments() {
  return useQuery({
    queryKey: queryKeys.documents.characterAll,
    queryFn: () => documentService.getAllCharacterDocuments(),
    staleTime: 1000 * 60 * 5,
  });
}

export function useCharacterDocument(docId?: string) {
  return useQuery({
    queryKey: queryKeys.documents.characterDetail(docId || ""),
    queryFn: () => documentService.getCharacterDocumentById(docId!),
    enabled: !!docId,
  });
}

export function useSearchCharacterDocuments(keyword?: string) {
  const q = keyword?.trim() ?? "";

  return useQuery({
    queryKey: queryKeys.documents.characterSearch(q),
    queryFn: () => documentService.searchCharacterDocuments(q),
    enabled: !!q,
  });
}

export const PDF_UPLOAD_FAILED = "Đã lưu nội dung tài liệu nhưng chưa lưu được file PDF gốc. Mở tài liệu và tải PDF lên lại.";

export function useCreateHistoricalDocument() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateHistoricalDocumentRequest) =>
      documentService.createHistoricalDocument(data),
    onSuccess: (doc, data) => {
      qc.invalidateQueries({
        queryKey: queryKeys.documents.historicalByContext(data.contextId),
      });
      toast.success("Đã import tài liệu cho sự kiện lịch sử");
      if (doc.pdfUploadFailed) toast.warning(PDF_UPLOAD_FAILED);
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Import tài liệu thất bại"));
    },
  });
}

export function useCreateCharacterDocument() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateCharacterDocumentRequest) =>
      documentService.createCharacterDocument(data),
    onSuccess: (doc, data) => {
      if (doc.pdfUploadFailed) toast.warning(PDF_UPLOAD_FAILED);
      qc.invalidateQueries({ queryKey: queryKeys.documents.characterAll });
      qc.invalidateQueries({
        queryKey: queryKeys.documents.characterByCharacter(data.characterId),
      });
      toast.success("Đã import tài liệu cho nhân vật");
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Import tài liệu thất bại"));
    },
  });
}

export function useUpdateHistoricalDocument(contextId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ docId, data }: { docId: string; data: DocumentPayload }) =>
      documentService.updateHistoricalDocument(docId, data),
    onSuccess: () => {
      if (contextId) {
        qc.invalidateQueries({
          queryKey: queryKeys.documents.historicalByContext(contextId),
        });
      }
      toast.success("Đã cập nhật tài liệu");
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Cập nhật tài liệu thất bại"));
    },
  });
}

export function useUpdateCharacterDocument(characterId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ docId, data }: { docId: string; data: DocumentPayload }) =>
      documentService.updateCharacterDocument(docId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.documents.characterAll });
      if (characterId) {
        qc.invalidateQueries({
          queryKey: queryKeys.documents.characterByCharacter(characterId),
        });
      }
      toast.success("Đã cập nhật tài liệu");
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Cập nhật tài liệu thất bại"));
    },
  });
}

export function useDeleteHistoricalDocument(contextId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (docId: string) => documentService.deleteHistoricalDocument(docId),
    onSuccess: () => {
      if (contextId) {
        qc.invalidateQueries({
          queryKey: queryKeys.documents.historicalByContext(contextId),
        });
      }
      toast.success("Đã xóa tài liệu");
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Xóa tài liệu thất bại"));
    },
  });
}

export function useDeleteCharacterDocument(characterId?: string) {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (docId: string) => documentService.deleteCharacterDocument(docId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.documents.characterAll });
      if (characterId) {
        qc.invalidateQueries({
          queryKey: queryKeys.documents.characterByCharacter(characterId),
        });
      }
      toast.success("Đã xóa tài liệu");
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Xóa tài liệu thất bại"));
    },
  });
}

// POST /documents/{docId}/upload-pdf - Upload PDF file for an existing document
export function useUploadDocumentPdf() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({ docId, file }: { docId: string; file: File }) =>
      documentService.uploadPdf(docId, file),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.documents.all });
      toast.success("Đã upload PDF thành công");
    },
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Upload PDF thất bại"));
    },
  });
}

// GET /documents/{docId}/pdf-url - Create a signed Supabase URL for downloading PDF
export function useGetDocumentPdfUrl() {
  return useMutation({
    mutationFn: (docId: string) => documentService.getPdfUrl(docId),
    onError: (err: unknown) => {
      toast.error(getErrorMessage(err, "Không thể lấy link tải PDF"));
    },
  });
}

// POST /documents/pdf/upload-and-extract - Upload PDF + extract text before the
// document exists. No success toast: this is an intermediate step, the actual
// "document created" toast fires from the create-document mutation that follows.
export function useUploadAndExtractPdf() {
  return useMutation({
    mutationFn: ({
      file,
      entityType,
      entityId,
      onProgress,
      signal,
      enableAiVision,
      extractImages,
    }: {
      file: File;
      entityType?: DocumentEntityType;
      entityId?: string;
      /** Bao tien do sau moi trang xu ly xong (page/total) thay vi im lang cho toi khi xong. */
      onProgress?: (page: number, total: number) => void;
      /** Lets a "Hủy" button cancel a long-running OCR extraction. */
      signal?: AbortSignal;
      enableAiVision?: boolean;
      extractImages?: boolean;
    }) => documentService.uploadAndExtractPdfStream(file, entityType, entityId, onProgress, signal, enableAiVision, extractImages),
    onError: (err: unknown) => {
      // A user-initiated cancel (AbortController.abort()) isn't a failure — skip the toast.
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (axios.isCancel(err)) return;
      toast.error(getErrorMessage(err, "Không thể trích xuất nội dung từ PDF"));
    },
  });
}
