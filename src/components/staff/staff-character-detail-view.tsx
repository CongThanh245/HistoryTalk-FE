"use client";

import * as React from "react";
import {
  ArrowLeft as ArrowLeftIcon,
  Pencil as PencilIcon,
  MessageCircleMore as ChatCircleDotsIcon,
  Eye as EyeIcon,
  Link as LinkIcon,
  CheckCircle as CheckCircleIcon,
  Plus as PlusIcon,
  History as HistoryIcon,
  Loader2 as Loader2Icon,
  ScrollText as ScrollIcon,
  Trash2 as TrashIcon,
  MapPin as MapPinIcon,
  Image as ImageIcon,
  Video as VideoIcon,
  Box as CubeIcon,
  CircleCheck as CheckIcon,
  CircleAlert as AlertIcon,
  Columns2 as ColumnsIcon,
  Globe,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isValidUrl } from "@/lib/utils/url";
import { cn } from "@/lib/utils/cn";
import {
  StaffFormLabel,
  StaffFormInput,
  StaffFormTextarea,
} from "@/components/staff/staff-form";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StaffFormSection } from "./staff-form-section";
import { useScrollSections } from "./use-scroll-sections";
import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { ChatMain } from "@/components/chat/chat-main";
import { ExamStartDialog } from "@/components/chat/exam-start-dialog";
import { CHAT_MODE_LABELS, type ChatSession } from "@/services/chat.service";
import { formatVietnamDateTime } from "@/lib/utils/datetime";
import { StaffCharacterMediaPreview } from "@/components/staff/staff-media-preview";
import { MediaSlotField } from "@/components/staff/media-slot-field";
import { CharacterVoiceFields } from "@/components/staff/character-voice-fields";
import { PortraitSettingsEditor } from "@/components/staff/portrait-settings-editor";
import { NewDocumentPanel } from "@/components/staff/new-document-panel";
import { WikipediaCharacterImportDialog, type WikiCharacterFill } from "@/components/staff/wikipedia-character-import-dialog";
import { MarkdownMessage } from "@/components/chat/MarkdownMessage";
import { StaffPublishToggle } from "@/components/staff/staff-publish-toggle";
import { StaffDocumentDetailDialog } from "@/components/staff/staff-document-detail-dialog";
import type { EventEraBackend } from "@/services/event.service";
import { toast } from "sonner";
import { useAuthStore } from "@/store/auth.store";
import { PdfViewerDialog } from "@/components/staff/pdf-viewer-dialog";
import { hasValidationErrors, validateContextDraft } from "@/lib/utils/content-validation";
import { FORM_TABS, type FormTabKey, type StaffCharacterDetailViewProps } from "./staff-character-detail-view.types";
import { useStaffCharacterDetailView } from "./use-staff-character-detail-view";

export type { CharacterDraft } from "./staff-character-detail-view.types";

const SECTION_KEYS = FORM_TABS.map((t) => t.key);
export { EMPTY_CHARACTER_DRAFT } from "./staff-character-detail-view.types";

// Mirrors config.storage.mediaMaxUploadMb on the backend — Supabase's
// project-wide storage upload limit (Project Settings → Storage), not
// per-type. Checked client-side too so an oversized file gets rejected the
// moment it's picked instead of after filling out the whole form and
// waiting for the request to fail. Keep this in sync manually if that
// Supabase setting ever changes.
const MEDIA_MAX_UPLOAD_MB = 50;
const MEDIA_MAX_UPLOAD_BYTES = MEDIA_MAX_UPLOAD_MB * 1024 * 1024;
const MEDIA_SIZE_HINT = `Tối đa ${MEDIA_MAX_UPLOAD_MB}MB`;
// Backend: 2D images up to 20MB (DirectBinaryUploadStrategy, pending BE bump from 10MB); 3D models are bounded by the 50MB multipart cap.
const IMAGE_MAX_UPLOAD_MB = 20;

/** Sentinel id for the not-yet-created document being composed in create mode — it reuses the same view/edit/delete dialogs as a real, already-imported RagDocument. */
const PENDING_DOCUMENT_ID = "pending";

function ValidationErrorText({ message }: { message?: string }) {
  return message ? (
    <p className="text-[11px] font-medium text-[var(--accent-danger)]">
      {message}
    </p>
  ) : null;
}

