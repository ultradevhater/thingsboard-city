import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Car,
  Lightbulb,
  Loader2,
  Map as MapIcon,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Thermometer,
  Volume2,
  VolumeX,
  Wind,
  Zap,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CITY_SCENES,
  DEMO_SCENARIOS,
  SMART_CITY_DEVICES,
  applyCityScene,
  computeCityMetrics,
  formatAlarmTypeLabel,
  formatCitySceneLabel,
  formatDeviceLabel,
  formatSensorFaultLabel,
  getActiveCityScene,
  isDemoClient,
  toNumber,
  triggerDemoScenario,
  type CitySceneId,
  type DemoScenarioId,
  type TbTelemetryMap,
} from "@smartcity/tb-client";
import { CityMap, type CityMapPoint } from "../components/CityMap";
import { ModalDialog, NoticeBanner, SegmentedControl, StatusBadge, SurfaceCard } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";
import { formatTimeShort, resolveDeviceMeta } from "../lib/tb";
import { DESIGN_TOKENS } from "../lib/tokens";

type SubsystemKey = "streetlight" | "parking" | "environment";
type FilterKey = "all" | SubsystemKey;

const FILTER_OPTIONS: Array<{ id: FilterKey; label: string }> = [
  { id: "all", label: "Tất cả" },
  { id: "streetlight", label: "Chiếu sáng" },
  { id: "parking", label: "Đỗ xe" },
  { id: "environment", label: "Môi trường" },
];

const CHART_RANGES = [
  { id: "15m" as const, label: "15p", ms: 15 * 60 * 1000 },
  { id: "1h" as const, label: "1g", ms: 60 * 60 * 1000 },
  { id: "24h" as const, label: "24g", ms: 24 * 60 * 60 * 1000 },
];

type ChartRow = { ts: number; time: string; aqi?: number; temperature?: number };

function mergeEnvTrend(map: TbTelemetryMap): ChartRow[] {
  const byTs = new Map<number, ChartRow>();
  for (const key of ["aqi", "temperature"] as const) {
    for (const pt of map[key] ?? []) {
      const row = byTs.get(pt.ts) ?? { ts: pt.ts, time: formatTimeShort(pt.ts) };
      row[key] = toNumber(pt.value, 0);
      byTs.set(pt.ts, row);
    }
  }
  return Array.from(byTs.values()).sort((a, b) => a.ts - b.ts);
}

