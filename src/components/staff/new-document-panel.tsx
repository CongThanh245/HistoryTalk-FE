"use client";

import * as React from "react";
import { documentError } from "@/lib/utils/content-validation";
import { ArrowLeft, FileText, File, Plus, X, Upload, Eye, RotateCcw, Columns2, Globe, Search, Image as ImageIcon } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { StaffFormLabel, StaffFormInput, StaffFormTextarea } from "@/components/staff/staff-form";
import { PdfViewerDialog } from "@/components/staff/pdf-viewer-dialog";
import { MarkdownMessage } from "@/components/chat/MarkdownMessage";
import { fetchWikipediaArticle, searchWikipedia, type WikiSearchResult } from "@/services/wikipedia.service";

interface ExtractedPdf {
  fileUrl: string;
  rawText: string;
  pageCount: number;
}

interface NewDocumentPanelProps {
  disabled?: boolean;
  onCreateText: (data: { title: string; content: string }) => Promise<void>;
  isCreateTextPending?: boolean;
  /** Upload the PDF and extract its text — called immediately once a file is picked. onProgress reports page X/Y as each page finishes processing. signal lets the "Hủy" button cancel a long OCR run. */
  onExtractPdf: (
    file: File,
    onProgress?: (page: number, total: number) => void,
    signal?: AbortSignal,
    enableAiVision?: boolean,
    extractImages?: boolean,
  ) => Promise<ExtractedPdf>;
  isExtractPdfPending?: boolean;
  /** Create the document using the (possibly edited) extracted text + the fileUrl from onExtractPdf. */
  onCreatePdf: (data: { title: string; content: string; fileUrl: string; file: File }) => Promise<void>;
  isCreatePdfPending?: boolean;
  /**
   * Create pages: the document has no button of its own. Whatever is being written / was extracted is reported
   * through onDraftChange (null when cleared) and saved by the page's main Create button.
   */
  deferred?: boolean;
  onDraftChange?: (doc: { title: string; content: string; fileUrl?: string; file?: File } | null) => void;
  /**
   * Deferred mode: why the page cannot be saved yet (PDF still being read, document half written), or null. Pages
   * check it before saving, so a document is never dropped or refused after the item itself was created.
   */
  onBlockChange?: (reason: string | null) => void;
  /**
   * Deferred mode: sets the finished document aside and empties the panel for the next one, so several documents
   * can wait for the page's Save button. Without it the panel holds one document.
   */
  onQueue?: (doc: { title: string; content: string; fileUrl?: string; file?: File }) => void;
  /** Deferred mode: label of the page's button that saves the document, e.g. "Tạo nhân vật". */
  saveLabel?: string;
  /** Prefilled search term for the "Wikipedia" source, e.g. the character's name. */
  wikiDefaultQuery?: string;
  /** Opens straight into the text editor with this content (read on mount only — remount via key to replace). */
  initialText?: { title: string; content: string } | null;
}

type Step = "closed" | "choose" | "text" | "pdf" | "wiki";
type PdfPhase = "pick" | "extracting" | "review";

// Mirrors the backend: PdfExtractionServiceImpl / SupabaseDocumentStorageService MAX_FILE_BYTES and the 50MB multipart cap.
const PDF_MAX_UPLOAD_MB = 50;
const PDF_MAX_UPLOAD_BYTES = PDF_MAX_UPLOAD_MB * 1024 * 1024;

/**
 * Two independent "new document" creation paths — a text document (title +
 * content) or a PDF document. Picking a PDF immediately uploads it and
 * extracts its text (matches the BE's 1-step upload-and-extract endpoint);
 * staff then review/edit that text in the same content editor as the text
 * path before the document is actually created with content + fileUrl in a
 * single call.
 */
