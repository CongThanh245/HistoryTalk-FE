/**
 * Self-hosted basemap shared by every Leaflet map in the app.
 *
 * Third-party map tiles always print text we can't control: Esri "Light Gray Base" bakes in English
 * country/sea names (THAILAND, Gulf of Tonkin, a second "VIETNAM"), OSM prints foreign names on
 * Hoàng Sa / Trường Sa, and CARTO's label-free tiles now need an API key. So the map is drawn from
 * our own GeoJSON and every place name is drawn by the app in Vietnamese. The only external tiles
 * are the optional "Địa hình" (hillshade) and "Vệ tinh" (imagery) backgrounds, which carry no text.
 *
 * Data (rebuilt with scripts/build-basemap.py, see its header):
 * - Việt Nam: OSM country boundary cut by the OSM coastline (© OpenStreetMap contributors, ODbL),
 *   in two levels — `vietnam-land` for the overview, `vietnam-land-detail` (~45 m) once zoomed in.
 * - Neighbouring land: OSM coastline near Việt Nam, Natural Earth 10m further out (public domain),
 *   with nothing kept in the Hoàng Sa / Trường Sa areas (the app draws those archipelagos itself).
 * - Provinces: the 34 units in force since 1/7/2025 (OSM), drawn faintly as a "where is it today"
 *   reference — the battles themselves predate them.
 * - Hoàng Sa / Trường Sa: island and reef outlines from OSM (shapes only; names are the app's own).
 * - Rivers, peaks, passes, mountain ranges (scripts/build-basemap-features.py): OSM, so a battle can be
 *   read against the river or pass it was fought on.
 */
import type { GeoJsonObject } from "geojson";
import type { GeoJSON as GeoJsonLayer, LayerGroup, Map as LeafletMapInstance } from "leaflet";

export const NEIGHBORS_GEOJSON_URL = "/data/neighbors.geojson";
export const VIETNAM_LAND_GEOJSON_URL = "/data/vietnam-land.geojson";
export const VIETNAM_LAND_DETAIL_GEOJSON_URL = "/data/vietnam-land-detail.geojson";
export const PROVINCES_GEOJSON_URL = "/data/provinces.geojson";
export const ARCHIPELAGOS_GEOJSON_URL = "/data/archipelagos.geojson";
/** From this zoom the overview coastline is visibly coarse, so the detailed one is swapped in. */
export const DETAIL_MIN_ZOOM = 8;
/**
 * Land gets its own pane under overlayPane: the detailed outline is added late (on first zoom-in), and
 * on the shared canvas it would otherwise paint over the province borders drawn earlier.
 */
const LAND_PANE = "historicalLandPane";

/** Sea colour = map container background (set in CSS via `.historical-leaflet-map`, and inline below). */
export const MAP_SEA_COLOR = "#DAD9D3";

export const NEIGHBOR_LAND_STYLE = {
  color: "#111111",
  weight: 0.6,
  opacity: 0.22,
  fillColor: "#E9E6DE",
  fillOpacity: 1,
};

/** Borders between neighbouring countries (Việt Nam's own border is the red land stroke). */
export const NEIGHBOR_BORDER_STYLE = {
  color: "#111111",
  weight: 0.8,
  opacity: 0.28,
  dashArray: "4 4",
  fill: false,
};

export const VIETNAM_LAND_STYLE = {
  color: "#B8321F",
  weight: 3,
  opacity: 0.95,
  fillColor: "#F5F2EA",
  fillOpacity: 1,
};

/** Today's province borders: a quiet reference under the battle pins. */
export const PROVINCE_BORDER_STYLE = {
  color: "#111111",
  weight: 0.8,
  opacity: 0.3,
  dashArray: "3 3",
  fill: false,
};

/** Coral reefs / shoals around the archipelagos: shallow water, so a pale wash with a thin rim. */
export const REEF_STYLE = {
  color: "#B8321F",
  weight: 0.8,
  opacity: 0.55,
  fillColor: "#F5F2EA",
  fillOpacity: 0.7,
};

export const BASEMAP_ATTRIBUTION =
  'Dữ liệu nền: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>, Natural Earth';

// ── Basemap modes ────────────────────────────────────────────
// "Bản đồ" is fully self-drawn. "Địa hình" lays a hillshade under our own lines; "Vệ tinh" puts
// satellite imagery under them. Both Esri layers are pictures only (no text baked in), so every
// name on the map — Hoàng Sa, Trường Sa included — is still the app's own.
export type BasemapMode = "map" | "terrain" | "satellite";
export const BASEMAP_MODES: { id: BasemapMode; label: string }[] = [
  { id: "map", label: "Bản đồ" },
  { id: "terrain", label: "Địa hình" },
  { id: "satellite", label: "Vệ tinh" },
];
export const SATELLITE_TILES_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
export const HILLSHADE_TILES_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}";
export const SATELLITE_ATTRIBUTION = "Ảnh vệ tinh: Esri, Maxar, Earthstar Geographics";
export const HILLSHADE_ATTRIBUTION = "Địa hình: Esri";
/** Imagery is sharp well past the drawn layers' detail, so satellite mode may zoom further. */
export const MAP_MAX_ZOOM = 11;
export const SATELLITE_MAX_ZOOM = 14;

/** Hillshade sits just above the land fill (and under rivers/borders), multiplied into it. */
export const RELIEF_PANE = "historicalReliefPane";
/** Rivers: above land + relief, under the province borders and labels. */
export const WATER_PANE = "historicalWaterPane";

export const RIVERS_GEOJSON_URL = "/data/rivers.geojson";
export const RIVERS_DETAIL_GEOJSON_URL = "/data/rivers-detail.geojson";
export const RELIEF_GEOJSON_URL = "/data/relief.geojson";
export const RIVER_COLOR = "#5F8CA6";

