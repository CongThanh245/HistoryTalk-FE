/**
 * Place search for pinning a battle ("sông Bạch Đằng" → its coordinates), like a Google Maps search box.
 *
 * Uses OpenStreetMap's public Nominatim geocoder: free, no key, and it knows Vietnamese historic places
 * ("Chi Lăng" → the Lạng Sơn pass, not a street). Its usage policy allows at most 1 request a second and
 * no search-as-you-type, so callers search on Enter only; this module also spaces requests ≥ 1 s apart.
 */

export type PlaceResult = {
  id: string;
  /** Short name, e.g. "Sông Bạch Đằng". */
  name: string;
  /** Where it is, e.g. "Thành phố Hải Phòng, Việt Nam". */
  area: string;
  /** OSM kind, e.g. "river", "historic", "village". */
  kind: string;
  latitude: number;
  longitude: number;
  /** Suggested zoom: wide for a province, close for a hamlet. */
  zoom: number;
};

type NominatimRow = {
  place_id: number;
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  type: string;
  addresstype?: string;
  place_rank?: number;
};

const ENDPOINT = "https://nominatim.openstreetmap.org/search";
const MIN_GAP_MS = 1100;
let lastRequestAt = 0;

const KIND_LABEL: Record<string, string> = {
  river: "Sông",
  stream: "Suối",
  historic: "Di tích",
  memorial: "Di tích",
  monument: "Di tích",
  battlefield: "Chiến trường",
  administrative: "Đơn vị hành chính",
  city: "Thành phố",
  town: "Thị trấn",
  village: "Làng",
  hamlet: "Thôn",
  mountain_pass: "Đèo",
  peak: "Núi",
  bay: "Vịnh",
  island: "Đảo",
};

export const placeKindLabel = (kind: string) => KIND_LABEL[kind] ?? "Địa điểm";

function zoomFor(rank?: number) {
  if (!rank) return 11;
  if (rank <= 8) return 7; // province
  if (rank <= 12) return 9; // district
  if (rank <= 16) return 11; // town, river
  return 13; // village, landmark
}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const wait = lastRequestAt + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();

  const params = new URLSearchParams({ q, format: "jsonv2", limit: "6", "accept-language": "vi" });
  const res = await fetch(`${ENDPOINT}?${params}`, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Place search failed (${res.status})`);
  const rows = (await res.json()) as NominatimRow[];

  return rows.map((r) => {
    const parts = r.display_name.split(", ");
    const name = r.name?.trim() || parts[0];
    return {
      id: String(r.place_id),
      name,
      area: parts.filter((p) => p !== name && !/^\d+$/.test(p)).slice(-3).join(", "),
      kind: r.type === "administrative" ? r.addresstype ?? r.type : r.type,
      latitude: Number(r.lat),
      longitude: Number(r.lon),
      zoom: zoomFor(r.place_rank),
    };
  });
}
