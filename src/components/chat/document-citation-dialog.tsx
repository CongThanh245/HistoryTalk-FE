"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  usePublicCharacterDocuments,
  usePublicContextsDocuments,
} from "@/features/documents/hooks";
import { useEventDetail } from "@/features/events/hooks";
import type { RagDocument } from "@/services/document.service";
import { findDocumentForQuote, splitContentByQuote } from "@/lib/utils/quote-match";
import { MarkdownMessage } from "./MarkdownMessage";
import { useResizableWidth } from "@/hooks/use-resizable-width";
import { getYouTubeEmbedUrl } from "@/lib/utils/video-url";
import {
  Loader2,
  AlertTriangle,
  FileText,
  ExternalLink,
  X,
  PlayCircle,
  ChevronDown,
} from "lucide-react";

interface DocumentCitationDialogProps {
  onClose: () => void;
  characterId: string;
  /** Sự kiện lịch sử đang active của phiên chat — dùng để hiển thị video minh họa. */
  contextId?: string;
  /**
   * Tất cả sự kiện lịch sử nhân vật này liên kết (1 nhân vật có thể gắn nhiều hơn 1
   * sự kiện lịch sử/file). Khi đối chiếu quote phải quét tài liệu của TẤT CẢ các
   * sự kiện lịch sử này, không chỉ riêng `contextId` đang active — nếu không sẽ có
   * trường hợp AI trích dẫn đúng nhưng dialog báo "không tìm thấy" chỉ vì tài
   * liệu nguồn thuộc một sự kiện lịch sử khác của cùng nhân vật.
   */
  contextIds?: string[];
  /** Đoạn trích cần highlight + dùng để tìm tài liệu tương ứng. */
  quote?: string | null;
  /** Mở thẳng 1 tài liệu cụ thể (vào từ danh sách "Tài liệu tham khảo", không có quote). */
  initialDocumentId?: string | null;
}