/** "10/9/1385", "1385 TCN", or "" — whatever parts of the date are known. */
function formatLifeDate(day: string, month: string, year: string, isBc: boolean) {
  if (!year) return "";
  return [day, month, year].filter(Boolean).join("/") + (isBc ? " TCN" : "");
}

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function StaffCharacterDetailView(props: StaffCharacterDetailViewProps) {
  const {
    mode,
    eventOptions,
    isLoadingEvents,
    documents = [],
    isLoadingDocuments = false,
    onDeleteDocument,
    isDeleteDocumentPending = false,
    onGetDocumentPdfUrl,
    isGetDocumentPdfUrlPending = false,
    onUnmapContext,
    isMapContextPending,
    isPending,
    onUploadMedia,
    isUploadMediaPending = false,
    onDeleteMedia,
    isDeleteMediaPending = false,
    onCreateTextDocument,
    isCreateTextDocumentPending = false,
    onExtractPdfDocument,
    isExtractPdfDocumentPending = false,
    onCreatePdfDocument,
    isCreatePdfDocumentPending = false,
    onUpdateDocument,
    isUpdateDocumentPending = false,
  } = props;

  const router = useRouter();
  const contextSearch = useSelectSearch();
  const {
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
    tabHasError,
    activeTab,
    setActiveTab,
    hasDraftErrors,
    hasPublishErrors,
    hasUnpublishedLinkedContext,
    canSave,
    canPublishCharacter,
    publishBlockedMessage,
    showValidationErrors,
    publishValidationErrors,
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
    setPendingPdfFileUrl,
    setPendingPdfFile,
    pendingImageFile,
    setPendingImageFile,
    pendingModelFile,
    setPendingModelFile,
    pendingVideoFile,
    setPendingVideoFile,
    pendingImagePreviewUrl,
    setPendingImagePreviewUrl,
    pendingVideoPreviewUrl,
    setPendingVideoPreviewUrl,
    isCreated,
    characterId,
    sessionId,
    setSessionId,
    activeChatContextId,
    chatCharacter,
    chatInitializingLabel,
    startTestExam,
    startTestInterview,
    testSessionMode,
    isStartingTestExam,
    canStartChat,
    testSessions,
    startNewTestSession,
    selectTestSession,
    isCreatingTestSession,
    selectedContextId,
    setSelectedContextId,
    mappedContexts,
    handleMapContext,
    handleRemoveContext,
    quickCreateOpen,
    setQuickCreateOpen,
    quickCtx,
    setQuickContextField,
    quickErrors,
    resetQuickCtx,
    createEvent,
    draftStorageKey,
    restoredDocument,
    discardSavedDraft,
  } = useStaffCharacterDetailView(props);
  const deferredCharEditContent = React.useDeferredValue(editDraftContent);
  const [isTestExamDialogOpen, setIsTestExamDialogOpen] = React.useState(false);

  // AI 3D generation is limited to content admins and teachers (matches the backend @PreAuthorize).
  const userRole = useAuthStore((s) => s.user?.role);
  const canTunePortrait = userRole === "CONTENT_ADMIN" || userRole === "TEACHER";

  type MediaKind = "IMAGE_2D" | "MODEL_3D" | "VIDEO";

  // In edit mode the character already exists, so a picked file uploads
  // immediately; in create mode there's no characterId yet, so the file is
  // held as "pending" and actually uploaded by the page's onSave handler
  // right after the character is created (mirrors the PDF pendingPdfFile flow).
  const handleMediaPick = async (
    file: File,
    mediaType: MediaKind,
    setPendingFile: (file: File | null) => void,
    setPendingPreviewUrl?: (url: string | null) => void,
  ) => {
    if (file.size > MEDIA_MAX_UPLOAD_BYTES) {
      toast.error(`${MEDIA_SIZE_HINT}. File đã chọn nặng ${(file.size / 1024 / 1024).toFixed(1)}MB.`);
      return;
    }

    if (isCreated && onUploadMedia) {
      try {
        await onUploadMedia(characterId, file, mediaType);
      } catch {
        // onUploadMedia's hook already shows an error toast
      }
      return;
    }
    setPendingFile(file);
    setPendingPreviewUrl?.(URL.createObjectURL(file));
  };

  const handleMediaClear = async (
    mediaType: MediaKind,
    pendingFile: File | null,
    setPendingFile: (file: File | null) => void,
    pendingPreviewUrl?: string | null,
    setPendingPreviewUrl?: (url: string | null) => void,
  ) => {
    if (pendingFile) {
      if (pendingPreviewUrl && setPendingPreviewUrl) {
        URL.revokeObjectURL(pendingPreviewUrl);
        setPendingPreviewUrl(null);
      }
      setPendingFile(null);
      return;
    }
    if (isCreated && onDeleteMedia) {
      try {
        await onDeleteMedia(characterId, mediaType);
      } catch {
        // onDeleteMedia's hook already shows an error toast
      }
    }
  };

  const bornText = formatLifeDate(draft.bornDay, draft.bornMonth, draft.bornYear, draft.isBornBc);
  const deathText = formatLifeDate(draft.deathDay, draft.deathMonth, draft.deathYear, draft.isDeathBc);
  const lifeSpan = bornText || deathText ? `${bornText || "?"} – ${deathText || "?"}` : "";
  const lifeSpanYears =
    draft.bornYear || draft.deathYear
      ? `${draft.bornYear || "?"}${draft.isBornBc ? " TCN" : ""} – ${draft.deathYear || "?"}${draft.isDeathBc ? " TCN" : ""}`
      : "";

  const formScrollRef = React.useRef<HTMLDivElement>(null);

  // Wikipedia prefill. A picked article for the RAG document remounts the document panel (nonce) so it opens
  // straight into the editor with that text.
  const [wikiOpen, setWikiOpen] = React.useState(false);
  const [wikiDoc, setWikiDoc] = React.useState<{ nonce: number; doc: { title: string; content: string } | null }>({
    nonce: 0,
    doc: null,
  });
  const applyWikipedia = (fill: WikiCharacterFill) => {
    if (fill.name) set("name")(fill.name);
    if (fill.title) set("title")(fill.title);
    if (fill.born) {
      set("bornDay")(fill.born.day);
      set("bornMonth")(fill.born.month);
      set("bornYear")(fill.born.year);
      set("isBornBc")(fill.born.bc);
    }
    if (fill.death) {
      set("deathDay")(fill.death.day);
      set("deathMonth")(fill.death.month);
      set("deathYear")(fill.death.year);
      set("isDeathBc")(fill.death.bc);
    }
    if (fill.background) set("background")(fill.background);
    if (fill.image) set("image")(fill.image);
    if (fill.document) setWikiDoc((w) => ({ nonce: w.nonce + 1, doc: fill.document ?? null }));
    toast.success("Đã điền từ Wikipedia. Kiểm tra lại các tab trước khi lưu.");
  };

  // Counts on the tabs let staff see how complete a character is without opening each tab.
  const tabCounts: Partial<Record<FormTabKey, number>> =
    mode === "edit" && !isLoadingDocuments ? { rag: documents.length, context: mappedContexts.length } : {};

  const documentCount = mode === "edit" ? documents.length : draft.documentContent?.trim() ? 1 : 0;
  const checklist: { label: string; done: boolean; tab: FormTabKey }[] = [
    { label: "Ảnh nhân vật", done: !!draft.image || !!pendingImageFile, tab: "media" },
    { label: "Mô hình 3D", done: !!draft.modelUrl || !!pendingModelFile, tab: "media" },
    { label: "Tiểu sử", done: !!draft.background.trim(), tab: "content" },
    { label: "Tính cách", done: !!draft.personality.trim(), tab: "content" },
    { label: documentCount ? `${documentCount} tài liệu` : "Chưa có tài liệu", done: documentCount > 0, tab: "rag" },
    {
      label: mappedContexts.length ? `${mappedContexts.length} bối cảnh` : "Chưa liên kết bối cảnh",
      done: mappedContexts.length > 0,
      tab: "context",
    },
  ];

  // One long form: the tab bar scrolls to a section and follows the section in view.
  const { goTo: goToTab } = useScrollSections(SECTION_KEYS, formScrollRef, activeTab, setActiveTab);

  return (
    <div className="flex flex-col h-full overflow-hidden bg-[var(--bg-main)]">
      {/* ═══════ Header ═══════ */}
      <div
        className="flex items-center justify-between px-6 py-4 border-b shrink-0 border-[var(--border-default)]"
      >
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            className="text-content-muted hover:bg-[var(--status-neutral-bg)] "
            onClick={() => {
              // Create mode keeps an autosaved draft, so leaving loses nothing.
              if (isDirty && isEditing && !draftStorageKey) {
                setLeaveDialogOpen(true);
              } else {
                router.push("/staff/characters");
              }
            }}
          >
            <ArrowLeftIcon className="w-5 h-5" />
          </Button>
          <div className="flex items-center gap-3">
            <div
              className="relative w-10 h-10 overflow-hidden rounded-full shrink-0 bg-[var(--status-neutral-bg)]"
            >
              {isValidUrl(draft.image) && (
                <Image
                  src={draft.image}
                  alt={draft.name || "avatar"}
                  fill
                  className="object-cover"
                />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h1 className="archive-title is-plain text-2xl">
                  {mode === "create" && !isCreated
                    ? "Tạo nhân vật mới"
                    : draft.name || "Nhân vật"}
                </h1>
                {isCreated && (
                  <StaffPublishToggle
                    isPublished={draft.isPublished}
                    disabled={!isEditing}
                    canPublish={canPublishCharacter}
                    blockedMessage={publishBlockedMessage}
                    entityLabel="nhân vật"
                    compact
                    onPublish={() => set("isPublished")(true)}
                    onUnpublish={() => set("isPublished")(false)}
                    onBlockedAttempt={() => {
                      if (hasPublishErrors) {
                        showValidationErrors(publishValidationErrors);
                      } else if (mappedContexts.length === 0) {
                        goToTab("context");
                        toast.error("Vui lòng liên kết bối cảnh lịch sử trước khi xuất bản.");
                      } else if (hasUnpublishedLinkedContext) {
                        goToTab("context");
                        toast.error("Vui lòng xuất bản tất cả bối cảnh lịch sử liên kết trước khi xuất bản nhân vật.");
                      }
                    }}
                  />
                )}
              </div>
              <p className="text-xs text-[var(--content-muted)]">
                {mode === "create" && !isCreated
                  ? "Điền thông tin bên trái, thử trò chuyện bên phải sau khi tạo"
                  : [draft.title, lifeSpanYears].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
        </div>

      </div>

      <ConfirmDialog
        open={cancelDialogOpen}
        onOpenChange={setCancelDialogOpen}
        title="Hủy bỏ thay đổi?"
        description="Bạn có một số thay đổi chưa được lưu. Nếu hủy bỏ, các thay đổi này sẽ bị mất. Bạn có chắc chắn muốn tiếp tục không?"
        confirmLabel="Hủy và xóa thay đổi"
        cancelLabel="Tiếp tục chỉnh sửa"
        variant="danger"
        onConfirm={() => {
          cancelEditing();
          setCancelDialogOpen(false);
        }}
      />

      {/* Leave Page confirm */}
      <ConfirmDialog
        open={leaveDialogOpen}
        onOpenChange={setLeaveDialogOpen}
        title="Bỏ dở phiên làm việc?"
        description="Bạn có một số thay đổi chưa được lưu và sẽ bị mất nếu bạn rời khỏi trang này. Bạn có chắc chắn muốn rời đi?"
        confirmLabel="Rời đi"
        cancelLabel="Ở lại"
        variant="danger"
        onConfirm={() => {
          setLeaveDialogOpen(false);
          router.push("/staff/characters");
        }}
      />

      {/* ═══════ Body — two columns ═══════ */}
      <div className="flex flex-1 min-h-0">
        {/* ── Left Panel: Form ── */}
        <div
          className="w-[600px] shrink-0 border-r overflow-hidden flex flex-col border-[var(--card-light-border)]"
        >
          <Tabs
            value={activeTab}
            onValueChange={(v) => goToTab(v as FormTabKey)}
            className="flex flex-col h-full min-h-0 gap-0"
          >
            <div className="px-6 border-b shrink-0 border-[var(--card-light-border)]">
              <TabsList
                className="flex h-11 w-full justify-start gap-5 overflow-x-auto overflow-y-hidden py-0 px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {FORM_TABS.map((tab, i) => (
                  <TabsTrigger
                    key={tab.key}
                    value={tab.key}
                    onClick={() => tab.key === activeTab && goToTab(tab.key)}
                    className="relative shrink-0 px-0.5 text-sm"
                  >
                    {i + 1}. {tab.label}
                    {tabCounts[tab.key] != null && (
                      <span className="ml-1 text-xs font-normal text-[var(--content-muted)]">({tabCounts[tab.key]})</span>
                    )}
                    {tabHasError(tab.key) && (
                      <span
                        className="absolute top-1 -right-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent-danger)]"
                      />
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>

            <div ref={formScrollRef} className="flex-1 space-y-8 overflow-y-auto px-6 pb-[40vh] pt-6">
              <StaffFormSection id="basic" index={1} title="Cơ bản" hasError={tabHasError("basic")}>
                {!isEditing ? (
                  // View mode reads as plain text — disabled inputs looked broken and were hard to read.
                  <dl className="grid gap-5 sm:grid-cols-2">
                    {[
                      { label: "Chức vị", value: draft.title },
                      { label: "Sinh – mất", value: lifeSpan },
                    ].map((item) => (
                      <div key={item.label} className="min-w-0">
                        <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--content-muted)]">{item.label}</dt>
                        <dd className="mt-1 text-[15px] font-medium text-[var(--content-heading)]">{item.value || "—"}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
              <div className="space-y-5">

                <div className="flex items-center justify-between gap-3 rounded-sm border border-dashed border-[var(--card-light-border)] px-3 py-2.5">
                  <p className="text-sm text-[var(--content-muted)]">
                    {draft.name.trim()
                      ? `Điền nhanh chức vị, ngày sinh – mất, ảnh, tiểu sử và tài liệu của “${draft.name.trim()}” từ Wikipedia.`
                      : "Nhập tên nhân vật để điền nhanh các thông tin còn lại từ Wikipedia."}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setWikiOpen(true)}
                    disabled={!draft.name.trim()}
                  >
                    <Globe className="mr-1.5 h-3.5 w-3.5" />
                    Điền từ Wikipedia
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-1.5">
                    <StaffFormLabel>Tên nhân vật *</StaffFormLabel>
                    <StaffFormInput
                      value={draft.name}
                      onChange={(e) => set("name")(e.target.value)}
                      placeholder="VD: Ngô Quyền"
                      disabled={!isEditing}
                    />
                    <ValidationErrorText message={errors.name} />
                  </div>
                  <div className="grid gap-1.5">
                    <StaffFormLabel>Chức vị *</StaffFormLabel>
                    <StaffFormInput
                      value={draft.title}
                      onChange={(e) => set("title")(e.target.value)}
                      placeholder="VD: Tiết độ sứ"
                      disabled={!isEditing}
                    />
                    <ValidationErrorText message={errors.title} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-3">
                    <StaffFormLabel>Ngày sinh</StaffFormLabel>
                    <div className="grid grid-cols-[44px_54px_1fr_auto] gap-2 items-end">
                      <StaffFormInput
                        type="number"
                        min={1}
                        max={31}
                        value={draft.bornDay}
                        onChange={(e) => set("bornDay")(e.target.value)}
                        placeholder="Ngày"
                        disabled={!isEditing}
                      />
                      <StaffFormInput
                        type="number"
                        min={1}
                        max={12}
                        value={draft.bornMonth}
                        onChange={(e) => set("bornMonth")(e.target.value)}
                        placeholder="Tháng"
                        disabled={!isEditing}
                      />
                      <StaffFormInput
                        type="number"
                        value={draft.bornYear}
                        onChange={(e) => set("bornYear")(e.target.value)}
                        placeholder="Năm"
                        disabled={!isEditing}
                      />
                      <label className="flex items-center h-10 gap-2 px-2 text-xs font-medium border rounded-sm border-[var(--card-light-border)] text-[var(--content-heading)]">
                        <Checkbox
                          checked={draft.isBornBc}
                          onCheckedChange={(val) => set("isBornBc")(!!val)}
                          disabled={!isEditing}
                        />
                        TCN
                      </label>
                    </div>
                    <ValidationErrorText message={errors.bornDay || errors.bornMonth || errors.bornYear} />
                  </div>

                  <div className="grid gap-3">
                    <StaffFormLabel>Ngày mất</StaffFormLabel>
                    <div className="grid grid-cols-[44px_54px_1fr_auto] gap-2 items-end">
                      <StaffFormInput
                        type="number"
                        min={1}
                        max={31}
                        value={draft.deathDay}
                        onChange={(e) => set("deathDay")(e.target.value)}
                        placeholder="Ngày"
                        disabled={!isEditing}
                      />
                      <StaffFormInput
                        type="number"
                        min={1}
                        max={12}
                        value={draft.deathMonth}
                        onChange={(e) => set("deathMonth")(e.target.value)}
                        placeholder="Tháng"
                        disabled={!isEditing}
                      />
                      <StaffFormInput
                        type="number"
                        value={draft.deathYear}
                        onChange={(e) => set("deathYear")(e.target.value)}
                        placeholder="Năm"
                        disabled={!isEditing}
                      />
                      <label className="flex items-center h-10 gap-2 px-2 text-xs font-medium border rounded-sm border-[var(--card-light-border)] text-[var(--content-heading)]">
                        <Checkbox
                          checked={draft.isDeathBc}
                          onCheckedChange={(val) => set("isDeathBc")(!!val)}
                          disabled={!isEditing}
                        />
                        TCN
                      </label>
                    </div>
                    <ValidationErrorText message={errors.deathDay || errors.deathMonth || errors.deathYear} />
                  </div>
                </div>
              </div>
                )}

                <div className="border-t pt-5 border-[var(--card-light-border)]">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--content-muted)]">
                    Tình trạng nội dung
                  </p>
                  <ul className="mt-3 grid gap-1 sm:grid-cols-2">
                    {checklist.map((item) => (
                      <li key={item.label + item.tab}>
                        <button
                          type="button"
                          onClick={() => goToTab(item.tab)}
                          className="flex w-full items-center gap-2 rounded-sm px-1.5 py-1 text-left text-sm transition-colors hover:bg-[var(--status-neutral-bg)]"
                        >
                          {item.done ? (
                            <CheckIcon className="h-4 w-4 shrink-0 text-[var(--status-success)]" aria-label="Đã có" />
                          ) : (
                            <AlertIcon className="h-4 w-4 shrink-0 text-[var(--status-warning)]" aria-label="Còn thiếu" />
                          )}
                          <span className={item.done ? "text-[var(--content-heading)]" : "text-[var(--content-muted)]"}>
                            {item.label}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </StaffFormSection>

              <StaffFormSection id="media" index={2} title="Media" hasError={tabHasError("media")}>
                <MediaSlotField
                  label="Ảnh nhân vật"
                  icon={<ImageIcon className="h-3.5 w-3.5" />}
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  maxMb={IMAGE_MAX_UPLOAD_MB}
                  disabled={!isEditing}
                  isBusy={isUploadMediaPending || isDeleteMediaPending}
                  hasValue={!!draft.image || !!pendingImageFile}
                  hint={`JPEG, PNG, WEBP, GIF · Tối đa ${IMAGE_MAX_UPLOAD_MB}MB`}
                  caption={
                    pendingImageFile
                      ? `Đã chọn: ${pendingImageFile.name} (sẽ tải lên sau khi lưu)`
                      : draft.image
                        ? "Đã có ảnh"
                        : "Chưa có ảnh"
                  }
                  onPick={(file) => handleMediaPick(file, "IMAGE_2D", setPendingImageFile, setPendingImagePreviewUrl)}
                  onClear={() =>
                    handleMediaClear(
                      "IMAGE_2D",
                      pendingImageFile,
                      setPendingImageFile,
                      pendingImagePreviewUrl,
                      setPendingImagePreviewUrl,
                    )
                  }
                  errorMessage={errors.image}
                >
                  {pendingImagePreviewUrl && (
                    // eslint-disable-next-line @next/next/no-img-element -- local blob preview, not an optimizable remote asset
                    <img
                      src={pendingImagePreviewUrl}
                      alt="Xem trước ảnh"
                      className="object-cover w-32 h-32 mt-1 border rounded-sm border-[var(--card-light-border)]"
                    />
                  )}
                </MediaSlotField>

                <MediaSlotField
                  label="Mô hình 3D (.glb)"
                  icon={<CubeIcon className="h-3.5 w-3.5" />}
                  accept=".glb,model/gltf-binary"
                  maxMb={MEDIA_MAX_UPLOAD_MB}
                  disabled={!isEditing}
                  isBusy={isUploadMediaPending || isDeleteMediaPending}
                  hasValue={!!draft.modelUrl || !!pendingModelFile}
                  hint={`GLB · ${MEDIA_SIZE_HINT}`}
                  caption={
                    pendingModelFile
                      ? `Đã chọn: ${pendingModelFile.name} (sẽ tải lên sau khi lưu)`
                      : draft.modelUrl
                        ? "Đã có mô hình 3D"
                        : "Chưa có mô hình 3D"
                  }
                  onPick={(file) => handleMediaPick(file, "MODEL_3D", setPendingModelFile)}
                  onClear={() => handleMediaClear("MODEL_3D", pendingModelFile, setPendingModelFile)}
                />

                {isCreated && canTunePortrait && (
                  <PortraitSettingsEditor
                    characterId={characterId}
                    imageUrl={!pendingImageFile && isValidUrl(draft.image) ? draft.image : undefined}
                    disabled={!isEditing}
                  />
                )}
                {/* Settings live on the saved character and face detection runs on the uploaded image, so the
                    editor needs both; until then say what the character will get instead of hiding the feature. */}
                {!isCreated && canTunePortrait && (
                  <div className="rounded-sm border border-dashed border-[var(--card-light-border)] p-4">
                    <p className="text-sm font-semibold text-[var(--content-heading)]">Chân dung động khi gọi</p>
                    <p className="mt-1 text-xs leading-5 text-[var(--content-muted)]">
                      Ảnh nhân vật sẽ cử động miệng, mắt và đầu theo giọng nói trong cuộc gọi. Sau khi bấm <b>Tạo nhân vật</b>, hệ
                      thống tự nhận diện khuôn mặt từ ảnh và dùng thiết lập mặc định (hiển thị tự động, độ mở miệng và khung hình
                      100%). Bạn tinh chỉnh và bấm <b>Thử nói</b> ngay tại đây sau khi tạo.
                    </p>
                  </div>
                )}

                <StaffCharacterMediaPreview
                  imageUrl={draft.image}
                  modelUrl={draft.modelUrl}
                  alt={draft.name || "Ảnh nhân vật"}
                />
              </StaffFormSection>

              <StaffFormSection id="content" index={3} title="Nội dung" hasError={tabHasError("content")}>
                {!isEditing ? (
                  <dl className="space-y-6">
                    {[
                      { label: "Tiểu sử / Bối cảnh", value: draft.background },
                      { label: "Tính cách", value: draft.personality },
                      { label: "Giọng đọc", value: draft.voiceId || "Mặc định (Thiện Minh, nam)" },
                      {
                        label: "Cách xưng hô",
                        value: `Tự xưng "${draft.selfPronoun || "ta"}", gọi người học "${draft.addressPronoun || "ngươi"}"`,
                      },
                    ].map((item) => (
                      <div key={item.label}>
                        <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--content-muted)]">{item.label}</dt>
                        <dd className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-[var(--content-heading)]">
                          {item.value || "—"}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
              <div className="space-y-5">
                <div className="grid gap-1.5">
                  <StaffFormLabel>Tiểu sử / Bối cảnh *</StaffFormLabel>
                  <StaffFormTextarea
                    value={draft.background}
                    onChange={(e) => set("background")(e.target.value)}
                    placeholder="Mô tả cuộc đời, vai trò lịch sử..."
                    className="min-h-30"
                    disabled={!isEditing}
                  />
                  <ValidationErrorText message={errors.background} />
                </div>

                <div className="grid gap-1.5">
                  <StaffFormLabel>Tính cách *</StaffFormLabel>
                  <StaffFormTextarea
                    value={draft.personality}
                    onChange={(e) => set("personality")(e.target.value)}
                    placeholder="Đặc điểm tính cách, phong cách nói chuyện..."
                    className="min-h-22.5"
                    disabled={!isEditing}
                  />
                  <ValidationErrorText message={errors.personality} />
                </div>

                <CharacterVoiceFields
                  value={{ voiceId: draft.voiceId, selfPronoun: draft.selfPronoun, addressPronoun: draft.addressPronoun }}
                  onChange={(patch) =>
                    (Object.entries(patch) as [keyof typeof patch, string][]).forEach(([field, value]) => set(field)(value))
                  }
                  disabled={!isEditing}
                  errors={{ selfPronoun: errors.selfPronoun, addressPronoun: errors.addressPronoun }}
                />
              </div>
                )}
              </StaffFormSection>

              {/* Kept mounted (hidden when inactive): a PDF picked and extracted here but not yet added must survive
                  switching tabs, e.g. to fix a duplicate name after a failed create. */}
              <StaffFormSection id="rag" index={4} title="Tài liệu" hasError={tabHasError("rag")} className="space-y-3">
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <ScrollIcon className="w-4 h-4 text-[var(--accent-blue)]" />
                    <p className="text-sm font-semibold text-[var(--content-heading)]">
                      Tài liệu RAG kèm theo
                    </p>
                  </div>
                  <div className="p-3 border rounded-sm border-[var(--card-light-border)]">
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <p className="text-sm font-semibold text-[var(--content-heading)]">
                        {mode === "edit" ? "Tài liệu đã import" : "Tài liệu"}
                      </p>
                    </div>

                    <div className="mb-3">
                      {/* Deferred: the document is saved by the page's Tạo / Lưu thay đổi, not a second button. Remounts
                          (empty) once a saved document shows up in the list, so it is not saved twice. */}
                      <NewDocumentPanel
                        key={`doc-panel-${documents.length}-${wikiDoc.nonce}-${restoredDocument.nonce}`}
                        deferred
                        wikiDefaultQuery={draft.name}
                        initialText={wikiDoc.doc ?? restoredDocument.doc}
                        onDraftChange={(doc) => {
                          set("documentTitle")(doc?.title ?? "");
                          set("documentContent")(doc?.content ?? "");
                          setPendingPdfFileUrl(doc?.fileUrl ?? null);
                          setPendingPdfFile(doc?.file ?? null);
                        }}
                        disabled={!isEditing}
                        onCreateText={async (data) => {
                          if (mode === "edit") {
                            if (onCreateTextDocument) await onCreateTextDocument(data);
                          } else {
                            set("documentTitle")(data.title);
                            set("documentContent")(data.content);
                          }
                        }}
                        isCreateTextPending={isCreateTextDocumentPending}
                        onExtractPdf={async (file, onProgress, signal, enableAiVision, extractImages) => {
                          if (!onExtractPdfDocument) throw new Error("onExtractPdfDocument not provided");
                          return onExtractPdfDocument(file, onProgress, signal, enableAiVision, extractImages);
                        }}
                        isExtractPdfPending={isExtractPdfDocumentPending}
                        onCreatePdf={async (data) => {
                          if (mode === "edit") {
                            if (onCreatePdfDocument) await onCreatePdfDocument(data);
                          } else {
                            set("documentTitle")(data.title);
                            set("documentContent")(data.content);
                            setPendingPdfFileUrl(data.fileUrl);
                            setPendingPdfFile(data.file);
                          }
                        }}
                        isCreatePdfPending={isCreatePdfDocumentPending}
                      />
                    </div>

                    {mode === "edit" ? (
                      isLoadingDocuments ? (
                        <p className="text-xs text-[var(--content-muted)]">Đang tải tài liệu...</p>
                      ) : documents.length ? (
                        <div className="space-y-2">
                          {documents.map((document, index) => {
                            const documentId = getDocumentId(document);

                            return (
                              <div
                                key={documentId ?? `character-document-${index}`}
                                className="flex items-start gap-2 p-2 border rounded-sm border-[var(--card-light-border)] bg-[var(--bg-elevated)]"
                              >
                                <button
                                  type="button"
                                  className="flex-1 min-w-0 text-left cursor-pointer"
                                  onClick={() => setViewingDocument(document)}
                                  title="Xem chi tiết tài liệu này"
                                >
                                  <p className="text-sm font-semibold truncate text-[var(--content-heading)]">
                                    {document.title || "Tài liệu chưa đặt tên"}
                                  </p>
                                  <p className="mt-0.5 line-clamp-2 text-xs text-[var(--content-muted)]">
                                    {document.content || "Chưa có nội dung"}
                                  </p>
                                </button>
                                <div className="flex items-center gap-1">
                                  {onGetDocumentPdfUrl && !!document.fileUrl && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      className="shrink-0 rounded-sm text-accent-gold hover:bg-(--accent-gold)/15"
                                      disabled={isGetDocumentPdfUrlPending}
                                      onClick={async () => {
                                        if (!documentId) return;
                                        setViewerLoading(true);
                                        setViewerOpen(true);
                                        try {
                                          const result = await onGetDocumentPdfUrl(documentId);
                                          if (result.url) {
                                            setViewerUrl(result.url);
                                          }
                                        } catch {
                                          setViewerUrl(null);
                                        } finally {
                                          setViewerLoading(false);
                                        }
                                      }}
                                      title="Xem PDF gốc"
                                    >
                                      <EyeIcon className="w-4 h-4" />
                                    </Button>
                                  )}
                                  {isEditing && onUpdateDocument && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      className="rounded-sm shrink-0 text-content-heading"
                                      onClick={() => openDocumentEdit(document)}
                                      title="Sửa nội dung"
                                    >
                                      <PencilIcon className="w-4 h-4" />
                                    </Button>
                                  )}
                                  {onDeleteDocument && isEditing && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      className="shrink-0 rounded-sm text-accent-danger hover:bg-(--accent-danger)/15"
                                      disabled={isDeleteDocumentPending}
                                      onClick={() => setDeleteDocumentTarget(document)}
                                      title="Xóa tài liệu"
                                    >
                                      <TrashIcon className="w-4 h-4" />
                                    </Button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-[var(--content-muted)]">Chưa có tài liệu nào.</p>
                      )
                    ) : !draft.documentContent.trim() && (
                      <p className="text-xs text-[var(--content-muted)]">
                        Chưa có tài liệu nào. Bấm «Tài liệu mới» để đính kèm; tài liệu được tạo cùng nhân vật.
                      </p>
                    )}
                  </div>
                </div>
              </StaffFormSection>

              <StaffFormSection id="context" index={5} title="Bối cảnh" hasError={tabHasError("context")}>
                {!isCreated && (
                  <p className="rounded-sm border border-dashed border-[var(--card-light-border)] px-3 py-2 text-xs text-[var(--content-muted)]">
                    Chọn bối cảnh ngay bây giờ — hệ thống tự liên kết khi bạn bấm <b>Tạo nhân vật</b>.
                  </p>
                )}
                {(
                  <div className="space-y-4">
                    <div className="flex items-center gap-2">
                      <LinkIcon className="w-4 h-4 text-[var(--accent-blue)]" />
                      <p className="text-sm font-semibold text-[var(--content-heading)]">
                        Liên kết bối cảnh lịch sử
                      </p>
                    </div>

                    {mappedContexts.length > 0 && (
                      <div className="space-y-2">
                        {mappedContexts.map(ctx => {
                          const event = eventOptions.find(ev => ev.id === ctx.contextId);
                          const isCtxPublished = event ? event.isPublished : true;
                          return (
                            <div
                              key={ctx.contextId}
                              className={cn(
                                "flex items-center gap-2 px-3 py-2.5 rounded-sm border group",
                                isCtxPublished
                                  ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)]"
                                  : "border-[var(--border-strong)] bg-[var(--status-neutral-bg)]"
                              )}
                            >
                              {isCtxPublished ? (
                                <CheckCircleIcon className="w-4 h-4 shrink-0 text-[var(--status-success)]" />
                              ) : (
                                <span className="w-2 h-2 rounded-full bg-[var(--status-warning)] shrink-0 animate-pulse" />
                              )}
                              <p className={cn(
                                "flex-1 text-xs font-medium",
                                isCtxPublished ? "text-[var(--status-success)]" : "text-[var(--text-tertiary)]"
                              )}>
                                Đã liên kết: {ctx.name} {!isCtxPublished && " (Chưa xuất bản)"}
                              </p>
                              {onUnmapContext && (
                                <button
                                  onClick={() => handleRemoveContext(ctx.contextId)}
                                  disabled={isMapContextPending}
                                  className="p-1 text-[var(--accent-danger)] transition-all rounded-sm opacity-0 group-hover:opacity-100 hover:bg-[var(--status-danger-bg)] disabled:opacity-50"
                                  title="Gỡ liên kết"
                                >
                                  <TrashIcon className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="flex gap-2">
                      <div className="flex-1">
                        <Select
                           value={selectedContextId}
                           onValueChange={setSelectedContextId}
                           onOpenChange={contextSearch.onOpenChange}
                           disabled={isLoadingEvents || isMapContextPending}
                        >
                           <SelectTrigger>
                             <SelectValue
                               placeholder={isLoadingEvents ? "Đang tải..." : "Chọn bối cảnh để liên kết"}
                             />
                           </SelectTrigger>
                           <SelectContent className="max-h-80">
                             <SelectSearch value={contextSearch.search} onChange={contextSearch.setSearch} placeholder="Tìm bối cảnh..." />
                             {!eventOptions.some((ev) => contextSearch.matches(ev.title)) && <SelectEmpty />}
                             {eventOptions.filter((ev) => ev.id === selectedContextId || contextSearch.matches(ev.title)).map((ev) => {
                               const isSelectable = !draft.isPublished || ev.isPublished;
                               return (
                                 <SelectItem key={ev.id} value={ev.id} disabled={!isSelectable}>
                                   {ev.title} — {ev.year < 0 ? `${Math.abs(ev.year)} TCN` : ev.year}
                                   {!ev.isPublished && " (Chưa xuất bản)"}
                                 </SelectItem>
                               );
                             })}
                           </SelectContent>
                        </Select>
                      </div>
                      <Button
                        onClick={handleMapContext}
                        disabled={
                          !selectedContextId ||
                          // Before creation the pick is only queued, so unfinished fields must not block it.
                          (isCreated && hasDraftErrors) ||
                          isMapContextPending ||
                          mappedContexts.some(c => c.contextId === selectedContextId)
                        }
                        className={`shrink-0 border-0 transition-all duration-200 ${selectedContextId && !mappedContexts.some(c => c.contextId === selectedContextId)
                            ? "bg-[var(--accent-gold)] text-white hover:bg-[var(--accent-bronze)] cursor-pointer"
                            : ""
                          }`}
                      >
                        <LinkIcon className="h-4 w-4 mr-1.5" />
                        {isMapContextPending ? "Đang liên kết..." : "Liên kết"}
                      </Button>
                    </div>

                    {/* ── Quick-create context — Sheet trigger ── */}
                    <button
                      type="button"
                      className="w-full mt-2 flex items-center gap-2 px-3 py-2.5 rounded-sm text-xs font-semibold transition-all hover:bg-[var(--status-neutral-bg)] border text-[var(--accent-blue)] border-[var(--card-light-border)] bg-transparent"
                      onClick={() => setQuickCreateOpen(true)}
                    >
                      <PlusIcon className="h-3.5 w-3.5 shrink-0" />
                      Tạo nhanh bối cảnh mới
                      <span
                        className="ml-auto text-[10px] font-normal px-1.5 py-0.5 rounded-sm text-[var(--accent-blue)] bg-accent-blue/10"
                      >
                        Mới
                      </span>
                    </button>

                    {/* ── Quick-create Sheet ── */}
                    <Sheet open={quickCreateOpen} onOpenChange={setQuickCreateOpen}>
                      <SheetContent
                        side="right"
                        className="w-full sm:max-w-[480px] p-0 flex flex-col overflow-hidden bg-[var(--bg-content)] border-[var(--card-light-border)]"
                      >
                        {/* Sheet Header */}
                        <SheetHeader
                          className="px-6 py-5 border-b shrink-0 border-[var(--card-light-border)]"
                        >
                          <div className="flex items-center gap-2.5">
                            <div
                              className="flex items-center justify-center w-8 h-8 rounded-sm shrink-0 bg-accent-blue/10"
                            >
                              <ScrollIcon className="w-4 h-4 text-[var(--accent-blue)]" />
                            </div>
                            <div>
                              <SheetTitle
                                className="text-base font-bold text-[var(--content-heading)]"
                              >
                                Tạo bối cảnh lịch sử mới
                              </SheetTitle>
                              <SheetDescription
                                className="text-xs mt-0.5 text-[var(--content-muted)]"
                              >
                                Bối cảnh sẽ được liên kết với nhân vật này ngay sau khi tạo.
                              </SheetDescription>
                            </div>
                          </div>
                        </SheetHeader>

                        {/* Sheet Body — scrollable */}
                        <div className="flex-1 px-6 py-5 space-y-6 overflow-y-auto">

                          {/* Section: Nội dung */}
                          <div className="space-y-4">
                            <p
                              className="text-xs font-semibold text-[var(--content-muted)]"
                            >
                              Nội dung
                            </p>

                            <div className="grid gap-1.5">
                              <Label className="text-xs font-medium text-[var(--content-heading)]">
                                Tên bối cảnh <span className="text-accent-danger">*</span>
                              </Label>
                              <Input
                                id="qc-name"
                                value={quickCtx.name}
                                onChange={(e) => setQuickContextField("name")(e.target.value)}
                                placeholder="VD: Chiến thắng Bạch Đằng"
                                className="text-sm h-9"
                              />
                              <ValidationErrorText message={quickErrors.name} />
                            </div>

                            <div className="grid gap-1.5">
                              <Label className="text-xs font-medium text-[var(--content-heading)]">
                                Mô tả <span className="text-accent-danger">*</span>
                              </Label>
                              <textarea
                                id="qc-description"
                                value={quickCtx.description}
                                onChange={(e) => setQuickContextField("description")(e.target.value)}
                                placeholder="Bối cảnh lịch sử, ý nghĩa sự kiện..."
                                rows={4}
                                className="w-full px-3 py-2 text-sm transition-colors border rounded-sm outline-none resize-none focus:ring-1 focus:ring-[var(--accent-gold)] border-[var(--card-light-border)] bg-[var(--bg-content)] text-[var(--content-text)]"
                              />
                              <ValidationErrorText message={quickErrors.description} />
                            </div>

                            <div className="grid gap-1.5">
                              <Label className="text-xs font-medium flex items-center gap-1.5 text-[var(--content-heading)]">
                                <MapPinIcon className="h-3.5 w-3.5" />
                                Địa điểm <span className="text-accent-danger">*</span>
                              </Label>
                              <Input
                                id="qc-location"
                                value={quickCtx.location}
                                onChange={(e) => setQuickContextField("location")(e.target.value)}
                                placeholder="VD: Sông Bạch Đằng, Quảng Ninh"
                                className="text-sm h-9"
                              />
                              <ValidationErrorText message={quickErrors.location} />
                            </div>
                          </div>

                          {/* Divider */}
                          <div className="h-px bg-[var(--card-light-border)]" />

                          {/* Section: Phân loại & Thời gian */}
                          <div className="space-y-4">
                            <p
                              className="text-xs font-semibold text-[var(--content-muted)]"
                            >
                              Phân loại &amp; Thời gian
                            </p>

                            <div className="grid grid-cols-2 gap-3">
                              <div className="grid gap-1.5">
                                <Label className="text-xs font-medium text-[var(--content-heading)]">
                                  Thời đại <span className="text-accent-danger">*</span>
                                </Label>
                                <Select
                                  value={quickCtx.era}
                                  onValueChange={(v) => setQuickContextField("era")(v as EventEraBackend)}
                                >
                                  <SelectTrigger className="text-sm h-9">
                                    <SelectValue placeholder="Chọn thời đại" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="ANCIENT">Cổ đại</SelectItem>
                                    <SelectItem value="MEDIEVAL">Trung đại</SelectItem>
                                    <SelectItem value="MODERN">Cận đại</SelectItem>
                                    <SelectItem value="CONTEMPORARY">Hiện đại</SelectItem>
                                  </SelectContent>
                                </Select>
                                <ValidationErrorText message={quickErrors.era} />
                              </div>

                              <div className="grid gap-1.5">
                                <Label className="text-xs font-medium text-[var(--content-heading)]">
                                  Năm <span className="text-accent-danger">*</span>
                                </Label>
                                <Input
                                  id="qc-year"
                                  type="number"
                                  value={quickCtx.year}
                                  onChange={(e) => setQuickContextField("year")(e.target.value)}
                                  placeholder="VD: 938"
                                  className="text-sm h-9"
                                />
                                <ValidationErrorText message={quickErrors.year} />
                              </div>
                            </div>
                          </div>

                          {/* Divider */}
                          <div className="h-px bg-[var(--card-light-border)]" />

                          {/* Section: Media */}
                          <div className="space-y-4">
                            <p
                              className="text-xs font-semibold text-[var(--content-muted)]"
                            >
                              Media (tuỳ chọn)
                            </p>

                            <p className="flex items-center gap-1.5 text-xs text-[var(--content-muted)]">
                              <ImageIcon className="h-3.5 w-3.5" />
                              Ảnh bìa: tải lên trong trang bối cảnh sau khi tạo.
                            </p>

                            <div className="grid gap-1.5">
                              <Label className="text-xs font-medium flex items-center gap-1.5 text-[var(--content-heading)]">
                                <VideoIcon className="h-3.5 w-3.5" />
                                URL video (tuỳ chọn — có thể tải file video lên sau khi tạo)
                              </Label>
                              <Input
                                id="qc-videoUrl"
                                value={quickCtx.videoUrl}
                                onChange={(e) => setQuickContextField("videoUrl")(e.target.value)}
                                placeholder="https://.../video.mp4"
                                className="text-sm h-9"
                              />
                              <ValidationErrorText message={quickErrors.videoUrl} />
                            </div>
                          </div>

                          {/* Divider */}
                          <div className="h-px bg-[var(--card-light-border)]" />

                          {/* Section: Trạng thái */}
                          <div
                            className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors border rounded-sm ${quickCtx.isPublished ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)]" : "border-[var(--border-strong)] bg-[var(--status-neutral-bg)]"}`}
                          >
                            <div className="flex-1">
                              <p
                                className={`text-sm font-semibold ${quickCtx.isPublished ? "text-[var(--status-success)]" : "text-[var(--text-tertiary)]"}`}
                              >
                                {quickCtx.isPublished ? "Đã xuất bản" : "Chưa xuất bản"}
                              </p>
                              <p className="text-xs mt-0.5 text-[var(--content-muted)]">
                                {quickCtx.isPublished
                                  ? "Bối cảnh đang hiển thị công khai cho người dùng."
                                  : "Bật để hiển thị bối cảnh cho người dùng."}
                              </p>
                            </div>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={quickCtx.isPublished}
                              onClick={() => setQuickContextField("isPublished")(!quickCtx.isPublished)}
                              className={`relative inline-flex h-6 transition-colors border-2 border-transparent rounded-full cursor-pointer w-11 shrink-0 focus-visible:outline-none ${quickCtx.isPublished ? "bg-[var(--status-success)]" : "bg-[var(--border-strong)]"}`}
                            >
                              <span
                                className={`block w-5 h-5 transition-transform rounded-full shadow-lg pointer-events-none bg-white ${quickCtx.isPublished ? "translate-x-5" : "translate-x-0"}`}
                              />
                            </button>
                          </div>
                        </div>

                        {/* Sheet Footer */}
                        <div
                          className="flex items-center justify-end gap-2 px-6 py-4 border-t shrink-0 border-[var(--card-light-border)]"
                        >
                          <Button
                            variant="outline"
                            className="rounded-sm bg-transparent border-border-card hover:bg-[var(--status-neutral-bg)] transition-colors text-[var(--content-heading)]"
                            onClick={() => {
                              setQuickCreateOpen(false);
                              resetQuickCtx();
                            }}
                          >
                            Huỷ
                          </Button>
                          <Button
                            disabled={
                              !quickCtx.name.trim() ||
                              !quickCtx.description.trim() ||
                              !quickCtx.era ||
                              !quickCtx.year ||
                              !quickCtx.location.trim() ||
                              hasValidationErrors(validateContextDraft(quickCtx)) ||
                              createEvent.isPending
                            }
                            className="border-0 bg-[var(--accent-gold)] text-white hover:bg-[var(--accent-bronze)] transition-all duration-200 cursor-pointer"
                            onClick={() => {
                              const nextErrors = validateContextDraft(quickCtx);
                              if (hasValidationErrors(nextErrors)) {
                                toast.error("Vui lòng kiểm tra thông tin bối cảnh.");
                                return;
                              }
                              createEvent.mutate(
                                {
                                  name: quickCtx.name.trim(),
                                  description: quickCtx.description.trim(),
                                  era: quickCtx.era as EventEraBackend,
                                  year: Number(quickCtx.year),
                                  location: quickCtx.location.trim() || undefined,
                                  imageUrl: quickCtx.imageUrl.trim() || undefined,
                                  videoUrl: quickCtx.videoUrl.trim() || undefined,
                                  isPublished: quickCtx.isPublished,
                                },
                                {
                                  onSuccess: (newCtx) => {
                                    setSelectedContextId(newCtx.id);
                                    setQuickCreateOpen(false);
                                    resetQuickCtx();
                                    toast.success("Tạo bối cảnh thành công!");
                                  },
                                },
                              );
                            }}
                          >
                            <PlusIcon className="h-4 w-4 mr-1.5" />
                            {createEvent.isPending ? "Đang tạo..." : "Tạo bối cảnh"}
                          </Button>
                        </div>
                      </SheetContent>
                    </Sheet>
                  </div>
                )}
              </StaffFormSection>
            </div>

            {/* Save bar — pinned to the bottom of the form column, so Save is always in reach while editing. */}
            {isEditing && (
              <div className="flex shrink-0 items-center justify-between gap-3 border-t px-6 py-3 border-[var(--border-default)] bg-[var(--bg-main)]">
                <p className="truncate text-xs text-[var(--content-muted)]">
                  {isDirty ? "Có thay đổi chưa lưu" : isCreated ? "Đang chỉnh sửa" : "Điền thông tin để tạo nhân vật"}
                </p>
                <div className="flex items-center gap-2">
                  {isCreated && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="rounded-sm bg-transparent border-border-card hover:bg-[var(--status-neutral-bg)] hover:text-[var(--content-heading)] text-[var(--content-heading)] transition-colors"
                      onClick={() => {
                        if (isDirty) {
                          setCancelDialogOpen(true);
                        } else {
                          setIsEditing(false);
                        }
                      }}
                    >
                      Hủy
                    </Button>
                  )}
                  <Button
                    size="sm"
                    onClick={handleSaveClick}
                    disabled={!canSave}
                    className="border-0 bg-[var(--accent-gold)] text-white hover:bg-[var(--accent-bronze)] font-semibold transition-all duration-200 cursor-pointer"
                  >
                    {isPending ? "Đang lưu..." : isCreated ? "Lưu thay đổi" : "Tạo nhân vật"}
                  </Button>
                </div>
              </div>
            )}

            {/* Edit bar — same spot as the save bar, so the entry point is where Save will appear. */}
            {isCreated && !isEditing && (
              <div className="flex shrink-0 items-center justify-between gap-3 border-t px-6 py-3 border-[var(--border-default)] bg-[var(--bg-main)]">
                <p className="truncate text-xs text-[var(--content-muted)]">Đang xem, chưa chỉnh sửa</p>
                <Button
                  size="sm"
                  onClick={() => setIsEditing(true)}
                  className="border-0 bg-[var(--accent-gold)] text-white hover:bg-[var(--accent-bronze)] font-semibold transition-all duration-200 cursor-pointer"
                >
                  <PencilIcon className="h-4 w-4 mr-1.5" />
                  Chỉnh sửa
                </Button>
              </div>
            )}
          </Tabs>
        </div>

        {/* ── Right Panel: test chat ── */}
        <div className="flex-1 flex flex-col min-w-0 relative bg-[var(--bg-app)]">
          <div className="flex shrink-0 items-center gap-2 border-b px-6 py-2.5 border-[var(--border-default)] bg-[var(--bg-main)]">
            <ChatCircleDotsIcon className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
            <p className="whitespace-nowrap text-sm font-semibold text-[var(--content-heading)]">Thử trò chuyện</p>
            <p className="hidden truncate text-xs text-[var(--content-muted)] lg:block">· Kiểm tra cách nhân vật trả lời theo nội dung đã lưu</p>
            {canStartChat && (
              <TestSessionControls
                sessions={testSessions}
                activeId={sessionId}
                creating={isCreatingTestSession}
                disabled={isStartingTestExam}
                onNew={startNewTestSession}
                onSelect={selectTestSession}
              />
            )}
            {canStartChat && (
              <div className="flex shrink-0 overflow-hidden rounded-sm border border-[var(--border-strong)]" role="group" aria-label="Chế độ thử">
                {(["CHAT", "EXAM"] as const).map((mode) => {
                  const active = (isStartingTestExam ? "EXAM" : testSessionMode) === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={active}
                      disabled={isStartingTestExam}
                      title={mode === "CHAT" ? "Bạn hỏi, nhân vật trả lời" : "Nhân vật hỏi, chấm và cho điểm"}
                      onClick={() => (mode === "CHAT" ? startTestInterview() : setIsTestExamDialogOpen(true))}
                      className={cn(
                        "px-3 py-1 text-xs font-semibold transition-colors disabled:opacity-60",
                        active
                          ? "bg-[var(--text-primary)] text-[var(--text-inverse)]"
                          : "text-[var(--content-heading)] hover:bg-[var(--status-neutral-bg)]",
                      )}
                    >
                      {CHAT_MODE_LABELS[mode]}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <ExamStartDialog
            open={isTestExamDialogOpen}
            characterName={chatCharacter.name}
            onOpenChange={setIsTestExamDialogOpen}
            onStart={startTestExam}
          />
          {canStartChat ? (
            <ChatMain
              character={chatCharacter}
              contextId={activeChatContextId}
              sessionId={sessionId}
              onSessionCreated={setSessionId}
              initializingLabel={chatInitializingLabel}
            />
          ) : (
            <div className="relative flex flex-col items-center justify-center flex-1 p-12">
              <div className="w-full max-w-2xl aspect-[4/3] relative rounded-sm overflow-hidden border border-[var(--card-light-border)]">
                {/* Blurred mock-up */}
                <div className="absolute inset-0 bg-[var(--bg-elevated)] opacity-60" />
                <div className="absolute inset-0 flex flex-col p-8 space-y-6 opacity-20 bg-[var(--bg-deep)]">
                  <div className="w-48 h-12 bg-[var(--bg-deep)] rounded-sm" />
                  <div className="w-2/3 h-24 bg-[var(--bg-deep)] rounded-sm" />
                  <div className="w-1/2 h-24 ml-auto bg-[var(--bg-deep)] rounded-sm" />
                  <div className="w-3/4 h-24 bg-[var(--bg-deep)] rounded-sm" />
                </div>

                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="px-6 space-y-4 text-center">
                    <div className="w-20 h-20 bg-[var(--bg-elevated)] rounded-sm flex items-center justify-center mx-auto border border-[var(--card-light-border)]">
                      <ChatCircleDotsIcon className="w-10 h-10 text-[var(--accent-gold)]" />
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-[var(--content-heading)]">
                        Hệ thống đối thoại chưa khởi tạo
                      </h3>
                      <p className="max-w-sm mx-auto mt-1 text-sm text-[var(--content-muted)]">
                        {!isCreated
                          ? "Hãy hoàn tất thông tin và 'Tạo nhân vật' để bắt đầu trải nghiệm AI."
                          : hasPublishErrors
                            ? "Nhân vật cần đủ thông tin và URL hình ảnh hợp lệ trước khi chat."
                            : "Bạn cần liên kết nhân vật với một 'Bối cảnh lịch sử' ở khung bên trái để AI có thể hiểu được bối cảnh trò chuyện."}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* PDF Viewer Dialog */}
      {wikiOpen && (
      <WikipediaCharacterImportDialog
        open
        onOpenChange={setWikiOpen}
        defaultQuery={draft.name}
        filled={{
          name: !!draft.name.trim(),
          title: !!draft.title.trim(),
          born: !!(draft.bornYear || draft.bornMonth || draft.bornDay),
          death: !!(draft.deathYear || draft.deathMonth || draft.deathDay),
          background: !!draft.background.trim(),
          image: !!draft.image.trim() || !!pendingImageFile,
          document: !!draft.documentContent.trim(),
        }}
        onApply={applyWikipedia}
      />
      )}

      <PdfViewerDialog
        open={viewerOpen}
        onOpenChange={setViewerOpen}
        pdfUrl={viewerUrl}
        isLoading={viewerLoading}
        title="Xem PDF"
      />

      {/* Document view (read-only) */}
      <StaffDocumentDetailDialog
        open={!!viewingDocument}
        onOpenChange={(open) => !open && setViewingDocument(null)}
        title={viewingDocument?.title ?? ""}
        content={viewingDocument?.content ?? ""}
        titleBadge={
          viewingDocument?.fileUrl ? (
            <span
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold bg-[var(--status-neutral-bg)] text-[var(--text-tertiary)]"
            >
              Có PDF gốc
            </span>
          ) : undefined
        }
      />

      {/* Document edit — header/footer stay fixed, only the middle scrolls,
          so "Lưu thay đổi" never needs a scroll-to-find on long content. */}
      <Dialog open={!!editingDocument} onOpenChange={(open) => !open && closeDocumentEdit()}>
        <DialogContent className="flex max-h-[85vh] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[680px]">
          <DialogHeader className="shrink-0 border-b px-6 py-4 border-[var(--card-light-border)]">
            <DialogTitle>Sửa tài liệu</DialogTitle>
          </DialogHeader>
          <div className="flex-1 min-h-0 px-6 py-4 space-y-4 overflow-y-auto">
            <div className="grid gap-1.5">
              <StaffFormLabel>Tiêu đề</StaffFormLabel>
              <StaffFormInput
                value={editDraftTitle}
                onChange={(e) => setEditDraftTitle(e.target.value)}
                placeholder="Tiêu đề tài liệu"
                disabled={isSavingDocumentEdit}
              />
            </div>
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between">
                <StaffFormLabel>Nội dung</StaffFormLabel>
                <div className="flex items-center gap-2">
                  {(() => {
                    const imgCount = (editDraftContent.match(/!\[.*?\]\(.*?\)/g) || []).length;
                    return imgCount > 0 ? (
                      <span className="text-[11px] font-medium text-accent-gold bg-accent-gold/10 px-2 py-0.5 rounded-sm">
                        {imgCount} hình ảnh
                      </span>
                    ) : null;
                  })()}
                  <span className="text-micro text-[var(--content-muted)]">
                    {editDraftContent.length.toLocaleString("vi-VN")} ký tự
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-sm border border-[var(--card-light-border)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-content-muted">
                    <ColumnsIcon className="h-3 w-3" />
                    Soạn &amp; Xem
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <div className="flex flex-col">
                  <span className="text-[11px] font-semibold text-content-muted mb-1 flex items-center gap-1">
                    <PencilIcon className="h-3 w-3" /> Văn bản thô (Raw)
                  </span>
                  <StaffFormTextarea
                    value={editDraftContent}
                    onChange={(e) => setEditDraftContent(e.target.value)}
                    placeholder="Nội dung tài liệu"
                    className="min-h-65 max-h-96"
                    disabled={isSavingDocumentEdit}
                  />
                </div>
                <div className="flex flex-col">
                  <span className="text-[11px] font-semibold text-content-muted mb-1 flex items-center gap-1">
                    <EyeIcon className="h-3 w-3" /> Xem trước trực tiếp (Real-time)
                  </span>
                  <div className="rounded-sm border border-[var(--card-light-border)] bg-[var(--bg-elevated)] p-4 text-xs overflow-y-auto min-h-65 max-h-96 leading-relaxed">
                    {deferredCharEditContent.trim() ? (
                      <MarkdownMessage text={deferredCharEditContent} />
                    ) : (
                      <p className="italic text-content-muted">Chưa có nội dung để xem trước</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 justify-end gap-2 border-t px-6 py-4 border-[var(--card-light-border)]">
            <Button type="button" variant="outline" onClick={closeDocumentEdit} disabled={isSavingDocumentEdit}>
              Hủy
            </Button>
            <Button
              type="button"
              onClick={() => {
                // The pending create-mode document has no real id yet — just
                // write straight back into the draft instead of calling the
                // (nonexistent) update API.
                if (editingDocument && getDocumentId(editingDocument) === PENDING_DOCUMENT_ID) {
                  set("documentTitle")(editDraftTitle.trim());
                  set("documentContent")(editDraftContent.trim());
                  closeDocumentEdit();
                  return;
                }
                void handleSaveDocumentEdit();
              }}
              disabled={isSavingDocumentEdit || isUpdateDocumentPending}
            >
              {isSavingDocumentEdit || isUpdateDocumentPending ? "Đang lưu..." : "Lưu thay đổi"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete document confirm */}
      <ConfirmDialog
        open={!!deleteDocumentTarget}
        onOpenChange={(open) => !open && setDeleteDocumentTarget(null)}
        title="Xóa tài liệu?"
        description={`Tài liệu "${deleteDocumentTarget?.title || "chưa đặt tên"}" sẽ bị xóa vĩnh viễn khỏi nhân vật này.`}
        confirmLabel="Xóa"
        variant="danger"
        isPending={isDeleteDocumentPending}
        onConfirm={() => {
          const docId = deleteDocumentTarget ? getDocumentId(deleteDocumentTarget) : undefined;
          if (!docId) return;
          if (docId === PENDING_DOCUMENT_ID) {
            set("documentTitle")("");
            set("documentContent")("");
            setPendingPdfFileUrl(null);
            setPendingPdfFile(null);
            setDeleteDocumentTarget(null);
            return;
          }
          if (!onDeleteDocument) return;
          onDeleteDocument(docId);
          setDeleteDocumentTarget(null);
        }}
      />
    </div>
  );
}

/** Content admin: danh sach phien thu cua boi canh dang chon + nut tao phien moi (lich su trong). */
function TestSessionControls({
  sessions,
  activeId,
  creating,
  disabled,
  onNew,
  onSelect,
}: {
  sessions: ChatSession[];
  activeId: string | null;
  creating: boolean;
  disabled: boolean;
  onNew: () => void;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const sorted = [...sessions].sort((a, b) => (b.lastMessageAt ?? "").localeCompare(a.lastMessageAt ?? ""));

  return (
    <div ref={ref} className="relative ml-auto flex shrink-0 items-center gap-1.5">
      {sessions.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          title="Các phiên thử trước"
          className={cn(
            "inline-flex h-7 items-center gap-1 rounded-sm border px-2 text-xs font-semibold transition-colors",
            open
              ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--text-inverse)]"
              : "border-[var(--border-strong)] text-[var(--content-heading)] hover:bg-[var(--status-neutral-bg)]",
          )}
        >
          <HistoryIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {sessions.length}
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          onNew();
        }}
        disabled={creating || disabled}
        title="Bắt đầu phiên thử mới với lịch sử trống"
        className="inline-flex h-7 items-center gap-1 rounded-sm border border-[var(--border-strong)] px-2 text-xs font-semibold text-[var(--content-heading)] transition-colors hover:bg-[var(--status-neutral-bg)] disabled:opacity-50"
      >
        {creating ? <Loader2Icon className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />}
        Phiên mới
      </button>

      {open && (
        <div className="absolute right-0 top-full z-30 mt-1 w-72 overflow-hidden rounded-sm border border-[var(--text-primary)] bg-[var(--bg-main)] shadow-[var(--shadow-soft)]">
          <p className="border-b border-[var(--border-default)] px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-[var(--content-muted)]">
            Phiên thử của bối cảnh này
          </p>
          <ul className="max-h-72 overflow-y-auto">
            {sorted.map((s) => {
              const active = s.id === activeId;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(s.id);
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-start gap-2 border-b border-[var(--border-default)] px-3 py-2 text-left transition-colors",
                      active ? "bg-[var(--text-primary)] text-[var(--text-inverse)]" : "hover:bg-[var(--status-neutral-bg)]",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold">{s.title || "Cuộc trò chuyện"}</span>
                      <span className="block truncate text-[10px] opacity-70">
                        {CHAT_MODE_LABELS[s.mode === "EXAM" ? "EXAM" : "CHAT"]} · {s.messageCount} tin
                        {s.lastMessageAt ? ` · ${formatVietnamDateTime(s.lastMessageAt)}` : ""}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
