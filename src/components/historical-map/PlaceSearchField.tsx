"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Loader2, MapPin, Search, X } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { placeKindLabel, searchPlaces, type PlaceResult } from "@/features/map/place-search";

/**
 * "Tìm địa danh" box of the pin card: type a place, press Enter, pick a result and the pin drops there
 * (the map flies to it). Searches on Enter only — the free geocoder forbids search-as-you-type.
 */
export function PlaceSearchField({ onPick }: { onPick: (place: PlaceResult) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceResult[] | null>(null);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const run = async () => {
    if (query.trim().length < 2 || loading) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(false);
    try {
      const found = await searchPlaces(query, controller.signal);
      setResults(found);
      setActive(0);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError(true);
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  };

  const pick = (place: PlaceResult) => {
    onPick(place);
    setResults(null);
    setQuery(place.name);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      // The input sits inside the pin form: Enter searches (or picks the highlighted result), never saves.
      e.preventDefault();
      if (results?.length) pick(results[active]);
      else void run();
    } else if (e.key === "ArrowDown" && results?.length) {
      e.preventDefault();
      setActive((i) => (i + 1) % results.length);
    } else if (e.key === "ArrowUp" && results?.length) {
      e.preventDefault();
      setActive((i) => (i - 1 + results.length) % results.length);
    } else if (e.key === "Escape" && results) {
      e.stopPropagation();
      setResults(null);
    }
  };

  return (
    <div className="relative px-4 pt-3">
      <span className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">Tìm địa danh</span>
      <div className="relative">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" aria-hidden="true" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setResults(null);
            setError(false);
          }}
          onKeyDown={onKeyDown}
          placeholder="VD: sông Bạch Đằng, ải Chi Lăng… rồi Enter"
          aria-label="Tìm địa danh trên bản đồ"
          className="h-10 w-full rounded-sm border border-[var(--border-strong)] bg-[var(--bg-elevated)] pl-9 pr-9 text-sm outline-none focus:border-[var(--accent-gold)] focus:ring-1 focus:ring-[var(--accent-gold)]"
        />
        <button
          type="button"
          onClick={() => {
            if (results) {
              setQuery("");
              setResults(null);
            } else void run();
          }}
          className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-sm text-[var(--text-tertiary)] hover:bg-[var(--sidebar-hover-bg)]"
          aria-label={results ? "Xóa tìm kiếm" : "Tìm"}
        >
          {loading ? <Loader2 size={15} className="animate-spin" /> : results ? <X size={15} /> : <Search size={15} />}
        </button>
      </div>

      {error && <p className="mt-1.5 text-xs text-[var(--accent-danger)]">Không tìm được lúc này, thử lại sau ít giây.</p>}
      {results && results.length === 0 && (
        <p className="mt-1.5 text-xs text-[var(--text-tertiary)]">Không thấy địa danh này. Thử tên khác hoặc bấm thẳng lên bản đồ.</p>
      )}
      {results && results.length > 0 && (
        <ul role="listbox" className="mt-1.5 max-h-56 overflow-y-auto rounded-sm border border-[var(--border-default)] bg-[var(--bg-elevated)]">
          {results.map((place, i) => (
            <li key={place.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(place)}
                className={cn("flex w-full items-start gap-2 px-3 py-2 text-left", i === active && "bg-[var(--sidebar-hover-bg)]")}
              >
                <MapPin size={14} className="mt-0.5 shrink-0 text-[var(--accent-danger)]" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold">{place.name}</span>
                  <span className="block truncate text-[11px] text-[var(--text-tertiary)]">
                    {placeKindLabel(place.kind)} · {place.area}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
