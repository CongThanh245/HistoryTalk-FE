"use client";

// components/historical-map/LeafletMap.tsx
// Leaflet map shell and the API-backed map pin layer.

import React, { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";
import "./historical-map.css";
import type {
  DivIcon,
  LayerGroup,
  LatLngExpression,
  Map as LeafletMapInstance,
  Marker,
  StyleFunction,
} from "leaflet";
import type { GeoJsonObject } from "geojson";
import { useQuery } from "@tanstack/react-query";
import type { MapPin } from "@/services/map-pin.service";
import { mapFocusService } from "@/services/map-focus.service";
import type { HistoricalEvent } from "@/services/event.service";
import { setSearchBias } from "@/features/map/place-search";
import { MAP_BOUNDS, type MapCoordinates, type OverlayPin } from "./map-overlay.types";
import {
  ARCHIPELAGOS_GEOJSON_URL,
  BASEMAP_MODES,
  HILLSHADE_ATTRIBUTION,
  HILLSHADE_TILES_URL,
  MAP_MAX_ZOOM,
  PROVINCES_GEOJSON_URL,
  PROVINCE_BORDER_STYLE,
  REEF_STYLE,
  RELIEF_GEOJSON_URL,
  RELIEF_PANE,
  RIVERS_DETAIL_GEOJSON_URL,
  RIVERS_GEOJSON_URL,
  RIVER_COLOR,
  SATELLITE_ATTRIBUTION,
  SATELLITE_MAX_ZOOM,
  SATELLITE_TILES_URL,
  VIETNAM_LAND_STYLE,
  WATER_PANE,
  addBasemapLand,
  fetchGeoJson,
  riverWeight,
  type BasemapMode,
} from "./basemap";

interface LeafletMapProps {
  battle?: HistoricalEvent;
  battles?: HistoricalEvent[];
  isAdding?: boolean;
  pins: MapPin[];
  draftCoordinates?: { latitude: number; longitude: number } | null;
  /** Tooltip and colour of the unsaved draft marker (defaults: battle pin, crimson). */
  draftLabel?: string;
  draftColor?: string;
  selectedPinId: string | null;
  panelDismissed?: boolean;
  onSelectPin: (pin: MapPin) => void;
  onMapClick?: (coordinates: { latitude: number; longitude: number }) => void;
  /** Custom-layer markers (class map, personal notes), kept apart from the battle pins. */
  overlayPins?: OverlayPin[];
  selectedOverlayId?: string | null;
  onSelectOverlayPin?: (id: string) => void;
  /** Re-centres the map whenever `key` changes. */
  /** `zoom` = at least this close (a place search wants street level; default 8). */
  overlayFocus?: (MapCoordinates & { key: string; zoom?: number }) | null;
  /** Overlay placement mode: crosshair cursor, markers let clicks through to the map. */
  placing?: boolean;
  /**
   * Further places of the selected battle (a campaign fought in the north, centre and south): numbered dots
   * with their names. Selecting one (its id goes through `selectedPinId`) flies the camera there.
   */
  sites?: BattleSite[];
  onSelectSite?: (id: string) => void;
  /** Battle pin that is place no. 1 of the selected battle: its photo marker gets the "1" badge. */
  numberedPinId?: string | null;
  /** All places of the selected battle: with two or more, the camera frames them all. */
  framePoints?: MapCoordinates[];
}

export type BattleSite = MapCoordinates & {
  id: string;
  /** 1-based place number in the battle. */
  index: number;
  label: string;
  /** False while a place is being added: the dots are context only and must let clicks through. */
  interactive: boolean;
};

const EMPTY_OVERLAY: OverlayPin[] = [];
const EMPTY_SITES: BattleSite[] = [];
const EMPTY_POINTS: MapCoordinates[] = [];
const DRAFT_PANE = "historicalDraftPane";

const VIETNAM_BOUNDS = {
  southWest: [MAP_BOUNDS.south, MAP_BOUNDS.west] as [number, number],
  northEast: [MAP_BOUNDS.north, MAP_BOUNDS.east] as [number, number],
};

/** Below this zoom only the selected battle keeps its name label (the rest show it on hover). */
const LABEL_MIN_ZOOM = 6;
/** Wait for the marker scale transition (250ms) before measuring label boxes. */
const LABEL_LAYOUT_DELAY = 280;

const VIETNAM_INITIAL_VIEW = {
  center: [15.65, 108.45] as [number, number],
  zoom: 6,
};

/** Northern tip of Việt Nam, and the room kept above it for the search box and the battle pins. */
const VIETNAM_NORTH_LATITUDE = 23.4;
const INITIAL_TOP_ROOM = 72;

/** Opening centre: most battles are in the north, so a short map moves up rather than cutting the north off. */
function initialCenter(map: LeafletMapInstance): [number, number] {
  const [latitude, longitude] = VIETNAM_INITIAL_VIEW.center;
  const { zoom } = VIETNAM_INITIAL_VIEW;
  const center = map.project([latitude, longitude], zoom);
  const north = map.project([VIETNAM_NORTH_LATITUDE, longitude], zoom);
  const highest = north.y - INITIAL_TOP_ROOM + map.getSize().y / 2;
  if (center.y <= highest) return [latitude, longitude];
  center.y = highest;
  return [map.unproject(center, zoom).lat, longitude];
}

// Main islands of the two archipelagos at their real positions. The dots mark them at country zoom,
// where the islands themselves are far too small to see; names appear once zoomed in.
/** `left`: name on the left of the dot, where a neighbouring island already takes the right. */
type Island = { name: string; at: [number, number]; left?: boolean };

const HOANG_SA_ISLANDS: Island[] = [
  { name: "Phú Lâm", at: [16.834, 112.339] },
  { name: "Cây", at: [16.979, 112.268] },
  { name: "Linh Côn", at: [16.667, 112.733] },
  { name: "Hoàng Sa", at: [16.533, 111.608] },
  { name: "Quang Ảnh", at: [16.449, 111.509], left: true },
  { name: "Duy Mộng", at: [16.464, 111.737] },
  { name: "Tri Tôn", at: [15.783, 111.202] },
];

const TRUONG_SA_ISLANDS: Island[] = [
  { name: "Song Tử Tây", at: [11.43, 114.333] },
  { name: "Thị Tứ", at: [11.055, 114.284] },
  { name: "Loại Ta", at: [10.683, 114.42] },
  { name: "Ba Bình", at: [10.377, 114.365], left: true },
  { name: "Sơn Ca", at: [10.377, 114.478] },
  { name: "Nam Yết", at: [10.181, 114.361], left: true },
  { name: "Sinh Tồn", at: [9.884, 114.329] },
  { name: "Trường Sa Lớn", at: [8.644, 111.918] },
  { name: "An Bang", at: [7.892, 112.916] },
];

export function LeafletMap({
  battle,
  battles,
  isAdding = false,
  pins,
  draftCoordinates,
  draftLabel = "Vị trí ghim · Chưa lưu",
  draftColor = "#B8321F",
  selectedPinId,
  panelDismissed = false,
  onSelectPin,
  onMapClick,
  overlayPins = EMPTY_OVERLAY,
  selectedOverlayId = null,
  onSelectOverlayPin,
  overlayFocus = null,
  placing = false,
  sites = EMPTY_SITES,
  onSelectSite,
  numberedPinId = null,
  framePoints = EMPTY_POINTS,
}: LeafletMapProps) {
  const mapRef = useRef<LeafletMapInstance | null>(null);
  const markersRef = useRef<Record<string, Marker>>({});
  const overlayMarkersRef = useRef<Record<string, Marker>>({});
  const containerRef = useRef<(HTMLDivElement & { _leaflet_id?: number }) | null>(
    null,
  );
  const [mapReady, setMapReady] = React.useState(false);
  /** Re-runs the battle-label collision pass (set once the map exists). */
  const layoutLabelsRef = useRef<(() => void) | null>(null);
  /** Who moved the camera last: an overlay focus must not be undone by the "back to overview" flight. */
  const cameraOwnerRef = useRef<"battle" | "overlay" | null>(null);

  useEffect(() => {
    if (!mapReady || !containerRef.current || !mapRef.current) return;
    const observer = new ResizeObserver(() => mapRef.current?.invalidateSize());
    observer.observe(containerRef.current);
    mapRef.current.invalidateSize();
    return () => observer.disconnect();
  }, [mapReady]);

  // Placement-mode classes go through classList so Leaflet's own container classes survive re-renders.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    // Pin-shaped cursor (historical-map.css): Tailwind's cursor-crosshair lost to Leaflet's .leaflet-grab hand.
    container.classList.toggle("historical-map-pin-cursor", isAdding || placing);
    container.classList.toggle("historical-map-placing", placing);
  }, [isAdding, placing]);

  // Stable ref for callback (avoid re-binding on every render)
  const onSelectPinRef = useRef(onSelectPin);
  const onMapClickRef = useRef(onMapClick);
  const onSelectOverlayRef = useRef(onSelectOverlayPin);
  const onSelectSiteRef = useRef(onSelectSite);
  useEffect(() => {
    onSelectPinRef.current = onSelectPin;
    onMapClickRef.current = onMapClick;
    onSelectOverlayRef.current = onSelectOverlayPin;
    onSelectSiteRef.current = onSelectSite;
  });

  // ── Init map ──────────────────────────────────────────────
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!containerRef.current) return;
    if (mapRef.current) return;
    let cancelled = false;

    const timer = setTimeout(() => {
      if (!containerRef.current) return;
      if (containerRef.current._leaflet_id) return;

      import("leaflet").then((L) => {
        if (cancelled || !containerRef.current) return;
        if (containerRef.current._leaflet_id) return;

        delete (L.Icon.Default.prototype as { _getIconUrl?: unknown })
          ._getIconUrl;
        L.Icon.Default.mergeOptions({
          iconRetinaUrl:
            "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
          iconUrl:
            "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
          shadowUrl:
            "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
        });

        const vietnamBounds = L.latLngBounds(
          L.latLng(...VIETNAM_BOUNDS.southWest),
          L.latLng(...VIETNAM_BOUNDS.northEast),
        );

        const map = L.map(containerRef.current!, {
          center: VIETNAM_INITIAL_VIEW.center,
          zoom: VIETNAM_INITIAL_VIEW.zoom,
          zoomSnap: 0.25,
          zoomDelta: 0.5,
          // Gentle wheel zoom: Leaflet's default (60px per level) turned one mouse-wheel notch (~100px) into
          // ~1.75 levels, so a light scroll jumped far. ~0.5 level per notch; trackpads stay smooth.
          wheelPxPerZoomLevel: 120,
          wheelDebounceTime: 60,
          minZoom: 5.5,
          maxZoom: MAP_MAX_ZOOM,
          maxBounds: vietnamBounds,
          maxBoundsViscosity: 1.0,
          bounceAtZoomLimits: false,
          inertia: false,
          zoomControl: true,
          attributionControl: true,
          preferCanvas: true,
        });

        // maxBounds already enforces the boundary with Leaflet's re-entry guard.
        map.zoomControl.setPosition("bottomright");
        // OSM (ODbL) requires visible attribution; keep it small under the zoom control.
        map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
        map.on("click", (event) => {
          onMapClickRef.current?.({
            latitude: event.latlng.lat,
            longitude: event.latlng.lng,
          });
        });

        // Scale markers based on zoom level using CSS variable (safe — doesn't touch Leaflet's transform)
        const updateMarkerScale = () => {
          const z = map.getZoom();
          // zoom 6 = scale 0.5 (the floor), zoom 9 = scale 1.0
          const scale = Math.max(0.5, Math.min(1.4, (z - 4) / (9 - 4)));
          const container = containerRef.current;
          if (container) {
            container.style.setProperty("--marker-scale", String(scale));
          }
        };
        map.on("zoom", updateMarkerScale);
        map.on("zoomend", updateMarkerScale);
        // Names belong to one zoom level: hidden while the map zooms or flies, shown again once it settles.
        map.on("zoomstart", () => containerRef.current?.classList.add("is-zooming"));
        map.on("zoomend", () => containerRef.current?.classList.remove("is-zooming"));
        // Apply initial scale immediately
        updateMarkerScale();
        map.setView(initialCenter(map), VIETNAM_INITIAL_VIEW.zoom, { animate: false });

        // Battle names collide when zoomed out: keep the selected one, then first-come; hidden names still show on hover.
        let labelTimer: ReturnType<typeof setTimeout> | undefined;
        const scheduleLabelLayout = () => {
          clearTimeout(labelTimer);
          labelTimer = setTimeout(() => layoutBattleLabels(map), LABEL_LAYOUT_DELAY);
        };
        layoutLabelsRef.current = scheduleLabelLayout;
        map.on("zoomend", scheduleLabelLayout);
        map.on("unload", () => clearTimeout(labelTimer));


        // The unsaved draft dot gets its own click-through pane: with preferCanvas its canvas would
        // otherwise stay in markerPane after the draft is removed and swallow clicks/hover on the pins.
        const draftPane = map.createPane(DRAFT_PANE);
        draftPane.style.zIndex = "610";
        draftPane.style.pointerEvents = "none";

        mapRef.current = map;
        setMapReady(true);
        void drawVietnamBasemap(L, map)
          .then((basemap) => {
            if (cancelled || mapRef.current !== map) return;
            const initial = readBasemapMode();
            basemap.setMode(initial);
            addBasemapSwitcher(L, map, initial, (mode) => {
              basemap.setMode(mode);
              writeBasemapMode(mode);
            });
          })
          .catch((error) => {
            console.error("Could not load Vietnam map overlays", error);
          });
      });
    }, 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markersRef.current = {};
        overlayMarkersRef.current = {};
      }
    };
  }, []);

  useEffect(() => {
    if (!mapReady || !mapRef.current || !draftCoordinates) return;
    const map = mapRef.current;
    let cancelled = false;
    let preview: LayerGroup | undefined;

    import("leaflet").then((L) => {
      if (cancelled) return;
      const position: LatLngExpression = [draftCoordinates.latitude, draftCoordinates.longitude];
      preview = L.layerGroup().addTo(map);
      L.circleMarker(position, {
        radius: 18,
        color: "#ffffff",
        weight: 2,
        fillColor: draftColor,
        fillOpacity: 0.2,
        interactive: false,
        pane: DRAFT_PANE,
      }).addTo(preview);
      L.circleMarker(position, {
        radius: 8,
        color: "#ffffff",
        weight: 3,
        fillColor: draftColor,
        fillOpacity: 1,
        interactive: false,
        pane: DRAFT_PANE,
      }).bindTooltip(draftLabel, {
        permanent: true,
        direction: "top",
        offset: [0, -20],
        opacity: 1,
      }).addTo(preview);
    });

    return () => {
      cancelled = true;
      preview?.remove();
    };
  }, [draftCoordinates, draftLabel, draftColor, mapReady]);

  // Sync API pins whenever the selected context or year changes.
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;

    import("leaflet").then((L) => {
      const map = mapRef.current;
      if (!map) return;

      const currentIds = new Set(pins.map((pin) => pin.pinId));

      // Fade out + remove markers no longer in list
      Object.keys(markersRef.current).forEach((id) => {
        if (!currentIds.has(id)) {
          const marker = markersRef.current[id];
          fadeOutAndRemove(marker, map);
          delete markersRef.current[id];
        }
      });

      // Add new markers / update existing
      pins.forEach((pin) => {
        const pinBattle = battles?.find((item) => item.id === pin.contextId) ?? battle;
        const isSelected = pin.pinId === selectedPinId;
        const icon = createCustomIcon(L, pin, isSelected, pinBattle, pin.pinId === numberedPinId ? 1 : undefined);

        if (markersRef.current[pin.pinId]) {
          const marker = markersRef.current[pin.pinId];
          marker.setIcon(icon).setLatLng([pin.latitude, pin.longitude]);
          marker.setTooltipContent(createBattlePreview(pin, pinBattle));
          marker.off("click").on("click", () => onSelectPinRef.current(pin));
          marker.getElement()?.setAttribute("aria-label", pinBattle?.title ?? pin.label);
        } else {
          addMarker(L, map, pin, isSelected, markersRef, onSelectPinRef, pinBattle, pin.pinId === numberedPinId ? 1 : undefined);
        }
      });
      layoutLabelsRef.current?.();
    });
  }, [pins, selectedPinId, mapReady, battle, battles, numberedPinId]);

  // Further places of the selected battle: a handful of numbered dots, simply redrawn on change.
  useEffect(() => {
    if (!mapReady || !mapRef.current || sites.length === 0) return;
    const map = mapRef.current;
    let cancelled = false;
    let group: LayerGroup | undefined;
    import("leaflet").then((L) => {
      if (cancelled) return;
      group = L.layerGroup().addTo(map);
      for (const site of sites) {
        const selected = site.id === selectedPinId;
        const marker = L.marker([site.latitude, site.longitude], {
          interactive: site.interactive,
          keyboard: site.interactive,
          bubblingMouseEvents: false,
          zIndexOffset: selected ? 1400 : 900,
          alt: `Địa điểm ${site.index}: ${site.label}`,
          icon: L.divIcon({
            className: "battle-site-marker",
            html: `<div class="battle-site${selected ? " battle-site--selected" : ""}${site.interactive ? "" : " battle-site--context"}"><span class="battle-site-number">${site.index}</span><span class="battle-site-name">${escapeHtml(site.label)}</span></div>`,
            iconSize: [26, 26],
            iconAnchor: [13, 13],
          }),
        });
        if (site.interactive) marker.on("click", () => onSelectSiteRef.current?.(site.id));
        marker.addTo(group);
      }
    });
    return () => {
      cancelled = true;
      group?.remove();
    };
  }, [sites, selectedPinId, mapReady]);

  // Custom-layer markers live in their own ref so the battle pin sync above stays untouched.
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    let cancelled = false;

    import("leaflet").then((L) => {
      const map = mapRef.current;
      if (cancelled || !map) return;
      const currentIds = new Set(overlayPins.map((pin) => pin.id));

      Object.keys(overlayMarkersRef.current).forEach((id) => {
        if (currentIds.has(id)) return;
        try {
          map.removeLayer(overlayMarkersRef.current[id]);
        } catch {}
        delete overlayMarkersRef.current[id];
      });

      overlayPins.forEach((pin) => {
        const icon = createOverlayIcon(L, pin, pin.id === selectedOverlayId);
        const tooltip = createOverlayTooltip(pin);
        const existing = overlayMarkersRef.current[pin.id];
        if (existing) {
          existing.setIcon(icon).setLatLng([pin.latitude, pin.longitude]);
          existing.setTooltipContent(tooltip);
          existing.setZIndexOffset(pin.id === selectedOverlayId ? 1500 : 600);
          return;
        }
        const marker = L.marker([pin.latitude, pin.longitude], {
          icon,
          zIndexOffset: pin.id === selectedOverlayId ? 1500 : 600,
          bubblingMouseEvents: false,
          alt: pin.label,
        });
        marker.on("click", () => onSelectOverlayRef.current?.(pin.id));
        marker.bindTooltip(tooltip, { direction: "top", offset: [0, -32], className: "map-overlay-tooltip", opacity: 1 });
        marker.addTo(map);
        overlayMarkersRef.current[pin.id] = marker;
      });
    });

    return () => {
      cancelled = true;
    };
  }, [overlayPins, selectedOverlayId, mapReady]);

  const focusKey = overlayFocus?.key;
  const focusLatitude = overlayFocus?.latitude;
  const focusLongitude = overlayFocus?.longitude;
  const focusZoom = overlayFocus?.zoom ?? 8;
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !focusKey || typeof focusLatitude !== "number" || typeof focusLongitude !== "number") return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    cameraOwnerRef.current = "overlay";
    map.flyTo([focusLatitude, focusLongitude], Math.max(map.getZoom(), focusZoom), { duration: 0.9, animate: !reducedMotion });
    // focusZoom travels with focusKey (a new search = a new key), so it need not retrigger on its own.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, focusLatitude, focusLongitude, mapReady]);

  const targetPin = pins.find((item) => item.pinId === selectedPinId);
  // A further place of the battle picked in the list or on the map: the camera goes to that place.
  const targetSite = sites.find((site) => site.id === selectedPinId && site.interactive);
  // Diem camera staff dat cho boi canh (map-focuses): uu tien focus mac dinh, roi focus dau tien.
  const { data: contextFocuses } = useQuery({
    queryKey: ["map-focuses", targetPin?.contextId ?? ""],
    queryFn: () => mapFocusService.list(targetPin!.contextId),
    enabled: Boolean(targetPin?.contextId),
    staleTime: 5 * 60 * 1000,
  });
  const activeFocuses = (contextFocuses ?? []).filter((f) => f.isActive).sort((a, b) => a.orderIndex - b.orderIndex);
  const cameraFocus = targetSite ? undefined : activeFocuses.find((f) => f.isDefault) ?? activeFocuses[0];
  const targetLatitude = targetSite?.latitude ?? cameraFocus?.latitude ?? targetPin?.latitude;
  const targetLongitude = targetSite?.longitude ?? cameraFocus?.longitude ?? targetPin?.longitude;
  const targetZoom = cameraFocus?.zoomLevel ?? 9;
  // The whole battle, framed: only for the battle itself (not one of its places) and without a staff camera.
  const frameKey = !targetSite && !cameraFocus && framePoints.length > 1
    ? framePoints.map((p) => `${p.latitude.toFixed(4)},${p.longitude.toFixed(4)}`).join(";")
    : "";

  // One camera effect prevents overview and selection animations competing. No map.stop() before a flight:
  // flyTo already cancels the one in progress, and stop() snaps the zoom with an extra animation of its own,
  // so a quick select-then-close left the map half-zoomed (stale tiles, names and outline).
  // Saving (or cancelling) a place leaves the camera where the author was looking: re-running the selection camera
  // then flew from the searched spot (zoom 12-13) to zoom 9, the whole battle or the staff camera, so the map jumped.
  // The hold lasts until another battle or place is picked, so the pins refetched after the save do not move it either.
  const wasAddingRef = useRef(isAdding);
  const cameraHoldRef = useRef<{ selected: typeof selectedPinId; dismissed: typeof panelDismissed } | null>(null);
  useEffect(() => {
    if (wasAddingRef.current && !isAdding) cameraHoldRef.current = { selected: selectedPinId, dismissed: panelDismissed };
    wasAddingRef.current = isAdding;
    const map = mapRef.current;
    if (!mapReady || !map || isAdding) return;
    const hold = cameraHoldRef.current;
    if (hold) {
      if (hold.selected === selectedPinId && hold.dismissed === panelDismissed) return;
      cameraHoldRef.current = null;
    }
    const frame = requestAnimationFrame(() => {
      map.invalidateSize({ pan: false });
      const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!panelDismissed && frameKey) {
        // A battle fought in several places (north, centre, south…): show them all at once.
        cameraOwnerRef.current = "battle";
        const bounds = frameKey.split(";").map((p) => p.split(",").map(Number) as [number, number]);
        map.flyToBounds(bounds, { padding: [70, 70], maxZoom: 9, duration: 1.2, animate: !reducedMotion });
      } else if (!panelDismissed && typeof targetLatitude === "number" && Number.isFinite(targetLatitude) && typeof targetLongitude === "number" && Number.isFinite(targetLongitude)) {
        cameraOwnerRef.current = "battle";
        map.flyTo([targetLatitude, targetLongitude], targetZoom, { duration: 1.2, animate: !reducedMotion });
      } else if (cameraOwnerRef.current === "overlay") {
        // A custom-layer pin (e.g. a deep link) owns the camera: keep it there.
        cameraOwnerRef.current = null;
      } else {
        cameraOwnerRef.current = null;
        map.flyTo(initialCenter(map), VIETNAM_INITIAL_VIEW.zoom, { duration: 1.2, animate: !reducedMotion });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedPinId, targetLatitude, targetLongitude, targetZoom, panelDismissed, mapReady, isAdding, frameKey]);

  return (
    <>
      <div className="relative w-full h-full historical-map-shell">
        <div
          ref={containerRef}
          // Static on purpose: Leaflet adds its own classes (leaflet-container, …) to this node, and a
          // changing className prop would make React wipe them — tiles then collapse to 0px wide.
          className="w-full h-full historical-leaflet-map"
          aria-label="Bản đồ tương tác Việt Nam"
        />
        <div className="historical-map-compass" aria-hidden="true">
          <span className="historical-map-compass-n">N</span>
          <span className="historical-map-compass-line" />
          <span className="historical-map-compass-dot" />
        </div>
        <div className="historical-map-scale" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>

    </>
  );
}

// ── Helpers ────────────────────────────────────────────────

interface BasemapController {
  setMode: (mode: BasemapMode) => void;
}

/** From this zoom the finer river file (with the small rivers) replaces the overview one. */
const RIVER_DETAIL_MIN_ZOOM = 10;

async function drawVietnamBasemap(
  L: typeof import("leaflet"),
  map: LeafletMapInstance,
): Promise<BasemapController> {
  const layer = L.layerGroup().addTo(map);

  // Land comes from our own GeoJSON and every name is drawn below in Vietnamese; the optional
  // terrain / satellite layers are pictures only (see ./basemap.ts).
  const land = await addBasemapLand(L, map, layer);

  const [provinces, archipelagos, rivers, relief] = await Promise.all([
    fetchGeoJson(PROVINCES_GEOJSON_URL),
    fetchGeoJson(ARCHIPELAGOS_GEOJSON_URL),
    fetchGeoJson(RIVERS_GEOJSON_URL).catch(() => null),
    fetchGeoJson(RELIEF_GEOJSON_URL).catch(() => null),
  ]);

  let mode: BasemapMode = "map";
  const satellite = () => mode === "satellite";

  const archipelagoLayer = L.geoJSON(archipelagos, {
    interactive: false,
    style: (feature) => archipelagoStyle(feature?.properties?.kind, satellite()),
  }).addTo(layer);

  // ── Rivers ──
  // Overview lines (tiers 1–2) until RIVER_DETAIL_MIN_ZOOM, then the finer file with every named river.
  const riverStyle: StyleFunction = (feature) => ({
    color: RIVER_COLOR,
    weight: riverWeight(Number(feature?.properties?.tier ?? 3), map.getZoom()),
    opacity: 0.9,
    lineCap: "round" as const,
    lineJoin: "round" as const,
  });
  const riverLines = (data: GeoJsonObject, tiers: number[]) =>
    L.geoJSON(data, {
      pane: WATER_PANE,
      interactive: false,
      filter: (feature) => feature.properties?.kind === "river" && tiers.includes(Number(feature.properties?.tier)),
      style: riverStyle,
    });
  const riverMain = rivers ? riverLines(rivers, [1]) : null;
  const riverMid = rivers ? riverLines(rivers, [2]) : null;
  const featureLabels = createFeatureLabels(L, map, layer);
  if (rivers) featureLabels.addRivers(rivers);
  if (relief) featureLabels.addRelief(relief);

  let riverDetail: ReturnType<typeof L.geoJSON> | null = null;
  let riverDetailLoading = false;

  const show = (item: ReturnType<typeof L.geoJSON> | null, visible: boolean) => {
    if (!item) return;
    if (visible && !layer.hasLayer(item)) layer.addLayer(item);
    if (!visible && layer.hasLayer(item)) layer.removeLayer(item);
  };

  const syncRivers = () => {
    const zoom = map.getZoom();
    const wantDetail = zoom >= RIVER_DETAIL_MIN_ZOOM;
    if (wantDetail && !riverDetail && !riverDetailLoading) {
      riverDetailLoading = true;
      fetchGeoJson(RIVERS_DETAIL_GEOJSON_URL)
        .then((data) => {
          riverDetail = riverLines(data, [1, 2, 3]);
          featureLabels.addRivers(data);
          syncRivers();
          featureLabels.sync();
        })
        .catch(() => undefined)
        .finally(() => {
          riverDetailLoading = false;
        });
    }
    // Imagery already shows the water (at its real width): lines on top would only hide the banks.
    const lines = !satellite();
    const detailReady = wantDetail && !!riverDetail;
    show(riverDetail, lines && detailReady);
    show(riverMain, lines && !detailReady);
    show(riverMid, lines && !detailReady && zoom >= 8);
    // Widths follow the zoom (canvas strokes don't scale by themselves).
    [riverMain, riverMid, riverDetail].forEach((item) => {
      if (item && layer.hasLayer(item)) item.setStyle(riverStyle);
    });
  };
  map.on("zoomend", syncRivers);

  // Today's provinces, so a pin can be read as "nay thuộc …"; labels only once there is room for them.
  const provinceBorders = L.geoJSON(provinces, {
    interactive: false,
    filter: (feature) => feature.properties?.kind === "border",
    style: PROVINCE_BORDER_STYLE,
  }).addTo(layer);
  L.geoJSON(provinces, {
    filter: (feature) => feature.properties?.kind === "label",
    pointToLayer: (feature, latlng) =>
      L.marker(latlng, {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: "historical-province-label-wrapper",
          html: `<div class="historical-province-label">${escapeHtml(String(feature.properties?.name ?? ""))}</div>`,
          iconSize: [92, 28],
          iconAnchor: [46, 14],
        }),
      }),
  }).addTo(layer);

  addIslandCluster(L, layer, HOANG_SA_ISLANDS);
  addIslandCluster(L, layer, TRUONG_SA_ISLANDS);

  const syncZoomClasses = () => {
    const zoom = map.getZoom();
    const classes = map.getContainer().classList;
    classes.toggle("show-province-labels", zoom >= 7);
    classes.toggle("show-island-labels", zoom >= 8);
    // Zoomed in, the country / region names would sit on top of the province names (or off the map).
    classes.toggle("hide-overview-labels", zoom >= 7);
  };
  syncZoomClasses();
  map.on("zoomend", syncZoomClasses);

  // Rivers and mountains are named step by step (see FEATURE_LABEL_ORDER); moveend also follows every zoom.
  map.on("moveend", featureLabels.sync);
  // The place search ranks places near what is on screen first.
  map.on("moveend", () => {
    const c = map.getCenter();
    setSearchBias(c.lat, c.lng);
  });
  featureLabels.sync();

  // ── Basemap modes ──
  const hillshade = L.tileLayer(HILLSHADE_TILES_URL, {
    pane: RELIEF_PANE,
    maxNativeZoom: 13,
    attribution: HILLSHADE_ATTRIBUTION,
    className: "historical-hillshade-tile",
  });
  const imagery = L.tileLayer(SATELLITE_TILES_URL, {
    maxNativeZoom: 17,
    // Keep more of the surrounding imagery, so zooming out shows pictures instead of empty squares.
    keepBuffer: 4,
    attribution: SATELLITE_ATTRIBUTION,
    zIndex: 2,
  });
  // The same imagery at a coarse level underneath: a handful of tiles always covers the whole view, so a quick
  // zoom-out or flight shows (blurry) pictures while the sharp tiles load, instead of a lone square on a void.
  const imageryBackdrop = L.tileLayer(SATELLITE_TILES_URL, {
    maxNativeZoom: 5,
    updateWhenZooming: false,
    zIndex: 1,
  });
  const setMode = (next: BasemapMode) => {
    mode = next;
    if (next === "terrain") hillshade.addTo(map);
    else hillshade.remove();
    if (next === "satellite") {
      imageryBackdrop.addTo(map);
      imagery.addTo(map);
    } else {
      imagery.remove();
      imageryBackdrop.remove();
    }
    map.setMaxZoom(next === "satellite" ? SATELLITE_MAX_ZOOM : MAP_MAX_ZOOM);
    const classes = map.getContainer().classList;
    BASEMAP_MODES.forEach(({ id }) => classes.toggle(`basemap-${id}`, id === next));
    land.setSatellite(next === "satellite");
    archipelagoLayer.setStyle((feature) => archipelagoStyle(feature?.properties?.kind, satellite()));
    provinceBorders.setStyle(satellite() ? { ...PROVINCE_BORDER_STYLE, color: "#FFFFFF", opacity: 0.75 } : PROVINCE_BORDER_STYLE);
    syncRivers();
  };
  setMode("map");

  // Over the wide north, the only part of the overview where the name fits inside the border.
  addMapLabel(L, layer, [22.0, 104.6], "Việt Nam", "country");
  addMapLabel(L, layer, [20.85, 105.95], "Bắc Bộ", "region");
  addMapLabel(L, layer, [16.2, 107.7], "Trung Bộ", "region");
  addMapLabel(L, layer, [10.4, 106.1], "Nam Bộ", "region");
  addMapLabel(L, layer, [17.2, 112.0], "Hoàng Sa");
  addMapLabel(L, layer, [11.75, 114.3], "Trường Sa");
  // Phú Quốc is in the boundary data, but unlabelled at the country zoom it read as missing; name it like the archipelagos.
  addMapLabel(L, layer, [9.82, 103.97], "Phú Quốc");
  addMapLabel(L, layer, [8.45, 106.6], "Côn Đảo");
  addMapLabel(L, layer, [13.5, 112.1], "Biển Đông", "sea");
  addMapLabel(L, layer, [18.9, 107.4], "Vịnh Bắc Bộ", "sea");
  addMapLabel(L, layer, [10.6, 101.9], "Vịnh Thái Lan", "sea");

  // Neighbours, muted so Việt Nam stays the focus; names in Vietnamese (the basemap carries none).
  addMapLabel(L, layer, [23.0, 109.6], "Trung Quốc", "neighbor");
  addMapLabel(L, layer, [19.3, 102.6], "Lào", "neighbor");
  addMapLabel(L, layer, [15.7, 101.2], "Thái Lan", "neighbor");
  addMapLabel(L, layer, [12.7, 104.6], "Campuchia", "neighbor");

  return { setMode };
}

