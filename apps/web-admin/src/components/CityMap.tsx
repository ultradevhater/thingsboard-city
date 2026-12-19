import { useEffect, useRef } from "react";
import L from "leaflet";
import { escapeHtml } from "../lib/tb";

export interface CityMapPoint {
  id: string;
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
  normal: "#10b981",
  warning: "#f59e0b",
  critical: "#f43f5e",
};

const STATUS_LABEL_VI: Record<CityMapPoint["status"], string> = {
  normal: "Bình thường",
  warning: "Chú ý / Thủ công",
  critical: "Cảnh báo / Đầy",
};

function buildPinIcon(status: CityMapPoint["status"]): L.DivIcon {
  const color = PIN_COLOR_HEX[status];
  return L.divIcon({
    className: "smartcity-pin",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
    html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
      <span style="position:absolute;inset:0;border-radius:9999px;background:${color};opacity:0.22;"></span>
      <span style="width:16px;height:16px;border-radius:9999px;background:${color};border:3px solid #ffffff;box-shadow:0 2px 6px rgba(15,23,42,0.35);"></span>
    </div>`,
  });
}

function buildPopupHtml(point: CityMapPoint): string {
  const color = PIN_COLOR_HEX[point.status];
  const rows = point.summaryLines
    .map(
      (line) =>
        `<div style="font-size:12px;color:#334155;line-height:1.45;">${escapeHtml(line)}</div>`
    )
    .join("");
  return `<div style="min-width:200px;">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
      <strong style="font-size:13px;color:#0f172a;">${escapeHtml(point.displayName)}</strong>
      <span style="font-size:10px;font-weight:600;padding:2px 6px;border-radius:9999px;color:#ffffff;background:${color};white-space:nowrap;">${escapeHtml(STATUS_LABEL_VI[point.status])}</span>
    </div>
    <div style="font-size:11px;color:#64748b;margin-bottom:6px;">${escapeHtml(point.zone)} · <span style="font-family:monospace;">${escapeHtml(point.deviceName)}</span></div>
    ${rows}
    <div style="margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0;font-size:11px;color:#475569;">
      FSM: <span style="font-family:monospace;font-weight:600;color:#0284c7;">${escapeHtml(point.fsmState)}</span>
    </div>
  </div>`;
}

export function CityMap({ points }: { points: CityMapPoint[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const hasFittedRef = useRef(false);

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

    layer.clearLayers();
    const coords: L.LatLngExpression[] = [];

    for (const point of points) {
      const marker = L.marker([point.latitude, point.longitude], {
        icon: buildPinIcon(point.status),
      });
      marker.bindPopup(buildPopupHtml(point));
      marker.addTo(layer);
      coords.push([point.latitude, point.longitude]);
    }

    if (coords.length > 0 && !hasFittedRef.current) {
      hasFittedRef.current = true;
      const bounds = L.latLngBounds(coords);
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 17 });
    }
  }, [points]);

  return (
    <div className="relative h-[380px] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
      <div ref={containerRef} className="h-full w-full" />
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex items-center gap-3 rounded-lg border border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] font-medium text-slate-700 shadow-sm backdrop-blur-sm">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          Bình thường
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
          Chú ý
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
          Cảnh báo
        </span>
      </div>
    </div>
  );
}
