"use client";

import { normalizeText } from "@/lib/utils/normalize-text";
import * as React from "react";
import { documentError } from "@/lib/utils/content-validation";
import type { ColumnDef } from "@tanstack/react-table";
import {
  useMutation,
  useQueries,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { TablePagination } from "@/components/saas/accounts-table";
import {
  BookOpen,
  Search,
  User,
  Scroll,
  ExternalLink,
  Eye,
  FileText,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useRouter } from "next/navigation";
import { StaffShell } from "@/components/staff/staff-shell";
import { StaffDataTable } from "@/components/staff/staff-data-table";
import { StaffFormSelect } from "@/components/staff/staff-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectEmpty,
  SelectSearch,
  SelectTrigger,
  SelectValue,
  useSelectSearch,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { useCharacters } from "@/features/characters/hooks";
import { useEvents } from "@/features/events/hooks";
import {
  useGetDocumentPdfUrl,
  useUploadAndExtractPdf,
} from "@/features/documents/hooks";
import { documentService, type RagDocument } from "@/services/document.service";
import { PdfViewerDialog } from "@/components/staff/pdf-viewer-dialog";
import { StaffDocumentDetailDialog } from "@/components/staff/staff-document-detail-dialog";
import { NewDocumentPanel } from "@/components/staff/new-document-panel";
import type { Character } from "@/services/character.service";
import type { HistoricalEvent } from "@/services/event.service";
import { queryKeys } from "@/shared/query-key";
import { toast } from "sonner";
import { PDF_UPLOAD_FAILED } from "@/features/documents/hooks";
import { cn } from "@/lib/utils/cn";

type DocumentOwnerType = "character" | "context";

type StaffDocumentRow = {
  key: string;
  document: RagDocument;
  ownerType: DocumentOwnerType;
  ownerId: string;
  ownerName: string;
  ownerSubtitle?: string;
  linkedCharacters: Character[];
};

type CharacterDocumentForm = {
  ownerId: string;
  title: string;
  content: string;
  fileUrl?: string;
  pdfFile?: File;
};

const EMPTY_CHARACTER_DOCUMENT_FORM: CharacterDocumentForm = {
  ownerId: "",
  title: "",
  content: "",
};

const FILTERS: { value: "all" | DocumentOwnerType; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "character", label: "Nhân vật" },
  { value: "context", label: "Sự kiện lịch sử" },
];

function combineDocumentQueries(results: UseQueryResult<RagDocument[]>[]) {
  return {
    data: results.map((result) => result.data),
    isLoading: results.some((result) => result.isLoading),
  };
}

function getDocumentId(document: RagDocument) {
  return document.id ?? document.documentId;
}

function hasPdf(document: RagDocument) {
  return !!document.fileUrl?.trim();
}

function makeDocumentKey(
  document: RagDocument,
  ownerType: DocumentOwnerType,
  ownerId: string,
  index: number,
) {
  return getDocumentId(document) ?? `${ownerType}-${ownerId}-${index}`;
}

function getContextCharacters(context: HistoricalEvent, characters: Character[]) {
  return characters.filter(
    (character) =>
      character.contextId === context.id ||
      character.events?.some((event) => event.id === context.id),
  );
}