function archipelagoStyle(kind: unknown, satellite: boolean) {
  const style = kind === "reef" ? REEF_STYLE : { ...VIETNAM_LAND_STYLE, weight: 1 };
  return satellite ? { ...style, fillOpacity: 0 } : style;
}

/**
 * River / relief label tiers in placement priority, with the zoom each tier appears at. Passes and
 * the famous peaks come first (they are what a battle is told by), then rivers from main to small.
 */
const FEATURE_LABEL_ORDER = [
  { kind: "relief", tier: 1, minZoom: 8 },
  { kind: "river", tier: 1, minZoom: 7.5 },
  // Mountain-range names: placed after the main rivers, hidden when they would cover a province name.
  { kind: "range", tier: 0, minZoom: 6.75 },
  { kind: "river", tier: 2, minZoom: 9 },
  { kind: "relief", tier: 2, minZoom: 10 },
  { kind: "river", tier: 3, minZoom: 10 },
] as const;
/** The same river is named again only this far (px) from its previous label. */
const SAME_NAME_GAP = 220;

/**
 * Hides river / relief names that would overlap a province name or a name already placed (and repeats
 * of one river close together). Rotated names are measured by their bounding box, which errs on the
 * side of hiding.
 */
function layoutFeatureLabels(map: LeafletMapInstance) {
  const container = map.getContainer();
  if (!container.isConnected) return;
  const zoom = map.getZoom();
  const view = container.getBoundingClientRect();
  const inView = (r: DOMRect) => r.right > view.left && r.left < view.right && r.bottom > view.top && r.top < view.bottom;
  const overlaps = (a: DOMRect, b: DOMRect) =>
    a.left < b.right + 3 && a.right + 3 > b.left && a.top < b.bottom + 2 && a.bottom + 2 > b.top;

  const placed: DOMRect[] = [];
  if (zoom >= 7) {
    container.querySelectorAll<HTMLElement>(".historical-province-label, .historical-island-label").forEach((label) => {
      const rect = label.getBoundingClientRect();
      if (rect.width && inView(rect)) placed.push(rect);
    });
  }
  // Country / region / sea / archipelago names too, while they are shown (the country and region names fade
  // out once zoomed in; read from the class, as the fade may still be running).
  const overviewHidden = container.classList.contains("hide-overview-labels");
  container.querySelectorAll<HTMLElement>(".historical-map-label-wrapper").forEach((wrapper) => {
    const label = wrapper.firstElementChild as HTMLElement | null;
    if (!label) return;
    if (overviewHidden && label.matches(".historical-map-label--country, .historical-map-region-label")) return;
    const rect = label.getBoundingClientRect();
    if (rect.width && inView(rect)) placed.push(rect);
  });
  const lastByName = new Map<string, DOMRect[]>();
  for (const { kind, tier, minZoom } of FEATURE_LABEL_ORDER) {
    container.querySelectorAll<HTMLElement>(`.historical-${kind}-label-wrapper--${tier}`).forEach((wrapper) => {
      const label = wrapper.firstElementChild as HTMLElement | null;
      if (!label || zoom < minZoom) return;
      const rect = label.getBoundingClientRect();
      if (!inView(rect)) return;
      const name = label.textContent ?? "";
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const repeated = (lastByName.get(name) ?? []).some(
        (r) => Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy) < SAME_NAME_GAP,
      );
      const hidden = repeated || placed.some((r) => overlaps(rect, r));
      wrapper.classList.toggle("is-collided", hidden);
      if (hidden) return;
      placed.push(rect);
      lastByName.set(name, [...(lastByName.get(name) ?? []), rect]);
    });
  }
}