export function NewDocumentPanel({
  disabled,
  onCreateText,
  isCreateTextPending,
  onExtractPdf,
  isExtractPdfPending,
  onCreatePdf,
  isCreatePdfPending,
  deferred = false,
  onDraftChange,
  onBlockChange,
  onQueue,
  saveLabel = "Lưu thay đổi",
  wikiDefaultQuery,
  initialText,
}: NewDocumentPanelProps) {
  const [step, setStep] = React.useState<Step>(initialText ? "text" : "closed");
  /** Content editor layout: side by side when the column is wide enough (stacked otherwise), or one pane only. */
  const [contentView, setContentView] = React.useState<"split" | "edit" | "preview">("split");
  const previewScrollRef = React.useRef<HTMLDivElement>(null);
  const [pdfPhase, setPdfPhase] = React.useState<PdfPhase>("pick");
  const [title, setTitle] = React.useState(initialText?.title ?? "");
  const [content, setContent] = React.useState(initialText?.content ?? "");
  const [file, setFile] = React.useState<File | null>(null);
  const [pickError, setPickError] = React.useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [extracted, setExtracted] = React.useState<ExtractedPdf | null>(null);
  const [extractImages, setExtractImages] = React.useState(false);
  const [extractedWithImages, setExtractedWithImages] = React.useState(false);
  const deferredContent = React.useDeferredValue(content);
  const [ocrProgress, setOcrProgress] = React.useState<{ page: number; total: number } | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const replaceInputRef = React.useRef<HTMLInputElement>(null);
  const abortControllerRef = React.useRef<AbortController | null>(null);
  const [wikiQuery, setWikiQuery] = React.useState("");
  const [wikiResults, setWikiResults] = React.useState<WikiSearchResult[] | null>(null);
  const [wikiLoading, setWikiLoading] = React.useState<"search" | "article" | null>(null);
  const [wikiError, setWikiError] = React.useState<string | null>(null);
  const wikiAbortRef = React.useRef<AbortController | null>(null);
  /** Set while the editor holds a picked Wikipedia article: lets "Chọn bài khác" go back to the kept results and
   *  undo the title the article filled in (only if staff have not changed it since). */
  const [wikiPicked, setWikiPicked] = React.useState<{ titleBefore: string; titleAfter: string } | null>(null);

  // Deferred mode: keep the page's draft in step with the panel. The callback goes through a ref because pages
  // pass a new function every render, and reporting back re-renders them.
  const onDraftChangeRef = React.useRef(onDraftChange);
  React.useEffect(() => {
    onDraftChangeRef.current = onDraftChange;
  });
  React.useEffect(() => {
    if (!deferred) return;
    const report = onDraftChangeRef.current;
    if (step === "text" && content.trim()) report?.({ title: title.trim(), content: content.trim() });
    else if (step === "pdf" && pdfPhase === "review" && extracted && content.trim())
      report?.({ title: title.trim(), content: content.trim(), fileUrl: extracted.fileUrl, file: file ?? undefined });
    else report?.(null);
  }, [deferred, step, pdfPhase, title, content, extracted, file]);

  const isExtracting = step === "pdf" && pdfPhase === "extracting";
  const started = (step === "text" || (step === "pdf" && pdfPhase === "review")) && !!(title.trim() || content.trim());
  const incomplete = started ? documentError(title, content) : null;
  const blockReason = isExtracting
    ? "PDF đang được đọc. Chờ đọc xong hoặc bấm Hủy trong mục Tài liệu."
    : incomplete && `${incomplete} Bổ sung hoặc bấm “Bỏ tài liệu”.`;
  const onBlockChangeRef = React.useRef(onBlockChange);
  React.useEffect(() => {
    onBlockChangeRef.current = onBlockChange;
  });
  React.useEffect(() => {
    if (deferred) onBlockChangeRef.current?.(blockReason);
  }, [deferred, blockReason]);

  const isBusy = !!isCreateTextPending || !!isCreatePdfPending || pdfPhase === "extracting" || !!isExtractPdfPending;

  const clearFile = () => {
    setFile(null);
    setExtracted(null);
    setExtractedWithImages(false);
    setPdfPhase("pick");
    setOcrProgress(null);
    if (previewUrl) {
      // Defer past this tick — PdfViewerDialog may still be mid-fetch from
      // this blob URL (e.g. the preview dialog was left open when the file
      // was cleared/swapped).
      const urlToRevoke = previewUrl;
      window.setTimeout(() => URL.revokeObjectURL(urlToRevoke), 0);
      setPreviewUrl(null);
    }
  };

  const resetWiki = () => {
    wikiAbortRef.current?.abort();
    setWikiResults(null);
    setWikiLoading(null);
    setWikiError(null);
  };

  const runWikiSearch = async (query: string) => {
    if (!query.trim()) return;
    wikiAbortRef.current?.abort();
    const controller = new AbortController();
    wikiAbortRef.current = controller;
    setWikiLoading("search");
    setWikiError(null);
    try {
      const results = await searchWikipedia(query, controller.signal);
      setWikiResults(results);
    } catch (e) {
      if (!controller.signal.aborted) setWikiError(e instanceof Error ? e.message : "Không kết nối được Wikipedia");
    } finally {
      if (!controller.signal.aborted) setWikiLoading(null);
    }
  };

  // The article lands in the ordinary text editor, so staff review and edit it before anything is saved.
  const pickWikiArticle = async (articleTitle: string) => {
    wikiAbortRef.current?.abort();
    const controller = new AbortController();
    wikiAbortRef.current = controller;
    setWikiLoading("article");
    setWikiError(null);
    try {
      const article = await fetchWikipediaArticle(articleTitle, controller.signal);
      const titleAfter = title.trim() || article.title;
      setWikiPicked({ titleBefore: title, titleAfter });
      setTitle(titleAfter);
      setContent(article.content);
      // Keep the results (and query) so "Chọn bài khác" returns to them without searching again.
      setWikiLoading(null);
      setWikiError(null);
      setStep("text");
    } catch (e) {
      if (!controller.signal.aborted) {
        setWikiError(e instanceof Error ? e.message : "Không tải được bài viết");
        setWikiLoading(null);
      }
    }
  };

  const openWiki = () => {
    const query = wikiDefaultQuery?.trim() ?? "";
    setWikiQuery(query);
    setStep("wiki");
    if (query) void runWikiSearch(query);
  };

  const backToWikiResults = () => {
    if (wikiPicked && title === wikiPicked.titleAfter) setTitle(wikiPicked.titleBefore);
    setContent("");
    setWikiPicked(null);
    setStep("wiki");
  };

  const reset = () => {
    resetWiki();
    setWikiPicked(null);
    setPickError(null);
    setStep("closed");
    setTitle("");
    setContent("");
    setExtractImages(false);
    clearFile();
  };

  const handleToggleExtractImages = (checked: boolean) => {
    setExtractImages(checked);
  };

  const cancelExtraction = () => {
    abortControllerRef.current?.abort();
  };

  const handlePickPdf = async (picked: File) => {
    if (picked.size > PDF_MAX_UPLOAD_BYTES) {
      setPickError(`“${picked.name}” nặng ${(picked.size / 1024 / 1024).toFixed(1)}MB, vượt giới hạn ${PDF_MAX_UPLOAD_MB}MB.`);
      return;
    }
    setPickError(null);
    // When swapping an already-extracted file, keep it until the new one succeeds so a failed or cancelled
    // swap puts the previous file (and any edits to its text) back instead of leaving nothing.
    const previous = file && extracted ? { file, previewUrl, extracted, content, extractedWithImages } : null;
    const shouldExtractImages = extractImages;
    const newPreviewUrl = URL.createObjectURL(picked);
    setFile(picked);
    setPreviewUrl(newPreviewUrl);
    setPdfPhase("extracting");
    setOcrProgress(null);
    const controller = new AbortController();
    abortControllerRef.current = controller;
    try {
      const result = await onExtractPdf(
        picked,
        (page, total) => setOcrProgress({ page, total }),
        controller.signal,
        false, // AI image analysis is off in the UI
        shouldExtractImages,
      );
      setExtracted(result);
      setExtractedWithImages(shouldExtractImages);
      setContent(result.rawText);
      setTitle((current) => current.trim() || picked.name.replace(/\.pdf$/i, "").replace(/_+/g, " ").trim());
      setPdfPhase("review");
      if (previous?.previewUrl) {
        const oldUrl = previous.previewUrl;
        window.setTimeout(() => URL.revokeObjectURL(oldUrl), 0);
      }
    } catch {
      // A user-initiated cancel isn't an error. Any other failure already gets a toast from onExtractPdf's hook.
      if (previous) {
        window.setTimeout(() => URL.revokeObjectURL(newPreviewUrl), 0);
        setFile(previous.file);
        setPreviewUrl(previous.previewUrl);
        setExtracted(previous.extracted);
        setExtractedWithImages(previous.extractedWithImages);
        setContent(previous.content);
        setOcrProgress(null);
        setPdfPhase("review");
      } else {
        clearFile();
      }
    }
  };

  const onPdfInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    if (picked.type !== "application/pdf" && !/\.pdf$/i.test(picked.name)) {
      setPickError(`“${picked.name}” không phải file PDF. Chỉ nhận file .pdf.`);
      return;
    }
    void handlePickPdf(picked);
  };

  if (step === "closed") {
    return (
      <Button type="button" size="sm" variant="outline" onClick={() => setStep("choose")} disabled={disabled}>
        <Plus className="mr-1.5 h-3.5 w-3.5" />
        Tài liệu mới
      </Button>
    );
  }

  if (step === "choose") {
    return (
      <div className="flex items-center gap-1.5">
        <Button type="button" size="sm" variant="outline" onClick={() => setStep("text")}>
          <FileText className="mr-1.5 h-3.5 w-3.5" />
          Văn bản
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setStep("pdf")}>
          <File className="mr-1.5 h-3.5 w-3.5" />
          PDF
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={openWiki}>
          <Globe className="mr-1.5 h-3.5 w-3.5" />
          Wikipedia
        </Button>
        <Button type="button" size="icon-sm" variant="ghost" onClick={reset} title="Hủy">
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    );
  }

  if (step === "wiki") {
    return (
      <div className="w-full rounded-sm border border-card-light-border bg-[var(--bg-elevated)] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-content-heading">
            <Globe className="h-3.5 w-3.5" />
            Lấy nội dung từ Wikipedia
          </p>
          <Button type="button" size="icon-sm" variant="ghost" onClick={reset} title="Hủy">
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
        <form
          className="flex gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void runWikiSearch(wikiQuery);
          }}
        >
          <StaffFormInput
            value={wikiQuery}
            onChange={(e) => setWikiQuery(e.target.value)}
            placeholder="Tên nhân vật, sự kiện..."
            disabled={wikiLoading === "article"}
          />
          <Button type="submit" size="sm" variant="outline" disabled={!wikiQuery.trim() || !!wikiLoading}>
            <Search className="mr-1.5 h-3.5 w-3.5" />
            Tìm
          </Button>
        </form>
        {wikiLoading ? (
          <div className="flex items-center gap-2 text-xs text-content-muted">
            <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            {wikiLoading === "search" ? "Đang tìm trên Wikipedia..." : "Đang tải bài viết..."}
          </div>
        ) : wikiError ? (
          <p role="alert" className="text-[12px] font-medium text-accent-danger">
            {wikiError}
          </p>
        ) : wikiResults && !wikiResults.length ? (
          <p className="text-xs text-content-muted">Không tìm thấy bài viết phù hợp.</p>
        ) : wikiResults ? (
          <ul className="max-h-72 space-y-1 overflow-y-auto">
            {wikiResults.map((r) => (
              <li key={r.title}>
                <button
                  type="button"
                  onClick={() => void pickWikiArticle(r.title)}
                  className="w-full rounded-sm border border-card-light-border p-2 text-left text-xs transition-colors hover:border-[var(--accent-gold)]/50 hover:bg-[var(--accent-gold)]/5"
                >
                  <span className="font-medium text-content-heading">{r.title}</span>
                  {r.snippet && <p className="mt-0.5 line-clamp-2 text-content-muted">{r.snippet}…</p>}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="text-[12px] text-content-muted">
          Nội dung được điền vào ô soạn để bạn kiểm tra và chỉnh sửa trước khi lưu. Nguồn và giấy phép CC BY-SA được ghi ở cuối tài liệu.
        </p>
      </div>
    );
  }

  const showContentEditor = step === "text" || (step === "pdf" && pdfPhase === "review");
  const canSubmit =
    !documentError(title, content) && (step === "text" || (pdfPhase === "review" && !!extracted));

  return (
    <div
      className="w-full rounded-sm border border-card-light-border bg-[var(--bg-elevated)] p-3 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <p
          className="flex items-center gap-1.5 text-sm font-semibold text-content-heading"
        >
          {step === "text" ? (
            <>
              <FileText className="h-3.5 w-3.5" />
              Tài liệu văn bản mới
            </>
          ) : (
            <>
              <File className="h-3.5 w-3.5" />
              Tài liệu PDF mới
            </>
          )}
        </p>
        <div className="flex items-center gap-1">
          {step === "text" && wikiPicked && (
            <Button type="button" size="sm" variant="ghost" onClick={backToWikiResults} disabled={isBusy}>
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
              Chọn bài khác
            </Button>
          )}
          <Button type="button" size="icon-sm" variant="ghost" onClick={reset} disabled={isBusy} title="Hủy">
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {(step === "text" || pdfPhase === "review") && (
        <div className="grid gap-1.5">
          <StaffFormLabel>Tiêu đề</StaffFormLabel>
          <StaffFormInput
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={255}
            placeholder="Tiêu đề tài liệu (3–255 ký tự)"
            disabled={isBusy}
          />
        </div>
      )}

      {step === "pdf" && pdfPhase !== "review" ? (
        <div className="grid gap-2">
          <div className="flex items-center justify-between rounded-sm border border-card-light-border bg-[var(--bg-elevated)] p-2.5 text-xs">
            <div className="flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />
              <div>
                <span className="font-medium text-content-heading">Lưu ảnh tư liệu từ PDF</span>
                <p className="text-[12px] text-content-muted">
                  Giữ lại hình trong PDF và chèn vào nội dung tài liệu. Tắt: chỉ lấy chữ.
                </p>
              </div>
            </div>
            <Switch
              checked={extractImages}
              onCheckedChange={handleToggleExtractImages}
              disabled={isBusy}
              aria-label="Bật lưu ảnh tư liệu từ PDF"
            />
          </div>

          <StaffFormLabel>File PDF</StaffFormLabel>
          {pdfPhase === "extracting" ? (
            <div
              className="flex flex-col items-center justify-center gap-2 rounded-sm border-2 border-dashed p-4 text-center text-xs"
              style={{ borderColor: "var(--card-light-border)", color: "var(--content-muted)" }}
            >
              <div className="flex items-center gap-2">
                <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                {ocrProgress
                  ? `Đã xử lý trang ${ocrProgress.page}/${ocrProgress.total} (${Math.round((ocrProgress.page / ocrProgress.total) * 100)}%)`
                  : "Đang trích xuất nội dung từ PDF..."}
              </div>
              {ocrProgress ? (
                <div className="h-1 w-full max-w-52 overflow-hidden rounded-full" style={{ background: "var(--card-light-border)" }}>
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.round((ocrProgress.page / ocrProgress.total) * 100)}%`,
                      background: "var(--accent-gold)",
                    }}
                  />
                </div>
              ) : null}
              <Button type="button" size="sm" variant="outline" onClick={cancelExtraction}>
                <X className="mr-1.5 h-3.5 w-3.5" />
                Hủy
              </Button>
            </div>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="cursor-pointer rounded-sm border-2 border-dashed border-card-light-border p-3 text-center text-xs text-content-muted transition-colors hover:border-[var(--accent-gold)]/50 hover:bg-[var(--accent-gold)]/5"
            >
              Click để chọn file PDF
              <p className="mt-1" style={{ color: "var(--content-subtle)" }}>
                Tối đa {PDF_MAX_UPLOAD_MB}MB
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={onPdfInputChange}
              />
            </div>
          )}
          {pickError && pdfPhase === "pick" && (
            <p role="alert" className="text-[12px] font-medium text-accent-danger">
              {pickError}
            </p>

          )}
        </div>
      ) : step === "pdf" && file ? (
        <div className="grid gap-1.5">
          <StaffFormLabel>File PDF</StaffFormLabel>
          {/* Wraps in a narrow column instead of pushing "Đổi file" out of the card. */}
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-sm border p-2 text-xs"
            style={{ borderColor: "var(--card-light-border)" }}
          >
            <div className="min-w-0 flex-1 basis-48">
              <p className="truncate font-medium" style={{ color: "var(--content-heading)" }}>
                {file.name}
              </p>
              <p style={{ color: "var(--content-muted)" }}>
                {(file.size / 1024 / 1024).toFixed(2)} MB
                {extracted ? ` · ${extracted.pageCount.toLocaleString("vi-VN")} trang` : ""}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPreviewOpen(true)}
                className="text-accent-gold border-accent-gold/30"
              >
                <Eye className="h-3.5 w-3.5 mr-1" />
                Xem trước
              </Button>
              {/* Opens the file picker straight away; the current file stays until a new one is extracted. */}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => replaceInputRef.current?.click()}
                disabled={isBusy}
                title="Đổi file khác"
              >
                <RotateCcw className="h-3.5 w-3.5 mr-1" />
                Đổi file
              </Button>
              <input
                ref={replaceInputRef}
                type="file"
                accept=".pdf,application/pdf"
                className="hidden"
                onChange={onPdfInputChange}
              />
            </div>
          </div>
          {pickError && (
            <p role="alert" className="text-[12px] font-medium text-accent-danger">
              {pickError}
            </p>
          )}
        </div>
      ) : null}

      {showContentEditor && (() => {
        const imageCount = (content.match(/!\[.*?\]\(.*?\)/g) || []).length;
        // Side-by-side text + preview only when there are pictures to place (a PDF read with its images, or text
        // with image links): plain text (typed, from Wikipedia) is just the text box.
        const showMarkdownPreview = imageCount > 0 || (step === "pdf" && extractedWithImages);
        return (
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
              <StaffFormLabel>
                {step === "pdf" ? "Nội dung trích xuất (có thể chỉnh sửa)" : "Nội dung"}
              </StaffFormLabel>
              <div className="flex flex-wrap items-center gap-2">
                {showMarkdownPreview && imageCount > 0 && (
                  <span className="whitespace-nowrap rounded-sm bg-accent-gold/10 px-2 py-0.5 text-[12px] font-medium text-accent-gold">
                    {imageCount} hình ảnh
                  </span>
                )}
                <span className="whitespace-nowrap text-[12px] text-content-muted">
                  {content.length.toLocaleString("vi-VN")} ký tự
                </span>
              </div>
            </div>
            {showMarkdownPreview && (
              <div role="group" aria-label="Cách hiển thị nội dung" className="inline-flex w-fit rounded-sm border border-[var(--card-light-border)] bg-[var(--bg-elevated)] p-0.5 text-[12px] font-medium">
                {([["split", "Song song", Columns2], ["edit", "Soạn", FileText], ["preview", "Xem trước", Eye]] as const).map(([mode, label, Icon]) => (
                  <button key={mode} type="button" aria-pressed={contentView === mode} onClick={() => setContentView(mode)}
                    className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-sm px-2.5 py-1 transition-colors",
                      contentView === mode ? "bg-[var(--text-primary)] text-[var(--text-inverse)]" : "text-content-muted hover:text-content-heading")}>
                    <Icon className="h-3.5 w-3.5" /> {label}
                  </button>
                ))}
              </div>
            )}

            {showMarkdownPreview ? (
              // Side by side only when the column has room (the character form is ~600px wide): stacked otherwise.
              // The container query needs its own wrapper: @container does not apply to the element that declares it.
              <div className="@container">
                <div className={cn("grid gap-2.5", contentView === "split" && "@2xl:grid-cols-2")}>
                  <div className={cn("flex min-w-0 flex-col", contentView === "preview" && "hidden")}>
                    <span className="text-[12px] font-semibold text-content-muted mb-1 flex items-center gap-1">
                      <FileText className="h-3 w-3" /> Văn bản thô
                    </span>
                    <StaffFormTextarea
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      // Side by side, the preview follows the text's scroll position.
                      onScroll={(e) => {
                        const preview = previewScrollRef.current;
                        const t = e.currentTarget;
                        if (contentView !== "split" || !preview) return;
                        const ratio = t.scrollTop / Math.max(1, t.scrollHeight - t.clientHeight);
                        preview.scrollTop = ratio * (preview.scrollHeight - preview.clientHeight);
                      }}
                      placeholder={step === "pdf" ? "Nội dung trích xuất tự động..." : "Nhập nội dung tài liệu..."}
                      className="field-sizing-fixed"
                      style={contentView === "split" ? { height: "460px" } : { minHeight: "280px", maxHeight: "460px" }}
                      disabled={isBusy}
                    />
                  </div>
                  <div className={cn("flex min-w-0 flex-col", contentView === "edit" && "hidden")}>
                    <span className="text-[12px] font-semibold text-content-muted mb-1 flex items-center gap-1">
                      <Eye className="h-3 w-3" /> Xem trước
                    </span>
                    <div
                      ref={previewScrollRef}
                      className="rounded-sm border border-[var(--card-light-border)] bg-[var(--bg-elevated)] p-4 text-[13px] overflow-y-auto leading-relaxed"
                      style={contentView === "split" ? { height: "460px" } : { minHeight: "280px", maxHeight: "460px" }}
                    >
                      {deferredContent.trim() ? (
                        <MarkdownMessage text={deferredContent} />
                      ) : (
                        <p className="italic text-content-muted">Chưa có nội dung để xem trước</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <StaffFormTextarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={step === "pdf" ? "Nội dung trích xuất tự động..." : "Nhập nội dung tài liệu..."}
                style={{ minHeight: "200px" }}
                disabled={isBusy}
              />
            )}
          </div>
        );
      })()}

      <PdfViewerDialog open={previewOpen} onOpenChange={setPreviewOpen} pdfUrl={previewUrl} title={file?.name ?? "Xem trước PDF"} />

      {/* Sticky within the page's own scroll (not a second scroll region —
          that produced a confusing nested scrollbar) so the submit button
          stays reachable without hunting for it below a long PDF preview. */}
      {deferred ? (
        // No second Create button on create pages: the document goes out with the page's own one.
        <div className="-mx-3 -mb-3 flex items-center justify-between gap-2 border-t px-3 py-2.5 text-xs text-content-muted border-card-light-border">
          <span role="status" className={cn(incomplete && "text-[var(--status-warning)]")}>
            {canSubmit
              ? `Tài liệu đã sẵn sàng, sẽ được lưu khi bấm “${saveLabel}”.`
              : isExtracting
                ? "Đang đọc PDF..."
                : (incomplete ?? (step === "pdf" ? "Chọn file PDF để đính kèm tài liệu." : "Điền tiêu đề và nội dung để đính kèm tài liệu."))}
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <Button type="button" size="sm" variant="ghost" onClick={reset} disabled={isBusy}>
              Bỏ tài liệu
            </Button>
            {onQueue && canSubmit && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isBusy}
                onClick={() => {
                  onQueue(
                    step === "text"
                      ? { title: title.trim(), content: content.trim() }
                      : { title: title.trim(), content: content.trim(), fileUrl: extracted?.fileUrl, file: file ?? undefined },
                  );
                  reset();
                }}
              >
                <Plus className="mr-1 h-3.5 w-3.5" />
                Thêm tài liệu khác
              </Button>
            )}
          </span>
        </div>
      ) : (
      <div
        // In the flow, not sticky: inside a page that has its own sticky save bar, a sticky row floated over the text.
        className="-mx-3 -mb-3 mt-3 flex items-center justify-end gap-2 border-t px-3 py-2.5"
        style={{ borderColor: "var(--card-light-border)", background: "var(--bg-elevated)" }}
      >
        {incomplete && <span role="status" className="mr-auto text-xs text-[var(--status-warning)]">{incomplete}</span>}
        <Button type="button" size="sm" variant="ghost" onClick={reset} disabled={isBusy}>
          Hủy
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={isBusy || !canSubmit}
          onClick={async () => {
            try {
              if (step === "text") {
                await onCreateText({ title: title.trim(), content: content.trim() });
              } else if (extracted && file) {
                await onCreatePdf({ title: title.trim(), content: content.trim(), fileUrl: extracted.fileUrl, file });
              }
              reset();
            } catch {
              // creation hooks already surface an error toast
            }
          }}
        >
          <Upload className="mr-1.5 h-3.5 w-3.5" />
          {isExtracting ? "Đang đọc PDF..." : isBusy ? "Đang tạo..." : step === "text" ? "Tạo tài liệu" : "Tạo tài liệu PDF"}
        </Button>
      </div>
      )}
    </div>
  );
}