function DocumentContent({ content, quote }: { content: string; quote?: string | null }) {
  const markRef = useRef<HTMLElement>(null);
  const parts = useMemo(
    () => splitContentByQuote(content, quote ?? undefined),
    [content, quote],
  );

  useEffect(() => {
    markRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [parts]);

  return (
    <div className="text-sm leading-7 text-content-heading space-y-2">
      {parts.map((part, i) =>
        part.matched ? (
          <mark
            key={i}
            ref={markRef}
            className="rounded-sm px-1.5 py-1 bg-(--accent-gold-glow) text-inherit block my-2 border-l-2 border-[var(--accent-gold)]"
          >
            <MarkdownMessage text={part.text} />
          </mark>
        ) : (
          <div key={i}>
            <MarkdownMessage text={part.text} />
          </div>
        ),
      )}
    </div>
  );
}

function PanelHeader({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div
      className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-[var(--text-primary)] shrink-0"
    >
      <div className="flex items-center min-w-0 gap-2">
        <FileText size={18} className="shrink-0 text-[var(--text-primary)]" />
        <h3 className="archive-title is-plain text-[18px] truncate">
          {title}
        </h3>
      </div>
      <button
        onClick={onClose}
        aria-label="Đóng"
        className="flex items-center justify-center transition-colors border rounded-sm cursor-pointer w-7 h-7 shrink-0 active:scale-95 bg-transparent border-[var(--text-primary)] text-[var(--text-primary)] hover:bg-[var(--text-primary)] hover:text-[var(--text-inverse)]"
      >
        <X size={13} strokeWidth={3} />
      </button>
    </div>
  );
}

/**
 * Panel đọc tài liệu + xem video sự kiện lịch sử, xếp dọc (video trên, nội dung dưới) để
 * người dùng đọc/xem mà không cần chuyển tab.
 *
 * Desktop (md+): dock làm sidebar thật trong layout (đẩy hẹp ChatMain lại, không overlay)
 * để vẫn thao tác/gõ chat được bình thường.
 * Mobile (<md): không đủ chỗ hiển thị song song nên fallback về panel trượt che tạm thời.
 */
export function DocumentCitationDialog({
  onClose,
  characterId,
  contextId,
  contextIds,
  quote,
  initialDocumentId,
}: DocumentCitationDialogProps) {
  const resize = useResizableWidth({ storageKey: "ht-doc-panel-width", defaultWidth: 420, min: 320, max: 900, edge: "left" });
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose]);

  // Nhân vật có thể có nhiều sự kiện lịch sử — quét tài liệu của tất cả sự kiện lịch sử đó
  // (không chỉ sự kiện lịch sử của session hiện tại) vì AI có thể trích dẫn từ bất kỳ đâu.
  const effectiveContextIds =
    contextIds && contextIds.length > 0 ? contextIds : contextId ? [contextId] : [];

  const { data: characterDocs, isLoading: isLoadingCharacterDocs } =
    usePublicCharacterDocuments(characterId);
  const { data: contextDocs, isLoading: isLoadingContextDocs } =
    usePublicContextsDocuments(effectiveContextIds);

  const documents = useMemo<RagDocument[]>(
    () => [...(characterDocs ?? []), ...(contextDocs ?? [])],
    [characterDocs, contextDocs],
  );

  const isLoading = isLoadingCharacterDocs || isLoadingContextDocs;

  const matchedDocument = useMemo(() => {
    if (quote) return findDocumentForQuote(quote, documents);
    if (initialDocumentId)
      return documents.find((doc) => doc.id === initialDocumentId) ?? null;
    return null;
  }, [quote, initialDocumentId, documents]);

  // Video minh hoạ phải theo đúng sự kiện lịch sử của tài liệu vừa khớp được, không phải
  // luôn luôn sự kiện lịch sử của session hiện tại — nếu không sẽ hiện nhầm video.
  const { data: event } = useEventDetail(matchedDocument?.contextId ?? contextId);

  const hasVideo = !!event?.videoUrl;
  const youtubeEmbedUrl = getYouTubeEmbedUrl(event?.videoUrl);
  const title = matchedDocument?.title || "Nguồn tham khảo";

  // Video chiếm ~1/3 chiều cao panel — khi mở để xem trích dẫn thì thu gọn sẵn để
  // nội dung được ưu tiên; mở từ danh sách tài liệu (không có quote) thì hiện luôn.
  const [isVideoOpen, setIsVideoOpen] = useState(!quote);

  const renderVideo = () => (
    <div className="shrink-0 border-b border-[var(--text-primary)]">
      <button
        type="button"
        onClick={() => setIsVideoOpen((v) => !v)}
        aria-expanded={isVideoOpen}
        className="flex items-center w-full gap-2 px-5 py-2 text-left cursor-pointer transition-colors hover:bg-(--status-neutral-bg)"
      >
        <PlayCircle size={15} className="shrink-0 text-[var(--text-primary)]" />
        <span className="flex-1 min-w-0 text-[11px] font-bold uppercase tracking-[0.08em] truncate text-content-heading">
          Video minh họa{event?.title ? ` · ${event.title}` : ""}
        </span>
        <ChevronDown
          size={15}
          className={`shrink-0 text-content-muted transition-transform ${isVideoOpen ? "rotate-180" : ""}`}
        />
      </button>
      {isVideoOpen && renderVideoPlayer()}
    </div>
  );

  // Capped at a third of the screen: a widened panel would otherwise grow the video until no text is left.
  const renderVideoPlayer = () => (
    <div className="relative w-full bg-black aspect-video max-h-[33vh]">
      {youtubeEmbedUrl ? (
        <iframe
          className="absolute inset-0 h-full w-full"
          src={youtubeEmbedUrl}
          title={`${event?.title ?? "Video"} minh hoa`}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
        />
      ) : (
        <video
          src={event?.videoUrl ?? undefined}
          controls
          className="absolute inset-0 object-contain w-full h-full"
        />
      )}
    </div>
  );

  const renderBody = () => {
    if (isLoading) {
      return (
        <div className="flex items-center gap-2 px-5 py-4 text-sm text-content-text">
          <Loader2 size={16} className="animate-spin" />
          Đang tải tài liệu...
        </div>
      );
    }

    if (matchedDocument) {
      return (
        <div className="px-5 py-4">
          <DocumentContent content={matchedDocument.content} quote={quote} />
          {matchedDocument.fileUrl && (
            <a
              href={matchedDocument.fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="archive-link mt-4"
            >
              <ExternalLink size={14} />
              Xem file gốc
            </a>
          )}
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-3 px-5 py-4">
        <div
          className="flex items-start gap-2 p-3 text-sm border rounded-sm border-(--status-warning-border) bg-(--status-warning-bg) text-content-text"
        >
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span>
            Không tìm thấy vị trí chính xác trong tài liệu. Đây là nội dung AI đã trích dẫn:
          </span>
        </div>
        {quote && (
          <blockquote
            className="pl-3 text-sm leading-relaxed border-l-2 border-[var(--text-primary)] text-content-text"
          >
            <MarkdownMessage text={quote} />
          </blockquote>
        )}
      </div>
    );
  };

  const panelBody = (
    <>
      <PanelHeader title={title} onClose={onClose} />
      {hasVideo && renderVideo()}
      <div className="flex-1 min-h-0 overflow-y-auto">{renderBody()}</div>
    </>
  );

  return (
    <>
      {/* Desktop: sidebar thật trong layout, không overlay — vẫn thao tác được với chat */}
      <div
        className="relative flex-col hidden h-full border-l md:flex shrink-0 border-[var(--text-primary)] bg-bg-surface"
        style={{ width: resize.width }}
      >
        {/* Dragged wider from its left edge to read long documents next to the chat. */}
        {resize.handle}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{panelBody}</div>
      </div>

      {/* Mobile: không đủ chỗ hiển thị song song, fallback về panel trượt che tạm */}
      <div className="md:hidden">
        <div
          className="fixed inset-0 z-140 bg-black/35"
          onClick={onClose}
        />
        <div
          className="fixed inset-y-0 right-0 z-150 flex flex-col overflow-hidden w-full border-l border-[var(--text-primary)] bg-bg-surface shadow-(--shadow-strong)"
        >
          {panelBody}
        </div>
      </div>
    </>
  );
}
