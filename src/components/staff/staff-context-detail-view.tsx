"use client";

import { UnsavedChangesGuard } from "@/components/commons/unsaved-changes-guard";
import * as React from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowLeft as ArrowLeftIcon,
  Pencil as PencilIcon,
  Eye as EyeIcon,
  Trash2 as TrashIcon,
  Image as ImageIcon,
  Video as VideoIcon,
  Expand as ArrowsOutIcon,
  Users as UsersIcon,
  Unlink as LinkBreakIcon,
  Search as MagnifyingGlassIcon,
  ScrollText as ScrollIcon,
  CircleCheck as CheckIcon,
  CircleAlert as AlertIcon,
  Columns2 as ColumnsIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  StaffFormLabel,
  StaffFormInput,
  StaffFormTextarea,
  StaffFormSelect,
} from "@/components/staff/staff-form";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StaffFormSection } from "./staff-form-section";
import { StaffContextStorySection } from "./staff-context-story-section";
import { useInitialSection, useScrollSections } from "./use-scroll-sections";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StaffPublishToggle } from "@/components/staff/staff-publish-toggle";
import { StaffImageHoverPreview } from "@/components/staff/staff-media-preview";
import { MediaSlotField } from "@/components/staff/media-slot-field";
import { NewDocumentPanel } from "@/components/staff/new-document-panel";
import { StaffDocumentDetailDialog } from "@/components/staff/staff-document-detail-dialog";
import { ConfirmDialog } from "@/components/commons/confirm-dialog";
import { PdfViewerDialog } from "@/components/staff/pdf-viewer-dialog";
import { MarkdownMessage } from "@/components/chat/MarkdownMessage";
import { isValidUrl } from "@/lib/utils/url";
import { getYouTubeEmbedUrl } from "@/lib/utils/video-url";
import { toast } from "sonner";
import { FORM_TABS, type FormTabKey, type StaffContextDetailViewProps } from "./staff-context-detail-view.types";
import { useStaffContextDetailView } from "./use-staff-context-detail-view";
import { eraOptionLabel } from "@/constants/eras";

export type { ContextDraft } from "./staff-context-detail-view.types";
export { EMPTY_CONTEXT_DRAFT } from "./staff-context-detail-view.types";

const ERA_OPTIONS = [
  { value: "ANCIENT" as const, label: eraOptionLabel("ANCIENT", "Cổ đại") },
  { value: "MEDIEVAL" as const, label: eraOptionLabel("MEDIEVAL", "Trung đại") },
  { value: "MODERN" as const, label: eraOptionLabel("MODERN", "Cận đại") },
  { value: "CONTEMPORARY" as const, label: eraOptionLabel("CONTEMPORARY", "Hiện đại") },
];

// Mirrors config.storage.mediaMaxUploadMb on the backend — Supabase's
// project-wide storage upload limit (Project Settings → Storage), not
// per-type. Checked client-side too so an oversized file gets rejected the
// moment it's picked instead of after filling out the whole form and
// waiting for the request to fail. Keep this in sync manually if that
// Supabase setting ever changes.
const MEDIA_MAX_UPLOAD_MB = 50;
const MEDIA_MAX_UPLOAD_BYTES = MEDIA_MAX_UPLOAD_MB * 1024 * 1024;
const MEDIA_SIZE_HINT = `Tối đa ${MEDIA_MAX_UPLOAD_MB}MB`;
// Backend: 2D images up to 10MB (DirectBinaryUploadStrategy), videos up to 50MB (also the multipart cap).
const IMAGE_MAX_UPLOAD_MB = 10;

/** Sentinel id for the not-yet-created document being composed in create mode — it reuses the same view/edit/delete dialogs as a real, already-imported RagDocument. */
const PENDING_DOCUMENT_ID = "pending";

function ValidationErrorText({ message }: { message?: string }) {
  return message ? (
    <p className="text-[12px] font-medium text-[var(--accent-danger)]">
      {message}
    </p>
  ) : null;
}