function formatUptime(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}g ${m}p`;
  if (m > 0) return `${m}p ${s}s`;
  return `${s}s`;
}

export function OverviewPage() {
  const { client, user } = useAuth();
  const {
    registry,
    metaByDeviceId,
    streetlight,
    parking,
    environment,
    activeAlarms,
    error,
    loading,
    refresh,
    refreshAlarms,
  } = useSmartCityData();

  const [filter, setFilter] = useState<FilterKey>("all");
  const [selectedKey, setSelectedKey] = useState<SubsystemKey>("parking");
  const [chartRange, setChartRange] = useState<"15m" | "1h" | "24h">("1h");
  const [trendRows, setTrendRows] = useState<ChartRow[]>([]);
  const [trendLoading, setTrendLoading] = useState(false);

  // Quick threshold sync inside Obsidian Inspector
  const [quickLux, setQuickLux] = useState<number>(SMART_CITY_DEVICES.streetlight.defaultConfig.luxThreshold);
  const [quickTemp, setQuickTemp] = useState<number>(SMART_CITY_DEVICES.environment.defaultConfig.tempAlarmThreshold);
  const [savingThreshold, setSavingThreshold] = useState(false);

  // City operating modes
  const [activeScene, setActiveScene] = useState<CitySceneId>("normal");
  const [confirmEvacOpen, setConfirmEvacOpen] = useState(false);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err" | "warn"; message: string } | null>(null);
  const demoMode = isDemoClient(client);

  useEffect(() => {
    if (!feedback) return;
    const t = window.setTimeout(() => setFeedback(null), 4500);
    return () => window.clearTimeout(t);
  }, [feedback]);

  const cityMetrics = useMemo(
    () =>
      computeCityMetrics({
        streetlight,
        parking,
        environment,
        alarms: activeAlarms,
      }),
    [activeAlarms, environment, parking, streetlight]
  );

  useEffect(() => {
    let active = true;
    const loadScene = async () => {
      try {
        const saved = await getActiveCityScene(client, registry);
        if (active && saved) {
          setActiveScene(saved.sceneId);
        }
      } catch {
        // Keep default scene state
      }
    };
    void loadScene();
    return () => {
      active = false;
    };
  }, [client, registry]);

  const executeCityScene = async (sceneId: CitySceneId, confirm = false) => {
    setBusyKey(`scene-${sceneId}`);
    setFeedback(null);
    try {
      const res = await applyCityScene(client, registry, sceneId, {
        confirm,
        actor: user?.email,
      });
      if (res.ok || res.partial) {
        setActiveScene(sceneId);
        await Promise.all([refresh(), refreshAlarms()]);
      }
      setFeedback({
        type: res.ok ? "ok" : res.partial ? "warn" : "err",
        message: res.summary,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        message: err instanceof Error ? err.message : "Không thể chuyển chế độ vận hành đô thị.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSelectScene = (sceneId: CitySceneId, requiresConfirm: boolean) => {
    if (requiresConfirm) {
      setConfirmEvacOpen(true);
      return;
    }
    void executeCityScene(sceneId, false);
  };

  const handleTriggerScenario = async (scenarioId: DemoScenarioId) => {
    setBusyKey(`sc-${scenarioId}`);
    try {
      const result = triggerDemoScenario(client, scenarioId);
      await Promise.all([refresh(), refreshAlarms()]);
      setFeedback({ type: "ok", message: result.summary });
    } catch (err) {
      setFeedback({
        type: "err",
        message: err instanceof Error ? err.message : "Không thể kích hoạt kịch bản demo.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  // Keep selected device aligned when filtering
  useEffect(() => {
    if (filter !== "all") {
      setSelectedKey(filter);
    }
  }, [filter]);

  // Load quick thresholds from SHARED_SCOPE
  useEffect(() => {
    let active = true;
    const loadThresholds = async () => {
      try {
        const [lRec, eRec] = await Promise.all([
          registry.streetlight
            ? client.devices.getAttributesRecord(registry.streetlight.id.id, "SHARED_SCOPE", ["luxThreshold"])
            : Promise.resolve({} as Record<string, unknown>),
          registry.environment
            ? client.devices.getAttributesRecord(registry.environment.id.id, "SHARED_SCOPE", ["tempAlarmThreshold"])
            : Promise.resolve({} as Record<string, unknown>),
        ]);
        if (!active) return;
        setQuickLux(toNumber(lRec.luxThreshold, SMART_CITY_DEVICES.streetlight.defaultConfig.luxThreshold));
        setQuickTemp(toNumber(eRec.tempAlarmThreshold, SMART_CITY_DEVICES.environment.defaultConfig.tempAlarmThreshold));
      } catch {
        // Keep defaults
      }
    };
    void loadThresholds();
    return () => {
      active = false;
    };
  }, [client, registry.environment, registry.streetlight]);

  // Load live mini trend chart
  const loadTrend = useCallback(async () => {
    if (!registry.environment) return;
    const spec = CHART_RANGES.find((r) => r.id === chartRange) ?? CHART_RANGES[1];
    const endTs = Date.now();
    const startTs = endTs - spec.ms;
    setTrendLoading(true);
    try {
      const map = await client.telemetry.getHistory(
        registry.environment.id.id,
        ["aqi", "temperature"],
        startTs,
        endTs,
        120
      );
      setTrendRows(mergeEnvTrend(map));
    } catch {
      // Ignore transient chart error
    } finally {
      setTrendLoading(false);
    }
  }, [chartRange, client, registry.environment]);

  useEffect(() => {
    void loadTrend();
  }, [loadTrend]);

  const onlineCoreCount = [registry.streetlight, registry.parking, registry.environment].filter(
    Boolean
  ).length;

  const allMapPoints = useMemo<CityMapPoint[]>(() => {
    const out: CityMapPoint[] = [];

    if (registry.streetlight) {
      const id = registry.streetlight.id.id;
      const meta = metaByDeviceId[id] ?? resolveDeviceMeta(registry.streetlight.name);
      const hasAlarm = activeAlarms.some((a) => a.originator.id === id);
      out.push({
        id,
        key: "streetlight",
        deviceName: registry.streetlight.name,
        displayName: meta.displayName,
        zone: meta.zone,
        latitude: meta.latitude,
        longitude: meta.longitude,
        status: hasAlarm ? "critical" : streetlight?.mode === "MANUAL" ? "warning" : "normal",
        summaryLines: streetlight
          ? [
              `Ánh sáng: ${streetlight.lux.toFixed(0)} lux · Đèn: ${streetlight.brightness}%`,
              `Chuyển động: ${streetlight.motion ? "Có" : "Không"} · Chế độ: ${streetlight.mode}`,
            ]
          : ["Đang chờ dữ liệu telemetry..."],
        fsmState: streetlight?.fsmState ?? "—",
      });
    }

    if (registry.parking) {
      const id = registry.parking.id.id;
      const meta = metaByDeviceId[id] ?? resolveDeviceMeta(registry.parking.name);
      const hasAlarm = activeAlarms.some((a) => a.originator.id === id);
      out.push({
        id,
        key: "parking",
        deviceName: registry.parking.name,
        displayName: meta.displayName,
        zone: meta.zone,
        latitude: meta.latitude,
        longitude: meta.longitude,
        status: hasAlarm || parking?.occupied ? "warning" : parking?.mode === "MANUAL" ? "warning" : "normal",
        summaryLines: parking
          ? [
              `Trạng thái ô: ${parking.occupied ? "Có xe" : "Trống"} (${parking.distanceCm.toFixed(1)} cm)`,
              `Rào chắn: ${parking.gateOpen ? "Mở" : "Đóng"} (${parking.gateAngle}°) · Chế độ: ${parking.mode}`,
            ]
          : ["Đang chờ dữ liệu telemetry..."],
        fsmState: parking?.fsmState ?? "—",
      });
    }

    if (registry.environment) {
      const id = registry.environment.id.id;
      const meta = metaByDeviceId[id] ?? resolveDeviceMeta(registry.environment.name);
      const hasCritical = activeAlarms.some(
        (a) => a.originator.id === id && (a.severity === "CRITICAL" || a.severity === "MAJOR")
      );
      out.push({
        id,
        key: "environment",
        deviceName: registry.environment.name,
        displayName: meta.displayName,
        zone: meta.zone,
        latitude: meta.latitude,
        longitude: meta.longitude,
        status: hasCritical || environment?.alarmActive ? "critical" : "normal",
        summaryLines: environment
          ? [
              `Nhiệt độ: ${environment.temperature.toFixed(1)}°C · Độ ẩm: ${environment.humidity.toFixed(0)}%`,
              `AQI: ${environment.aqi} · Mực nước: ${environment.waterLevelPct}%`,
            ]
          : ["Đang chờ dữ liệu telemetry..."],
        fsmState: environment?.fsmState ?? "—",
      });
    }

    return out;
  }, [activeAlarms, environment, metaByDeviceId, parking, registry, streetlight]);

  const visiblePoints =
    filter === "all" ? allMapPoints : allMapPoints.filter((p) => p.key === filter);

  const runAction = async (key: string, label: string, fn: () => Promise<{ latencyMs?: number } | void>) => {
    setBusyKey(key);
    setFeedback(null);
    try {
      const res = await fn();
      const latency = res && typeof res.latencyMs === "number" ? ` (${res.latencyMs} ms)` : "";
      setFeedback({ type: "ok", message: `${label}${latency}` });
    } catch (err) {
      setFeedback({
        type: "err",
        message: `${label} thất bại: ${err instanceof Error ? err.message : "Lỗi không xác định"}`,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplyQuickThresholds = async () => {
    setSavingThreshold(true);
    setFeedback(null);
    try {
      const tasks: Promise<void>[] = [];
      if (registry.streetlight) {
        tasks.push(
          client.devices.saveAttributes(registry.streetlight.id.id, "SHARED_SCOPE", {
            luxThreshold: Math.min(10000, Math.max(0, Number(quickLux) || 400)),
          })
        );
      }
      if (registry.environment) {
        tasks.push(
          client.devices.saveAttributes(registry.environment.id.id, "SHARED_SCOPE", {
            tempAlarmThreshold: Math.min(80, Math.max(-20, Number(quickTemp) || 38)),
          })
        );
      }
      await Promise.all(tasks);
      setFeedback({ type: "ok", message: "Đã đồng bộ ngưỡng Đèn (lux) & Nhiệt (°C) xuống ESP32." });
    } catch (err) {
      setFeedback({
        type: "err",
        message: err instanceof Error ? err.message : "Không thể lưu ngưỡng",
      });
    } finally {
      setSavingThreshold(false);
    }
  };

  const handleAck = async (alarmId: string) => {
    await runAction(`ack-${alarmId}`, "Đã xác nhận cảnh báo", async () => {
      await client.alarms.ackAlarm(alarmId);
      await refreshAlarms();
    });
  };

  const handleClear = async (alarmId: string) => {
    await runAction(`clr-${alarmId}`, "Đã xóa cảnh báo", async () => {
      await client.alarms.clearAlarm(alarmId);
      await refreshAlarms();
    });
  };

  // Selected device inspector data
  const inspector = useMemo(() => {
    if (selectedKey === "streetlight") {
      return {
        name: "Đèn đường",
        zone: "Khu A · Tuyến chiếu sáng",
        badge: streetlight?.lampOn ? `Đang bật (${streetlight.brightness}%)` : "Đang tắt",
        badgeVariant: streetlight?.lampOn ? ("warning" as const) : ("success" as const),
        metrics: [
          { label: "Ánh sáng", value: streetlight ? `${streetlight.lux.toFixed(0)} lux` : "—" },
          { label: "Chuyển động", value: streetlight ? (streetlight.motion ? "Có" : "Không") : "—" },
          {
            label: "Công suất",
            value:
              streetlight?.powerWatts !== undefined
                ? `${streetlight.powerWatts.toFixed(1)} W (${streetlight.brightness}%)`
                : streetlight
                  ? `${streetlight.brightness}%`
                  : "—",
          },
          {
            label: "Tiết kiệm",
            value:
              streetlight?.energySavedWh !== undefined
                ? `${streetlight.energySavedWh.toFixed(2)} Wh`
                : streetlight?.mode === "MANUAL"
                  ? "Thủ công"
                  : "Tự động",
          },
        ],
      };
    }
    if (selectedKey === "parking") {
      return {
        name: "Bãi đỗ xe",
        zone: "Khu B · Cổng 1",
        badge: parking?.occupied ? "Có xe" : "Trống",
        badgeVariant: parking?.occupied ? ("warning" as const) : ("success" as const),
        metrics: [
          { label: "Khoảng cách", value: parking ? `${parking.distanceCm.toFixed(1)} cm` : "—" },
          { label: "Rào chắn", value: parking ? (parking.gateOpen ? `Mở (${parking.gateAngle}°)` : "Đóng") : "—" },
          {
            label: "Lượt xe",
            value:
              parking?.dailyVehicles !== undefined
                ? `${parking.dailyVehicles} lượt`
                : parking?.mode === "MANUAL"
                  ? "Thủ công"
                  : "Tự động",
          },
          {
            label: "Chế độ",
            value: parking?.mode === "MANUAL" ? "Thủ công" : "Tự động",
          },
        ],
      };
    }
    return {
      name: "Trạm môi trường",
      zone: "Khu C · Trung tâm",
      badge: environment?.alarmActive ? (environment.buzzerMuted ? "Đã tắt còi" : "Báo động") : "Ổn định",
      badgeVariant: environment?.alarmActive
        ? environment.buzzerMuted
          ? ("warning" as const)
          : ("error" as const)
        : ("success" as const),
      metrics: [
        {
          label: "Nhiệt · Ẩm",
          value: environment ? `${environment.temperature.toFixed(1)}°C · ${environment.humidity.toFixed(0)}%` : "—",
        },
        { label: "Chất lượng khí", value: environment ? `${environment.aqi} AQI` : "—" },
        { label: "Mực nước", value: environment ? `${environment.waterLevelPct}%` : "—" },
        { label: "Còi", value: environment?.buzzerMuted ? "Đã tắt" : environment?.alarmActive ? "Đang kêu" : "Tắt" },
      ],
    };
  }, [environment, parking, selectedKey, streetlight]);

  return (
    <div className="space-y-6">
      {error && (
        <NoticeBanner tone="err">{error}</NoticeBanner>
      )}
      {feedback && (
        <div
          role={feedback.type === "err" ? "alert" : "status"}
          className={`fixed left-1/2 top-20 z-40 flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-xl border px-4 py-2.5 text-sm font-medium ${
            feedback.type === "ok"
              ? "border-success/40 bg-success text-white"
              : feedback.type === "warn"
                ? "border-warning/40 bg-warning text-white"
                : "border-light-error bg-light-error text-light-on-error"
          }`}
        >
          <span className="truncate">{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Đóng thông báo"
            className="shrink-0 rounded-sm px-1 text-xs opacity-90 hover:opacity-100"
          >
            ✕
          </button>
        </div>
      )}

      {/* Page Title & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[32px] font-light leading-tight tracking-[-0.02em] text-light-on-surface sm:text-[36px]">
          Tổng quan
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            ariaLabel="Bộ lọc phân hệ"
            options={FILTER_OPTIONS}
            value={filter}
            onChange={setFilter}
          />
          <button
            type="button"
            onClick={() => {
              void refresh();
              void loadTrend();
            }}
            disabled={loading || trendLoading}
            aria-label="Làm mới dữ liệu"
            title="Làm mới dữ liệu"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface transition-colors hover:bg-light-surface-container-low disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading || trendLoading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* City Operating Modes Bar (Live & Demo) */}
      <SurfaceCard className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 shrink-0 text-light-primary" />
          <p className="text-xs font-semibold text-light-on-surface">Chế độ</p>
          <StatusBadge
            label={formatCitySceneLabel(activeScene)}
            variant={
              activeScene === "emergency_evac"
                ? "error"
                : activeScene === "peak_event"
                  ? "warning"
                  : activeScene === "eco_night"
                    ? "success"
                    : "berry"
            }
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {CITY_SCENES.map((scene) => {
            const isCurrent = activeScene === scene.id;
            const toneCls =
              scene.tone === "critical"
                ? isCurrent
                  ? "border-light-error bg-light-error text-light-on-error"
                  : "border-light-error/30 bg-light-error-container text-light-on-error-container hover:opacity-90"
                : scene.tone === "warning"
                  ? isCurrent
                    ? "border-warning bg-warning text-white"
                    : "border-warning/30 bg-warning-container text-on-warning-container hover:opacity-90"
                  : scene.tone === "eco"
                    ? isCurrent
                      ? "border-success bg-success text-white"
                      : "border-success/30 bg-success-container text-on-success-container hover:opacity-90"
                    : isCurrent
                      ? "border-light-primary bg-light-primary text-light-on-primary"
                      : "border-light-outline-variant bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container";
            return (
              <button
                key={scene.id}
                type="button"
                disabled={busyKey !== null}
                title={scene.description}
                aria-pressed={isCurrent}
                onClick={() => handleSelectScene(scene.id, scene.requiresConfirm)}
                className={`inline-flex items-center gap-1.5 rounded-sm border px-2.5 py-1.5 text-xs font-medium transition-opacity disabled:opacity-50 ${toneCls}`}
              >
                {busyKey === `scene-${scene.id}` && <Loader2 className="h-3 w-3 animate-spin" />}
                {scene.shortLabel}
              </button>
            );
          })}
        </div>
      </SurfaceCard>

      {/* City Safety Score & Zone Health Strip */}
      <SurfaceCard className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-light-outline-variant pb-3">
          <div className="flex flex-wrap items-center gap-5">
            <div className="flex items-center gap-2.5">
              <ShieldCheck
                className={`h-5 w-5 ${
                  cityMetrics.safetyLevel === "critical"
                    ? "text-light-error"
                    : cityMetrics.safetyLevel === "warning"
                      ? "text-warning"
                      : "text-success"
                }`}
              />
              <div>
                <span className="block text-[11px] font-medium text-light-on-surface-variant">
                  An toàn
                </span>
                <div className="flex items-center gap-2">
                  <span className="tabular-nums text-lg font-semibold text-light-on-surface">
                    {cityMetrics.safetyScore}/100
                  </span>
                  <StatusBadge
                    label={cityMetrics.safetyLabel}
                    variant={
                      cityMetrics.safetyLevel === "critical"
                        ? "error"
                        : cityMetrics.safetyLevel === "warning"
                          ? "warning"
                          : "success"
                    }
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 border-l border-light-outline-variant pl-5">
              <Zap className="h-5 w-5 text-success" />
              <div>
                <span className="block text-[11px] font-medium text-light-on-surface-variant">
                  Tiết kiệm
                </span>
                <span className="tabular-nums text-lg font-semibold text-light-on-surface">
                  {cityMetrics.efficiencyPct}%
                </span>
                <span className="ml-2 font-mono text-xs text-light-on-surface-muted">
                  {cityMetrics.energySavedWh.toFixed(2)} Wh
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          {cityMetrics.zones.map((zone) => {
            const active = selectedKey === zone.zoneKey;
            const shortLabel =
              zone.zoneKey === "streetlight"
                ? "Khu A · Đèn đường"
                : zone.zoneKey === "parking"
                  ? "Khu B · Bãi đỗ xe"
                  : "Khu C · Môi trường";
            return (
              <button
                key={zone.zoneKey}
                type="button"
                onClick={() => setSelectedKey(zone.zoneKey)}
                className={`flex flex-col gap-1 rounded-lg border p-3 text-left transition-colors ${
                  active
                    ? "border-light-primary bg-light-surface-container-low"
                    : "border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-light-on-surface">{shortLabel}</span>
                  <StatusBadge
                    label={zone.statusLabel}
                    variant={
                      zone.status === "critical"
                        ? "error"
                        : zone.status === "warning"
                          ? "warning"
                          : "success"
                    }
                    dot
                  />
                </div>
                <p className="text-[11px] text-light-on-surface-variant">{zone.detail}</p>
              </button>
            );
          })}
        </div>
      </SurfaceCard>

      {/* 4-Column KPI Strip */}
      {demoMode && (
        <SurfaceCard className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <p className="text-xs font-semibold text-light-on-surface">Mô phỏng</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {DEMO_SCENARIOS.map((sc) => {
              const cls =
                sc.tone === "critical"
                  ? "border-light-error/30 bg-light-error-container text-light-on-error-container hover:opacity-90"
                  : sc.tone === "warning"
                    ? "border-warning/30 bg-warning-container text-on-warning-container hover:opacity-90"
                    : "border-light-outline-variant bg-light-surface-container-low text-light-on-surface hover:bg-light-surface-container";
              return (
                <button
                  key={sc.id}
                  type="button"
                  disabled={busyKey !== null}
                  title={sc.description}
                  onClick={() => void handleTriggerScenario(sc.id)}
                  className={`rounded-sm border px-2.5 py-1.5 text-xs font-medium transition-opacity disabled:opacity-50 ${cls}`}
                >
                  {sc.shortLabel}
                </button>
              );
            })}
          </div>
        </SurfaceCard>
      )}

      <section aria-label="Chỉ số tổng quan" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SurfaceCard className="flex flex-col justify-between gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-light-on-surface-variant">Thiết bị</span>
            <span className="inline-flex h-5 w-5 items-center justify-center text-success">
              <Lightbulb className="h-4 w-4" />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="tabular-nums text-2xl font-semibold tracking-tight text-light-on-surface">
              {onlineCoreCount} / 3
            </span>
            <StatusBadge
              label={onlineCoreCount === 3 ? "Ổn định" : "Thiếu node"}
              variant={onlineCoreCount === 3 ? "success" : "warning"}
            />
          </div>
        </SurfaceCard>

        <SurfaceCard className="flex flex-col justify-between gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-light-on-surface-variant">Cảnh báo</span>
            <AlertTriangle className={`h-4 w-4 ${activeAlarms.length > 0 ? "text-warning" : "text-success"}`} />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="tabular-nums text-2xl font-semibold tracking-tight text-light-on-surface">
              {activeAlarms.length}
            </span>
            <StatusBadge
              label={activeAlarms.length > 0 ? (parking?.occupied ? "Cổng 1 đầy" : "Đang mở") : "Bình thường"}
              variant={activeAlarms.length > 0 ? "warning" : "success"}
            />
          </div>
        </SurfaceCard>

        <SurfaceCard className="flex flex-col justify-between gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-light-on-surface-variant">Nhiệt · Ẩm</span>
            <Thermometer className="h-4 w-4 text-light-on-surface-variant" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="tabular-nums text-2xl font-semibold tracking-tight text-light-on-surface">
              {environment ? `${environment.temperature.toFixed(1)} °C` : "—"}
            </span>
            <span className="tabular-nums font-mono text-xs text-light-on-surface-variant">
              {environment ? `${environment.humidity.toFixed(0)}%` : "—"}
            </span>
          </div>
        </SurfaceCard>

        <SurfaceCard className="flex flex-col justify-between gap-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-light-on-surface-variant">AQI · Nước</span>
            <Wind className="h-4 w-4 text-light-on-surface-variant" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="tabular-nums text-2xl font-semibold tracking-tight text-light-on-surface">
              {environment ? `${environment.aqi} AQI` : "—"}
            </span>
            <span className="tabular-nums font-mono text-xs text-light-on-surface-variant">
              {environment ? `${environment.waterLevelPct}%` : "—"}
            </span>
          </div>
        </SurfaceCard>
      </section>

      {/* Main 8/4 Split: Map + Trend Chart | Obsidian Contrast Inspector */}
      <section className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left 8 Columns */}
        <div className="flex flex-col gap-6 lg:col-span-8">
          {/* Interactive Map Card */}
          <SurfaceCard className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-light-outline-variant px-4 py-3">
              <div className="flex items-center gap-2">
                <MapIcon className="h-4 w-4 text-light-primary" />
                <h2 className="text-base font-semibold text-light-on-surface">Bản đồ</h2>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {([
                  { key: "streetlight", label: "Đèn đường", icon: Lightbulb },
                  { key: "parking", label: "Bãi đỗ xe", icon: Car },
                  { key: "environment", label: "Môi trường", icon: Thermometer },
                ] as const).map((btn) => {
                  const Icon = btn.icon;
                  const active = selectedKey === btn.key;
                  return (
                    <button
                      key={btn.key}
                      type="button"
                      onClick={() => setSelectedKey(btn.key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "border-light-primary bg-light-primary text-light-on-primary"
                          : "border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:border-light-primary hover:text-light-on-surface"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{btn.label}</span>
                    </button>
                  );
                })}
                <span className="ml-1 hidden font-mono text-[11px] text-light-on-surface-variant sm:inline">
                  HVKTMM
                </span>
              </div>
            </div>
            <CityMap
              points={visiblePoints}
              selectedKey={selectedKey}
              onSelect={setSelectedKey}
            />
          </SurfaceCard>

          {/* Historical Dual Trend Card */}
          <SurfaceCard className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-light-on-surface">Nhiệt độ & AQI</h2>
              <div className="flex items-center gap-2">
                <SegmentedControl
                  ariaLabel="Khoảng thời gian biểu đồ"
                  options={CHART_RANGES.map((r) => ({ id: r.id, label: r.label }))}
                  value={chartRange}
                  onChange={setChartRange}
                />
                <Link
                  to="/analytics"
                  className="inline-flex items-center gap-1 text-xs font-medium text-light-primary hover:underline"
                >
                  Chi tiết <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            {trendRows.length === 0 ? (
              <div className="flex h-[170px] items-center justify-center rounded-lg border border-dashed border-light-outline-variant bg-light-surface-container-low text-xs text-light-on-surface-variant">
                {trendLoading ? "Đang tải dữ liệu lịch sử..." : "Chưa có dữ liệu lịch sử trong khoảng thời gian này."}
              </div>
            ) : (
              <div>
                <div className="h-[175px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendRows}>
                      <CartesianGrid stroke={DESIGN_TOKENS.surfaceContainer} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="time" tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} axisLine={{ stroke: DESIGN_TOKENS.border }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} axisLine={false} tickLine={false} width={40} />
                      <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: DESIGN_TOKENS.textVariant }} axisLine={false} tickLine={false} width={36} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: DESIGN_TOKENS.surface,
                          borderColor: DESIGN_TOKENS.border,
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Line
                        yAxisId="left"
                        type="monotone"
                        dataKey="aqi"
                        name="AQI"
                        stroke={DESIGN_TOKENS.primary}
                        strokeWidth={2}
                        dot={false}
                        connectNulls
                      />
                      <Line
                        yAxisId="right"
                        type="monotone"
                        dataKey="temperature"
                        name="Nhiệt độ (°C)"
                        stroke={DESIGN_TOKENS.text}
                        strokeWidth={2}
                        strokeDasharray="4 3"
                        dot={false}
                        connectNulls
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 flex items-center gap-5 text-xs text-light-on-surface-variant">
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <span className="inline-block h-0.5 w-3.5 bg-light-primary" />
                    AQI {environment?.aqi ?? "—"}
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                    <span className="inline-block h-0.5 w-3.5 border-t-2 border-dashed border-light-on-surface" />
                    {environment ? `${environment.temperature.toFixed(1)} °C` : "—"}
                  </span>
                </div>
              </div>
            )}
          </SurfaceCard>
        </div>

        {/* Right 4 Columns: Obsidian Contrast Inspector */}
        <aside className="flex flex-col gap-5 rounded-xl bg-light-inverse-surface p-5 text-light-inverse-on-surface lg:sticky lg:top-20 lg:col-span-4">
          <div className="flex items-start justify-between gap-2 border-b border-dark-outline-variant pb-4">
            <div>
              <h2 className="text-xl font-semibold leading-tight text-light-inverse-on-surface">
                {inspector.name}
              </h2>
              <p className="mt-0.5 text-xs text-dark-on-surface-variant">{inspector.zone}</p>
            </div>
            <StatusBadge label={inspector.badge} variant={inspector.badgeVariant} />
          </div>

          {/* 2x2 Live Telemetry Spec Cells */}
          <div className="grid grid-cols-2 gap-2">
            {inspector.metrics.map((m) => (
              <div key={m.label} className="rounded-lg bg-dark-surface-container-high p-3">
                <span className="block text-[11px] text-dark-on-surface-variant">{m.label}</span>
                <span className="tabular-nums mt-0.5 block font-mono text-sm font-medium text-light-inverse-on-surface">
                  {m.value}
                </span>
              </div>
            ))}
          </div>

          {/* Quick RPC Actions for Selected Subsystem */}
          <div className="border-t border-dark-outline-variant pt-4">
            <span className="mb-2 block text-xs font-medium text-light-inverse-on-surface">
              Điều khiển
            </span>
            {selectedKey === "streetlight" && (
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={!registry.streetlight || busyKey !== null}
                  onClick={() =>
                    void runAction("l-on", "Bật đèn 100%", () =>
                      client.rpc.setLight(registry.streetlight!.id.id, { mode: "MANUAL", on: true, brightness: 100 })
                    )
                  }
                  className="rounded-sm bg-light-primary px-2 py-1.5 text-xs font-medium text-white hover:bg-light-primary-container disabled:opacity-50"
                >
                  Bật 100%
                </button>
                <button
                  type="button"
                  disabled={!registry.streetlight || busyKey !== null}
                  onClick={() =>
                    void runAction("l-off", "Tắt đèn", () =>
                      client.rpc.setLight(registry.streetlight!.id.id, { mode: "MANUAL", on: false, brightness: 0 })
                    )
                  }
                  className="rounded-sm border border-dark-outline-variant px-2 py-1.5 text-xs font-medium text-light-inverse-on-surface hover:bg-dark-surface-container-high disabled:opacity-50"
                >
                  Tắt
                </button>
                <button
                  type="button"
                  disabled={!registry.streetlight || busyKey !== null}
                  onClick={() =>
                    void runAction("l-auto", "Đèn → Tự động", () =>
                      client.rpc.setLight(registry.streetlight!.id.id, { mode: "AUTO" })
                    )
                  }
                  className="rounded-sm border border-dark-outline-variant px-2 py-1.5 text-xs font-medium text-light-inverse-on-surface hover:bg-dark-surface-container-high disabled:opacity-50"
                >
                  Tự động
                </button>
              </div>
            )}
            {selectedKey === "parking" && (
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={!registry.parking || busyKey !== null}
                  onClick={() =>
                    void runAction("p-open", "Mở rào chắn", () =>
                      client.rpc.setGate(registry.parking!.id.id, { mode: "MANUAL", action: "OPEN" })
                    )
                  }
                  className="rounded-sm bg-light-primary px-2 py-1.5 text-xs font-medium text-white hover:bg-light-primary-container disabled:opacity-50"
                >
                  Mở rào
                </button>
                <button
                  type="button"
                  disabled={!registry.parking || busyKey !== null}
                  onClick={() =>
                    void runAction("p-close", "Đóng rào chắn", () =>
                      client.rpc.setGate(registry.parking!.id.id, { mode: "MANUAL", action: "CLOSE" })
                    )
                  }
                  className="rounded-sm border border-dark-outline-variant px-2 py-1.5 text-xs font-medium text-light-inverse-on-surface hover:bg-dark-surface-container-high disabled:opacity-50"
                >
                  Đóng rào
                </button>
                <button
                  type="button"
                  disabled={!registry.parking || busyKey !== null}
                  onClick={() =>
                    void runAction("p-auto", "Rào → Tự động", () =>
                      client.rpc.setGate(registry.parking!.id.id, { mode: "AUTO" })
                    )
                  }
                  className="rounded-sm border border-dark-outline-variant px-2 py-1.5 text-xs font-medium text-light-inverse-on-surface hover:bg-dark-surface-container-high disabled:opacity-50"
                >
                  Tự động
                </button>
              </div>
            )}
            {selectedKey === "environment" && (
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  disabled={!registry.environment || busyKey !== null}
                  onClick={() =>
                    void runAction("e-mute", "Tắt còi", () =>
                      client.rpc.setAlarm(registry.environment!.id.id, { action: "MUTE" })
                    )
                  }
                  className="inline-flex items-center justify-center gap-1 rounded-sm border border-dark-outline-variant px-2 py-1.5 text-xs font-medium text-light-inverse-on-surface hover:bg-dark-surface-container-high disabled:opacity-50"
                >
                  <VolumeX className="h-3.5 w-3.5" /> Tắt còi
                </button>
                <button
                  type="button"
                  disabled={!registry.environment || busyKey !== null}
                  onClick={() =>
                    void runAction("e-test", "Thử còi", () =>
                      client.rpc.setAlarm(registry.environment!.id.id, { action: "TEST" })
                    )
                  }
                  className="inline-flex items-center justify-center gap-1 rounded-sm border border-dark-outline-variant px-2 py-1.5 text-xs font-medium text-light-inverse-on-surface hover:bg-dark-surface-container-high disabled:opacity-50"
                >
                  <Volume2 className="h-3.5 w-3.5" /> Thử còi
                </button>
                <button
                  type="button"
                  disabled={!registry.environment || busyKey !== null}
                  onClick={() =>
                    void runAction("e-lcd", "Đổi trang LCD", () =>
                      client.rpc.setLcdPage(registry.environment!.id.id, { page: "NEXT" })
                    )
                  }
                  className="rounded-sm bg-light-primary px-2 py-1.5 text-xs font-medium text-white hover:bg-light-primary-container disabled:opacity-50"
                >
                  Đổi LCD
                </button>
              </div>
            )}
          </div>

          {/* Threshold Quick Sync */}
          <div className="space-y-2.5 border-t border-dark-outline-variant pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-light-inverse-on-surface">Ngưỡng tự động</span>
              <Link to="/config" className="text-[11px] text-dark-on-surface-variant hover:text-white">
                Tất cả ngưỡng →
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="rounded-lg bg-dark-surface-container-high p-2.5">
                <span className="mb-1 block text-[11px] text-dark-on-surface-variant">Đèn (lux)</span>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={quickLux}
                  onChange={(e) => setQuickLux(Number(e.target.value))}
                  className="tabular-nums w-full rounded-sm border border-dark-outline-variant bg-dark-surface-container-lowest px-2 py-1 font-mono text-xs text-light-inverse-on-surface outline-none focus:border-light-inverse-primary"
                />
              </label>
              <label className="rounded-lg bg-dark-surface-container-high p-2.5">
                <span className="mb-1 block text-[11px] text-dark-on-surface-variant">Nhiệt (°C)</span>
                <input
                  type="number"
                  step="0.5"
                  min={-20}
                  max={80}
                  value={quickTemp}
                  onChange={(e) => setQuickTemp(Number(e.target.value))}
                  className="tabular-nums w-full rounded-sm border border-dark-outline-variant bg-dark-surface-container-lowest px-2 py-1 font-mono text-xs text-light-inverse-on-surface outline-none focus:border-light-inverse-primary"
                />
              </label>
            </div>
            <button
              type="button"
              disabled={savingThreshold}
              onClick={() => void handleApplyQuickThresholds()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-light-primary px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-light-primary-container disabled:opacity-50"
            >
              {savingThreshold && <Loader2 className="h-4 w-4 animate-spin" />}
              Áp dụng
            </button>
          </div>

          {/* Gateway Health Diagnostics inside Obsidian Inspector */}
          {environment?.uptimeSec !== undefined && (
            <div className="space-y-2 border-t border-dark-outline-variant pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-light-inverse-on-surface">Hub ESP32</span>
                <span className="text-[11px] text-dark-on-surface-variant">NVS · WDT</span>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-dark-surface-container-high p-2.5 text-[11px]">
                <div>
                  <span className="block text-dark-on-surface-variant">Tín hiệu Wi-Fi</span>
                  <span className="tabular-nums font-mono font-medium text-light-inverse-on-surface">
                    {environment.wifiRssi ?? 0} dBm
                  </span>
                </div>
                <div>
                  <span className="block text-dark-on-surface-variant">Hoạt động</span>
                  <span className="tabular-nums font-mono font-medium text-light-inverse-on-surface">
                    {formatUptime(environment.uptimeSec)}
                  </span>
                </div>
                <div>
                  <span className="block text-dark-on-surface-variant">Bộ nhớ trống</span>
                  <span className="tabular-nums font-mono font-medium text-light-inverse-on-surface">
                    {environment.freeHeapKb ?? 0} KB
                  </span>
                </div>
                <div>
                  <span className="block text-dark-on-surface-variant">Kết nối lại</span>
                  <span className="tabular-nums font-mono font-medium text-light-inverse-on-surface">
                    {environment.mqttReconnects ?? 0}
                  </span>
                </div>
                <div>
                  <span className="block text-dark-on-surface-variant">Bộ đệm</span>
                  <span className="tabular-nums font-mono font-medium text-light-inverse-on-surface">
                    {environment.bufferedCount ?? 0}
                  </span>
                </div>
                <div>
                  <span className="block text-dark-on-surface-variant">Cảm biến</span>
                  <span
                    className={`font-medium ${
                      environment.sensorFault ? "text-light-inverse-primary" : "text-light-inverse-on-surface"
                    }`}
                  >
                    {environment.sensorFault
                      ? formatSensorFaultLabel(environment.faultDetail)
                      : "Ổn định"}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Active Alarms inside Obsidian Pane */}
          <div className="space-y-2.5 border-t border-dark-outline-variant pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-light-inverse-on-surface">Cảnh báo</span>
              <Link to="/alarms" className="tabular-nums font-mono text-[11px] text-dark-on-surface-variant hover:text-white">
                {activeAlarms.length} mới →
              </Link>
            </div>
            {activeAlarms.length === 0 ? (
              <div className="rounded-lg bg-dark-surface-container-high p-3 text-xs text-dark-on-surface-variant">
                Không có cảnh báo.
              </div>
            ) : (
              <div className="space-y-2">
                {activeAlarms.slice(0, 3).map((alarm) => {
                  const canAck = alarm.status === "ACTIVE_UNACK";
                  return (
                    <div key={alarm.id.id} className="space-y-2 rounded-lg bg-dark-surface-container-high p-3">
                      <div className="flex items-center justify-between gap-2">
                        <StatusBadge
                          label={formatAlarmTypeLabel(alarm.type)}
                          variant={alarm.severity === "CRITICAL" ? "error" : "warning"}
                        />
                        <span className="tabular-nums font-mono text-[11px] text-dark-on-surface-variant">
                          {formatTimeShort(alarm.createdTime).slice(0, 5)}
                        </span>
                      </div>
                      <p className="text-[11px] text-dark-on-surface-variant">
                        {formatDeviceLabel(alarm.originatorName)}
                      </p>
                      <div className="flex items-center gap-2">
                        {canAck && (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => void handleAck(alarm.id.id)}
                            className="flex-1 rounded-sm bg-light-primary px-2.5 py-1.5 text-xs font-medium text-white hover:bg-light-primary-container disabled:opacity-50"
                          >
                            Xác nhận
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyKey !== null}
                          onClick={() => void handleClear(alarm.id.id)}
                          className="flex-1 rounded-sm border border-dark-outline-variant px-2.5 py-1.5 text-xs font-medium text-light-inverse-on-surface hover:bg-dark-surface-container-highest disabled:opacity-50"
                        >
                          Đóng
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      </section>
      {/* Emergency Evacuation Confirmation Modal */}
      <ModalDialog
        open={confirmEvacOpen}
        title="Sơ tán khẩn cấp?"
        onClose={() => setConfirmEvacOpen(false)}
      >
        <p className="text-sm text-light-on-surface-variant">
          Mở khẩn rào chắn 90°, bật đèn 100% và kích hoạt còi cảnh báo.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmEvacOpen(false)}
            className="rounded-lg border border-light-outline-variant px-4 py-2 text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => {
              setConfirmEvacOpen(false);
              void executeCityScene("emergency_evac", true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-light-error px-4 py-2 text-xs font-semibold text-light-on-error hover:opacity-90 disabled:opacity-60"
          >
            Xác nhận sơ tán
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
