import { useCallback, useEffect, useState } from "react";
import { Car, Clock, Download, Loader2, RefreshCw, Zap } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  SMART_CITY_DEVICES,
  toNumber,
  type EnvironmentConfig,
  type TbTelemetryMap,
} from "@smartcity/tb-client";
import { NoticeBanner, SegmentedControl, SurfaceCard } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";
import { downloadCsv, formatCsvFilename } from "../lib/csv";
import { formatDateTime, formatTimeShort } from "../lib/tb";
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

function formatDwell(sec?: number): string {
  if (sec === undefined || sec <= 0) return "0s";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m > 0 ? `${m}p ${s}s` : `${s}s`;
}

export function AnalyticsPage() {
  const { client } = useAuth();
  const { registry, streetlight, parking } = useSmartCityData();

  const [rangeId, setRangeId] = useState<(typeof RANGES)[number]["id"]>("1h");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [envTempHum, setEnvTempHum] = useState<ChartRow[]>([]);
  const [envAqiFlood, setEnvAqiFlood] = useState<ChartRow[]>([]);
  const [lightRows, setLightRows] = useState<ChartRow[]>([]);
  const [parkingRows, setParkingRows] = useState<ChartRow[]>([]);
  const [thresholds, setThresholds] = useState<EnvironmentConfig>({
    ...SMART_CITY_DEVICES.environment.defaultConfig,
  });

  useEffect(() => {
    let active = true;
    const loadThresholds = async () => {
      if (!registry.environment) return;
      try {
        const rec = await client.devices.getAttributesRecord(
          registry.environment.id.id,
          "SHARED_SCOPE",
          ["tempAlarmThreshold", "aqiAlarmThreshold", "floodAlarmThreshold"]
        );
        if (!active) return;
        setThresholds({
          tempAlarmThreshold: toNumber(
            rec.tempAlarmThreshold,
            SMART_CITY_DEVICES.environment.defaultConfig.tempAlarmThreshold
          ),
          aqiAlarmThreshold: toNumber(
            rec.aqiAlarmThreshold,
            SMART_CITY_DEVICES.environment.defaultConfig.aqiAlarmThreshold
          ),
          floodAlarmThreshold: toNumber(
            rec.floodAlarmThreshold,
            SMART_CITY_DEVICES.environment.defaultConfig.floodAlarmThreshold
          ),
        });
      } catch {
        // Keep defaults on transient attribute read error
      }
    };
    void loadThresholds();
    return () => {
      active = false;
    };
  }, [client, registry.environment]);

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

  const hasExportData =
    envTempHum.length > 0 || envAqiFlood.length > 0 || lightRows.length > 0 || parkingRows.length > 0;

  const handleExportCsv = () => {
    const byTs = new Map<number, Record<string, string | number | null>>();
    const ingest = (rows: ChartRow[], keys: string[]) => {
      for (const row of rows) {
        const ts = Number(row.ts ?? 0);
        if (!ts) continue;
        const target = byTs.get(ts) ?? { ts };
        for (const k of keys) {
          if (row[k] !== undefined && row[k] !== null) {
            target[k] = row[k];
          }
        }
        byTs.set(ts, target);
      }
    };
    ingest(envTempHum, ["temperature", "humidity"]);
    ingest(envAqiFlood, ["aqi", "waterLevelPct"]);
    ingest(lightRows, ["lux", "brightness"]);
    ingest(parkingRows, ["distanceCm"]);

    const sorted = Array.from(byTs.entries()).sort((a, b) => a[0] - b[0]);
    const csvRows = sorted.map(([ts, r]) => [
      formatDateTime(ts),
      r.temperature ?? "",
      r.humidity ?? "",
      r.aqi ?? "",
      r.waterLevelPct ?? "",
      r.lux ?? "",
      r.brightness ?? "",
      r.distanceCm ?? "",
    ]);

    downloadCsv(
      formatCsvFilename(`smartcity-telemetry-${rangeId}`),
      [
        "Thời gian",
        "Nhiệt độ (°C)",
        "Độ ẩm (%)",
        "AQI",
        "Mực nước (%)",
        "Ánh sáng (lux)",
        "Độ sáng đèn (%)",
        "Khoảng cách bãi đỗ (cm)",
      ],
      csvRows
    );
  };

  const tooltipStyle = {
    backgroundColor: DESIGN_TOKENS.surface,
    borderColor: DESIGN_TOKENS.border,
    borderRadius: "8px",
    fontSize: "12px",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[32px] font-light leading-tight tracking-[-0.02em] text-light-on-surface sm:text-[36px]">
          Biểu đồ
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            ariaLabel="Chọn khoảng thời gian"
            options={RANGES.map((r) => ({ id: r.id, label: r.label }))}
            value={rangeId}
            onChange={setRangeId}
          />
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || !hasExportData}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-3 text-xs font-medium text-light-on-surface transition-colors hover:bg-light-surface-container-low disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất CSV
          </button>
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

      {/* Edge Smart City KPI Strip */}
      <section aria-label="Chỉ số hiệu quả biên" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SurfaceCard className="flex flex-col justify-between gap-2 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-light-on-surface-variant">Tiết kiệm</span>
            <Zap className="h-4 w-4 text-success" />
          </div>
          <span className="tabular-nums text-2xl font-semibold tracking-tight text-light-on-surface">
            {streetlight?.energySavedWh !== undefined ? `${streetlight.energySavedWh.toFixed(2)} Wh` : "—"}
          </span>
        </SurfaceCard>

        <SurfaceCard className="flex flex-col justify-between gap-2 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-light-on-surface-variant">Công suất</span>
            <Zap className="h-4 w-4 text-light-primary" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="tabular-nums text-2xl font-semibold tracking-tight text-light-on-surface">
              {streetlight?.powerWatts !== undefined ? `${streetlight.powerWatts.toFixed(1)} W` : "—"}
            </span>
            <span className="tabular-nums font-mono text-xs text-light-on-surface-variant">
              {streetlight ? `${streetlight.brightness}%` : "—"}
            </span>
          </div>
        </SurfaceCard>

        <SurfaceCard className="flex flex-col justify-between gap-2 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-light-on-surface-variant">Lượt xe</span>
            <Car className="h-4 w-4 text-light-on-surface-variant" />
          </div>
          <span className="tabular-nums text-2xl font-semibold tracking-tight text-light-on-surface">
            {parking?.dailyVehicles !== undefined ? `${parking.dailyVehicles}` : "—"}
          </span>
        </SurfaceCard>

        <SurfaceCard className="flex flex-col justify-between gap-2 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-light-on-surface-variant">Đỗ TB</span>
            <Clock className="h-4 w-4 text-light-on-surface-variant" />
          </div>
          <span className="tabular-nums text-2xl font-semibold tracking-tight text-light-on-surface">
            {parking?.avgDwellSec !== undefined ? formatDwell(parking.avgDwellSec) : "—"}
          </span>
        </SurfaceCard>
      </section>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <SurfaceCard className="p-5">
          <h3 className="mb-4 text-base font-semibold text-light-on-surface">Nhiệt độ & Độ ẩm</h3>
          {envTempHum.length === 0 ? (
            <EmptyChartState text="Chưa có dữ liệu." />
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={envTempHum}>
                  <CartesianGrid strokeDasharray="3 3" stroke={DESIGN_TOKENS.surfaceContainer} />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} />
                  <YAxis tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <ReferenceLine
                    y={thresholds.tempAlarmThreshold}
                    stroke={DESIGN_TOKENS.error}
                    strokeDasharray="4 4"
                    label={{
                      value: `Ngưỡng ${thresholds.tempAlarmThreshold}°C`,
                      position: "insideTopRight",
                      fill: DESIGN_TOKENS.error,
                      fontSize: 11,
                    }}
                  />
                  <Line type="monotone" dataKey="temperature" name="Nhiệt độ (°C)" stroke={DESIGN_TOKENS.primary} strokeWidth={2} dot={false} connectNulls />
                  <Line type="monotone" dataKey="humidity" name="Độ ẩm (%)" stroke={DESIGN_TOKENS.text} strokeWidth={2} strokeDasharray="4 3" dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </SurfaceCard>

        <SurfaceCard className="p-5">
          <h3 className="mb-4 text-base font-semibold text-light-on-surface">AQI & Mực nước</h3>
          {envAqiFlood.length === 0 ? (
            <EmptyChartState text="Chưa có dữ liệu." />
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
                  <ReferenceLine
                    yAxisId="left"
                    y={thresholds.aqiAlarmThreshold}
                    stroke={DESIGN_TOKENS.error}
                    strokeDasharray="4 4"
                    label={{
                      value: `Ngưỡng AQI ${thresholds.aqiAlarmThreshold}`,
                      position: "insideTopLeft",
                      fill: DESIGN_TOKENS.error,
                      fontSize: 11,
                    }}
                  />
                  <ReferenceLine
                    yAxisId="right"
                    y={thresholds.floodAlarmThreshold}
                    stroke={DESIGN_TOKENS.warning}
                    strokeDasharray="4 4"
                    label={{
                      value: `Ngập ${thresholds.floodAlarmThreshold}%`,
                      position: "insideTopRight",
                      fill: DESIGN_TOKENS.warning,
                      fontSize: 11,
                    }}
                  />
                  <Line yAxisId="left" type="monotone" dataKey="aqi" name="AQI (MQ-2)" stroke={DESIGN_TOKENS.error} strokeWidth={2} dot={false} connectNulls />
                  <Line yAxisId="right" type="monotone" dataKey="waterLevelPct" name="Mực nước (%)" stroke={DESIGN_TOKENS.success} strokeWidth={2} dot={false} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </SurfaceCard>

        <SurfaceCard className="p-5">
          <h3 className="mb-4 text-base font-semibold text-light-on-surface">Ánh sáng & Độ sáng đèn</h3>
          {lightRows.length === 0 ? (
            <EmptyChartState text="Chưa có dữ liệu." />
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
          <h3 className="mb-4 text-base font-semibold text-light-on-surface">Khoảng cách đỗ xe</h3>
          {parkingRows.length === 0 ? (
            <EmptyChartState text="Chưa có dữ liệu." />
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
