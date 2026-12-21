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
import { NoticeBanner, SegmentedControl, SurfaceCard } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";
import { formatTimeShort } from "../lib/tb";
import { DESIGN_TOKENS } from "../lib/tokens";

const RANGES = [
  { id: "15m" as const, label: "15p", ms: 15 * 60 * 1000 },
  { id: "1h" as const, label: "1g", ms: 60 * 60 * 1000 },
  { id: "6h" as const, label: "6g", ms: 6 * 60 * 60 * 1000 },
  { id: "24h" as const, label: "24g", ms: 24 * 60 * 60 * 1000 },
];

type ChartRow = Record<string, string | number | null>;

function mergeSeries(map: TbTelemetryMap, keys: string[]): ChartRow[] {
  const byTs = new Map<number, ChartRow>();
  for (const key of keys) {
    for (const pt of map[key] ?? []) {
      const existing = byTs.get(pt.ts) ?? { ts: pt.ts, time: formatTimeShort(pt.ts) };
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
    <div className="flex h-[260px] items-center justify-center rounded-lg border border-dashed border-light-outline-variant bg-light-surface-container-low text-xs text-light-on-surface-variant">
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

  const tooltipStyle = {
    backgroundColor: DESIGN_TOKENS.surface,
    borderColor: DESIGN_TOKENS.border,
    borderRadius: "8px",
    fontSize: "12px",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[32px] font-light leading-tight tracking-[-0.02em] text-light-on-surface sm:text-[36px]">
            Biểu đồ lịch sử
          </h1>
          <p className="mt-1 text-sm text-light-on-surface-variant">
            Theo dõi chuỗi thời gian telemetry từ ThingsBoard Cloud
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SegmentedControl
            ariaLabel="Chọn khoảng thời gian"
            options={RANGES.map((r) => ({ id: r.id, label: r.label }))}
            value={rangeId}
            onChange={setRangeId}
          />
          <button
            type="button"
            onClick={loadHistory}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-3 text-xs font-medium text-light-on-surface transition-colors hover:bg-light-surface-container-low disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Tải lại
          </button>
        </div>
      </div>

      {error && <NoticeBanner tone="err" onClose={() => setError(null)}>{error}</NoticeBanner>}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <SurfaceCard className="p-5">
          <h3 className="text-base font-semibold text-light-on-surface">Nhiệt độ (°C) & Độ ẩm (%)</h3>
          <p className="mb-4 font-mono text-[11px] text-light-on-surface-variant">Smart-Environment-01</p>
          {envTempHum.length === 0 ? (
            <EmptyChartState text="Chưa có dữ liệu nhiệt độ / độ ẩm trong khoảng thời gian đã chọn." />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={envTempHum}>
                  <CartesianGrid strokeDasharray="3 3" stroke={DESIGN_TOKENS.surfaceContainer} />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} />
                  <YAxis tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="temperature" name="Nhiệt độ (°C)" stroke={DESIGN_TOKENS.primary} strokeWidth={2} dot={false} connectNulls />
                  <Line type="monotone" dataKey="humidity" name="Độ ẩm (%)" stroke={DESIGN_TOKENS.text} strokeWidth={2} strokeDasharray="4 3" dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </SurfaceCard>

        <SurfaceCard className="p-5">
          <h3 className="text-base font-semibold text-light-on-surface">Chỉ số AQI & Mực nước (%)</h3>
          <p className="mb-4 font-mono text-[11px] text-light-on-surface-variant">Smart-Environment-01</p>
          {envAqiFlood.length === 0 ? (
            <EmptyChartState text="Chưa có dữ liệu AQI / mực nước trong khoảng thời gian đã chọn." />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={envAqiFlood}>
                  <CartesianGrid strokeDasharray="3 3" stroke={DESIGN_TOKENS.surfaceContainer} />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line yAxisId="left" type="monotone" dataKey="aqi" name="AQI (MQ-2)" stroke={DESIGN_TOKENS.error} strokeWidth={2} dot={false} connectNulls />
                  <Line yAxisId="right" type="monotone" dataKey="waterLevelPct" name="Mực nước (%)" stroke={DESIGN_TOKENS.success} strokeWidth={2} dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </SurfaceCard>

        <SurfaceCard className="p-5">
          <h3 className="text-base font-semibold text-light-on-surface">Ánh sáng (Lux) & Độ sáng đèn (%)</h3>
          <p className="mb-4 font-mono text-[11px] text-light-on-surface-variant">Smart-Streetlight-01</p>
          {lightRows.length === 0 ? (
            <EmptyChartState text="Chưa có dữ liệu chiếu sáng trong khoảng thời gian đã chọn." />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={lightRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke={DESIGN_TOKENS.surfaceContainer} />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line yAxisId="left" type="monotone" dataKey="lux" name="Ánh sáng (lux)" stroke={DESIGN_TOKENS.warning} strokeWidth={2} dot={false} connectNulls />
                  <Line yAxisId="right" type="monotone" dataKey="brightness" name="Độ sáng đèn (%)" stroke={DESIGN_TOKENS.primary} strokeWidth={2} dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </SurfaceCard>

        <SurfaceCard className="p-5">
          <h3 className="text-base font-semibold text-light-on-surface">Khoảng cách cảm biến đỗ xe (cm)</h3>
          <p className="mb-4 font-mono text-[11px] text-light-on-surface-variant">Smart-Parking-01</p>
          {parkingRows.length === 0 ? (
            <EmptyChartState text="Chưa có dữ liệu khoảng cách siêu âm trong khoảng thời gian đã chọn." />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={parkingRows}>
                  <CartesianGrid strokeDasharray="3 3" stroke={DESIGN_TOKENS.surfaceContainer} />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} />
                  <YAxis tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="distanceCm" name="Khoảng cách (cm)" stroke={DESIGN_TOKENS.text} strokeWidth={2} dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}
