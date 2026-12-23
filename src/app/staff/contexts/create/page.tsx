"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { StaffContextDetailView, type ContextDraft } from "@/components/staff/staff-context-detail-view";
import { useCreateEvent, useUploadContextMedia } from "@/features/events/hooks";
import { useCreateHistoricalDocument, useUploadAndExtractPdf } from "@/features/documents/hooks";
import type { EventEraBackend } from "@/services/event.service";
import { toast } from "sonner";

export default function CreateContextPage() {
  const router = useRouter();

  const createEvent = useCreateEvent();
  const createHistoricalDocument = useCreateHistoricalDocument();
  const extractPdf = useUploadAndExtractPdf();
  const uploadContextMedia = useUploadContextMedia();

  // Drives the save button's label so multi-step submits (create context →
  // upload media → create doc → upload PDF) show what's actually happening
  // instead of a flat "Đang lưu..." for the whole duration.
  const [saveStep, setSaveStep] = React.useState<string | null>(null);
  // Per-file upload progress, drawn on the image/video slot rather than squeezed into the Save button label.
  const [mediaProgress, setMediaProgress] = React.useState<{ IMAGE_2D?: number | null; VIDEO?: number | null }>({});

  const handleSave = async (draft: ContextDraft) => {
    const payload = {
      name: draft.name.trim(),
      description: draft.description.trim(),
      era: draft.era as EventEraBackend,
      year: Number(draft.year),
      beforeTCN: draft.isBC,
      location: draft.location.trim() || undefined,
      imageUrl: draft.imageUrl.trim() || undefined,
      videoUrl: draft.videoUrl.trim() || undefined,
      isPublished: draft.isPublished,
    };

    try {
      setSaveStep("Đang tạo sự kiện lịch sử...");
      const newContext = await createEvent.mutateAsync(payload);

      // Upload any media picked before the context existed
      const pendingMedia: { file: File; mediaType: "IMAGE_2D" | "VIDEO"; label: string }[] = [
        ...(draft.pendingImageFile ? [{ file: draft.pendingImageFile, mediaType: "IMAGE_2D" as const, label: "ảnh" }] : []),
        ...(draft.pendingVideoFile ? [{ file: draft.pendingVideoFile, mediaType: "VIDEO" as const, label: "video" }] : []),
      ];
      for (const { file, mediaType, label } of pendingMedia) {
        try {
          setSaveStep("Đang lưu...");
          setMediaProgress((p) => ({ ...p, [mediaType]: 0 }));
          await uploadContextMedia.mutateAsync({
            contextId: newContext.id,
            file,
            mediaType,
            onProgress: (percent) => setMediaProgress((p) => ({ ...p, [mediaType]: percent })),
          });
        } catch {
          toast.warning(`Sự kiện lịch sử đã tạo, nhưng tải ${label} lên chưa thành công`);
        } finally {
          setMediaProgress((p) => ({ ...p, [mediaType]: null }));
        }
      }

      // Documents set aside with "Thêm tài liệu khác", then the one still open in the panel.
      for (const doc of draft.queuedDocuments ?? []) {
        try {
          setSaveStep("Đang lưu tài liệu...");
          await createHistoricalDocument.mutateAsync({
            contextId: newContext.id,
            title: doc.title || payload.name,
            content: doc.content,
            fileUrl: doc.fileUrl,
            pdfFile: doc.fileUrl ? doc.file ?? null : null,
          });
        } catch {
          toast.warning(`Sự kiện lịch sử đã tạo, nhưng import tài liệu “${doc.title}” chưa thành công`);
        }
      }

      const documentContent = draft.documentContent.trim();

      // documentContent already carries extracted PDF text when a file was
      // picked (see handlePdfFilePick in StaffContextDetailView) — the
      // fileUrl from that extraction rides along in pendingPdfFileUrl, so
      // the document is created in one call, content + file together.
      if (documentContent) {
        try {
          setSaveStep("Đang lưu tài liệu...");
          await createHistoricalDocument.mutateAsync({
            contextId: newContext.id,
            title: draft.documentTitle.trim() || payload.name,
            content: documentContent,
            fileUrl: draft.pendingPdfFileUrl || undefined,
            pdfFile: draft.pendingPdfFileUrl ? draft.pendingPdfFile : null,
          });
        } catch {
          toast.warning("Sự kiện lịch sử đã tạo, nhưng import tài liệu chưa thành công");
        }
      }

      router.push(`/staff/contexts/${newContext.id}`);
      return true;
    } catch {
      // useCreateEvent already shows the API error toast (e.g. duplicate name); the form stays editable.
      return false;
    } finally {
      setSaveStep(null);
    }
  };

  return (
    <StaffContextDetailView
      mode="create"
      onSave={handleSave}
      isPending={createEvent.isPending || createHistoricalDocument.isPending || uploadContextMedia.isPending}
      pendingLabel={saveStep}
      pendingMediaProgress={mediaProgress}
      onExtractPdfDocument={async (file, onProgress, signal, enableAiVision, extractImages) => extractPdf.mutateAsync({ file, entityType: "context", onProgress, signal, enableAiVision, extractImages })}
      isExtractPdfDocumentPending={extractPdf.isPending}
    />
  );
}