export function StaffContextDetailView(props: StaffContextDetailViewProps) {
  const {
    mode,
    isPending,
    pendingLabel,
    pendingMediaProgress,
    documents = [],
    isLoadingDocuments = false,
    onDeleteDocument,
    isDeleteDocumentPending = false,
    onGetDocumentPdfUrl,
    isGetDocumentPdfUrlPending = false,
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
    charactersInContext = [],
    isLoadingCharactersInContext = false,
    characterSearch = "",
    onCharacterSearchChange,
    availableCharacters = [],
    isLoadingCharacterSearch = false,
    onMapCharacter,
    isMapCharacterPending = false,
    onUnmapCharacter,
    isUnmapCharacterPending = false,
  } = props;

  const router = useRouter();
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
    setDocumentBlock,
    tabHasError,
    activeTab,
    setActiveTab,
    canSave,
    canPublish,
    publishBlockedMessage,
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
    pendingVideoFile,
    setPendingVideoFile,
    pendingImagePreviewUrl,
    setPendingImagePreviewUrl,
    pendingVideoPreviewUrl,
    setPendingVideoPreviewUrl,
    isCreated,
    queuedDocuments,
    setQueuedDocuments,
  } = useStaffContextDetailView(props);

  const deferredContextEditContent = React.useDeferredValue(editDraftContent);
  type MediaKind = "IMAGE_2D" | "VIDEO";

  const [imageUploadProgress, setImageUploadProgress] = React.useState<number | null>(null);
  const [videoUploadProgress, setVideoUploadProgress] = React.useState<number | null>(null);

  // In edit mode the context already exists, so a picked file uploads
  // immediately; in create mode there's no contextId yet, so the file is
  // held as "pending" and actually uploaded by the page's onSave handler
  // right after the context is created (mirrors the PDF pendingPdfFile flow).
  const handleMediaPick = async (
    file: File,
    mediaType: MediaKind,
    setPendingFile: (file: File | null) => void,
    setPendingPreviewUrl: (url: string | null) => void,
    setUploadProgress: (percent: number | null) => void,
  ) => {
    if (file.size > MEDIA_MAX_UPLOAD_BYTES) {
      toast.error(`${MEDIA_SIZE_HINT}. File đã chọn nặng ${(file.size / 1024 / 1024).toFixed(1)}MB.`);
      return;
    }

    if (isCreated && draft.id && onUploadMedia) {
      setUploadProgress(0);
      try {
        const result = await onUploadMedia(draft.id, file, mediaType, setUploadProgress);
        // Reflect the new URL in the form right away — the background
        // query invalidation would otherwise only apply once isEditing
        // turns false, leaving the preview stuck on "no media" until F5.
        if (result?.viewUrl) {
          set(mediaType === "IMAGE_2D" ? "imageUrl" : "videoUrl")(result.viewUrl);
        }
      } catch {
        // onUploadMedia's hook already shows an error toast
      } finally {
        setUploadProgress(null);
      }
      return;
    }
    setPendingFile(file);
    setPendingPreviewUrl(URL.createObjectURL(file));
  };

  const handleMediaClear = async (
    mediaType: MediaKind,
    pendingFile: File | null,
    setPendingFile: (file: File | null) => void,
    pendingPreviewUrl: string | null,
    setPendingPreviewUrl: (url: string | null) => void,
  ) => {
    if (pendingFile) {
      if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
      setPendingPreviewUrl(null);
      setPendingFile(null);
      return;
    }
    if (isCreated && draft.id && onDeleteMedia) {
      try {
        await onDeleteMedia(draft.id, mediaType);
        set(mediaType === "IMAGE_2D" ? "imageUrl" : "videoUrl")("");
      } catch {
        // onDeleteMedia's hook already shows an error toast
      }
    }
  };

  const [unmapTarget, setUnmapTarget] = React.useState<{ characterId: string; name: string } | null>(null);
  const [imageLightboxOpen, setImageLightboxOpen] = React.useState(false);
  const [videoLightboxOpen, setVideoLightboxOpen] = React.useState(false);
  const hasVideo = !!draft.videoUrl || !!pendingVideoPreviewUrl;
  const youtubeVideoEmbedUrl = getYouTubeEmbedUrl(draft.videoUrl);
  // Upload progress shows on the slot itself: live uploads (edit) or the post-create uploads reported by the create page.
  const imageProgress = imageUploadProgress ?? pendingMediaProgress?.IMAGE_2D ?? null;
  const videoProgress = videoUploadProgress ?? pendingMediaProgress?.VIDEO ?? null;
  // A file picked on the create page is not uploaded until the context exists, so preview its local blob first.
  const imagePreviewSrc = pendingImagePreviewUrl ?? (isValidUrl(draft.imageUrl) ? draft.imageUrl : null);
  const videoPreviewSrc = pendingVideoPreviewUrl ?? (draft.videoUrl || null);

  const topRef = React.useRef<HTMLDivElement>(null);
  const stickyRef = React.useRef<HTMLDivElement>(null);
  const visibleTabs = React.useMemo(
    // Story and characters need a saved context (its id).
    () => FORM_TABS.filter((tab) => !["characters", "story"].includes(tab.key) || mode === "edit"),
    [mode],
  );
  const sectionKeys = React.useMemo(() => visibleTabs.map((tab) => tab.key), [visibleTabs]);
  const sectionNo = (key: FormTabKey) => visibleTabs.findIndex((tab) => tab.key === key) + 1;

  const eraLabel = ERA_OPTIONS.find((option) => option.value === draft.era)?.label;
  const yearLabel = draft.year ? `${draft.year}${draft.isBC ? " TCN" : ""}` : "";
  const subtitle =
    mode === "create" && !isCreated
      ? "Điền thông tin cơ bản, thêm ảnh/video ở mục Media"
      : [draft.location, eraLabel, yearLabel].filter(Boolean).join(" · ") || "—";

  // Counts on the tabs let staff see how complete a context is without opening each tab.
  const tabCounts: Partial<Record<FormTabKey, number>> =
    mode === "edit" && !isLoadingDocuments && !isLoadingCharactersInContext
      ? { rag: documents.length, characters: charactersInContext.length }
      : {};

  const documentCount = (mode === "edit" ? documents.length : draft.documentContent.trim() ? 1 : 0) + queuedDocuments.length;
  const checklist: { label: string; done: boolean; tab: FormTabKey }[] = [
    { label: "Mô tả", done: draft.description.trim().length > 0, tab: "basic" },
    { label: "Ảnh bìa", done: !!draft.imageUrl || !!pendingImageFile, tab: "media" },
    { label: "Video", done: !!draft.videoUrl || !!pendingVideoFile, tab: "media" },
    { label: documentCount ? `${documentCount} tài liệu` : "Chưa có tài liệu", done: documentCount > 0, tab: "rag" },
    ...(mode === "edit"
      ? [{
          label: charactersInContext.length ? `${charactersInContext.length} nhân vật` : "Chưa gắn nhân vật",
          done: charactersInContext.length > 0,
          tab: "characters" as const,
        }]
      : []),
  ];

  // One long form (the page itself scrolls): the tab bar scrolls to a section and follows the section in view.
  const { goTo: goToTab } = useScrollSections(sectionKeys, topRef, activeTab, setActiveTab, stickyRef);
  useInitialSection(sectionKeys, goToTab);

  return (
    <Tabs
      value={activeTab}
      onValueChange={(v) => goToTab(v as FormTabKey)}
      className="flex min-h-full flex-col gap-0 bg-[var(--bg-main)]"
    >
      <div ref={topRef} aria-hidden="true" />
      <UnsavedChangesGuard dirty={isDirty && isEditing} />
      {/* ═══════ Header + tabs — pinned while the page itself scrolls (one scrollbar, no nested panes) ═══════ */}
      <div ref={stickyRef} className="sticky top-0 z-20 border-b border-[var(--border-default)] bg-[var(--bg-main)]">
      <div className="flex items-center justify-between gap-4 px-6 pt-4 pb-2">
        <div className="flex min-w-0 items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            className="text-content-muted hover:bg-[var(--status-neutral-bg)] "
            onClick={() => {
              if (isDirty && isEditing) {
                setLeaveDialogOpen(true);
              } else {
                router.push("/staff/contexts");
              }
            }}
          >
            <ArrowLeftIcon className="h-5 w-5" />
          </Button>
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-lg overflow-hidden relative shrink-0 bg-[var(--status-neutral-bg)]"
            >
              {isValidUrl(draft.imageUrl) && (
                <Image
                  src={draft.imageUrl}
                  alt={draft.name || "ảnh sự kiện lịch sử"}
                  fill
                  className="object-cover"
                />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h1 className="archive-title is-plain text-2xl">
                  {mode === "create" && !isCreated ? "Tạo sự kiện lịch sử" : draft.name || "Sự kiện lịch sử"}
                </h1>
                {isCreated && (
                  <StaffPublishToggle
                    isPublished={draft.isPublished}
                    disabled={!isEditing}
                    canPublish={canPublish}
                    blockedMessage={publishBlockedMessage}
                    entityLabel="sự kiện lịch sử"
                    compact
                    onPublish={() => set("isPublished")(true)}
                    onUnpublish={() => set("isPublished")(false)}
                    onBlockedAttempt={() => {
                      goToTab("basic");
                      toast.error("Vui lòng hoàn tất sự kiện lịch sử trước khi xuất bản.");
                    }}
                  />
                )}
              </div>
              <p className="truncate text-xs text-[var(--content-muted)]">{subtitle}</p>
            </div>
          </div>
        </div>
      </div>

      {/* overflow-y-hidden: with only overflow-x-auto the 1px active underline made the row scroll vertically,
          drawing a stray ▲●▼ scrollbar at the right edge. */}
      <TabsList className="flex h-11 w-full justify-start gap-6 overflow-x-auto overflow-y-hidden px-6 py-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {visibleTabs.map((tab, i) => (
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
              <span className="absolute top-1 -right-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent-danger)]" />
            )}
          </TabsTrigger>
        ))}
      </TabsList>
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
          router.push("/staff/contexts");
        }}
      />

      {/* ═══════ Body — content on the left, a pinned summary on the right ═══════ */}
      <div className="mx-auto grid w-full max-w-[1280px] flex-1 items-start gap-6 px-6 py-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-8 rounded-sm border border-border-card bg-[var(--bg-surface)] p-5 md:p-6">
              <StaffFormSection id="basic" index={sectionNo("basic")} title="Cơ bản" hasError={tabHasError("basic")}>
                {!isEditing ? (
                  // View mode reads as plain text — disabled inputs looked broken and were hard to read.
                  <dl className="space-y-6">
                    <div>
                      <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--content-muted)]">Mô tả</dt>
                      <dd className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-[var(--content-heading)]">
                        {draft.description || "—"}
                      </dd>
                    </div>
                    <div className="grid gap-5 border-t border-[var(--card-light-border)] pt-5 sm:grid-cols-[1fr_1fr_2fr]">
                      {[
                        { label: "Thời đại", value: eraLabel },
                        { label: "Năm", value: yearLabel },
                        { label: "Địa điểm", value: draft.location },
                      ].map((item) => (
                        <div key={item.label} className="min-w-0">
                          <dt className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--content-muted)]">{item.label}</dt>
                          <dd className="mt-1 text-sm font-medium text-[var(--content-heading)]">{item.value || "—"}</dd>
                        </div>
                      ))}
                    </div>
                  </dl>
                ) : (
              <div className="space-y-4">
                <div className="grid gap-1.5">
                  <StaffFormLabel>Tên sự kiện lịch sử *</StaffFormLabel>
                  <StaffFormInput
                    value={draft.name}
                    onChange={(e) => set("name")(e.target.value)}
                    placeholder="VD: Chiến dịch Điện Biên Phủ"
                    disabled={!isEditing}
                  />
                  <ValidationErrorText message={errors.name} />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-1.5">
                    <StaffFormLabel>Thời đại *</StaffFormLabel>
                    <StaffFormSelect
                      value={draft.era}
                      onValueChange={set("era")}
                      placeholder="Chọn thời đại"
                      options={ERA_OPTIONS}
                      disabled={!isEditing}
                      className="w-full"
                    />
                    <ValidationErrorText message={errors.era} />
                  </div>
                  <div className="grid gap-1.5">
                    <StaffFormLabel>Năm *</StaffFormLabel>
                    <div className="flex items-center gap-3">
                      <StaffFormInput
                        type="number"
                        min={1}
                        value={draft.year}
                        onChange={(e) => set("year")(e.target.value)}
                        placeholder="938"
                        disabled={!isEditing}
                      />
                      <label htmlFor="staff-ctx-bc" className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-sm text-content-text">
                        <Checkbox id="staff-ctx-bc" checked={draft.isBC} onCheckedChange={(v) => set("isBC")(!!v)} disabled={!isEditing} />
                        TCN
                      </label>
                    </div>
                    <ValidationErrorText message={errors.year} />
                  </div>
                </div>

                <div className="grid gap-1.5">
                  <StaffFormLabel>Mô tả *</StaffFormLabel>
                  <StaffFormTextarea
                    value={draft.description}
                    onChange={(e) => set("description")(e.target.value)}
                    placeholder="Sự kiện lịch sử..."
                    className="min-h-30"
                    disabled={!isEditing}
                  />
                  <ValidationErrorText message={errors.description} />
                </div>

                <div className="grid gap-1.5">
                  <StaffFormLabel>Địa điểm *</StaffFormLabel>
                  <StaffFormInput
                    value={draft.location}
                    onChange={(e) => set("location")(e.target.value)}
                    placeholder="VD: Điện Biên Phủ, Điện Biên"
                    disabled={!isEditing}
                  />
                  <ValidationErrorText message={errors.location} />
                </div>
              </div>
                )}
              </StaffFormSection>

              <StaffFormSection id="media" index={sectionNo("media")} title="Media" hasError={tabHasError("media")} className="space-y-4">
                <MediaSlotField
                  label="Ảnh sự kiện lịch sử"
                  icon={<ImageIcon className="h-3.5 w-3.5" />}
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  maxMb={IMAGE_MAX_UPLOAD_MB}
                  disabled={!isEditing}
                  isBusy={isUploadMediaPending || isDeleteMediaPending || imageProgress != null}
                  progress={imageProgress}
                  hasValue={!!draft.imageUrl || !!pendingImageFile}
                  hint={`JPEG, PNG, WEBP, GIF · Tối đa ${IMAGE_MAX_UPLOAD_MB}MB`}
                  caption={
                    pendingImageFile
                      ? `Đã chọn: ${pendingImageFile.name} (sẽ tải lên sau khi lưu)`
                      : draft.imageUrl
                        ? "Đã có ảnh"
                        : "Chưa có ảnh"
                  }
                  onPick={(file) =>
                    handleMediaPick(file, "IMAGE_2D", setPendingImageFile, setPendingImagePreviewUrl, setImageUploadProgress)
                  }
                  onClear={() =>
                    handleMediaClear(
                      "IMAGE_2D",
                      pendingImageFile,
                      setPendingImageFile,
                      pendingImagePreviewUrl,
                      setPendingImagePreviewUrl,
                    )
                  }
                  errorMessage={errors.imageUrl}
                />

                <MediaSlotField
                  label="Video sự kiện lịch sử"
                  icon={<VideoIcon className="h-3.5 w-3.5" />}
                  accept="video/mp4,video/webm,video/quicktime"
                  maxMb={MEDIA_MAX_UPLOAD_MB}
                  disabled={!isEditing}
                  isBusy={isUploadMediaPending || isDeleteMediaPending || videoProgress != null}
                  progress={videoProgress}
                  hasValue={!!draft.videoUrl || !!pendingVideoFile}
                  hint={`MP4, WEBM, MOV · ${MEDIA_SIZE_HINT}`}
                  caption={
                    pendingVideoFile
                      ? `Đã chọn: ${pendingVideoFile.name} (sẽ tải lên sau khi lưu)`
                      : draft.videoUrl
                        ? "Đã có video"
                        : videoProgress != null
                          ? "Đang tải video lên..."
                          : "Chưa có video"
                  }
                  errorMessage={errors.videoUrl}
                  onPick={(file) =>
                    handleMediaPick(file, "VIDEO", setPendingVideoFile, setPendingVideoPreviewUrl, setVideoUploadProgress)
                  }
                  onClear={() =>
                    handleMediaClear(
                      "VIDEO",
                      pendingVideoFile,
                      setPendingVideoFile,
                      pendingVideoPreviewUrl,
                      setPendingVideoPreviewUrl,
                    )
                  }
                />

                <div className="grid gap-4 border-t pt-4 border-[var(--card-light-border)] sm:grid-cols-2">
                  <div className="min-w-0 space-y-2">
                    <p className="text-xs font-semibold text-[var(--content-heading)]">
                      Xem trước ảnh
                    </p>
                    <div className="group relative aspect-video overflow-hidden rounded-sm bg-[var(--bg-deep)]">
                      {imagePreviewSrc ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element -- may be a local blob of a not-yet-uploaded file */}
                          <img referrerPolicy="no-referrer" src={imagePreviewSrc} alt={draft.name || "Ảnh sự kiện lịch sử"} className="absolute inset-0 h-full w-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setImageLightboxOpen(true)}
                            className="absolute top-2 right-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-black/70"
                            title="Xem đầy đủ ảnh"
                          >
                            <ArrowsOutIcon className="h-4 w-4" />
                          </button>
                        </>
                      ) : (
                        <div className="flex h-full items-center justify-center px-4 text-center text-xs text-[var(--content-muted)]">
                          Chưa có ảnh
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="min-w-0 space-y-2">
                    <p className="text-xs font-semibold text-[var(--content-heading)]">
                      Xem trước video
                    </p>
                    <div className="group relative aspect-video overflow-hidden rounded-sm">
                      {hasVideo && (
                        <button
                          type="button"
                          onClick={() => setVideoLightboxOpen(true)}
                          className="absolute top-2 right-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white opacity-0 transition-opacity group-hover:opacity-100 hover:bg-black/70"
                          title="Xem đầy đủ video"
                        >
                          <ArrowsOutIcon className="h-4 w-4" />
                        </button>
                      )}
                      {youtubeVideoEmbedUrl ? (
                        <iframe
                          src={youtubeVideoEmbedUrl}
                          title="Video boi canh"
                          className="h-full w-full bg-black"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                          allowFullScreen
                        />
                      ) : videoPreviewSrc ? (
                        <video src={videoPreviewSrc} controls className="h-full w-full object-contain bg-black" />
                      ) : (
                        <div className="flex h-full items-center justify-center px-4 text-center text-xs text-[var(--content-muted)] bg-[var(--bg-deep)]">
                          Chưa có video
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </StaffFormSection>

              {/* Kept mounted (hidden when inactive): a PDF picked and extracted here but not yet added must survive
                  switching tabs, e.g. to fix a duplicate name after a failed create. */}
              <StaffFormSection id="rag" index={sectionNo("rag")} title="Tài liệu" hasError={tabHasError("rag")} className="space-y-3">
                <div className="flex items-center gap-2">
                  <ScrollIcon className="h-4 w-4 text-[var(--accent-blue)]" />
                  <p className="text-sm font-semibold text-[var(--content-heading)]">
                    Tài liệu cho AI
                  </p>
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-[var(--content-heading)]">
                      {mode === "edit" ? "Tài liệu đã import" : "Tài liệu"}
                      {mode === "edit" && documents.length > 0 && (
                        <span className="ml-1.5 text-[12px] px-1.5 py-0.5 rounded-sm bg-[var(--accent-gold)]/10 text-[var(--accent-gold)]">
                          {documents.length}
                        </span>
                      )}
                    </p>
                  </div>

                  {queuedDocuments.length > 0 && (
                    <ul className="mb-3 divide-y divide-[var(--card-light-border)] border-y border-[var(--card-light-border)]" aria-label="Tài liệu chờ lưu">
                      {queuedDocuments.map((doc, index) => (
                        <li key={`${doc.title}-${index}`} className="flex items-start gap-2 py-2">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold text-[var(--content-heading)]">
                              {doc.title || "Tài liệu chưa đặt tên"}
                            </span>
                            <span className="mt-0.5 block text-xs text-[var(--content-muted)]">
                              {doc.file ? `PDF · ${doc.file.name}` : "Văn bản"} · lưu khi bấm “{isCreated || mode === "edit" ? "Lưu thay đổi" : "Tạo sự kiện lịch sử"}”
                            </span>
                          </span>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            className="shrink-0 rounded-sm text-accent-danger"
                            disabled={!isEditing}
                            onClick={() => setQueuedDocuments((list) => list.filter((_, i) => i !== index))}
                            title="Bỏ tài liệu này"
                            aria-label={`Bỏ tài liệu ${doc.title}`}
                          >
                            <TrashIcon className="h-4 w-4" />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mb-3">
                    {/* Remounts (empty) once a saved document shows up in the list, so it is not saved twice. */}
                    <NewDocumentPanel
                      key={`doc-panel-${isEditing}-${documents.length}`}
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
                      // Create page: the document rides on "Tạo sự kiện lịch sử" — no second Create button to miss.
                      deferred
                      onBlockChange={setDocumentBlock}
                      onQueue={(doc) => setQueuedDocuments((list) => [...list, doc])}
                      saveLabel={isCreated ? "Lưu thay đổi" : "Tạo sự kiện lịch sử"}
                      onDraftChange={(doc) => {
                        set("documentTitle")(doc?.title ?? "");
                        set("documentContent")(doc?.content ?? "");
                        setPendingPdfFileUrl(doc?.fileUrl ?? null);
                        setPendingPdfFile(doc?.file ?? null);
                      }}
                    />
                  </div>

                  {mode === "edit" ? (
                    isLoadingDocuments ? (
                      <p className="text-xs text-[var(--content-muted)]">Đang tải tài liệu...</p>
                    ) : documents.length ? (
                      <div className="divide-y divide-[var(--card-light-border)] border-t border-[var(--card-light-border)]">
                        {documents.map((document, index) => {
                          const documentId = getDocumentId(document);

                          return (
                            <div
                              key={documentId ?? `historical-document-${index}`}
                              className="flex items-start gap-2 py-2.5"
                            >
                              <button
                                type="button"
                                className="min-w-0 flex-1 text-left"
                                onClick={() => setViewingDocument(document)}
                                title="Xem chi tiết tài liệu này"
                              >
                                <p className="truncate text-sm font-semibold text-[var(--content-heading)]">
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
                                    className="shrink-0 rounded-sm text-accent-gold"
                                    disabled={isGetDocumentPdfUrlPending}
                                    onClick={async () => {
                                      if (!documentId) return;
                                      setViewerLoading(true);
                                      setViewerOpen(true);
                                      try {
                                        const result = await onGetDocumentPdfUrl(documentId);
                                        if (result.url) setViewerUrl(result.url);
                                      } catch {
                                        setViewerUrl(null);
                                      } finally {
                                        setViewerLoading(false);
                                      }
                                    }}
                                    title="Xem PDF gốc"
                                  >
                                    <EyeIcon className="h-4 w-4" />
                                  </Button>
                                )}
                                {isEditing && onUpdateDocument && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    className="shrink-0 rounded-sm text-content-heading"
                                    onClick={() => openDocumentEdit(document)}
                                    title="Sửa nội dung"
                                  >
                                    <PencilIcon className="h-4 w-4" />
                                  </Button>
                                )}
                                {onDeleteDocument && isEditing && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    className="shrink-0 rounded-sm text-accent-danger"
                                    disabled={isDeleteDocumentPending}
                                    onClick={() => setDeleteDocumentTarget(document)}
                                    title="Xóa tài liệu"
                                  >
                                    <TrashIcon className="h-4 w-4" />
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
                  ) : !draft.documentContent.trim() && queuedDocuments.length === 0 && (
                    <p className="text-xs text-[var(--content-muted)]">
                      Chưa có tài liệu nào. Bấm “Tài liệu mới” để đính kèm; tài liệu được tạo cùng sự kiện lịch sử.
                    </p>
                  )}
                </div>
              </StaffFormSection>


              <StaffFormSection id="characters" index={sectionNo("characters")} title="Nhân vật" hasError={tabHasError("characters")} className="space-y-4">
                <div>
                  <p className="text-sm font-semibold text-[var(--content-heading)]">
                    Nhân vật đã gắn với sự kiện lịch sử này
                  </p>
                  <p className="mt-1 text-xs text-[var(--content-muted)]">
                    Đây là các nhân vật mà người dùng có thể trò chuyện khi khám phá sự kiện lịch sử &quot;{draft.name || "..."}&quot;.
                  </p>
                </div>

                {isLoadingCharactersInContext ? (
                  <p className="text-xs text-[var(--content-muted)]">Đang tải nhân vật...</p>
                ) : charactersInContext.length ? (
                  <div className="divide-y divide-[var(--card-light-border)]">
                    {charactersInContext.map((character) => (
                      <div
                        key={character.id}
                        className="flex items-center gap-3 py-2.5"
                      >
                        <StaffImageHoverPreview
                          src={character.avatarUrl}
                          alt={character.name}
                          thumbClassName="h-10 w-10 shrink-0 rounded-full border"
                          previewClassName="h-40 w-40"
                          sizes="40px"
                          previewSizes="160px"
                          fallback={<UsersIcon className="h-4 w-4" />}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[var(--content-heading)]">
                            {character.name}
                          </p>
                          <p className="truncate text-xs text-[var(--content-muted)]">
                            {character.title || character.role || "—"}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 rounded-sm px-2.5 text-xs font-semibold border-[var(--card-light-border)] text-[var(--content-heading)]"
                            onClick={() => router.push(`/staff/characters/${character.id}`)}
                          >
                            Xem chi tiết
                          </Button>
                          {onUnmapCharacter && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              className="rounded-sm text-accent-danger"
                              title="Gỡ liên kết khỏi sự kiện lịch sử"
                              disabled={!isEditing}
                              onClick={() => setUnmapTarget({ characterId: character.id, name: character.name })}
                            >
                              <LinkBreakIcon className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--content-muted)]">
                    Chưa có nhân vật nào được gắn với sự kiện lịch sử này.
                  </p>
                )}

                <div className="space-y-2 border-t pt-4 border-[var(--card-light-border)]">
                  <StaffFormLabel>Thêm nhân vật vào sự kiện lịch sử này</StaffFormLabel>
                  <div className="relative">
                    <MagnifyingGlassIcon
                      className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--content-subtle)]"
                    />
                    <StaffFormInput
                      value={characterSearch}
                      onChange={(e) => onCharacterSearchChange?.(e.target.value)}
                      placeholder="Tìm nhân vật theo tên..."
                      className="pl-9"
                      disabled={!isEditing}
                    />
                  </div>

                  {isLoadingCharacterSearch ? (
                    <p className="text-xs text-[var(--content-muted)]">Đang tìm kiếm...</p>
                  ) : availableCharacters.length > 0 ? (
                    <div className="space-y-1.5">
                      {availableCharacters.map((character) => (
                        <div
                          key={character.id}
                          className="flex items-center gap-3 rounded-sm border p-2 border-[var(--card-light-border)]"
                        >
                          <StaffImageHoverPreview
                            src={character.avatarUrl}
                            alt={character.name}
                            thumbClassName="h-8 w-8 shrink-0 rounded-full border"
                            previewClassName="h-32 w-32"
                            sizes="32px"
                            previewSizes="128px"
                            fallback={<UsersIcon className="h-3.5 w-3.5" />}
                          />
                          <p className="min-w-0 flex-1 truncate text-sm text-[var(--content-heading)]">
                            {character.name}
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 shrink-0 rounded-sm px-2.5 text-xs font-semibold"
                            disabled={isMapCharacterPending || !isEditing}
                            onClick={() => onMapCharacter?.(character.id)}
                          >
                            Liên kết
                          </Button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--content-muted)]">
                      {characterSearch ? "Không tìm thấy nhân vật phù hợp." : "Nhập tên để tìm nhân vật cần liên kết."}
                    </p>
                  )}
                </div>
              </StaffFormSection>

              {/* Optional extras, last: each opens its own full-screen editor and comes back to its section. */}
              {mode === "edit" && draft.id && (
                <>
                  <StaffFormSection id="story" index={sectionNo("story")} title="Kịch bản kể chuyện">
                    <StaffContextStorySection contextId={draft.id} contextPublished={draft.isPublished} dirty={isEditing && isDirty} />
                  </StaffFormSection>
                </>
              )}
            </div>

        {/* ── Right: cover + content checklist, pinned under the sticky header ── */}
        <aside className="space-y-4 lg:sticky lg:top-[124px]">
          <div className="group relative aspect-video overflow-hidden rounded-sm bg-[var(--bg-deep)]">
            {imagePreviewSrc ? (
              <button
                type="button"
                onClick={() => setImageLightboxOpen(true)}
                className="absolute inset-0 cursor-zoom-in"
                title="Xem đầy đủ ảnh"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- may be a local blob of a not-yet-uploaded file */}
                <img referrerPolicy="no-referrer" src={imagePreviewSrc} alt={draft.name || "Ảnh sự kiện lịch sử"} className="h-full w-full object-cover" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => goToTab("media")}
                className="flex h-full w-full items-center justify-center gap-1.5 text-xs text-[var(--content-muted)]"
              >
                <ImageIcon className="h-4 w-4" /> Chưa có ảnh bìa
              </button>
            )}
          </div>

          <div className="rounded-sm border border-border-card bg-[var(--bg-surface)] p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--content-muted)]">
              Tình trạng nội dung
            </p>
            <ul className="mt-3 space-y-1">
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
        </aside>
      </div>

      {/* ═══════ Save bar — always in reach while editing, however long the tab is ═══════ */}
      {isEditing && (
        <div className="sticky bottom-0 z-20 border-t border-[var(--border-default)] bg-[var(--bg-main)]">
          <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-3 px-6 py-3">
            <p className="truncate text-xs text-[var(--content-muted)]">
              {isDirty ? "Có thay đổi chưa lưu" : isCreated ? "Đang chỉnh sửa" : "Điền thông tin để tạo sự kiện lịch sử"}
            </p>
            <div className="flex items-center gap-2">
              {isCreated && (
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-sm bg-transparent border-border-card hover:bg-[var(--status-neutral-bg)] text-[var(--content-heading)] transition-colors"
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
                {isPending ? pendingLabel || "Đang lưu..." : isCreated ? "Lưu thay đổi" : "Tạo sự kiện lịch sử"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════ Edit bar — same spot as the save bar, so the entry point is where Save will appear ═══════ */}
      {isCreated && !isEditing && (
        <div className="sticky bottom-0 z-20 border-t border-[var(--border-default)] bg-[var(--bg-main)]">
          <div className="mx-auto flex w-full max-w-[1280px] items-center justify-between gap-3 px-6 py-3">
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
        </div>
      )}

      {/* Image lightbox */}
      <Dialog open={imageLightboxOpen} onOpenChange={setImageLightboxOpen}>
        {/* Dialog shrinks to the image itself, so no modal surface shows around a non-16:9 picture. */}
        <DialogContent className="rounded-xl w-auto! max-w-[92vw]! overflow-hidden border-none p-0">
          <DialogTitle className="sr-only">Xem đầy đủ ảnh sự kiện lịch sử</DialogTitle>
          {imagePreviewSrc && (
            // eslint-disable-next-line @next/next/no-img-element -- intrinsic size is unknown; the box must hug the image
            <img referrerPolicy="no-referrer"
              src={imagePreviewSrc}
              alt={draft.name || "Ảnh sự kiện lịch sử"}
              className="block h-auto max-h-[88vh] w-auto max-w-[92vw]"
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Video lightbox */}
      <Dialog open={videoLightboxOpen} onOpenChange={setVideoLightboxOpen}>
        <DialogContent className="rounded-xl max-w-5xl! w-[92vw] max-h-[90vh] overflow-hidden border-none bg-black p-0">
          <DialogTitle className="sr-only">Xem đầy đủ video sự kiện lịch sử</DialogTitle>
          <div className="aspect-video w-full">
            {videoLightboxOpen && youtubeVideoEmbedUrl ? (
              <iframe
                src={getYouTubeEmbedUrl(draft.videoUrl, { autoplay: true }) ?? youtubeVideoEmbedUrl}
                title="Video boi canh"
                className="h-full w-full bg-black"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            ) : videoLightboxOpen && videoPreviewSrc ? (
              <video src={videoPreviewSrc} controls autoPlay className="h-full w-full object-contain bg-black" />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      {/* Unmap character confirm */}
      <ConfirmDialog
        open={!!unmapTarget}
        onOpenChange={(open) => !open && setUnmapTarget(null)}
        title="Gỡ liên kết nhân vật?"
        description={`Nhân vật "${unmapTarget?.name}" sẽ không còn xuất hiện trong sự kiện lịch sử này nữa. Nhân vật vẫn được giữ lại trong hệ thống.`}
        confirmLabel={isUnmapCharacterPending ? "Đang gỡ..." : "Gỡ liên kết"}
        variant="danger"
        isPending={isUnmapCharacterPending}
        onConfirm={() => {
          if (!unmapTarget) return;
          onUnmapCharacter?.(unmapTarget.characterId);
          setUnmapTarget(null);
        }}
      />

      {/* PDF Viewer Dialog */}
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
        <DialogContent className="rounded-xl flex max-h-[85vh] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-[680px]">
          <DialogHeader className="shrink-0 border-b px-6 py-4 border-[var(--card-light-border)]">
            <DialogTitle>Sửa tài liệu</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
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
                      <span className="text-[12px] font-medium text-accent-gold bg-accent-gold/10 px-2 py-0.5 rounded-sm">
                        {imgCount} hình ảnh
                      </span>
                    ) : null;
                  })()}
                  <span className="text-[12px] text-[var(--content-muted)]">
                    {editDraftContent.length.toLocaleString("vi-VN")} ký tự
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-sm border border-[var(--card-light-border)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[12px] font-medium text-content-muted">
                    <ColumnsIcon className="h-3 w-3" />
                    Soạn &amp; Xem
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <div className="flex flex-col">
                  <span className="text-[12px] font-semibold text-content-muted mb-1 flex items-center gap-1">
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
                  <span className="text-[12px] font-semibold text-content-muted mb-1 flex items-center gap-1">
                    <EyeIcon className="h-3 w-3" /> Xem trước trực tiếp (Real-time)
                  </span>
                  <div className="rounded-sm border border-[var(--card-light-border)] bg-[var(--bg-elevated)] p-4 text-xs overflow-y-auto min-h-65 max-h-96 leading-relaxed">
                    {deferredContextEditContent.trim() ? (
                      <MarkdownMessage text={deferredContextEditContent} />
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
        description={`Tài liệu "${deleteDocumentTarget?.title || "chưa đặt tên"}" sẽ bị xóa vĩnh viễn khỏi sự kiện lịch sử này.`}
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
    </Tabs>
  );
}