export default function StaffDocumentsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState("");
  const ownerSearch = useSelectSearch();
  const [filter, setFilter] = React.useState<"all" | DocumentOwnerType>("all");
  const [selectedKey, setSelectedKey] = React.useState<string | null>(null);
  const [detailOpen, setDetailOpen] = React.useState(false);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingRow, setEditingRow] = React.useState<StaffDocumentRow | null>(null);
  const [createOwnerType, setCreateOwnerType] = React.useState<DocumentOwnerType>(
    "character",
  );
  const [documentForm, setDocumentForm] = React.useState<CharacterDocumentForm>(
    EMPTY_CHARACTER_DOCUMENT_FORM,
  );
  const [deleteTarget, setDeleteTarget] = React.useState<StaffDocumentRow | null>(null);

  // PDF upload/download
  const getPdfUrl = useGetDocumentPdfUrl();
  const extractPdf = useUploadAndExtractPdf();

  // PDF viewer
  const [viewerOpen, setViewerOpen] = React.useState(false);
  const [viewerUrl, setViewerUrl] = React.useState<string | null>(null);
  const [viewerLoading, setViewerLoading] = React.useState(false);

  const invalidateCharacterDocuments = React.useCallback(
    (characterId?: string) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.characterAll });
      if (characterId) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.documents.characterByCharacter(characterId),
        });
      }
    },
    [queryClient],
  );

  const createCharacterDocument = useMutation({
    mutationFn: (data: CharacterDocumentForm) =>
      documentService.createCharacterDocument({
        characterId: data.ownerId,
        title: data.title,
        content: data.content,
        fileUrl: data.fileUrl,
        pdfFile: data.pdfFile,
      }),
    onSuccess: (document, data) => {
      invalidateCharacterDocuments(data.ownerId);
      toast.success("Đã tạo tài liệu nhân vật");
      if (document.pdfUploadFailed) toast.warning(PDF_UPLOAD_FAILED);
      setFormOpen(false);
      setDocumentForm(EMPTY_CHARACTER_DOCUMENT_FORM);
    },
    onError: () => {
      toast.error("Tạo tài liệu thất bại");
    },
  });

  const updateCharacterDocument = useMutation({
    mutationFn: ({
      docId,
      data,
    }: {
      docId: string;
      data: CharacterDocumentForm;
    }) =>
      documentService.updateCharacterDocument(docId, {
        title: data.title,
        content: data.content,
        type: "TEXT",
      }),
    onSuccess: (_document, variables) => {
      invalidateCharacterDocuments(variables.data.ownerId);
      toast.success("Đã cập nhật tài liệu");
      setFormOpen(false);
      setEditingRow(null);
      setDocumentForm(EMPTY_CHARACTER_DOCUMENT_FORM);
    },
    onError: () => {
      toast.error("Cập nhật tài liệu thất bại");
    },
  });

  const deleteCharacterDocument = useMutation({
    mutationFn: ({ docId }: { docId: string; characterId: string }) =>
      documentService.deleteCharacterDocument(docId),
    onSuccess: (_result, variables) => {
      invalidateCharacterDocuments(variables.characterId);
      toast.success("Đã xóa tài liệu");
      if (selectedKey === deleteTarget?.key) {
        setSelectedKey(null);
        setDetailOpen(false);
      }
      setDeleteTarget(null);
    },
    onError: () => {
      toast.error("Xóa tài liệu thất bại");
    },
  });

  const createHistoricalDocument = useMutation({
    mutationFn: (data: CharacterDocumentForm) =>
      documentService.createHistoricalDocument({
        contextId: data.ownerId,
        title: data.title,
        content: data.content,
        fileUrl: data.fileUrl,
        pdfFile: data.pdfFile,
      }),
    onSuccess: (document, data) => {
      if (document.pdfUploadFailed) toast.warning(PDF_UPLOAD_FAILED);
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.documents.historicalByContext(data.ownerId),
      });
      toast.success("Đã tạo tài liệu sự kiện lịch sử");
      setFormOpen(false);
      setDocumentForm(EMPTY_CHARACTER_DOCUMENT_FORM);
    },
    onError: () => {
      toast.error("Tạo tài liệu thất bại");
    },
  });

  const updateHistoricalDocument = useMutation({
    mutationFn: ({
      docId,
      data,
    }: {
      docId: string;
      data: CharacterDocumentForm;
    }) =>
      documentService.updateHistoricalDocument(docId, {
        title: data.title,
        content: data.content,
        type: "TEXT",
      }),
    onSuccess: (_document, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.documents.historicalByContext(variables.data.ownerId),
      });
      toast.success("Đã cập nhật tài liệu");
      setFormOpen(false);
      setEditingRow(null);
      setDocumentForm(EMPTY_CHARACTER_DOCUMENT_FORM);
    },
    onError: () => {
      toast.error("Cập nhật tài liệu thất bại");
    },
  });

  const deleteHistoricalDocument = useMutation({
    mutationFn: ({ docId }: { docId: string; contextId: string }) =>
      documentService.deleteHistoricalDocument(docId),
    onSuccess: (_result, variables) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.documents.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.documents.historicalByContext(variables.contextId),
      });
      toast.success("Đã xóa tài liệu");
      if (selectedKey === deleteTarget?.key) {
        setSelectedKey(null);
        setDetailOpen(false);
      }
      setDeleteTarget(null);
    },
    onError: () => {
      toast.error("Xóa tài liệu thất bại");
    },
  });

  const { data: eventsData, isLoading: isLoadingEvents } = useEvents({
    page: 1,
    limit: 100,
  });
  const { data: charactersData, isLoading: isLoadingCharacters } = useCharacters({
    page: 1,
    limit: 100,
  });

  const contexts = React.useMemo(
    () => (eventsData?.content ?? []).filter((context) => !context.deletedAt),
    [eventsData?.content],
  );
  const characters = React.useMemo(
    () =>
      (charactersData?.content ?? []).filter(
        (character) => !character.deletedAt && character.isActive !== false,
      ),
    [charactersData?.content],
  );

  // `useQueries` trả về mảng mới mỗi lần render → nếu đưa thẳng vào deps thì `rows`
  // (flatMap + sort localeCompare toàn bộ tài liệu) bị tính lại ở MỌI lần gõ phím.
  // `combine` (ổn định, khai báo ngoài component) được structural-share nên chỉ đổi
  // tham chiếu khi dữ liệu thật sự đổi.
  const contextDocumentQueries = useQueries({
    queries: contexts.map((context) => ({
      queryKey: queryKeys.documents.historicalByContext(context.id),
      queryFn: () => documentService.getHistoricalDocuments(context.id),
      enabled: !!context.id,
      staleTime: 1000 * 60 * 5,
    })),
    combine: combineDocumentQueries,
  });

  const characterDocumentQueries = useQueries({
    queries: characters.map((character) => ({
      queryKey: queryKeys.documents.characterByCharacter(character.id),
      queryFn: () => documentService.getCharacterDocuments(character.id),
      enabled: !!character.id,
      staleTime: 1000 * 60 * 5,
    })),
    combine: combineDocumentQueries,
  });

  const rows = React.useMemo<StaffDocumentRow[]>(() => {
    const contextRows = contexts.flatMap((context, contextIndex) => {
      const documents = contextDocumentQueries.data[contextIndex] ?? [];
      const linkedCharacters = getContextCharacters(context, characters);

      return documents.map((document, documentIndex) => ({
        key: makeDocumentKey(document, "context", context.id, documentIndex),
        document,
        ownerType: "context" as const,
        ownerId: context.id,
        ownerName: context.title,
        ownerSubtitle: context.year ? String(context.year) : undefined,
        linkedCharacters,
      }));
    });

    const characterRows = characters.flatMap((character, characterIndex) => {
      const documents = characterDocumentQueries.data[characterIndex] ?? [];

      return documents.map((document, documentIndex) => ({
        key: makeDocumentKey(document, "character", character.id, documentIndex),
        document,
        ownerType: "character" as const,
        ownerId: character.id,
        ownerName: character.name,
        ownerSubtitle: character.title,
        linkedCharacters: [character],
      }));
    });

    const collator = new Intl.Collator("vi");
    return [...characterRows, ...contextRows].sort((a, b) =>
      collator.compare(a.document.title ?? "", b.document.title ?? ""),
    );
  }, [characterDocumentQueries.data, characters, contextDocumentQueries.data, contexts]);

  // Chuỗi tìm kiếm đã lowercase sẵn cho từng dòng — tính 1 lần khi dữ liệu đổi, thay vì
  // toLowerCase() toàn bộ nội dung tài liệu (có thể là cả file PDF) ở mỗi phím gõ.
  const searchIndex = React.useMemo(
    () =>
      new Map(
        rows.map((row) => [
          row.key,
          normalizeText([
            row.document.title ?? "",
            row.ownerName,
            ...row.linkedCharacters.map((character) => character.name),
            row.document.content ?? "",
          ]
            .join("\n")),
        ]),
      ),
    [rows],
  );

  // Ô input cập nhật ngay, phần lọc + render bảng chạy ở mức ưu tiên thấp.
  const deferredSearch = React.useDeferredValue(search);

  const filteredRows = React.useMemo(() => {
    const q = normalizeText(deferredSearch);

    return rows.filter((row) => {
      if (filter !== "all" && row.ownerType !== filter) return false;
      if (!q) return true;
      return searchIndex.get(row.key)?.includes(q) ?? false;
    });
  }, [filter, rows, deferredSearch, searchIndex]);

  const [pageIndex, setPageIndex] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(20);
  // Về trang đầu khi đổi bộ lọc / từ khóa.
  const [prevFilterKey, setPrevFilterKey] = React.useState(`${filter}|${deferredSearch}`);
  if (prevFilterKey !== `${filter}|${deferredSearch}`) {
    setPrevFilterKey(`${filter}|${deferredSearch}`);
    setPageIndex(0);
  }
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePageIndex = Math.min(pageIndex, pageCount - 1);
  const pagedRows = React.useMemo(
    () => filteredRows.slice(safePageIndex * pageSize, (safePageIndex + 1) * pageSize),
    [filteredRows, safePageIndex, pageSize],
  );

  const characterDocumentCount = React.useMemo(
    () => rows.filter((row) => row.ownerType === "character").length,
    [rows],
  );

  const selectedRow =
    filteredRows.find((row) => row.key === selectedKey) ?? filteredRows[0];

  const hasAnyOwner = contexts.length > 0 || characters.length > 0;
  const isInitialLoadingDocuments =
    isLoadingEvents ||
    isLoadingCharacters ||
    contextDocumentQueries.isLoading ||
    characterDocumentQueries.isLoading;
  const isLoadingDocuments =
    isInitialLoadingDocuments && !rows.length && hasAnyOwner;

  const openCreateForm = React.useCallback(
    (ownerType: DocumentOwnerType) => {
      setEditingRow(null);
      setCreateOwnerType(ownerType);
      setDocumentForm({
        ...EMPTY_CHARACTER_DOCUMENT_FORM,
        ownerId:
          ownerType === "character"
            ? characters[0]?.id ?? ""
            : contexts[0]?.id ?? "",
      });
      setFormOpen(true);
    },
    [characters, contexts],
  );

  const openEditForm = React.useCallback((row: StaffDocumentRow) => {
    setEditingRow(row);
    setDocumentForm({
      ownerId: row.ownerId,
      title: row.document.title ?? "",
      content: row.document.content ?? "",
    });
    setFormOpen(true);
  }, []);

  const submitDocumentForm = React.useCallback(
    (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const title = documentForm.title.trim();
      const content = documentForm.content.trim();
      const ownerId = documentForm.ownerId;

      if (!ownerId) {
        toast.error("Vui lòng chọn đối tượng liên kết");
        return;
      }

      if (!title || !content) {
        toast.error("Vui lòng nhập tiêu đề và nội dung");
        return;
      }

      const invalid = documentError(title, content);
      if (invalid) {
        toast.error(invalid);
        return;
      }

      const payload = { ownerId, title, content };
      if (editingRow) {
        const docId = getDocumentId(editingRow.document);
        if (!docId) {
          toast.error("Không tìm thấy ID tài liệu");
          return;
        }
        if (editingRow.ownerType === "character") {
          updateCharacterDocument.mutate({ docId, data: payload });
          return;
        }
        updateHistoricalDocument.mutate({ docId, data: payload });
        return;
      }

      if (createOwnerType === "character") {
        createCharacterDocument.mutate(payload);
      } else {
        createHistoricalDocument.mutate(payload);
      }
    },
    [
      createCharacterDocument,
      createHistoricalDocument,
      createOwnerType,
      documentForm,
      editingRow,
      updateCharacterDocument,
      updateHistoricalDocument,
    ],
  );

  const columns = React.useMemo<ColumnDef<StaffDocumentRow>[]>(
    () => [
      {
        accessorKey: "document.title",
        header: "Tài liệu",
        cell: ({ row }) => (
          <button
            type="button"
            className="group w-[200px] text-left min-[1400px]:w-[340px]"
            onClick={() => setSelectedKey(row.original.key)}
          >
            {/* Fixed width + truncate: a long title or first line stretched the table past the panel. */}
            <p className="truncate text-sm font-semibold text-content-heading underline-offset-2 group-hover:underline">
              {row.original.document.title || "Tài liệu chưa đặt tên"}
            </p>
            <p className="mt-0.5 truncate text-xs text-content-muted">
              {/* Chỉ đưa đoạn đầu vào DOM — `truncate` chỉ ẩn bằng CSS, nội dung đầy đủ
                  (cả file PDF) vẫn bị render vào từng dòng nếu không cắt. */}
              {row.original.document.content?.slice(0, 160) || "Chưa có nội dung"}
            </p>
          </button>
        ),
      },
      {
        accessorKey: "ownerName",
        header: "Gắn với",
        cell: ({ row }) => {
          const isCharacter = row.original.ownerType === "character";
          return (
            <div className="min-w-[180px]">
              <p className="text-sm font-medium text-content-heading">
                {row.original.ownerName}
              </p>
              {row.original.ownerSubtitle && (
                <p className="text-xs text-content-muted">
                  {row.original.ownerSubtitle}
                </p>
              )}
              <span
                className={cn(
                  "mt-1 inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 text-[11px] font-semibold",
                  isCharacter
                    ? "border-accent-blue/25 bg-accent-blue/10 text-accent-blue"
                    : "border-accent-gold/30 bg-[var(--accent-gold-active-bg)] text-[var(--gold-on-light)]"
                )}
              >
                {isCharacter ? <User className="h-3 w-3" /> : <Scroll className="h-3 w-3" />}
                {isCharacter ? "Nhân vật" : "Sự kiện lịch sử"}
              </span>
              {/* Characters using it here: as a column of its own it sat under the pinned actions, unseen. */}
              {row.original.linkedCharacters.length > 0 && (
                <p className="mt-1 max-w-[220px] truncate text-xs text-content-muted min-[1400px]:max-w-[320px]" title={row.original.linkedCharacters.map((c) => c.name).join(", ")}>
                  Dùng bởi: {row.original.linkedCharacters.map((c) => c.name).join(", ")}
                </p>
              )}
            </div>
          );
        },
      },
      {
        id: "actions",
        header: () => <div className="text-right pr-2">Thao tác</div>,
        cell: ({ row }) => {
          const docId = getDocumentId(row.original.document);
          const hasDocId = !!docId;
          const canViewPdf = hasDocId && hasPdf(row.original.document);
          return (
            <div className="flex justify-end gap-1">
              {/* Tài liệu PDF cũng đã được trích xuất thành văn bản → luôn xem chi tiết được;
                  có file gốc thì thêm nút xem PDF bên cạnh. */}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="rounded-sm text-accent-blue"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedKey(row.original.key);
                  setDetailOpen(true);
                }}
                title="Xem nội dung"
                aria-label="Xem nội dung"
              >
                <FileText className="h-4 w-4" />
              </Button>
              {canViewPdf ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="rounded-sm text-accent-gold"
                  disabled={getPdfUrl.isPending}
                  onClick={async (e) => {
                    e.stopPropagation();
                    setViewerLoading(true);
                    setViewerOpen(true);
                    try {
                      const result = await getPdfUrl.mutateAsync(docId);
                      if (result.url) {
                        setViewerUrl(result.url);
                      }
                    } catch {
                      setViewerUrl(null);
                    } finally {
                      setViewerLoading(false);
                    }
                  }}
                  title="Xem file PDF gốc"
                  aria-label="Xem file PDF gốc"
                >
                  <Eye className="h-4 w-4" />
                </Button>
              ) : (
                <span className="size-8 shrink-0" aria-hidden="true" />
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="rounded-sm text-accent-blue"
                disabled={
                  !hasDocId ||
                  updateCharacterDocument.isPending ||
                  updateHistoricalDocument.isPending
                }
                onClick={(e) => {
                  e.stopPropagation();
                  openEditForm(row.original);
                }}
                title="Sửa tài liệu"
                aria-label="Sửa tài liệu"
              >
                <Pencil className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="rounded-sm text-[var(--header-text-muted)]"
                onClick={(e) => {
                  e.stopPropagation();
                  router.push(
                    row.original.ownerType === "character"
                      ? `/staff/characters/${row.original.ownerId}`
                      : `/staff/contexts/${row.original.ownerId}`,
                  );
                }}
                title={row.original.ownerType === "character" ? "Mở trang nhân vật" : "Mở trang sự kiện lịch sử"}
                aria-label={row.original.ownerType === "character" ? "Mở trang nhân vật" : "Mở trang sự kiện lịch sử"}
              >
                <ExternalLink className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="rounded-sm text-[var(--accent-danger)]"
                disabled={
                  !hasDocId ||
                  deleteCharacterDocument.isPending ||
                  deleteHistoricalDocument.isPending
                }
                onClick={(e) => {
                  e.stopPropagation();
                  setDeleteTarget(row.original);
                }}
                title="Xóa tài liệu"
                aria-label="Xóa tài liệu"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          );
        },
      },
    ],
    [
      router,
      getPdfUrl,
      updateCharacterDocument.isPending,
      updateHistoricalDocument.isPending,
      deleteCharacterDocument.isPending,
      deleteHistoricalDocument.isPending,
      openEditForm,
    ],
  );

  return (
    <StaffShell
      title="Quản lý tài liệu"
      label="Tài liệu"
      description="Tài liệu AI dựa vào để trả lời. Bấm một dòng để xem nội dung."
      icon={BookOpen}
      accent="var(--accent-blue)"
    >
      <section className="rounded-xl border p-6 bg-[var(--bg-surface)] border-border-card">
        {/* Same header as the other staff lists: title and count, the add action right, search and filter below. */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="text-base font-semibold text-content-heading">Danh sách tài liệu</h2>
            <p className="text-sm text-content-muted">{rows.length.toLocaleString("vi-VN")} tài liệu</p>
          </div>
          <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  className="h-10"
                  disabled={!characters.length && !contexts.length}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Thêm tài liệu
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  disabled={!characters.length}
                  onClick={() => openCreateForm("character")}
                >
                  <User className="mr-2 h-4 w-4" />
                  Thêm tài liệu nhân vật
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!contexts.length}
                  onClick={() => openCreateForm("context")}
                >
                  <Scroll className="mr-2 h-4 w-4" />
                  Thêm tài liệu sự kiện lịch sử
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
        </div>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative w-full sm:min-w-[260px] sm:flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-content-subtle" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm tài liệu, nhân vật, sự kiện lịch sử..."
              className="h-10 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] pl-10"
            />
          </div>
          <StaffFormSelect
            value={filter}
            onValueChange={(v) => setFilter(v as typeof filter)}
            options={FILTERS.map((item) => ({
              value: item.value,
              label: `${item.value === "all" ? "Mọi loại" : item.label} (${(item.value === "all" ? rows.length : item.value === "character" ? characterDocumentCount : rows.length - characterDocumentCount).toLocaleString("vi-VN")})`,
            }))}
            className="w-full rounded-sm sm:w-[200px]"
          />
        </div>

        {/* PDF Viewer Dialog */}
        <PdfViewerDialog
          open={viewerOpen}
          onOpenChange={setViewerOpen}
          pdfUrl={viewerUrl}
          isLoading={viewerLoading}
          title="Xem PDF"
        />

        <Dialog
          open={formOpen}
          onOpenChange={(open) => {
            setFormOpen(open);
            if (!open) {
              setEditingRow(null);
              setDocumentForm(EMPTY_CHARACTER_DOCUMENT_FORM);
            }
          }}
        >
          {/* Header fixed, body scrolls without padding of its own, so the panels' sticky Hủy/Lưu bars sit flush
              on the dialog's bottom edge instead of floating above text that still shows under them. */}
          <DialogContent className="rounded-xl flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[680px]">
            <DialogHeader className="shrink-0 border-b border-card-light-border px-6 py-4">
              <DialogTitle>
                {editingRow
                  ? "Sửa tài liệu"
                  : createOwnerType === "character"
                    ? "Thêm tài liệu nhân vật"
                    : "Thêm tài liệu sự kiện lịch sử"}
              </DialogTitle>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="px-6 pt-4 pb-6">
            {editingRow ? (
              <form className="space-y-4" onSubmit={submitDocumentForm}>
                <div className="space-y-2">
                  <Label>Đối tượng liên kết</Label>
                  <div className="rounded-sm border px-3 py-2 text-sm border-card-light-border text-content-heading">
                    {editingRow.ownerType === "character" ? "Nhân vật" : "Sự kiện lịch sử"}:{" "}
                    {editingRow.ownerName}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="document-title">Tiêu đề</Label>
                  <Input
                    id="document-title"
                    value={documentForm.title}
                    onChange={(event) =>
                      setDocumentForm((current) => ({
                        ...current,
                        title: event.target.value,
                      }))
                    }
                    placeholder="Nhập tiêu đề tài liệu"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="document-content">Nội dung</Label>
                  <Textarea
                    id="document-content"
                    value={documentForm.content}
                    onChange={(event) =>
                      setDocumentForm((current) => ({
                        ...current,
                        content: event.target.value,
                      }))
                    }
                    placeholder="Nhập nội dung tài liệu"
                    className="min-h-[240px]"
                  />
                </div>

                {/* Pinned to the bottom of the dialog so a long text doesn't hide "Lưu" below the fold. */}
                <div className="sticky bottom-0 z-10 -mx-6 -mb-6 flex justify-end gap-2 border-t border-card-light-border bg-bg-elevated px-6 py-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setFormOpen(false)}
                  >
                    Hủy
                  </Button>
                  <Button
                    type="submit"
                    disabled={updateCharacterDocument.isPending || updateHistoricalDocument.isPending}
                  >
                    {updateCharacterDocument.isPending || updateHistoricalDocument.isPending
                      ? "Đang lưu..."
                      : "Lưu thay đổi"}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                {createOwnerType === "character" ? (
                  <div className="space-y-2">
                    <Label htmlFor="document-character">Nhân vật</Label>
                    <Select
                      value={documentForm.ownerId}
                      onValueChange={(value) =>
                        setDocumentForm((current) => ({ ...current, ownerId: value }))
                      }
                      onOpenChange={ownerSearch.onOpenChange}
                    >
                      <SelectTrigger id="document-character" className="w-full">
                        <SelectValue placeholder="Chọn nhân vật" />
                      </SelectTrigger>
                      <SelectContent className="max-h-80">
                        <SelectSearch value={ownerSearch.search} onChange={ownerSearch.setSearch} placeholder="Tìm nhân vật..." />
                        {!characters.some((character) => ownerSearch.matches(character.name)) && <SelectEmpty />}
                        {characters.filter((character) => character.id === documentForm.ownerId || ownerSearch.matches(character.name)).map((character) => (
                          <SelectItem key={character.id} value={character.id}>
                            {character.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label htmlFor="document-context">Sự kiện lịch sử</Label>
                    <Select
                      value={documentForm.ownerId}
                      onValueChange={(value) =>
                        setDocumentForm((current) => ({ ...current, ownerId: value }))
                      }
                      onOpenChange={ownerSearch.onOpenChange}
                    >
                      <SelectTrigger id="document-context" className="w-full">
                        <SelectValue placeholder="Chọn sự kiện lịch sử" />
                      </SelectTrigger>
                      <SelectContent className="max-h-80">
                        <SelectSearch value={ownerSearch.search} onChange={ownerSearch.setSearch} placeholder="Tìm sự kiện lịch sử..." />
                        {!contexts.some((context) => ownerSearch.matches(context.title)) && <SelectEmpty />}
                        {contexts.filter((context) => context.id === documentForm.ownerId || ownerSearch.matches(context.title)).map((context) => (
                          <SelectItem key={context.id} value={context.id}>
                            {context.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <NewDocumentPanel
                  disabled={!documentForm.ownerId}
                  onCreateText={async ({ title, content }) => {
                    if (!documentForm.ownerId) {
                      toast.error("Vui lòng chọn đối tượng liên kết");
                      return;
                    }
                    if (createOwnerType === "character") {
                      await createCharacterDocument.mutateAsync({
                        ownerId: documentForm.ownerId,
                        title,
                        content,
                      });
                    } else {
                      await createHistoricalDocument.mutateAsync({
                        ownerId: documentForm.ownerId,
                        title,
                        content,
                      });
                    }
                  }}
                  isCreateTextPending={createCharacterDocument.isPending || createHistoricalDocument.isPending}
                  onExtractPdf={async (file, onProgress, signal, enableAiVision, extractImages) => {
                    if (!documentForm.ownerId) {
                      toast.error("Vui lòng chọn đối tượng liên kết");
                      throw new Error("Missing owner");
                    }
                    return extractPdf.mutateAsync({
                      file,
                      entityType: createOwnerType,
                      entityId: documentForm.ownerId,
                      onProgress,
                      signal,
                      enableAiVision,
                      extractImages,
                    });
                  }}
                  isExtractPdfPending={extractPdf.isPending}
                  onCreatePdf={async ({ title, content, fileUrl, file }) => {
                    if (!documentForm.ownerId) {
                      toast.error("Vui lòng chọn đối tượng liên kết");
                      return;
                    }
                    if (createOwnerType === "character") {
                      await createCharacterDocument.mutateAsync({
                        ownerId: documentForm.ownerId,
                        title,
                        content,
                        fileUrl,
                        pdfFile: file,
                      });
                    } else {
                      await createHistoricalDocument.mutateAsync({
                        ownerId: documentForm.ownerId,
                        title,
                        content,
                        fileUrl,
                        pdfFile: file,
                      });
                    }
                  }}
                  isCreatePdfPending={createCharacterDocument.isPending || createHistoricalDocument.isPending}
                />

              </div>
            )}
            </div>
            </div>
          </DialogContent>
        </Dialog>

        <ConfirmDialog
          open={!!deleteTarget}
          onOpenChange={(open) => {
            if (!open) setDeleteTarget(null);
          }}
          title="Xóa tài liệu?"
          description={`Tài liệu "${deleteTarget?.document.title || "chưa đặt tên"}" sẽ bị xóa khỏi ${deleteTarget?.ownerType === "context" ? "sự kiện lịch sử" : "nhân vật"} ${deleteTarget?.ownerName || ""}.`}
          confirmLabel="Xóa"
          variant="danger"
          isPending={
            deleteCharacterDocument.isPending || deleteHistoricalDocument.isPending
          }
          onConfirm={() => {
            const docId = deleteTarget ? getDocumentId(deleteTarget.document) : undefined;
            if (!deleteTarget || !docId) return;
            if (deleteTarget.ownerType === "character") {
              deleteCharacterDocument.mutate({
                docId,
                characterId: deleteTarget.ownerId,
              });
              return;
            }
            deleteHistoricalDocument.mutate({
              docId,
              contextId: deleteTarget.ownerId,
            });
          }}
        />

        <div className="mt-5">
          <StaffDataTable
            columns={columns}
            data={pagedRows}
            isLoading={isLoadingDocuments}
            isFetching={search !== deferredSearch}
            emptyMessage="Không tìm thấy tài liệu phù hợp."
            onRowClick={(row) => {
              setSelectedKey(row.key);
              setDetailOpen(true);
            }}
          />
          {filteredRows.length > 0 && (
            <TablePagination
              pageIndex={safePageIndex}
              pageSize={pageSize}
              total={filteredRows.length}
              pageSizeOptions={[10, 20, 50, 100]}
              onPageChange={setPageIndex}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPageIndex(0);
              }}
            />
          )}
        </div>

        {/* Document Detail Dialog */}
        {selectedRow && (
          <StaffDocumentDetailDialog
            open={detailOpen}
            onOpenChange={setDetailOpen}
            title={selectedRow.document.title}
            content={selectedRow.document.content}
            emptyContentMessage="Chưa có nội dung."
            titleBadge={
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold border",
                  selectedRow.ownerType === "character"
                    ? "bg-accent-blue/10 text-accent-blue border-accent-blue/25"
                    : "bg-[var(--accent-gold-active-bg)] text-[var(--gold-on-light)] border-accent-gold/30"
                )}
              >
                {selectedRow.ownerType === "character" ? <User className="h-3 w-3" /> : <Scroll className="h-3 w-3" />}
                {selectedRow.ownerType === "character" ? "Nhân vật" : "Sự kiện lịch sử"}
              </span>
            }
            meta={
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Owner Info */}
                <div className="rounded-sm border p-4 border-[var(--border-strong)] bg-[var(--bg-surface)]">
                  <p className="text-sm font-semibold text-content-heading">
                    Đối tượng liên kết
                  </p>
                  <p className="mt-2 text-sm font-medium text-content-heading">
                    {selectedRow.ownerName}
                  </p>
                  {selectedRow.ownerSubtitle && (
                    <p className="text-xs mt-0.5 text-content-muted">
                      {selectedRow.ownerSubtitle}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 mt-3">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setDetailOpen(false);
                        router.push(
                          selectedRow.ownerType === "character"
                            ? `/staff/characters/${selectedRow.ownerId}`
                            : `/staff/contexts`,
                        );
                      }}
                    >
                      <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                      Mở {selectedRow.ownerType === "character" ? "nhân vật" : "sự kiện lịch sử"}
                    </Button>
                    {getDocumentId(selectedRow.document) && hasPdf(selectedRow.document) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={getPdfUrl.isPending}
                        onClick={async () => {
                          const docId = getDocumentId(selectedRow.document);
                          if (!docId) return;
                          setViewerLoading(true);
                          setViewerOpen(true);
                          try {
                            const result = await getPdfUrl.mutateAsync(docId);
                            if (result.url) {
                              setViewerUrl(result.url);
                            }
                          } catch {
                            setViewerUrl(null);
                          } finally {
                            setViewerLoading(false);
                          }
                        }}
                        className="text-accent-gold border-accent-gold/30"
                      >
                        <Eye className="mr-1.5 h-3.5 w-3.5" />
                        {getPdfUrl.isPending ? "Đang tải..." : "Xem PDF"}
                      </Button>
                    )}
                  </div>
                </div>

                {/* Linked Characters */}
                <div className="rounded-sm border p-4 border-[var(--border-strong)] bg-[var(--bg-surface)]">
                  <p className="text-sm font-semibold text-content-heading">
                    Nhân vật sử dụng
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {selectedRow.linkedCharacters.length ? (
                      selectedRow.linkedCharacters.map((character) => (
                        <span
                          key={character.id}
                          className="inline-flex items-center gap-1 rounded-sm border px-2.5 py-1 text-xs font-medium border-accent-blue/25 bg-accent-blue/10 text-accent-blue"
                        >
                          <User className="h-3 w-3" />
                          {character.name}
                        </span>
                      ))
                    ) : (
                      <p className="text-xs text-content-muted">
                        Chưa có nhân vật liên quan.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            }
          />
        )}
      </section>
    </StaffShell>
  );
}

