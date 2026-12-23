import * as React from "react";
import { toast } from "sonner";
import {
  documentError,
  hasValidationErrors,
  validateContextDraft,
  type ContextValidationField,
  type ValidationErrors,
} from "@/lib/utils/content-validation";
import type { RagDocument } from "@/services/document.service";
import {
  EMPTY_CONTEXT_DRAFT,
  FORM_TABS,
  TAB_ERROR_FIELDS,
  type ContextDraft,
  type FormTabKey,
  type QueuedDocument,
  type StaffContextDetailViewProps,
} from "./staff-context-detail-view.types";

const VALIDATED_FIELDS: ContextValidationField[] = [
  "name",
  "description",
  "era",
  "year",
  "location",
  "imageUrl",
  "videoUrl",
];

/**
 * All state, derived values, and handlers for the historical-context detail
 * form — kept separate from `StaffContextDetailView` so that component only
 * has to worry about rendering.
 */
export function useStaffContextDetailView(props: StaffContextDetailViewProps) {
  const {
    mode,
    initialDraft,
    onSave,
    isPending,
    initialEditing,
    initialTab,
    onUpdateDocument,
  } = props;

  const [draft, setDraft] = React.useState<ContextDraft>(initialDraft || EMPTY_CONTEXT_DRAFT);
  const [isEditing, setIsEditing] = React.useState(mode === "create" || !!initialEditing);
  const [cancelDialogOpen, setCancelDialogOpen] = React.useState(false);
  const [leaveDialogOpen, setLeaveDialogOpen] = React.useState(false);
  const [errors, setErrors] = React.useState<ValidationErrors<ContextValidationField>>({});
  const [activeTab, setActiveTab] = React.useState<FormTabKey>(initialTab ?? "basic");

  /* ── Document view/edit/delete (edit mode) ── */
  const [viewingDocument, setViewingDocument] = React.useState<RagDocument | null>(null);
  const [editingDocument, setEditingDocument] = React.useState<RagDocument | null>(null);
  const [editDraftTitle, setEditDraftTitle] = React.useState("");
  const [editDraftContent, setEditDraftContent] = React.useState("");
  const [isSavingDocumentEdit, setIsSavingDocumentEdit] = React.useState(false);
  const [deleteDocumentTarget, setDeleteDocumentTarget] = React.useState<RagDocument | null>(null);

  const tabHasError = React.useCallback(
    (tab: FormTabKey) => TAB_ERROR_FIELDS[tab].some((field) => !!errors[field]),
    [errors],
  );

  /* ── PDF dialog state ── */
  const [viewerOpen, setViewerOpen] = React.useState(false);
  const [viewerUrl, setViewerUrl] = React.useState<string | null>(null);
  const [viewerLoading, setViewerLoading] = React.useState(false);

  /* ── PDF file for create mode ── */
  /** Why the document being written cannot be saved yet (see NewDocumentPanel.onBlockChange). */
  const [documentBlock, setDocumentBlock] = React.useState<string | null>(null);
  const [queuedDocuments, setQueuedDocuments] = React.useState<QueuedDocument[]>([]);
  const [pendingPdfFile, setPendingPdfFile] = React.useState<File | null>(null);
  const [pendingPdfFileUrl, setPendingPdfFileUrl] = React.useState<string | null>(null);
  const [pendingPdfPageCount, setPendingPdfPageCount] = React.useState<number | null>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = React.useState<string | null>(null);
  const [pdfOcrProgress, setPdfOcrProgress] = React.useState<{ page: number; total: number } | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  /* ── Media files (image/video) for create mode ── */
  const [pendingImageFile, setPendingImageFile] = React.useState<File | null>(null);
  const [pendingVideoFile, setPendingVideoFile] = React.useState<File | null>(null);
  const [pendingImagePreviewUrl, setPendingImagePreviewUrl] = React.useState<string | null>(null);
  const [pendingVideoPreviewUrl, setPendingVideoPreviewUrl] = React.useState<string | null>(null);

  const isDirty = React.useMemo(() => {
    if (queuedDocuments.length > 0) return true;
    if (!initialDraft) return draft.name !== "" || draft.description !== "";

    const keys: (keyof ContextDraft)[] = [
      "name", "description", "era", "year", "location", "imageUrl", "videoUrl",
      "isPublished", "documentContent",
    ];

    return keys.some((key) => (draft[key] ?? "") !== (initialDraft[key] ?? ""));
  }, [draft, initialDraft, queuedDocuments.length]);

  const set = (field: keyof ContextDraft) => (val: string | boolean) =>
    setDraft((s) => {
      const next = { ...s, [field]: val };

      // The TCN box changes which years are valid.
      const errorField = (field === "isBC" ? "year" : field) as ContextValidationField;
      if (VALIDATED_FIELDS.includes(errorField)) {
        const nextErrors = validateContextDraft(next);
        setErrors((prev) => {
          const updated = { ...prev };
          if (nextErrors[errorField]) {
            updated[errorField] = nextErrors[errorField];
          } else {
            delete updated[errorField];
          }
          return updated;
        });
      }

      return next;
    });

  const getDocumentId = React.useCallback(
    (document: RagDocument) => document.id ?? document.documentId,
    [],
  );

  const openDocumentEdit = (document: RagDocument) => {
    setEditingDocument(document);
    setEditDraftTitle(document.title ?? "");
    setEditDraftContent(document.content ?? "");
  };

  const closeDocumentEdit = () => {
    setEditingDocument(null);
  };

  const handleSaveDocumentEdit = async () => {
    if (!editingDocument || !onUpdateDocument) return;
    const docId = getDocumentId(editingDocument);
    if (!docId) return;
    const invalid = documentError(editDraftTitle, editDraftContent);
    if (invalid) {
      toast.error(invalid);
      return;
    }
    setIsSavingDocumentEdit(true);
    try {
      await onUpdateDocument(docId, { title: editDraftTitle.trim(), content: editDraftContent.trim() });
      closeDocumentEdit();
    } catch {
      // onUpdateDocument's hook already shows an error toast
    } finally {
      setIsSavingDocumentEdit(false);
    }
  };

  const cancelEditing = () => {
    if (initialDraft) setDraft(initialDraft);
    setIsEditing(false);
  };

  // Skipped while actively editing so an unrelated parent re-render
  // (background refetch, sibling query update, ...) can't stomp unsaved
  // local edits — e.g. a just-toggled publish switch reverting before the
  // user hits Save.
  React.useEffect(() => {
    if (initialDraft && !isEditing) setDraft(initialDraft);
  }, [initialDraft, isEditing]);

  React.useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty && isEditing) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty, isEditing]);

  const isCreated = mode === "edit" || !!draft.id;

  const draftValidationErrors = React.useMemo(() => validateContextDraft(draft), [draft]);
  const hasDraftErrors = hasValidationErrors(draftValidationErrors);
  // A PDF still being extracted is caught in handleSaveClick (documentBlock), which says why it cannot save yet.
  // Field errors don't disable Save: clicking it runs showValidationErrors, which marks every invalid field and
  // jumps to its tab. A silently disabled button left staff guessing which required field was missing.
  const canSave = !isPending;
  const canPublish = !isEditing || !hasDraftErrors;
  const publishBlockedMessage = "⚠ Cần hoàn tất các trường bắt buộc trước khi xuất bản.";

  const showValidationErrors = (nextErrors: ValidationErrors<ContextValidationField> = draftValidationErrors) => {
    setErrors(nextErrors);
    const firstInvalidTab = FORM_TABS.find((tab) =>
      TAB_ERROR_FIELDS[tab.key].some((field) => !!nextErrors[field]),
    );
    if (firstInvalidTab) setActiveTab(firstInvalidTab.key);
    toast.error("Vui lòng kiểm tra các trường bắt buộc và định dạng năm/URL.");
  };

  const handleSaveClick = async () => {
    if (hasDraftErrors) {
      showValidationErrors();
      return;
    }
    if (documentBlock) {
      setActiveTab("rag");
      toast.error("Tài liệu chưa sẵn sàng", { description: documentBlock });
      return;
    }
    setErrors({});
    // pendingPdfFile/pendingImageFile/pendingVideoFile live in local hook
    // state (not in `draft`) so their pickers can reset independently of
    // form fields — they have to be merged back in here or the selected
    // files never reach onSave.
    const saved = await onSave({ ...draft, pendingPdfFile, pendingPdfFileUrl, pendingImageFile, pendingVideoFile, queuedDocuments });
    if (saved !== false) setQueuedDocuments([]);
    // Leave editing only on success. Watching isPending used to exit on failures too, which locked a failed
    // create form (no Save, no Edit) and dropped unsaved edits after a failed update (e.g. a duplicate name).
    if (saved !== false && mode === "edit") setIsEditing(false);
  };

  return {
    queuedDocuments,
    setQueuedDocuments,
    draft,
    isEditing,
    setIsEditing,
    isDirty,
    set,
    cancelEditing,

    cancelDialogOpen,
    setCancelDialogOpen,
    leaveDialogOpen,
    setLeaveDialogOpen,

    errors,
    setDocumentBlock,
    tabHasError,
    activeTab,
    setActiveTab,
    hasDraftErrors,
    canSave,
    canPublish,
    publishBlockedMessage,
    showValidationErrors,
    handleSaveClick,

    getDocumentId,
    viewingDocument,
    setViewingDocument,
    editingDocument,
    editDraftTitle,
    setEditDraftTitle,
    editDraftContent,
    setEditDraftContent,
    openDocumentEdit,
    closeDocumentEdit,
    handleSaveDocumentEdit,
    isSavingDocumentEdit,
    deleteDocumentTarget,
    setDeleteDocumentTarget,

    viewerOpen,
    setViewerOpen,
    viewerUrl,
    setViewerUrl,
    viewerLoading,
    setViewerLoading,
    pendingPdfFile,
    setPendingPdfFile,
    pendingPdfFileUrl,
    setPendingPdfFileUrl,
    pendingPdfPageCount,
    setPendingPdfPageCount,
    pdfPreviewUrl,
    setPdfPreviewUrl,
    pdfOcrProgress,
    setPdfOcrProgress,
    fileInputRef,

    pendingImageFile,
    setPendingImageFile,
    pendingVideoFile,
    setPendingVideoFile,
    pendingImagePreviewUrl,
    setPendingImagePreviewUrl,
    pendingVideoPreviewUrl,
    setPendingVideoPreviewUrl,

    isCreated,
  };
}