/** Line widths per river tier (1 = main rivers) and zoom. */
export function riverWeight(tier: number, zoom: number): number {
  const base = tier === 1 ? 1.5 : tier === 2 ? 1.05 : 0.7;
  return base * (zoom >= 10 ? 1.5 : zoom >= 8 ? 1.2 : 1);
}

export function ensureBasemapPanes(map: LeafletMapInstance) {
  if (!map.getPane(LAND_PANE)) map.createPane(LAND_PANE).style.zIndex = "350";
  if (!map.getPane(RELIEF_PANE)) {
    const pane = map.createPane(RELIEF_PANE);
    pane.style.zIndex = "352";
    pane.style.pointerEvents = "none";
  }
  if (!map.getPane(WATER_PANE)) {
    const pane = map.createPane(WATER_PANE);
    pane.style.zIndex = "356";
    pane.style.pointerEvents = "none";
  }
}

export async function fetchGeoJson(url: string): Promise<GeoJsonObject> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Unable to load ${url}`);
  return response.json() as Promise<GeoJsonObject>;
}

function neighborStyle(feature?: { properties?: { kind?: string } }) {
  return feature?.properties?.kind === "border" ? NEIGHBOR_BORDER_STYLE : NEIGHBOR_LAND_STYLE;
}

/** Lets a caller turn the land fills off (satellite imagery shows through) and back on. */
export interface BasemapLand {
  setSatellite: (on: boolean) => void;
}

/** Over imagery: no fills, only lines, lightened so they read on dark ground. */
const SATELLITE_NEIGHBOR_LAND = { fillOpacity: 0, color: "#FFFFFF", opacity: 0.35 };
const SATELLITE_NEIGHBOR_BORDER = { color: "#FFFFFF", opacity: 0.7 };

/**
 * Neighbouring land + Việt Nam into `target`. Việt Nam starts with the light overview outline and
 * switches to the detailed one (fetched once, on demand) while the map is zoomed in.
 */
export async function addBasemapLand(
  L: typeof import("leaflet"),
  map: LeafletMapInstance,
  target: LeafletMapInstance | LayerGroup,
  vietnamStyle: Partial<typeof VIETNAM_LAND_STYLE> = VIETNAM_LAND_STYLE,
): Promise<BasemapLand> {
  ensureBasemapPanes(map);
  const [neighbors, vietnam] = await Promise.all([
    fetchGeoJson(NEIGHBORS_GEOJSON_URL),
    fetchGeoJson(VIETNAM_LAND_GEOJSON_URL),
  ]);
  let satellite = false;
  // The sea is painted inside the map panes too (not only as the container background): the terrain
  // hillshade is multiplied into what lies under it, and the container background is outside that group.
  const sea = L.rectangle([[-15, 75], [45, 150]], {
    pane: LAND_PANE,
    interactive: false,
    stroke: false,
    fillColor: MAP_SEA_COLOR,
    fillOpacity: 1,
  }).addTo(target);
  const neighborLayer = L.geoJSON(neighbors, { pane: LAND_PANE, interactive: false, style: neighborStyle, attribution: BASEMAP_ATTRIBUTION }).addTo(target);

  const style = { ...VIETNAM_LAND_STYLE, ...vietnamStyle };
  const detailStyle = { ...style, weight: Math.min(style.weight, 1.75) };
  const overview = L.geoJSON(vietnam, { pane: LAND_PANE, interactive: false, style }).addTo(target);
  let detail: GeoJsonLayer | null = null;
  let loading = false;

  const restyle = () => {
    sea.setStyle({ fillOpacity: satellite ? 0 : 1 });
    neighborLayer.setStyle((feature) => {
      const base = neighborStyle(feature);
      if (!satellite) return base;
      return { ...base, ...(feature?.properties?.kind === "border" ? SATELLITE_NEIGHBOR_BORDER : SATELLITE_NEIGHBOR_LAND) };
    });
    overview.setStyle({ ...style, fillOpacity: satellite ? 0 : style.fillOpacity });
    detail?.setStyle({ ...detailStyle, fillOpacity: satellite ? 0 : detailStyle.fillOpacity });
  };

  const sync = () => {
    const zoomedIn = map.getZoom() >= DETAIL_MIN_ZOOM;
    if (zoomedIn && !detail && !loading) {
      loading = true;
      fetchGeoJson(VIETNAM_LAND_DETAIL_GEOJSON_URL)
        .then((data) => {
          // Zoomed in, every islet gets its own outline: a thinner stroke keeps bays like Hạ Long readable.
          detail = L.geoJSON(data, { pane: LAND_PANE, interactive: false, style: detailStyle });
          restyle();
          sync();
        })
        .catch(() => {
          // Keep the overview outline; try again on the next zoom.
        })
        .finally(() => {
          loading = false;
        });
    }
    const showDetail = zoomedIn && !!detail;
    if (detail) {
      if (showDetail && !target.hasLayer(detail)) target.addLayer(detail);
      if (!showDetail && target.hasLayer(detail)) target.removeLayer(detail);
    }
    if (showDetail && target.hasLayer(overview)) target.removeLayer(overview);
    if (!showDetail && !target.hasLayer(overview)) target.addLayer(overview);
  };
  map.on("zoomend", sync);
  sync();
  return {
    setSatellite: (on) => {
      satellite = on;
      restyle();
    },
  };
}

/** Neighbouring land + Việt Nam outline, for small maps that don't draw their own labels. */
export async function addSimpleBasemap(
  L: typeof import("leaflet"),
  map: LeafletMapInstance,
  target: LeafletMapInstance | LayerGroup = map,
): Promise<void> {
  await addBasemapLand(L, map, target, { weight: 2 });
}
