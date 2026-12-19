import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toNumber, type TbTelemetryMap } from "@smartcity/tb-client";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";
import { formatTimeShort } from "../lib/tb";

const RANGES = [
  { id: "15m", label: "15 phút", ms: 15 * 60 * 1000 },
  { id: "1h", label: "1 giờ", ms: 60 * 60 * 1000 },
  { id: "6h", label: "6 giờ", ms: 6 * 60 * 60 * 1000 },
  { id: "24h", label: "24 giờ", ms: 24 * 60 * 60 * 1000 },
] as const;

type ChartRow = Record<string, string | number | null>;

function mergeSeries(map: TbTelemetryMap, keys: string[]): ChartRow[] {
  const byTs = new Map<number, ChartRow>();
  for (const key of keys) {
    const points = map[key] ?? [];
    for (const pt of points) {
      const existing = byTs.get(pt.ts) ?? {
        ts: pt.ts,
        time: formatTimeShort(pt.ts),
      };
      existing[key] = toNumber(pt.value, 0);
      byTs.set(pt.ts, existing);
    }
  }
  return Array.from(byTs.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, row]) => row);
}

function EmptyChartState({ text }: { text: string }) {
  return (
    <div className="flex h-[260px] items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
      {text}
    </div>
  );
}

export function AnalyticsPage() {
  const { client } = useAuth();
  const { registry } = useSmartCityData();

  const [rangeId, setRangeId] = useState<(typeof RANGES)[number]["id"]>("1h");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [envTempHum, setEnvTempHum] = useState<ChartRow[]>([]);
  const [envAqiFlood, setEnvAqiFlood] = useState<ChartRow[]>([]);
  const [lightRows, setLightRows] = useState<ChartRow[]>([]);
  const [parkingRows, setParkingRows] = useState<ChartRow[]>([]);

  const loadHistory = useCallback(async () => {
    const range = RANGES.find((r) => r.id === rangeId) ?? RANGES[1];
    const endTs = Date.now();
    const startTs = endTs - range.ms;

    setLoading(true);
    setError(null);
    try {
      const [envMap, lightMap, parkMap] = await Promise.all([
        registry.environment
          ? client.telemetry.getHistory(
              registry.environment.id.id,
              ["temperature", "humidity", "aqi", "waterLevelPct"],
              startTs,
              endTs,
              300
            )
          : Promise.resolve({} as TbTelemetryMap),
        registry.streetlight
          ? client.telemetry.getHistory(
              registry.streetlight.id.id,
              ["lux", "brightness"],
              startTs,
              endTs,
              300
            )
          : Promise.resolve({} as TbTelemetryMap),
        registry.parking
          ? client.telemetry.getHistory(
              registry.parking.id.id,
              ["distanceCm"],
              startTs,
              endTs,
              300
            )
          : Promise.resolve({} as TbTelemetryMap),
      ]);

      setEnvTempHum(mergeSeries(envMap, ["temperature", "humidity"]));
      setEnvAqiFlood(mergeSeries(envMap, ["aqi", "waterLevelPct"]));
      setLightRows(mergeSeries(lightMap, ["lux", "brightness"]));
      setParkingRows(mergeSeries(parkMap, ["distanceCm"]));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải dữ liệu lịch sử");
    } finally {
      setLoading(false);
    }
  }, [client, rangeId, registry.environment, registry.parking, registry.streetlight]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-1.5">
          {RANGES.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRangeId(r.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                rangeId === r.id
                  ? "bg-sky-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={loadHistory}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Tải lại biểu đồ
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Temp & Humidity */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-slate-900">Nhiệt độ (°C) & Độ ẩm (%)</h3>
          <p className="mb-3 font-mono text-[11px] text-slate-500">Smart-Environment-01</p>
          {envTempHum.length === 0 ? (
            <EmptyChartState text="Chưa có dữ liệu nhiệt độ / độ ẩm trong khoảng thời gian đã chọn." />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={envTempHum}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="temperature" name="Nhiệt độ (°C)" stroke="#f97316" strokeWidth={2} dot={false} connectNulls />
                  <Line type="monotone" dataKey="humidity" name="Độ ẩm (%)" stroke="#0284c7" strokeWidth={2} dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* AQI & Flood */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-slate-900">Chỉ số AQI & Mực nước (%)</h3>
          <p className="mb-3 font-mono text-[11px] text-slate-500">Smart-Environment-01</p>
          {envAqiFlood.length === 0 ? (
            <EmptyChartState text="Chưa có dữ liệu AQI / mực nước trong khoảng thời gian đã chọn." />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={envAqiFlood}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line yAxisId="left" type="monotone" dataKey="aqi" name="AQI (MQ-2)" stroke="#e11d48" strokeWidth={2} dot={false} connectNulls />
                  <Line yAxisId="right" type="monotone" dataKey="waterLevelPct" name="Mực nước (%)" stroke="#0d9488" strokeWidth={2} dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Light Lux & Brightness */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-slate-900">Ánh sáng (Lux) & Độ sáng đèn (%)</h3>
          <p className="mb-3 font-mono text-[11px] text-slate-500">Smart-Streetlight-01</p>
          {lightRows.length === 0 ? (
            <EmptyChartState text="Chưa có dữ liệu chiếu sáng trong khoảng thời gian đã chọn." />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={lightRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line yAxisId="left" type="monotone" dataKey="lux" name="Ánh sáng (lux)" stroke="#f59e0b" strokeWidth={2} dot={false} connectNulls />
                  <Line yAxisId="right" type="monotone" dataKey="brightness" name="Độ sáng đèn (%)" stroke="#4f46e5" strokeWidth={2} dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Parking Distance */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-slate-900">Khoảng cách cảm biến đỗ xe (cm)</h3>
          <p className="mb-3 font-mono text-[11px] text-slate-500">Smart-Parking-01</p>
          {parkingRows.length === 0 ? (
            <EmptyChartState text="Chưa có dữ liệu khoảng cách siêu âm trong khoảng thời gian đã chọn." />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={parkingRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="distanceCm" name="Khoảng cách (cm)" stroke="#0284c7" strokeWidth={2} dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
