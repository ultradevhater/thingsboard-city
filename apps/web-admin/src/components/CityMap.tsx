import { useEffect, useRef } from "react";
import L from "leaflet";
import { escapeHtml } from "../lib/tb";
import { DESIGN_TOKENS } from "../lib/tokens";

export interface CityMapPoint {
  id: string;
  key: "streetlight" | "parking" | "environment";
  deviceName: string;
  displayName: string;
  zone: string;
  latitude: number;
  longitude: number;
  status: "normal" | "warning" | "critical";
  summaryLines: string[];
  fsmState: string;
}

const PIN_COLOR_HEX: Record<CityMapPoint["status"], string> = {
  normal: DESIGN_TOKENS.success,
  warning: DESIGN_TOKENS.warning,
  critical: DESIGN_TOKENS.error,
};

const STATUS_LABEL_VI: Record<CityMapPoint["status"], string> = {
  normal: "Ổn định",
  warning: "Cảnh báo",
  critical: "Lỗi / Đầy",
};

function buildPinIcon(point: CityMapPoint, selected: boolean): L.DivIcon {
  const color = PIN_COLOR_HEX[point.status];
  const bg = selected ? DESIGN_TOKENS.primary : DESIGN_TOKENS.surface;
  const fg = selected ? DESIGN_TOKENS.onPrimary : DESIGN_TOKENS.text;
  const border = selected ? DESIGN_TOKENS.primary : DESIGN_TOKENS.border;
  const dot = selected ? DESIGN_TOKENS.warningContainer : color;

  return L.divIcon({
    className: "smartcity-pin",
    iconSize: [120, 32],
    iconAnchor: [60, 16],
    popupAnchor: [0, -16],
    html: `<div style="display:flex;align-items:center;justify-content:center;">
      <span style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:8px;background:${bg};color:${fg};border:1px solid ${border};font-size:12px;font-weight:600;white-space:nowrap;box-shadow:0 2px 6px rgba(24,28,32,0.14);">
        <span style="width:8px;height:8px;border-radius:9999px;background:${dot};flex-shrink:0;"></span>
        ${escapeHtml(point.displayName.replace(" thông minh A1", "").replace(" Cổng 1", "").replace(" Trung tâm", ""))}
      </span>
    </div>`,
  });
}

function buildPopupHtml(point: CityMapPoint): string {
  const color = PIN_COLOR_HEX[point.status];
  const rows = point.summaryLines
    .map(
      (line) =>
        `<div style="font-size:12px;color:${DESIGN_TOKENS.textVariant};line-height:1.45;">${escapeHtml(line)}</div>`
    )
    .join("");
  return `<div style="min-width:205px;">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
      <strong style="font-size:14px;color:${DESIGN_TOKENS.text};">${escapeHtml(point.displayName)}</strong>
      <span style="font-size:11px;font-weight:600;padding:2px 6px;border-radius:4px;color:${DESIGN_TOKENS.onPrimary};background:${color};white-space:nowrap;">${escapeHtml(STATUS_LABEL_VI[point.status])}</span>
    </div>
    <div style="font-size:11px;color:${DESIGN_TOKENS.textMuted};margin-bottom:6px;">${escapeHtml(point.zone)} · <span style="font-family:monospace;">${escapeHtml(point.deviceName)}</span></div>
    ${rows}
    <div style="margin-top:6px;padding-top:6px;border-top:1px solid ${DESIGN_TOKENS.border};font-size:11px;color:${DESIGN_TOKENS.textVariant};">
      FSM: <span style="font-family:monospace;font-weight:600;color:${DESIGN_TOKENS.primary};">${escapeHtml(point.fsmState)}</span>
    </div>
  </div>`;
}

export function CityMap({
  points,
  selectedKey,
  onSelect,
}: {
  points: CityMapPoint[];
  selectedKey?: CityMapPoint["key"];
  onSelect?: (key: CityMapPoint["key"]) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());
  const hasFittedRef = useRef(false);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [20.98095, 105.7964],
      zoom: 17,
      scrollWheelZoom: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      markersByIdRef.current.clear();
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      hasFittedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const layer = markersLayerRef.current;
    const map = mapRef.current;
    if (!layer || !map) return;

    const markersById = markersByIdRef.current;
    const activeIds = new Set(points.map((p) => p.id));

    for (const [id, marker] of markersById.entries()) {
      if (!activeIds.has(id)) {
        layer.removeLayer(marker);
        markersById.delete(id);
      }
    }

    const coords: L.LatLngExpression[] = [];

    for (const point of points) {
      const icon = buildPinIcon(point, point.key === selectedKey);
      const popupHtml = buildPopupHtml(point);
      const existing = markersById.get(point.id);

      if (existing) {
        existing.setLatLng([point.latitude, point.longitude]);
        existing.setIcon(icon);
        const popup = existing.getPopup();
        if (popup) {
          popup.setContent(popupHtml);
        } else {
          existing.bindPopup(popupHtml);
        }
      } else {
        const marker = L.marker([point.latitude, point.longitude], { icon });
        marker.bindPopup(popupHtml);
        marker.on("click", () => {
          onSelectRef.current?.(point.key);
        });
        marker.addTo(layer);
        markersById.set(point.id, marker);
      }

      coords.push([point.latitude, point.longitude]);
    }

    if (coords.length > 0 && !hasFittedRef.current) {
      hasFittedRef.current = true;
      const bounds = L.latLngBounds(coords);
      map.fitBounds(bounds, { padding: [52, 52], maxZoom: 17 });
    }
  }, [points, selectedKey]);

  return (
    <div className="relative h-[360px] w-full overflow-hidden bg-light-surface-container-low">
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex items-center gap-4 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest/95 px-3 py-1.5 text-xs font-medium text-light-on-surface-variant backdrop-blur-sm">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-success" />
          Ổn định
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-warning" />
          Cảnh báo
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-light-error" />
          Lỗi
        </span>
      </div>
    </div>
  );
}
