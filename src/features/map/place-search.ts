/**
 * Place search for pinning a battle ("sông Bạch Đằng" → its coordinates), like a Google Maps search box.
 *
 * Two free OpenStreetMap geocoders, no key:
 * - {@link suggestPlaces}: Photon (komoot), made for search-as-you-type. It forgives missing accents and typos
 *   ("bach dang", "nha tu hoa lo").
 * Both keep only geography in Vietnam (see {@link isGeography}). OpenStreetMap still lacks many historic and
 * natural names ("núi Mã Yên", "sông Như Nguyệt"): the pin is then placed by clicking the map.
 * - {@link searchPlaces}: Nominatim, on Enter. Stricter, but better at administrative areas ("Chi Lăng" → the
 *   Lạng Sơn district). Its usage policy allows at most 1 request a second and no search-as-you-type, so this
 *   module spaces its requests ≥ 1 s apart and callers only use it on Enter.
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
  category?: string;
  name?: string;
  display_name: string;
  lat: string;
  lon: string;
  type: string;
  addresstype?: string;
  place_rank?: number;
};

const ENDPOINT = "https://nominatim.openstreetmap.org/search";
const PHOTON_ENDPOINT = "https://photon.komoot.io/api/";
/** Centre of Vietnam: Photon ranks nearby places first. */
const BIAS = { lat: "16", lon: "106" };
/**
 * Where the map is looking, set by the map as it moves: places near it rank first, so "Sông Cầu" over Bắc Ninh
 * finds that river rather than a namesake in Đắk Lắk or Quảng Trị.
 */
let viewCentre: { lat: number; lon: number } | null = null;
export function setSearchBias(lat: number, lon: number) {
  viewCentre = { lat, lon };
}
const bias = () => (viewCentre ? { lat: viewCentre.lat.toFixed(3), lon: viewCentre.lon.toFixed(3) } : BIAS);
/** Vietnam with Hoàng Sa and Trường Sa (minLon,minLat,maxLon,maxLat). */
const VIETNAM_BBOX = "102,4.5,119.5,23.5";
const MIN_GAP_MS = 1100;
let lastRequestAt = 0;

const KIND_LABEL: Record<string, string> = {
  wiki: "Theo Wikipedia",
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
  museum: "Bảo tàng",
  state: "Tỉnh / thành",
  county: "Quận / huyện",
  district: "Quận / huyện",
  locality: "Địa phương",
  ...Object.fromEntries(["motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified", "road"].map((k) => [k, "Đường"])),
};

export const placeKindLabel = (kind: string) => KIND_LABEL[kind] ?? "Địa điểm";

/**
 * Only geography is worth pinning a battle on: settlements, mountains, rivers, islands, relics, areas. Shops,
 * schools, banks and streets that merely share a word ("Yen Closet" for "núi Mã Yên") are dropped.
 */
const GEO_KEYS = new Set(["place", "natural", "historic", "waterway", "boundary", "mountain_pass", "water"]);
const GEO_TOURISM = new Set(["attraction", "museum", "viewpoint"]);
const isGeography = (key: string | undefined, value: string) =>
  !!key && (GEO_KEYS.has(key) || (key === "tourism" && GEO_TOURISM.has(value)));

function zoomFor(rank?: number) {
  if (!rank) return 11;
  if (rank <= 8) return 7; // province
  if (rank <= 12) return 9; // district
  if (rank <= 16) return 11; // town, river
  return 13; // village, landmark
}

/**
 * Today's province (or centrally-run city) of a point, from Nominatim's reverse geocoding, so a pin's panel can say
 * where it really is: a pin dropped in the wrong province was invisible on the map (it has no province areas).
 * Shares the 1-request-a-second spacing of {@link searchPlaces}.
 */
