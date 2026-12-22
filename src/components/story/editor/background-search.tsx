"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils/cn";

export type CommonsImage = {
  title: string; thumb: string; url: string; license: string; artist: string; page: string; width: number; height: number;
  /** Year the file says it was made ("DateTimeOriginal": a photo's shooting date, a painting's date), if any. */
  madeYear: number | null;
  /** Its Wikimedia categories ("Paintings in …", "Streets in …"), "|"-separated. */
  categories: string;
};

const API = "https://commons.wikimedia.org/w/api.php";

/** Strips the HTML Wikimedia puts in its metadata ("<a href…>Name</a>" → "Name"). */
const plain = (html: string | undefined) => (html ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

/**
 * Free images (photos, paintings, maps) from Wikimedia Commons. Public API, CORS-enabled; the picked image is used
 * by its URL (Wikimedia serves it), with its licence shown before picking.
 */
export async function searchCommons(query: string, signal?: AbortSignal, limit = 24): Promise<CommonsImage[]> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    origin: "*",
    generator: "search",
    gsrnamespace: "6",
    gsrsearch: `${query} filetype:bitmap`,
    gsrlimit: String(limit),
    prop: "imageinfo",
    iiprop: "url|size|extmetadata",
    iiurlwidth: "1600",
  });
  const res = await fetch(`${API}?${params}`, { signal });
  if (!res.ok) throw new Error(String(res.status));
  const data = await res.json();
  const pages = Object.values<{
    index?: number;
    title: string;
    imageinfo?: { thumburl?: string; url: string; descriptionurl: string; width?: number; height?: number; extmetadata?: Record<string, { value?: string }> }[];
  }>(data?.query?.pages ?? {});
  return pages
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .flatMap((p) => {
      const info = p.imageinfo?.[0];
      if (!info) return [];
      const meta = info.extmetadata ?? {};
      return [
        {
          title: p.title.replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, ""),
          thumb: info.thumburl ?? info.url,
          url: info.thumburl ?? info.url,
          license: plain(meta.LicenseShortName?.value) || "Xem trang ảnh",
          artist: plain(meta.Artist?.value),
          page: info.descriptionurl,
          width: info.width ?? 0,
          height: info.height ?? 0,
          madeYear: Number(/\b(1\d{3}|20\d{2})\b/.exec(plain(meta.DateTimeOriginal?.value))?.[1] ?? 0) || null,
          categories: plain(meta.Categories?.value),
        },
      ];
    });
}

export function BackgroundSearchDialog({
  open,
  onOpenChange,
  defaultQuery,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultQuery: string;
  onPick: (url: string) => void;
}) {
  const [query, setQuery] = useState(defaultQuery);
  const [results, setResults] = useState<CommonsImage[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  const run = async (q: string) => {
    if (!q.trim()) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");
    try {
      setResults(await searchCommons(q.trim(), controller.signal));
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError("Không tìm được ảnh. Kiểm tra mạng rồi thử lại.");
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  };

  // Each opening searches the context's name right away.
  useEffect(() => {
    if (!open) return;
    setQuery(defaultQuery);
    void run(defaultQuery);
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Tìm ảnh nền</DialogTitle>
          <DialogDescription>Ảnh tự do trên Wikimedia Commons: tranh, ảnh di tích, bản đồ cổ… Bấm một ảnh để dùng làm cảnh nền.</DialogDescription>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(query);
          }}
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="VD: thành Cổ Loa, thuyền chiến, Hoàng thành Thăng Long…"
            className="h-10 min-w-0 flex-1 rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-sm outline-none focus:border-[var(--text-primary)]"
          />
          <button type="submit" className="btn-line h-10 shrink-0" disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />} Tìm
          </button>
        </form>
        {error && <p className="text-sm text-[var(--accent-danger)]">{error}</p>}
        {results && results.length === 0 && !loading && (
          <p className="text-sm text-content-muted">Không có ảnh nào. Thử từ khóa ngắn hơn hoặc tên địa danh, ví dụ “Hoàng thành Thăng Long”.</p>
        )}
        {results && results.length > 0 && (
          <ul className={cn("grid grid-cols-2 gap-2 sm:grid-cols-3", loading && "opacity-60")}>
            {results.map((img) => (
              <li key={img.page}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(img.url);
                    onOpenChange(false);
                  }}
                  className="group block w-full cursor-pointer overflow-hidden rounded-sm border border-[var(--border-default)] text-left hover:border-[var(--text-primary)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- remote Wikimedia thumbnails */}
                  <img referrerPolicy="no-referrer" src={img.thumb} alt={img.title} loading="lazy" className="aspect-video w-full bg-[var(--bg-deep)] object-cover" />
                  <span className="block px-2 py-1.5">
                    <span className="block truncate text-[12px] font-semibold text-content-heading">{img.title}</span>
                    <span className="block truncate text-[12px] text-content-muted">
                      {img.license}
                      {img.artist ? ` · ${img.artist}` : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