type LabelProps = { name?: string; tier?: number; angle?: number; kind?: string; ele?: number };
type PointCollection = { features?: { properties?: LabelProps | null; geometry?: { type?: string; coordinates?: number[] } }[] };

/** Mountain-range names: for the regional views only (zoomed in, the ridge is wider than the screen). */
const RANGE_LABEL_ZOOM = { min: 6.75, max: 10 };

interface FeatureLabels {
  addRivers: (data: GeoJsonObject) => void;
  addRelief: (data: GeoJsonObject) => void;
  /** Puts on the map only the names for this zoom and view, then resolves overlaps. */
  sync: () => void;
}

/**
 * River / peak / pass / range names. There are ~1,300 of them, so a marker exists on the map only while
 * its tier is shown at the current zoom and it lies near the view: Leaflet moves every marker on each
 * zoom frame, and keeping them all made zooming stutter (with the previous zoom's names left behind).
 */
function createFeatureLabels(L: typeof import("leaflet"), map: LeafletMapInstance, parent: LayerGroup): FeatureLabels {
  type Entry = { at: [number, number]; min: number; max: number; html: string; className: string; marker?: Marker; on: boolean };
  const entries: Entry[] = [];
  const group = L.layerGroup().addTo(parent);
  const minZoomOf = (kind: "river" | "relief", tier: number) =>
    FEATURE_LABEL_ORDER.find((item) => item.kind === kind && item.tier === tier)?.minZoom ?? 10;

  const points = (data: GeoJsonObject) =>
    ((data as PointCollection).features ?? []).flatMap((feature) => {
      const c = feature.geometry?.coordinates;
      return feature.geometry?.type === "Point" && c ? [{ p: feature.properties ?? {}, at: [c[1], c[0]] as [number, number] }] : [];
    });
  const rotated = (className: string, name: string, angle: number) =>
    `<div class="${className}" style="transform:translate(-50%,-50%) rotate(${Number(angle)}deg)">${escapeHtml(name)}</div>`;

  const sync = () => {
    const zoom = map.getZoom();
    const near = map.getBounds().pad(0.3);
    for (const entry of entries) {
      const want = zoom >= entry.min && zoom < entry.max && near.contains(entry.at);
      if (want === entry.on) continue;
      entry.on = want;
      if (want) {
        entry.marker ??= L.marker(entry.at, {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({ className: entry.className, html: entry.html, iconSize: [0, 0] }),
        });
        group.addLayer(entry.marker);
      } else if (entry.marker) {
        group.removeLayer(entry.marker);
      }
    }
    layoutFeatureLabels(map);
  };

  return {
    addRivers: (data) => {
      for (const { p, at } of points(data)) {
        if (p.kind !== "label") continue;
        const tier = Number(p.tier ?? 3);
        entries.push({
          at,
          min: minZoomOf("river", tier),
          max: Infinity,
          className: `historical-river-label-wrapper historical-river-label-wrapper--${tier}`,
          html: rotated("historical-river-label", p.name ?? "", p.angle ?? 0),
          on: false,
        });
      }
    },
    addRelief: (data) => {
      for (const { p, at } of points(data)) {
        if (p.kind === "range") {
          entries.push({
            at,
            min: RANGE_LABEL_ZOOM.min,
            max: RANGE_LABEL_ZOOM.max,
            className: "historical-range-label-wrapper historical-range-label-wrapper--0",
            html: rotated("historical-range-label", p.name ?? "", p.angle ?? 0),
            on: false,
          });
          continue;
        }
        const tier = Number(p.tier ?? 2);
        const glyph = p.kind === "pass" ? ")(" : "▲";
        const height = p.kind === "peak" && p.ele ? `<span class="historical-relief-ele">${p.ele.toLocaleString("vi-VN")} m</span>` : "";
        entries.push({
          at,
          min: minZoomOf("relief", tier),
          max: Infinity,
          className: `historical-relief-label-wrapper historical-relief-label-wrapper--${tier}`,
          html: `<div class="historical-relief-label historical-relief-label--${p.kind}"><span class="historical-relief-glyph">${glyph}</span><span>${escapeHtml(p.name ?? "")}${height}</span></div>`,
          on: false,
        });
      }
    },
    sync,
  };
}