export async function reverseProvince(latitude: number, longitude: number, signal?: AbortSignal): Promise<string | null> {
  const wait = lastRequestAt + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();
  const params = new URLSearchParams({ lat: String(latitude), lon: String(longitude), format: "jsonv2", zoom: "8", "accept-language": "vi" });
  const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) return null;
  const row = (await res.json()) as { address?: Record<string, string> };
  const a = row.address ?? {};
  return a.state ?? a.province ?? a.city ?? a.region ?? null;
}

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const wait = lastRequestAt + MIN_GAP_MS - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();

  const params = new URLSearchParams({ q, format: "jsonv2", limit: "12", "accept-language": "vi", countrycodes: "vn" });
  // Prefer (not restrict to) the area on screen.
  if (viewCentre) {
    const { lat, lon } = viewCentre;
    params.set("viewbox", [lon - 1.5, lat + 1.5, lon + 1.5, lat - 1.5].map((n) => n.toFixed(3)).join(","));
  }
  const res = await fetch(`${ENDPOINT}?${params}`, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Place search failed (${res.status})`);
  const rows = (await res.json()) as NominatimRow[];

  return rows.filter((r) => isGeography(r.category, r.type)).slice(0, 6).map((r) => {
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

/**
 * Historic names OpenStreetMap lacks ("sông Như Nguyệt", "thành Xương Giang", "Rạch Gầm – Xoài Mút") from
 * Vietnamese Wikipedia: its articles on battles, relics and places carry coordinates. Only pages with a point in
 * Vietnam are kept. Public API, CORS-enabled.
 */
export async function searchWikiPlaces(query: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const params = new URLSearchParams({
    action: "query", format: "json", origin: "*", generator: "search", gsrsearch: q, gsrlimit: "10",
    prop: "coordinates|description", coprimary: "primary",
  });
  const res = await fetch(`https://vi.wikipedia.org/w/api.php?${params}`, { signal });
  if (!res.ok) throw new Error(`Wikipedia search failed (${res.status})`);
  const data = (await res.json()) as {
    query?: { pages?: Record<string, { pageid: number; index: number; title: string; description?: string; coordinates?: { lat: number; lon: number }[] }> };
  };
  const [minLon, minLat, maxLon, maxLat] = VIETNAM_BBOX.split(",").map(Number);
  return Object.values(data.query?.pages ?? {})
    .sort((a, b) => a.index - b.index)
    .flatMap((p) => {
      const c = p.coordinates?.[0];
      if (!c || c.lat < minLat || c.lat > maxLat || c.lon < minLon || c.lon > maxLon) return [];
      return [{ id: `wiki${p.pageid}`, name: p.title, area: p.description ?? "vi.wikipedia.org", kind: "wiki", latitude: c.lat, longitude: c.lon, zoom: 12 }];
    })
    .slice(0, 4);
}

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_id: number; osm_type: string; osm_key: string; osm_value: string; type?: string;
    name?: string; street?: string; district?: string; city?: string; county?: string; state?: string; country?: string; countrycode?: string;
  };
};

const PHOTON_ZOOM: Record<string, number> = { country: 5, state: 7, county: 9, city: 10, district: 11, locality: 12, street: 14, house: 15 };

/** Suggestions while typing (debounce the calls): geography in Vietnam only. */
export async function suggestPlaces(query: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const params = new URLSearchParams({ q, limit: "20", ...bias(), bbox: VIETNAM_BBOX });
  const res = await fetch(`${PHOTON_ENDPOINT}?${params}`, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`Place suggest failed (${res.status})`);
  const { features } = (await res.json()) as { features: PhotonFeature[] };

  const seen = new Set<string>();
  return features
    .filter((f) => f.properties.name && f.properties.countrycode === "VN" && isGeography(f.properties.osm_key, f.properties.osm_value))
    .map((f) => {
      const p = f.properties;
      const kind = p.osm_value === "administrative" ? p.type ?? p.osm_value : p.osm_value;
      return {
        id: `${p.osm_type}${p.osm_id}`,
        name: p.name!,
        area: [p.district, p.city ?? p.county, p.state, p.country].filter((x, i, all) => x && x !== p.name && all.indexOf(x) === i).slice(-3).join(", "),
        kind,
        latitude: f.geometry.coordinates[1],
        longitude: f.geometry.coordinates[0],
        zoom: PHOTON_ZOOM[p.type ?? ""] ?? 13,
      };
    })
    .filter((r) => {
      // The same river or road often comes back as several pieces.
      const key = `${r.name}|${r.area}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 7);
}