const BASEMAP_STORAGE_KEY = "historical-map-basemap";

function readBasemapMode(): BasemapMode {
  try {
    const saved = window.localStorage.getItem(BASEMAP_STORAGE_KEY);
    if (BASEMAP_MODES.some(({ id }) => id === saved)) return saved as BasemapMode;
  } catch {}
  return "map";
}

function writeBasemapMode(mode: BasemapMode) {
  try {
    window.localStorage.setItem(BASEMAP_STORAGE_KEY, mode);
  } catch {}
}

/** "Bản đồ / Địa hình / Vệ tinh" switch, stacked above the zoom buttons. */
function addBasemapSwitcher(
  L: typeof import("leaflet"),
  map: LeafletMapInstance,
  initial: BasemapMode,
  onChange: (mode: BasemapMode) => void,
) {
  const Switcher = L.Control.extend({
    onAdd() {
      const box = L.DomUtil.create("div", "historical-basemap-switcher");
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", "Kiểu nền bản đồ");
      const buttons = BASEMAP_MODES.map(({ id, label }) => {
        const button = L.DomUtil.create("button", "historical-basemap-option", box) as HTMLButtonElement;
        button.type = "button";
        button.textContent = label;
        button.setAttribute("aria-pressed", String(id === initial));
        button.addEventListener("click", () => {
          buttons.forEach((item, index) => item.setAttribute("aria-pressed", String(BASEMAP_MODES[index].id === id)));
          onChange(id);
        });
        return button;
      });
      L.DomEvent.disableClickPropagation(box);
      L.DomEvent.disableScrollPropagation(box);
      return box;
    },
  });
  new Switcher({ position: "bottomright" }).addTo(map);
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function addIslandCluster(
  L: typeof import("leaflet"),
  layer: LayerGroup,
  islands: Island[],
) {
  islands.forEach(({ name, at, left }) => {
    L.circleMarker(at, {
      radius: 4,
      color: "#111111",
      weight: 1.4,
      fillColor: "#B8321F",
      fillOpacity: 0.92,
      className: "historical-island-dot",
      interactive: false,
    }).addTo(layer);
    L.marker(at, {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({
        className: "historical-island-label-wrapper",
        html: `<div class="historical-island-label${left ? " historical-island-label--left" : ""}">Đảo ${escapeHtml(name)}</div>`,
        iconSize: [130, 18],
        iconAnchor: left ? [138, 9] : [-8, 9],
      }),
    }).addTo(layer);
  });
}

function addMapLabel(
  L: typeof import("leaflet"),
  layer: LayerGroup,
  position: LatLngExpression,
  label: string,
  variant?: "country" | "region" | "sea" | "neighbor",
) {
  const variantClass =
    variant === "country"
      ? "historical-map-label--country"
      : variant === "region"
        ? "historical-map-region-label"
        : variant === "sea"
          ? "historical-map-sea-label"
          : variant === "neighbor"
            ? "historical-map-neighbor-label"
            : "";

  L.marker(position, {
    interactive: false,
    icon: L.divIcon({
      className: "historical-map-label-wrapper",
      html: `<div class="historical-map-label ${variantClass}">${label}</div>`,
      iconSize: [120, 28],
      iconAnchor: [60, 14],
    }),
  }).addTo(layer);
}

function createCustomIcon(
  L: typeof import("leaflet"),
  pin: MapPin,
  isSelected: boolean,
  battle?: HistoricalEvent,
  /** Place number when the battle has several places (this photo marker is place 1). */
  siteNumber?: number,
): DivIcon {
  const title = battle?.title || pin.label;
  const year = battle?.year ?? pin.pinYear;
  const badge = siteNumber ? `<span class="battle-pin-site" aria-hidden="true">${siteNumber}</span>` : "";
  return L.divIcon({
    html: `<div class="battle-pin ${isSelected ? "battle-pin--selected" : ""}">
      <div class="battle-pin-photo"><img referrerpolicy="no-referrer" src="${escapeHtml(battle?.imageUrl || "/war.jpg")}" alt="" /></div>${badge}
      <span class="battle-pin-year">${year < 0 ? `${Math.abs(year)} TCN` : year}</span>
      <span class="battle-pin-name">${escapeHtml(title)}</span>
    </div>`,
    iconSize: [60, 60],
    iconAnchor: [30, 30],
    className: "landmark-marker",
  });
}

const OVERLAY_GLYPHS: Record<OverlayPin["variant"], string> = {
  // Flag: a local-history landmark set by the teacher.
  class: '<path d="M4 22V4"/><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1"/>',
  // Clipboard with tick: an assignment.
  assignment: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  // Open book: a published local context.
  local: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
  // Bookmark: a personal study note.
  personal: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
};

function createOverlayIcon(L: typeof import("leaflet"), pin: OverlayPin, isSelected: boolean): DivIcon {
  const tone = pin.tone ? ` map-overlay-pin--tone-${pin.tone}` : "";
  const badge = pin.badge
    ? `<span class="map-overlay-badge map-overlay-badge--${pin.badge.tone}">${escapeHtml(pin.badge.text)}</span>`
    : "";
  return L.divIcon({
    html: `<div class="map-overlay-pin map-overlay-pin--${pin.variant}${tone}${isSelected ? " is-selected" : ""}${pin.muted ? " is-muted" : ""}">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${OVERLAY_GLYPHS[pin.variant]}</svg>${badge}
    </div>`,
    iconSize: [28, 34],
    iconAnchor: [14, 34],
    className: "map-overlay-marker",
  });
}

/**
 * Simple label collision pass for battle names: the selected pin always keeps its label, the others
 * keep theirs only when it does not overlap another pin or a label already placed. Names hide entirely when zoomed out.
 */
function layoutBattleLabels(map: LeafletMapInstance) {
  const container = map.getContainer();
  if (!container.isConnected) return;
  const zoom = map.getZoom();
  const pins = Array.from(container.querySelectorAll<HTMLElement>(".battle-pin"))
    .filter((pin) => (pin.closest<HTMLElement>(".leaflet-marker-icon")?.style.opacity ?? "") !== "0")
    .sort((a, b) => Number(b.classList.contains("battle-pin--selected")) - Number(a.classList.contains("battle-pin--selected")));
  const placed: DOMRect[] = [];
  for (const pin of pins) {
    const name = pin.querySelector<HTMLElement>(".battle-pin-name");
    if (!name) continue;
    const selected = pin.classList.contains("battle-pin--selected");
    if (!selected && zoom < LABEL_MIN_ZOOM) {
      pin.classList.add("is-label-hidden");
      continue;
    }
    const box = name.getBoundingClientRect();
    const others = pins.filter((p) => p !== pin).flatMap((p) => Array.from(p.querySelectorAll(".battle-pin-photo, .battle-pin-year"), (el) => el.getBoundingClientRect()));
    const hit = [...placed, ...others].some((r) => box.left < r.right + 4 && box.right + 4 > r.left && box.top < r.bottom + 2 && box.bottom + 2 > r.top);
    pin.classList.toggle("is-label-hidden", hit && !selected);
    if (!hit || selected) placed.push(box);
  }
}

function createOverlayTooltip(pin: OverlayPin) {
  const box = document.createElement("div");
  box.className = "map-overlay-tooltip-content";
  const title = document.createElement("strong");
  title.textContent = pin.label;
  box.append(title);
  if (pin.meta) {
    const meta = document.createElement("span");
    meta.textContent = pin.meta;
    box.append(meta);
  }
  return box;
}

/** Room the battle preview card needs above the pin, and half its width (plus margins), in pixels. */
const PREVIEW_ROOM = { height: 280, half: 140 };

function createBattlePreview(pin: MapPin, battle?: HistoricalEvent) {
  const preview = document.createElement("div");
  preview.className = "battle-preview-content";
  const image = document.createElement("img");
  image.className = "battle-preview-image";
  image.referrerPolicy = "no-referrer"; // Google Drive refuses images asked for with a referrer
  image.src = battle?.imageUrl || "/war.jpg";
  image.alt = "";
  image.addEventListener("error", () => { image.src = "/war.jpg"; }, { once: true });
  const copy = document.createElement("div");
  copy.className = "battle-preview-copy";
  const title = document.createElement("strong");
  title.className = "battle-preview-heading";
  title.textContent = battle?.title || pin.label;
  const meta = document.createElement("div");
  meta.className = "battle-preview-meta";
  const year = battle?.year ?? pin.pinYear;
  meta.textContent = [year < 0 ? `${Math.abs(year)} TCN` : String(year), battle?.location].filter(Boolean).join(" · ");
  const summary = document.createElement("p");
  summary.className = "battle-preview-summary";
  summary.textContent = battle?.summary || pin.description || "";
  copy.append(title, meta, summary);
  preview.append(image, copy);
  return preview;
}

function addMarker(
  L: typeof import("leaflet"),
  map: LeafletMapInstance,
  pin: MapPin,
  isSelected: boolean,
  markersRef: React.MutableRefObject<Record<string, Marker>>,
  onSelectRef: React.MutableRefObject<(pin: MapPin) => void>,
  battle?: HistoricalEvent,
  siteNumber?: number,
) {
  const icon = createCustomIcon(L, pin, isSelected, battle, siteNumber);
  const marker = L.marker([pin.latitude, pin.longitude], {
    icon,
    zIndexOffset: 1000,
    bubblingMouseEvents: false,
    alt: battle?.title || pin.label,
  });

  marker.on("click", () => {
    onSelectRef.current(pin);
  });

  marker.bindTooltip(
    createBattlePreview(pin, battle),
    { direction: "top", offset: [0, -34], className: "battle-preview", opacity: 1 },
  );
  // The card (~250px tall) opened above a pin near the top edge was cut off by the map: open it on the side with
  // room. Its title repeats the pin's name label, which is hidden while the card shows.
  marker.on("tooltipopen", (event) => {
    const tooltip = (event as unknown as { tooltip: import("leaflet").Tooltip }).tooltip;
    const at = map.latLngToContainerPoint(marker.getLatLng());
    const size = map.getSize();
    const side = at.y < PREVIEW_ROOM.height ? (at.x < PREVIEW_ROOM.half ? "right" : at.x > size.x - PREVIEW_ROOM.half ? "left" : "bottom")
      : at.x < PREVIEW_ROOM.half ? "right" : at.x > size.x - PREVIEW_ROOM.half ? "left" : "top";
    const offset: Record<typeof side, [number, number]> = { top: [0, -34], bottom: [0, 34], left: [-34, 0], right: [34, 0] };
    if (tooltip.options.direction !== side) {
      tooltip.options.direction = side;
      tooltip.options.offset = offset[side];
      tooltip.update();
    }
    marker.getElement()?.classList.add("is-previewing");
  });
  marker.on("tooltipclose", () => marker.getElement()?.classList.remove("is-previewing"));

  marker.addTo(map);
  markersRef.current[pin.pinId] = marker;
}

function fadeOutAndRemove(marker: Marker, map: LeafletMapInstance) {
  const el: HTMLElement | undefined = marker.getElement?.();
  if (el) {
    el.style.transition = "opacity 250ms ease, transform 250ms ease";
    el.style.opacity = "0";
    el.style.transform = `${el.style.transform} translateY(-8px)`;
    setTimeout(() => {
      try {
        map.removeLayer(marker);
      } catch {}
    }, 260);
  } else {
    try {
      map.removeLayer(marker);
    } catch {}
  }
}

