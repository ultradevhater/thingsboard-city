import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Download,
  Keyboard,
  Lightbulb,
  Loader2,
  LogOut,
  Power,
  RefreshCw,
  RotateCcw,
  Sliders,
  Terminal,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  CITY_SCENES,
  DEMO_SCENARIOS,
  applyCityScene,
  computeCityMetrics,
  formatActionLabel,
  formatAlarmTypeLabel,
  formatCitySceneLabel,
  formatDeviceLabel,
  formatRpcResponseSummary,
  formatSensorFaultLabel,
  getActiveCityScene,
  isDemoClient,
  parseEnvironmentTelemetry,
  parseParkingTelemetry,
  parseStreetlightTelemetry,
  triggerDemoScenario,
  type CitySceneId,
  type DemoScenarioId,
  type DiagnosticsResponse,
  type LiveTransportMode,
  type RpcCallResult,
  type SmartCityDeviceRegistry,
  type TbAlarm,
  type TbTelemetryMap,
  type TbUser,
  type ThingsBoardClient,
} from "@smartcity/tb-client";
import {
  ALARM_STATUS_VI,
  SEVERITY_DARK,
  buildRpcLogCsv,
  exportCsvFile,
  formatTimeMs,
  type RpcLogEntry,
} from "../lib/tbDesktop";
import { playCriticalChime } from "../lib/sound";
import { ModalDialog, SegmentedControl, StatusBadge } from "./ui";

interface ConsoleAppProps {
  client: ThingsBoardClient;
  user: TbUser;
  onLogout: () => Promise<void>;
}

const EMPTY_REGISTRY: SmartCityDeviceRegistry = {
  streetlight: null,
  parking: null,
  environment: null,
  all: [],
};

function mergeTelemetry(prev: TbTelemetryMap, next: TbTelemetryMap): TbTelemetryMap {
  const merged: TbTelemetryMap = { ...prev };
  for (const [k, v] of Object.entries(next)) {
    if (v && v.length > 0) merged[k] = v;
  }
  return merged;
}

const LIGHT_FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-1";
const DARK_FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-inverse-primary focus-visible:ring-offset-1 focus-visible:ring-offset-light-inverse-surface";

interface GatewayHealthSummary {
  wifiRssi?: number;
  uptimeSec?: number;
  freeHeapKb?: number;
  mqttReconnects?: number;
  bufferedCount?: number;
  sensorFault?: boolean;
  faultDetail?: string;
}

const SOUND_STORAGE_KEY = "sc_desktop_sound";

const SEVERITY_RANK: Record<string, number> = {
  CRITICAL: 4,
  MAJOR: 3,
  WARNING: 2,
  MINOR: 1,
  INDETERMINATE: 0,
};

function pickTopAlarm(alarms: TbAlarm[]): TbAlarm | null {
  if (alarms.length === 0) return null;
  return [...alarms].sort((a, b) => {
    const diff = (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0);
    if (diff !== 0) return diff;
    return b.createdTime - a.createdTime;
  })[0];
}

function formatDwell(sec?: number): string {
  if (sec === undefined || sec <= 0) return "0s";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m > 0 ? `${m}p ${s}s` : `${s}s`;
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

interface ActivityDockProps {
  dockTab: "logs" | "alarms";
  onDockTabChange: (tab: "logs" | "alarms") => void;
  rpcLogs: RpcLogEntry[];
  activeAlarms: TbAlarm[];
  anyBusy: boolean;
  userEmail: string;
  gatewayHealth?: GatewayHealthSummary;
  onExportCsv: () => void;
  onClearLogs: () => void;
  onAckAlarm: (alarmId: string) => void;
  onClearAlarm: (alarmId: string) => void;
}

const ActivityDock = memo(function ActivityDock({
  dockTab,
  onDockTabChange,
  rpcLogs,
  activeAlarms,
  anyBusy,
  userEmail,
  gatewayHealth,
  onExportCsv,
  onClearLogs,
  onAckAlarm,
  onClearAlarm,
}: ActivityDockProps) {
  return (
    <aside
      aria-label="Nhật ký hoạt động"
      className="flex min-h-0 flex-col border-t border-dark-outline-variant bg-light-inverse-surface text-light-inverse-on-surface lg:col-span-4 lg:border-l lg:border-t-0"
    >
      <div className="shrink-0 space-y-3 border-b border-dark-outline-variant p-5 pb-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-light-inverse-on-surface">
              Nhật ký
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={rpcLogs.length === 0}
              onClick={onExportCsv}
              className={`inline-flex h-9 items-center gap-1 rounded-sm border border-dark-outline-variant bg-dark-surface-container-high px-2.5 text-xs font-medium text-light-inverse-on-surface transition-colors hover:bg-dark-surface-container-highest disabled:opacity-40 ${DARK_FOCUS}`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>Xuất CSV</span>
            </button>
            {rpcLogs.length > 0 && dockTab === "logs" && (
              <button
                type="button"
                onClick={onClearLogs}
                title="Xóa nhật ký"
                aria-label="Xóa nhật ký"
                className={`inline-flex h-9 w-9 items-center justify-center rounded-sm border border-dark-outline-variant bg-dark-surface-container-high text-dark-on-surface-variant hover:text-white ${DARK_FOCUS}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        <SegmentedControl
          dark
          ariaLabel="Chuyển tab nhật ký và cảnh báo"
          options={[
            { id: "logs", label: "Nhật ký", count: rpcLogs.length },
            { id: "alarms", label: "Cảnh báo", count: activeAlarms.length },
          ]}
          value={dockTab}
          onChange={onDockTabChange}
        />
      </div>

      <div className="obsidian-scroll flex-1 space-y-2.5 overflow-y-auto p-5">
        {dockTab === "logs" ? (
          rpcLogs.length === 0 ? (
            <div className="rounded-lg border border-dashed border-dark-outline-variant p-4 text-center text-xs text-dark-on-surface-variant">
              Chưa có hoạt động.
            </div>
          ) : (
            rpcLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-lg border border-dark-outline-variant bg-dark-surface-container-high p-3"
              >
                <div className="flex items-center justify-between font-mono text-[11px] text-dark-on-surface-variant">
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${
                        log.status === "OK" ? "bg-success" : "bg-light-error"
                      }`}
                    />
                    {formatTimeMs(log.timestamp)}
                  </span>
                  <span className="tabular-nums">
                    {log.status === "OK" ? `${log.latencyMs} ms` : "LỖI"}
                  </span>
                </div>
                <p className="mt-1 text-xs font-medium text-light-inverse-on-surface">
                  {formatDeviceLabel(log.deviceName)} · {formatActionLabel(log.method, log.params)}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-dark-on-surface-variant">
                  {log.response}
                </p>
              </div>
            ))
          )
        ) : activeAlarms.length === 0 ? (
          <div className="rounded-lg border border-dashed border-dark-outline-variant p-4 text-center text-xs text-dark-on-surface-variant">
            Không có cảnh báo đang hoạt động.
          </div>
        ) : (
          activeAlarms.map((alarm) => {
            const sev = SEVERITY_DARK[alarm.severity] ?? SEVERITY_DARK.INDETERMINATE;
            const canAck = alarm.status === "ACTIVE_UNACK";
            return (
              <div
                key={alarm.id.id}
                className="space-y-2 rounded-lg border border-dark-outline-variant bg-dark-surface-container-high p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`rounded-sm border px-1.5 py-0.5 text-[11px] font-medium ${sev.cls}`}>
                    {sev.label}
                  </span>
                  <span className="tabular-nums font-mono text-[11px] text-dark-on-surface-variant">
                    {formatTimeMs(alarm.createdTime).slice(0, 8)}
                  </span>
                </div>
                <div>
                  <p className="text-xs font-medium text-light-inverse-on-surface">
                    {formatAlarmTypeLabel(alarm.type)}
                  </p>
                  <p className="text-[11px] text-dark-on-surface-variant">
                    {formatDeviceLabel(alarm.originatorName)} ·{" "}
                    {ALARM_STATUS_VI[alarm.status] ?? alarm.status}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {canAck && (
                    <button
                      type="button"
                      disabled={anyBusy}
                      onClick={() => onAckAlarm(alarm.id.id)}
                      className={`flex-1 rounded-sm bg-light-primary px-2 py-1.5 text-xs font-medium text-white hover:bg-light-primary-container disabled:opacity-50 ${DARK_FOCUS}`}
                    >
                      Xác nhận
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={anyBusy}
                    onClick={() => onClearAlarm(alarm.id.id)}
                    className={`flex-1 rounded-sm border border-dark-outline-variant px-2 py-1.5 text-xs font-medium text-light-inverse-on-surface hover:bg-dark-surface-container-highest disabled:opacity-50 ${DARK_FOCUS}`}
                  >
                    Xóa
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {gatewayHealth?.uptimeSec !== undefined && (
        <div className="shrink-0 space-y-1 border-t border-dark-outline-variant bg-dark-surface-container-low px-5 py-2.5 font-mono text-[11px] text-dark-on-surface-variant">
          <div className="flex items-center justify-between gap-2 tabular-nums">
            <span>Wi-Fi {gatewayHealth.wifiRssi ?? 0} dBm</span>
            <span>Hoạt động {formatUptime(gatewayHealth.uptimeSec)}</span>
            <span>Bộ nhớ {gatewayHealth.freeHeapKb ?? 0} KB</span>
          </div>
          <div className="flex items-center justify-between gap-2 tabular-nums">
            <span>Bộ đệm: {gatewayHealth.bufferedCount ?? 0}</span>
            <span className={gatewayHealth.sensorFault ? "text-light-inverse-primary" : ""}>
              {gatewayHealth.sensorFault
                ? formatSensorFaultLabel(gatewayHealth.faultDetail)
                : "Cảm biến ổn định"}
            </span>
          </div>
        </div>
      )}

      <div className="flex shrink-0 items-center justify-between border-t border-dark-outline-variant px-5 py-3 text-xs text-dark-on-surface-variant">
        <span className="truncate font-mono" title={userEmail}>
          {userEmail}
        </span>
        <span className="tabular-nums shrink-0">{rpcLogs.length} hoạt động</span>
      </div>
    </aside>
  );
});

export function ConsoleApp({ client, user, onLogout }: ConsoleAppProps) {
  const [registry, setRegistry] = useState<SmartCityDeviceRegistry>(EMPTY_REGISTRY);
  const [rawTelemetry, setRawTelemetry] = useState<Record<string, TbTelemetryMap>>({});
  const [activeAlarms, setActiveAlarms] = useState<TbAlarm[]>([]);
  const [transport, setTransport] = useState<LiveTransportMode>("disconnected");
  const [loading, setLoading] = useState(true);
  const [busyTag, setBusyTag] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ tone: "ok" | "err" | "warn"; text: string } | null>(null);

  // Per-subsystem last RPC latency (ms)
  const [latencies, setLatencies] = useState<{ light?: number; parking?: number; env?: number }>({});

  // Streetlight manual controls
  const [manualBrightness, setManualBrightness] = useState(80);
  const [manualLampOn, setManualLampOn] = useState(true);

  // Right Obsidian dock
  const [dockTab, setDockTab] = useState<"logs" | "alarms">("logs");
  const [rpcLogs, setRpcLogs] = useState<RpcLogEntry[]>([]);

  // Native Desktop polish: sound alerts, shortcuts, focused card, scenes, diagnostics/reboot
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SOUND_STORAGE_KEY) !== "false";
    } catch {
      return true;
    }
  });
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [focusedPanel, setFocusedPanel] = useState<"light" | "parking" | "env" | null>(null);
  const [activeScene, setActiveScene] = useState<CitySceneId>("normal");
  const [confirmEvacOpen, setConfirmEvacOpen] = useState(false);
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagData, setDiagData] = useState<DiagnosticsResponse | null>(null);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [rebootOpen, setRebootOpen] = useState(false);
  const [rebooting, setRebooting] = useState(false);
  const [dismissedAlarmId, setDismissedAlarmId] = useState<string | null>(null);

  const seenCriticalIdsRef = useRef<Set<string>>(new Set());
  const alarmsInitializedRef = useRef(false);
  const lightCardRef = useRef<HTMLElement | null>(null);
  const parkingCardRef = useRef<HTMLElement | null>(null);
  const envCardRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, String(soundEnabled));
    } catch {
      // Ignore storage error
    }
  }, [soundEnabled]);

  useEffect(() => {
    if (!statusMsg) return;
    const t = window.setTimeout(() => setStatusMsg(null), 4000);
    return () => window.clearTimeout(t);
  }, [statusMsg]);

  const topAlarm = useMemo(() => pickTopAlarm(activeAlarms), [activeAlarms]);

  useEffect(() => {
    if (topAlarm && dismissedAlarmId && topAlarm.id.id !== dismissedAlarmId) {
      setDismissedAlarmId(null);
    }
    if (!topAlarm && dismissedAlarmId) {
      setDismissedAlarmId(null);
    }
  }, [topAlarm, dismissedAlarmId]);

  const showTopAlert = Boolean(topAlarm && topAlarm.id.id !== dismissedAlarmId);
  const isCriticalBanner = topAlarm?.severity === "CRITICAL";

  const appendLog = useCallback((entry: Omit<RpcLogEntry, "id">) => {
    setRpcLogs((prev) =>
      [{ ...entry, id: `${entry.timestamp}-${Math.random().toString(36).slice(2, 7)}` }, ...prev].slice(
        0,
        200
      )
    );
  }, []);

  const refreshAlarms = useCallback(async () => {
    try {
      const page = await client.alarms.listAlarms({ searchStatus: "ACTIVE", pageSize: 50 });
      setActiveAlarms(page.data);
    } catch {
      // Keep previous alarms
    }
  }, [client]);

  const refreshDevices = useCallback(async () => {
    setLoading(true);
    try {
      const reg = await client.devices.getSmartCityDevices();
      setRegistry(reg);
      await refreshAlarms();
    } catch (err) {
      setStatusMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Không thể tải danh sách thiết bị",
      });
    } finally {
      setLoading(false);
    }
  }, [client, refreshAlarms]);

  useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  const coreDeviceIds = useMemo(
    () =>
      [registry.streetlight?.id.id, registry.parking?.id.id, registry.environment?.id.id].filter(
        (id): id is string => Boolean(id)
      ),
    [registry.environment?.id.id, registry.parking?.id.id, registry.streetlight?.id.id]
  );

  useEffect(() => {
    if (coreDeviceIds.length === 0) {
      setTransport("disconnected");
      return;
    }

    const sub = client.telemetry.subscribe({
      deviceIds: coreDeviceIds,
      intervalMs: 2000,
      preferWebSocket: Boolean(client.wsUrl),
      onStatus: setTransport,
      onData: (deviceId, map) => {
        setRawTelemetry((prev) => ({
          ...prev,
          [deviceId]: mergeTelemetry(prev[deviceId] ?? {}, map),
        }));
      },
      onError: () => {
        // Silent transient polling error
      },
    });

    const alarmTimer = window.setInterval(() => {
      void refreshAlarms();
    }, 8000);

    return () => {
      sub.stop();
      window.clearInterval(alarmTimer);
    };
  }, [client, coreDeviceIds, refreshAlarms]);

  const streetlight = useMemo(() => {
    const id = registry.streetlight?.id.id;
    return id && rawTelemetry[id] ? parseStreetlightTelemetry(rawTelemetry[id]) : null;
  }, [rawTelemetry, registry.streetlight?.id.id]);

  const parking = useMemo(() => {
    const id = registry.parking?.id.id;
    return id && rawTelemetry[id] ? parseParkingTelemetry(rawTelemetry[id]) : null;
  }, [rawTelemetry, registry.parking?.id.id]);

  const environment = useMemo(() => {
    const id = registry.environment?.id.id;
    return id && rawTelemetry[id] ? parseEnvironmentTelemetry(rawTelemetry[id]) : null;
  }, [rawTelemetry, registry.environment?.id.id]);

  const executeRpc = async <T,>(
    tag: string,
    subsystem: "light" | "parking" | "env",
    deviceName: string,
    method: string,
    params: Record<string, unknown>,
    fn: () => Promise<RpcCallResult<T>>
  ) => {
    setBusyTag(tag);
    setStatusMsg(null);
    const started = Date.now();
    const deviceLabel = formatDeviceLabel(deviceName);
    const actionLabel = formatActionLabel(method, params);
    try {
      const res = await fn();
      setLatencies((prev) => ({ ...prev, [subsystem]: res.latencyMs }));
      appendLog({
        timestamp: res.timestamp,
        deviceName,
        method,
        params: JSON.stringify(params),
        status: "OK",
        latencyMs: res.latencyMs,
        response: formatRpcResponseSummary(method, res.response),
      });
      setStatusMsg({ tone: "ok", text: `${deviceLabel} · ${actionLabel} (${res.latencyMs} ms)` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Thao tác không thành công";
      appendLog({
        timestamp: Date.now(),
        deviceName,
        method,
        params: JSON.stringify(params),
        status: "ERR",
        latencyMs: Date.now() - started,
        response: msg,
      });
      setStatusMsg({ tone: "err", text: `${deviceLabel} · ${actionLabel} thất bại: ${msg}` });
    } finally {
      setBusyTag(null);
    }
  };

  const handleEmergencyLights = async () => {
    if (!registry.streetlight) return;
    setManualLampOn(true);
    setManualBrightness(100);
    await executeRpc(
      "emg-light",
      "light",
      registry.streetlight.name,
      "setLight",
      { mode: "MANUAL", on: true, brightness: 100 },
      () => client.rpc.setLight(registry.streetlight!.id.id, { mode: "MANUAL", on: true, brightness: 100 })
    );
  };

  const handleEmergencyGate = async () => {
    if (!registry.parking) return;
    await executeRpc(
      "emg-gate",
      "parking",
      registry.parking.name,
      "setGate",
      { mode: "MANUAL", action: "EMERGENCY_OPEN" },
      () => client.rpc.setGate(registry.parking!.id.id, { mode: "MANUAL", action: "EMERGENCY_OPEN" })
    );
  };

  const handleEmergencyMute = useCallback(async () => {
    if (!registry.environment) return;
    await executeRpc(
      "emg-mute",
      "env",
      registry.environment.name,
      "setAlarm",
      { action: "MUTE" },
      () => client.rpc.setAlarm(registry.environment!.id.id, { action: "MUTE" })
    );
  }, [client, registry.environment]);

  const handleRestoreAllAuto = async () => {
    setBusyTag("emg-auto");
    const started = Date.now();
    const results = await client.rpc.restoreAutoMode({
      streetlightId: registry.streetlight?.id.id,
      parkingId: registry.parking?.id.id,
      environmentId: registry.environment?.id.id,
    });
    const labels = [
      registry.streetlight?.name,
      registry.parking?.name,
      registry.environment?.name,
    ].filter((x): x is string => Boolean(x));

    results.forEach((res, idx) => {
      if (res.status === "fulfilled") {
        appendLog({
          timestamp: res.value.timestamp,
          deviceName: labels[idx] ?? res.value.deviceId,
          method: res.value.method,
          params: JSON.stringify(res.value.params),
          status: "OK",
          latencyMs: res.value.latencyMs,
          response: formatRpcResponseSummary(res.value.method, res.value.response),
        });
      } else {
        appendLog({
          timestamp: Date.now(),
          deviceName: labels[idx] ?? "unknown",
          method: "restoreAutoMode",
          params: "{}",
          status: "ERR",
          latencyMs: Date.now() - started,
          response: res.reason instanceof Error ? res.reason.message : String(res.reason),
        });
      }
    });
    setStatusMsg({ tone: "ok", text: "Đã khôi phục chế độ tự động cho toàn hệ thống." });
    setBusyTag(null);
  };

  const handleExportCsv = useCallback(async () => {
    if (rpcLogs.length === 0) return;
    const csv = buildRpcLogCsv(rpcLogs);
    const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
    const result = await exportCsvFile(`smartcity-rpc-log-${stamp}.csv`, csv);
    if (!result.canceled && result.filePath) {
      setStatusMsg({ tone: "ok", text: `Đã xuất CSV: ${result.filePath}` });
    }
  }, [rpcLogs]);

  const handleClearLogs = useCallback(() => {
    setRpcLogs([]);
  }, []);

  const handleAckAlarm = useCallback(
    async (alarmId: string) => {
      setBusyTag(`ack-${alarmId}`);
      try {
        await client.alarms.ackAlarm(alarmId);
        await refreshAlarms();
      } finally {
        setBusyTag(null);
      }
    },
    [client, refreshAlarms]
  );

  const handleClearAlarm = useCallback(
    async (alarmId: string) => {
      setBusyTag(`clr-${alarmId}`);
      try {
        await client.alarms.clearAlarm(alarmId);
        await refreshAlarms();
      } finally {
        setBusyTag(null);
      }
    },
    [client, refreshAlarms]
  );

  const handleExportCsvClick = useCallback(() => {
    void handleExportCsv();
  }, [handleExportCsv]);

  const handleAckAlarmClick = useCallback(
    (alarmId: string) => {
      void handleAckAlarm(alarmId);
    },
    [handleAckAlarm]
  );

  const handleClearAlarmClick = useCallback(
    (alarmId: string) => {
      void handleClearAlarm(alarmId);
    },
    [handleClearAlarm]
  );

  const connectedText =
    transport === "websocket"
      ? "WebSocket trực tiếp"
      : transport === "polling"
        ? client.baseUrl.includes("demo.smartcity.local")
          ? "Chế độ Demo mô phỏng"
          : "REST polling 2s"
        : "Đang kết nối...";

  const anyBusy = busyTag !== null;
  const demoMode = isDemoClient(client);

  const gatewayHealth = useMemo<GatewayHealthSummary | undefined>(() => {
    if (!environment || environment.uptimeSec === undefined) return undefined;
    return {
      wifiRssi: environment.wifiRssi,
      uptimeSec: environment.uptimeSec,
      freeHeapKb: environment.freeHeapKb,
      mqttReconnects: environment.mqttReconnects,
      bufferedCount: environment.bufferedCount,
      sensorFault: environment.sensorFault,
      faultDetail: environment.faultDetail,
    };
  }, [
    environment?.wifiRssi,
    environment?.uptimeSec,
    environment?.freeHeapKb,
    environment?.mqttReconnects,
    environment?.bufferedCount,
    environment?.sensorFault,
    environment?.faultDetail,
  ]);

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

  // Load persisted active City Operating Mode
  useEffect(() => {
    let alive = true;
    if (!registry.environment) return;
    void getActiveCityScene(client, registry)
      .then((saved) => {
        if (alive && saved) setActiveScene(saved.sceneId);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [client, registry]);

  // Sync Electron System Tray & fire chime + OS notification on new CRITICAL alarm
  useEffect(() => {
    const criticalAlarms = activeAlarms.filter((a) => a.severity === "CRITICAL");
    void window.desktopApi?.updateTray?.({
      activeCount: activeAlarms.length,
      criticalCount: criticalAlarms.length,
    });

    if (!alarmsInitializedRef.current) {
      for (const a of criticalAlarms) seenCriticalIdsRef.current.add(a.id.id);
      alarmsInitializedRef.current = true;
      return;
    }

    const newlyCritical = criticalAlarms.filter((a) => !seenCriticalIdsRef.current.has(a.id.id));
    if (newlyCritical.length > 0) {
      for (const a of newlyCritical) seenCriticalIdsRef.current.add(a.id.id);
      if (soundEnabled) playCriticalChime();
      const first = newlyCritical[0];
      void window.desktopApi?.notify?.({
        title: "Cảnh báo khẩn cấp · SmartCity",
        body: `${formatAlarmTypeLabel(first.type)} (${formatDeviceLabel(first.originatorName)})`,
        urgency: "critical",
      });
    }
  }, [activeAlarms, soundEnabled]);

  // Handle Electron System Tray menu actions
  useEffect(() => {
    const unsubscribe = window.desktopApi?.onTrayAction?.((action) => {
      if (action === "mute_alarm") {
        void handleEmergencyMute();
      } else if (action === "refresh") {
        void refreshDevices();
      }
    });
    return () => {
      unsubscribe?.();
    };
  }, [handleEmergencyMute, refreshDevices]);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inInput = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA");

      if (event.key === "F5") {
        event.preventDefault();
        void refreshDevices();
        return;
      }

      if (event.ctrlKey && !event.altKey) {
        if (event.key === "1") {
          event.preventDefault();
          setFocusedPanel("light");
          lightCardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } else if (event.key === "2") {
          event.preventDefault();
          setFocusedPanel("parking");
          parkingCardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } else if (event.key === "3") {
          event.preventDefault();
          setFocusedPanel("env");
          envCardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        } else if (event.key.toLowerCase() === "e") {
          event.preventDefault();
          setConfirmEvacOpen(true);
        } else if (event.key.toLowerCase() === "m") {
          event.preventDefault();
          void handleEmergencyMute();
        }
        return;
      }

      if (event.key === "?" && !inInput) {
        event.preventDefault();
        setShortcutsOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleEmergencyMute, refreshDevices]);

  const executeCityScene = async (sceneId: CitySceneId, confirm = false) => {
    setBusyTag(`scene-${sceneId}`);
    setStatusMsg(null);
    try {
      const res = await applyCityScene(client, registry, sceneId, {
        confirm,
        actor: user.email,
      });
      const nowTs = Date.now();
      for (const action of res.appliedActions) {
        appendLog({
          timestamp: nowTs,
          deviceName: "SYSTEM_AUTO",
          method: sceneId,
          params: "{}",
          status: "OK",
          latencyMs: 0,
          response: action,
        });
      }
      for (const fail of res.failedActions) {
        appendLog({
          timestamp: nowTs,
          deviceName: "SYSTEM_AUTO",
          method: sceneId,
          params: "{}",
          status: "ERR",
          latencyMs: 0,
          response: fail,
        });
      }
      if (res.ok || res.partial) {
        setActiveScene(sceneId);
        await Promise.all([
          refreshAlarms(),
          ...coreDeviceIds.map(async (id) => {
            const map = await client.telemetry.getLatest(id);
            setRawTelemetry((prev) => ({
              ...prev,
              [id]: mergeTelemetry(prev[id] ?? {}, map),
            }));
          }),
        ]);
      }
      setStatusMsg({ tone: res.ok ? "ok" : res.partial ? "warn" : "err", text: res.summary });
    } catch (err) {
      setStatusMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Không thể chuyển chế độ vận hành đô thị.",
      });
    } finally {
      setBusyTag(null);
    }
  };

  const loadHubDiagnostics = async () => {
    if (!registry.environment) return;
    setDiagOpen(true);
    setDiagLoading(true);
    setDiagError(null);
    try {
      const res = await client.rpc.getDiagnostics(registry.environment.id.id);
      if (res.response.ok) {
        setDiagData(res.response);
      } else {
        setDiagError(res.response.error ?? "Thiết bị không phản hồi dữ liệu chẩn đoán.");
      }
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : "Không thể kết nối tới bộ điều khiển trung tâm.");
    } finally {
      setDiagLoading(false);
    }
  };

  const handleRebootHub = async () => {
    if (!registry.environment) return;
    setRebooting(true);
    setStatusMsg(null);
    try {
      const res = await client.rpc.rebootDevice(registry.environment.id.id, { confirm: true });
      setRebootOpen(false);
      appendLog({
        timestamp: Date.now(),
        deviceName: registry.environment.name,
        method: "rebootDevice",
        params: JSON.stringify({ confirm: true }),
        status: res.response.ok ? "OK" : "ERR",
        latencyMs: res.latencyMs,
        response: formatRpcResponseSummary("rebootDevice", res.response),
      });
      setStatusMsg({
        tone: res.response.ok ? "ok" : "err",
        text: formatRpcResponseSummary("rebootDevice", res.response),
      });
    } catch (err) {
      setStatusMsg({
        tone: "err",
        text: `Khởi động lại thất bại: ${err instanceof Error ? err.message : "Lỗi kết nối"}`,
      });
    } finally {
      setRebooting(false);
    }
  };

  const handleRunScenario = async (scenarioId: DemoScenarioId) => {
    setBusyTag(`sc-${scenarioId}`);
    try {
      const res = triggerDemoScenario(client, scenarioId);
      const nowTs = Date.now();
      for (const action of res.orchestratedActions) {
        appendLog({
          timestamp: nowTs,
          deviceName: "SYSTEM_AUTO",
          method: scenarioId,
          params: "{}",
          status: "OK",
          latencyMs: 12,
          response: action,
        });
      }
      await Promise.all([
        refreshAlarms(),
        ...coreDeviceIds.map(async (id) => {
          const map = await client.telemetry.getLatest(id);
          setRawTelemetry((prev) => ({
            ...prev,
            [id]: mergeTelemetry(prev[id] ?? {}, map),
          }));
        }),
      ]);
      setStatusMsg({ tone: "ok", text: res.summary });
    } catch (err) {
      setStatusMsg({
        tone: "err",
        text: err instanceof Error ? err.message : "Không thể kích hoạt kịch bản demo.",
      });
    } finally {
      setBusyTag(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-light-surface text-light-on-surface lg:h-screen lg:overflow-hidden">
      {/* Top Command & Emergency Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-4 border-b border-light-outline-variant bg-light-surface-container-lowest px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-3.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-light-inverse-surface text-light-inverse-on-surface">
              <Terminal className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <span className="block text-sm font-semibold text-light-on-surface">
                Trung tâm Điều khiển
              </span>
              <span className="text-[11px] text-light-on-surface-variant">{connectedText}</span>
            </div>
          </div>

          <StatusBadge
            label={activeAlarms.length > 0 ? `${activeAlarms.length} cảnh báo mở` : "Hệ thống sẵn sàng"}
            variant={activeAlarms.length > 0 ? "warning" : "success"}
            dot
          />
          <StatusBadge
            label={`An toàn ${cityMetrics.safetyScore}/100`}
            variant={
              cityMetrics.safetyLevel === "critical"
                ? "error"
                : cityMetrics.safetyLevel === "warning"
                  ? "warning"
                  : "success"
            }
          />
        </div>

        {/* Emergency Master Override Toolbar */}
        <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Tác vụ khẩn cấp">
          <button
            type="button"
            disabled={anyBusy || !registry.streetlight}
            onClick={() => void handleEmergencyLights()}
            className={`inline-flex items-center gap-1.5 rounded-lg bg-light-primary px-3 py-1.5 text-xs font-medium text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-50 ${LIGHT_FOCUS}`}
          >
            {busyTag === "emg-light" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lightbulb className="h-3.5 w-3.5" />}
            <span>Bật đèn</span>
          </button>

          <button
            type="button"
            disabled={anyBusy || !registry.parking}
            onClick={() => void handleEmergencyGate()}
            className={`inline-flex items-center gap-1.5 rounded-lg bg-light-error px-3 py-1.5 text-xs font-medium text-light-on-error transition-opacity hover:opacity-90 disabled:opacity-50 ${LIGHT_FOCUS}`}
          >
            {busyTag === "emg-gate" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AlertTriangle className="h-3.5 w-3.5" />}
            <span>Mở rào khẩn</span>
          </button>

          <button
            type="button"
            disabled={anyBusy || !registry.environment}
            onClick={() => void handleEmergencyMute()}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-low px-3 py-1.5 text-xs font-medium text-light-on-surface transition-colors hover:bg-light-surface-container disabled:opacity-50 ${LIGHT_FOCUS}`}
          >
            {busyTag === "emg-mute" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span>Tắt còi</span>
          </button>

          <button
            type="button"
            disabled={anyBusy}
            onClick={() => void handleRestoreAllAuto()}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 text-xs font-medium text-light-on-surface transition-colors hover:bg-light-surface-container-low disabled:opacity-50 ${LIGHT_FOCUS}`}
          >
            {busyTag === "emg-auto" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
            <span>Tự động</span>
          </button>

          <div className="ml-1 flex items-center gap-1 border-l border-light-outline-variant pl-2.5">
            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              title={soundEnabled ? "Tắt âm báo khẩn cấp" : "Bật âm báo khẩn cấp"}
              aria-label={soundEnabled ? "Tắt âm báo khẩn cấp" : "Bật âm báo khẩn cấp"}
              aria-pressed={soundEnabled}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface ${LIGHT_FOCUS}`}
            >
              {soundEnabled ? <Bell className="h-3.5 w-3.5 text-light-primary" /> : <BellOff className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              disabled={!registry.environment}
              onClick={() => void loadHubDiagnostics()}
              title="Chẩn đoán hub ESP32"
              aria-label="Chẩn đoán hub ESP32"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface disabled:opacity-50 ${LIGHT_FOCUS}`}
            >
              <Activity className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!registry.environment}
              onClick={() => setRebootOpen(true)}
              title="Khởi động lại hub ESP32"
              aria-label="Khởi động lại hub ESP32"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:border-light-error/40 hover:bg-light-error-container hover:text-light-on-error-container disabled:opacity-50 ${LIGHT_FOCUS}`}
            >
              <Power className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              title="Phím tắt bàn phím (?)"
              aria-label="Phím tắt bàn phím"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface ${LIGHT_FOCUS}`}
            >
              <Keyboard className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void refreshDevices()}
              disabled={loading}
              title="Làm mới thiết bị (F5)"
              aria-label="Làm mới thiết bị"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface disabled:opacity-50 ${LIGHT_FOCUS}`}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              title="Đăng xuất"
              aria-label="Đăng xuất"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant hover:border-light-error/40 hover:bg-light-error-container hover:text-light-on-error-container ${LIGHT_FOCUS}`}
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* High-Contrast Top Alert Notification Bar */}
      {showTopAlert && topAlarm && (
        <div
          role="alert"
          aria-live="assertive"
          className={`flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-5 py-2.5 ${
            isCriticalBanner
              ? "border-light-error bg-light-error text-light-on-error"
              : "border-light-primary bg-light-primary text-light-on-primary"
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5 text-sm font-semibold">
            <span className="relative flex h-2.5 w-2.5 shrink-0" aria-hidden="true">
              {isCriticalBanner && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
              )}
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
            </span>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {isCriticalBanner ? "KHẨN CẤP" : "CẢNH BÁO"} · {formatAlarmTypeLabel(topAlarm.type)} —{" "}
              {formatDeviceLabel(topAlarm.originatorName)}
            </span>
            {activeAlarms.length > 1 && (
              <span className="tabular-nums shrink-0 rounded-full bg-white/20 px-2 py-0.5 font-mono text-[11px] font-medium text-white">
                +{activeAlarms.length - 1}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {topAlarm.status === "ACTIVE_UNACK" && (
              <button
                type="button"
                disabled={anyBusy}
                onClick={() => {
                  void handleAckAlarm(topAlarm.id.id);
                  setDismissedAlarmId(topAlarm.id.id);
                }}
                className="rounded-sm bg-white px-3 py-1 text-xs font-semibold text-light-on-surface hover:opacity-90 disabled:opacity-60"
              >
                Xác nhận
              </button>
            )}
            {isCriticalBanner && (
              <button
                type="button"
                disabled={anyBusy || !registry.environment}
                onClick={() => void handleEmergencyMute()}
                className="rounded-sm border border-white/40 bg-white/10 px-3 py-1 text-xs font-medium text-white hover:bg-white/20 disabled:opacity-50"
              >
                Tắt còi
              </button>
            )}
            <button
              type="button"
              onClick={() => setDockTab("alarms")}
              className="rounded-sm border border-white/40 bg-white/10 px-3 py-1 text-xs font-medium text-white hover:bg-white/20"
            >
              Xem
            </button>
            <button
              type="button"
              onClick={() => setDismissedAlarmId(topAlarm.id.id)}
              aria-label="Ẩn thông báo cảnh báo"
              title="Ẩn thông báo"
              className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-white/90 hover:bg-white/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Floating Top-Center Toast Feedback */}
      {statusMsg && (
        <div
          role={statusMsg.tone === "err" ? "alert" : "status"}
          className={`fixed left-1/2 top-16 z-40 flex max-w-[90vw] -translate-x-1/2 items-center gap-2.5 rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            statusMsg.tone === "ok"
              ? "border-success/40 bg-success text-white"
              : statusMsg.tone === "warn"
                ? "border-warning/40 bg-warning text-white"
                : "border-light-error bg-light-error text-light-on-error"
          }`}
        >
          {statusMsg.tone === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span className="truncate">{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            aria-label="Đóng thông báo"
            className="shrink-0 opacity-90 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main 8/4 Split */}
      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        {/* Left 8 Columns: 3-Subsystem Control Matrix */}
        <section
          aria-label="Điều khiển thiết bị"
          className="flex flex-col gap-5 p-5 lg:col-span-8 lg:overflow-y-auto lg:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold tracking-[-0.01em] text-light-on-surface">
              Thiết bị
            </h1>
          </div>

          {/* City Operating Modes Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Sliders className="h-3.5 w-3.5 text-light-primary" />
              <span className="text-xs font-semibold text-light-on-surface">
                Chế độ
              </span>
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
                const cls =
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
                    disabled={anyBusy}
                    title={scene.description}
                    aria-pressed={isCurrent}
                    onClick={() =>
                      scene.requiresConfirm
                        ? setConfirmEvacOpen(true)
                        : void executeCityScene(scene.id, false)
                    }
                    className={`rounded-sm border px-2.5 py-1 text-xs font-medium transition-opacity disabled:opacity-50 ${LIGHT_FOCUS} ${cls}`}
                  >
                    {scene.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {demoMode && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2.5">
              <span className="text-xs font-semibold text-light-on-surface">
                Mô phỏng
              </span>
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
                      disabled={anyBusy}
                      title={sc.description}
                      onClick={() => void handleRunScenario(sc.id)}
                      className={`rounded-sm border px-2.5 py-1 text-xs font-medium transition-opacity disabled:opacity-50 ${LIGHT_FOCUS} ${cls}`}
                    >
                      {sc.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 3 Equal-Height Subsystem Cards */}
          <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-3">
            {/* Panel 1: Đèn đường */}
            <article
              ref={lightCardRef}
              className={`flex h-full flex-col justify-between gap-4 rounded-xl border bg-light-surface-container-lowest p-4 transition-colors ${
                focusedPanel === "light" ? "border-light-primary ring-2 ring-light-primary/20" : "border-light-outline-variant"
              }`}
            >
              <div className="flex flex-col gap-4">
                <header className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-light-on-surface">Đèn đường</h2>
                    <span className="text-xs text-light-on-surface-variant">Khu A</span>
                  </div>
                  <StatusBadge
                    label={streetlight?.lampOn ? `Bật ${streetlight.brightness}%` : "Đang tắt"}
                    variant={streetlight?.lampOn ? "warning" : "success"}
                  />
                </header>

                <div className="grid grid-cols-2 gap-2 rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3">
                  <div>
                    <span className="block text-[11px] text-light-on-surface-variant">Ánh sáng</span>
                    <span className="tabular-nums text-lg font-semibold text-light-on-surface">
                      {streetlight ? `${streetlight.lux.toFixed(0)} lux` : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-light-on-surface-variant">Chuyển động</span>
                    <span className="text-sm font-semibold text-light-on-surface">
                      {streetlight ? (streetlight.motion ? "Có người" : "Không có") : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-light-on-surface-variant">Công suất</span>
                    <span className="tabular-nums font-mono text-xs font-semibold text-light-on-surface">
                      {streetlight?.powerWatts !== undefined ? `${streetlight.powerWatts.toFixed(1)} W` : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-light-on-surface-variant">Tiết kiệm</span>
                    <span className="tabular-nums font-mono text-xs font-semibold text-success">
                      {streetlight?.energySavedWh !== undefined ? `${streetlight.energySavedWh.toFixed(2)} Wh` : "—"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-light-on-surface">Chế độ</span>
                    <SegmentedControl
                      ariaLabel="Chế độ đèn đường"
                      options={[
                        { id: "AUTO", label: "Tự động" },
                        { id: "MANUAL", label: "Thủ công" },
                      ]}
                      value={streetlight?.mode === "MANUAL" ? "MANUAL" : "AUTO"}
                      onChange={(next) => {
                        if (!registry.streetlight) return;
                        void executeRpc(
                          "l-mode",
                          "light",
                          registry.streetlight.name,
                          "setLight",
                          next === "AUTO"
                            ? { mode: "AUTO" }
                            : { mode: "MANUAL", on: manualLampOn, brightness: manualBrightness },
                          () =>
                            client.rpc.setLight(
                              registry.streetlight!.id.id,
                              next === "AUTO"
                                ? { mode: "AUTO" }
                                : { mode: "MANUAL", on: manualLampOn, brightness: manualBrightness }
                            )
                        );
                      }}
                    />
                  </div>

                  <label className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-light-on-surface">Độ sáng</span>
                      <span className="tabular-nums font-mono text-xs font-medium text-light-primary">
                        {manualBrightness}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={manualBrightness}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setManualBrightness(v);
                        setManualLampOn(v > 0);
                      }}
                      className={`h-2 w-full cursor-pointer rounded-full bg-light-surface-container-high accent-light-primary ${LIGHT_FOCUS}`}
                    />
                  </label>
                </div>
              </div>

              <footer className="flex items-center justify-between gap-2 border-t border-light-outline-variant pt-3">
                <button
                  type="button"
                  disabled={anyBusy || !registry.streetlight}
                  onClick={() =>
                    void executeRpc(
                      "l-apply",
                      "light",
                      registry.streetlight!.name,
                      "setLight",
                      { mode: "MANUAL", on: manualLampOn, brightness: manualBrightness },
                      () =>
                        client.rpc.setLight(registry.streetlight!.id.id, {
                          mode: "MANUAL",
                          on: manualLampOn,
                          brightness: manualBrightness,
                        })
                    )
                  }
                  className={`flex-1 rounded-lg bg-light-primary px-3 py-1.5 text-xs font-medium text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-50 ${LIGHT_FOCUS}`}
                >
                  {busyTag === "l-apply" ? "Đang gửi..." : "Áp dụng"}
                </button>
                <span className="tabular-nums shrink-0 font-mono text-[11px] text-light-on-surface-variant">
                  {latencies.light !== undefined ? `${latencies.light} ms` : "—"}
                </span>
              </footer>
            </article>

            {/* Panel 2: Bãi đỗ xe */}
            <article
              ref={parkingCardRef}
              className={`flex h-full flex-col justify-between gap-4 rounded-xl border bg-light-surface-container-lowest p-4 transition-colors ${
                focusedPanel === "parking" ? "border-light-primary ring-2 ring-light-primary/20" : "border-light-outline-variant"
              }`}
            >
              <div className="flex flex-col gap-4">
                <header className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-light-on-surface">Bãi đỗ xe</h2>
                    <span className="text-xs text-light-on-surface-variant">Cổng 1</span>
                  </div>
                  <StatusBadge
                    label={parking?.occupied ? "Đã có xe" : "Trống"}
                    variant={parking?.occupied ? "warning" : "success"}
                  />
                </header>

                <div className="grid grid-cols-2 gap-2 rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3">
                  <div>
                    <span className="block text-[11px] text-light-on-surface-variant">Khoảng cách</span>
                    <span className="tabular-nums text-lg font-semibold text-light-on-surface">
                      {parking ? `${parking.distanceCm.toFixed(1)} cm` : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-light-on-surface-variant">Rào chắn</span>
                    <span className="text-lg font-semibold text-light-on-surface">
                      {parking ? (parking.gateOpen ? "Đang mở" : "Đang đóng") : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-light-on-surface-variant">Lượt xe</span>
                    <span className="tabular-nums font-mono text-xs font-semibold text-light-on-surface">
                      {parking?.dailyVehicles !== undefined ? `${parking.dailyVehicles} lượt` : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-light-on-surface-variant">Đỗ TB</span>
                    <span className="tabular-nums font-mono text-xs font-semibold text-light-on-surface">
                      {parking?.avgDwellSec !== undefined ? formatDwell(parking.avgDwellSec) : "—"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={anyBusy || !registry.parking}
                      onClick={() =>
                        void executeRpc(
                          "p-open",
                          "parking",
                          registry.parking!.name,
                          "setGate",
                          { mode: "MANUAL", action: "OPEN" },
                          () => client.rpc.setGate(registry.parking!.id.id, { mode: "MANUAL", action: "OPEN" })
                        )
                      }
                      className={`rounded-lg bg-light-primary px-2.5 py-1.5 text-xs font-medium text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-50 ${LIGHT_FOCUS}`}
                    >
                      Mở rào
                    </button>
                    <button
                      type="button"
                      disabled={anyBusy || !registry.parking}
                      onClick={() =>
                        void executeRpc(
                          "p-close",
                          "parking",
                          registry.parking!.name,
                          "setGate",
                          { mode: "MANUAL", action: "CLOSE" },
                          () => client.rpc.setGate(registry.parking!.id.id, { mode: "MANUAL", action: "CLOSE" })
                        )
                      }
                      className={`rounded-lg border border-light-outline-variant bg-light-surface-container-low px-2.5 py-1.5 text-xs font-medium text-light-on-surface transition-colors hover:bg-light-surface-container disabled:opacity-50 ${LIGHT_FOCUS}`}
                    >
                      Đóng rào
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={anyBusy || !registry.parking}
                    onClick={() =>
                      void executeRpc(
                        "p-auto",
                        "parking",
                        registry.parking!.name,
                        "setGate",
                        { mode: "AUTO" },
                        () => client.rpc.setGate(registry.parking!.id.id, { mode: "AUTO" })
                      )
                    }
                    className={`w-full rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5 text-xs font-medium text-light-on-surface-variant transition-colors hover:bg-light-surface-container-low hover:text-light-on-surface disabled:opacity-50 ${LIGHT_FOCUS}`}
                  >
                    Về tự động
                  </button>
                </div>
              </div>

              <footer className="flex items-center justify-between gap-2 border-t border-light-outline-variant pt-3">
                <span className="truncate text-xs text-light-on-surface-variant">
                  {parking
                    ? parking.occupied
                      ? `Phát hiện xe ở ${parking.distanceCm.toFixed(1)} cm`
                      : `Góc rào chắn ${parking.gateAngle}°`
                    : "Chờ dữ liệu..."}
                </span>
                <span className="tabular-nums shrink-0 font-mono text-[11px] text-light-on-surface-variant">
                  {latencies.parking !== undefined ? `${latencies.parking} ms` : "—"}
                </span>
              </footer>
            </article>

            {/* Panel 3: Trạm môi trường */}
            <article
              ref={envCardRef}
              className={`flex h-full flex-col justify-between gap-4 rounded-xl border bg-light-surface-container-lowest p-4 transition-colors ${
                focusedPanel === "env" ? "border-light-primary ring-2 ring-light-primary/20" : "border-light-outline-variant"
              }`}
            >
              <div className="flex flex-col gap-4">
                <header className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-light-on-surface">Trạm môi trường</h2>
                    <span className="text-xs text-light-on-surface-variant">Trung tâm</span>
                  </div>
                  <StatusBadge
                    label={
                      environment?.alarmActive
                        ? environment.buzzerMuted
                          ? "Đã tắt còi"
                          : "Báo động"
                        : "Bình thường"
                    }
                    variant={
                      environment?.alarmActive
                        ? environment.buzzerMuted
                          ? "warning"
                          : "error"
                        : "success"
                    }
                  />
                </header>

                <div className="grid grid-cols-2 gap-2 rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3">
                  <div>
                    <span className="block text-[11px] text-light-on-surface-variant">Nhiệt độ · Ẩm</span>
                    <span className="tabular-nums text-sm font-semibold text-light-on-surface">
                      {environment
                        ? `${environment.temperature.toFixed(1)}°C · ${environment.humidity.toFixed(0)}%`
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-light-on-surface-variant">Khí · Nước</span>
                    <span className="tabular-nums text-sm font-semibold text-light-on-surface">
                      {environment ? `${environment.aqi} · ${environment.waterLevelPct}%` : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-light-on-surface-variant">Bộ đệm</span>
                    <span className="tabular-nums font-mono text-xs font-semibold text-light-on-surface">
                      {environment?.bufferedCount ?? 0}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] text-light-on-surface-variant">Cảm biến</span>
                    <span
                      className={`text-xs font-semibold ${
                        environment?.sensorFault ? "text-warning" : "text-success"
                      }`}
                    >
                      {environment?.sensorFault ? "Có lỗi phần cứng" : "Ổn định"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={anyBusy || !registry.environment}
                      onClick={() =>
                        void executeRpc(
                          "e-mute",
                          "env",
                          registry.environment!.name,
                          "setAlarm",
                          { action: environment?.buzzerMuted ? "UNMUTE" : "MUTE" },
                          () =>
                            client.rpc.setAlarm(registry.environment!.id.id, {
                              action: environment?.buzzerMuted ? "UNMUTE" : "MUTE",
                            })
                        )
                      }
                      className={`inline-flex items-center justify-center gap-1 rounded-lg border border-light-outline-variant bg-light-surface-container-low px-2 py-1.5 text-xs font-medium text-light-on-surface hover:bg-light-surface-container disabled:opacity-50 ${LIGHT_FOCUS}`}
                    >
                      {environment?.buzzerMuted ? (
                        <>
                          <Volume2 className="h-3.5 w-3.5" /> Bật còi
                        </>
                      ) : (
                        <>
                          <VolumeX className="h-3.5 w-3.5" /> Tắt còi
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={anyBusy || !registry.environment}
                      onClick={() =>
                        void executeRpc(
                          "e-test",
                          "env",
                          registry.environment!.name,
                          "setAlarm",
                          { action: "TEST" },
                          () => client.rpc.setAlarm(registry.environment!.id.id, { action: "TEST" })
                        )
                      }
                      className={`rounded-lg border border-light-outline-variant bg-light-surface-container-low px-2 py-1.5 text-xs font-medium text-light-on-surface hover:bg-light-surface-container disabled:opacity-50 ${LIGHT_FOCUS}`}
                    >
                      Thử còi
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={anyBusy || !registry.environment}
                    onClick={() =>
                      void executeRpc(
                        "e-lcd",
                        "env",
                        registry.environment!.name,
                        "setLcdPage",
                        { page: "NEXT" },
                        () => client.rpc.setLcdPage(registry.environment!.id.id, { page: "NEXT" })
                      )
                    }
                    className={`w-full rounded-lg bg-light-primary px-2.5 py-1.5 text-xs font-medium text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-50 ${LIGHT_FOCUS}`}
                  >
                    Đổi LCD
                  </button>
                </div>
              </div>

              <footer className="flex items-center justify-between gap-2 border-t border-light-outline-variant pt-3">
                <span className="text-xs text-light-on-surface-variant">
                  Màn hình trang {environment?.lcdPage ?? 0}
                </span>
                <span className="tabular-nums shrink-0 font-mono text-[11px] text-light-on-surface-variant">
                  {latencies.env !== undefined ? `${latencies.env} ms` : "—"}
                </span>
              </footer>
            </article>
          </div>
        </section>

        {/* Right 4 Columns: Sticky Obsidian Activity Log & Alarms */}
        <ActivityDock
          dockTab={dockTab}
          onDockTabChange={setDockTab}
          rpcLogs={rpcLogs}
          activeAlarms={activeAlarms}
          anyBusy={anyBusy}
          userEmail={user.email}
          gatewayHealth={gatewayHealth}
          onExportCsv={handleExportCsvClick}
          onClearLogs={handleClearLogs}
          onAckAlarm={handleAckAlarmClick}
          onClearAlarm={handleClearAlarmClick}
        />
      </main>
      {/* Emergency Evacuation Confirmation Modal */}
      <ModalDialog
        open={confirmEvacOpen}
        title="Sơ tán khẩn cấp?"
        onClose={() => setConfirmEvacOpen(false)}
      >
        <p className="text-sm text-light-on-surface-variant">
          Mở rào 90°, bật đèn 100% và bật còi cảnh báo.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setConfirmEvacOpen(false)}
            className={`rounded-lg border border-light-outline-variant px-4 py-2 text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low ${LIGHT_FOCUS}`}
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={anyBusy}
            onClick={() => {
              setConfirmEvacOpen(false);
              void executeCityScene("emergency_evac", true);
            }}
            className={`rounded-lg bg-light-error px-4 py-2 text-xs font-semibold text-light-on-error hover:opacity-90 disabled:opacity-60 ${LIGHT_FOCUS}`}
          >
            Xác nhận sơ tán
          </button>
        </div>
      </ModalDialog>

      {/* Hub Diagnostics Modal */}
      <ModalDialog
        open={diagOpen}
        title="Chẩn đoán bộ điều khiển trung tâm"
        subtitle="ESP32 Gateway · Kiểm tra phần cứng & kết nối"
        onClose={() => setDiagOpen(false)}
      >
        {diagLoading ? (
          <div className="flex items-center justify-center py-6 text-sm text-light-on-surface-variant">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-light-primary" />
            Đang lấy thông số chẩn đoán...
          </div>
        ) : diagError ? (
          <p className="rounded-lg border border-light-error/30 bg-light-error-container px-3 py-2 text-xs text-light-on-error-container">
            {diagError}
          </p>
        ) : diagData ? (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-2.5">
                <span className="block text-[11px] text-light-on-surface-variant">Phiên bản</span>
                <span className="font-mono font-semibold">{diagData.firmwareVersion ?? "—"}</span>
              </div>
              <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-2.5">
                <span className="block text-[11px] text-light-on-surface-variant">Hoạt động</span>
                <span className="tabular-nums font-mono font-semibold">
                  {diagData.uptimeSec !== undefined ? formatUptime(diagData.uptimeSec) : "—"}
                </span>
              </div>
              <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-2.5">
                <span className="block text-[11px] text-light-on-surface-variant">Wi-Fi · Bộ nhớ</span>
                <span className="tabular-nums font-mono font-semibold">
                  {diagData.wifiRssi ?? 0} dBm · {diagData.freeHeapKb ?? 0} KB
                </span>
              </div>
              <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-2.5">
                <span className="block text-[11px] text-light-on-surface-variant">Bộ đệm · NTP</span>
                <span className="tabular-nums font-mono font-semibold">
                  {diagData.bufferedCount ?? 0} · {diagData.ntpSynced ? "Đồng bộ" : "Chưa"}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-light-outline-variant bg-light-surface-container-low px-3 py-2">
              <span className="text-light-on-surface-variant">Cảm biến</span>
              <StatusBadge
                label={formatSensorFaultLabel(diagData.faultDetail)}
                variant={diagData.sensorFault ? "warning" : "success"}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-light-outline-variant bg-light-surface-container-low px-3 py-2">
              <span className="text-light-on-surface-variant">Kết nối MQTT</span>
              <StatusBadge
                label={diagData.mqttTls ? `TLS ${diagData.mqttPort ?? 8883}` : `TCP ${diagData.mqttPort ?? 1883}`}
                variant={diagData.mqttTls ? "success" : "neutral"}
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => void loadHubDiagnostics()}
                className={`rounded-lg border border-light-outline-variant px-3 py-1.5 text-xs font-semibold hover:bg-light-surface-container-low ${LIGHT_FOCUS}`}
              >
                Kiểm tra lại
              </button>
              <button
                type="button"
                onClick={() => setDiagOpen(false)}
                className={`rounded-lg bg-light-primary px-4 py-1.5 text-xs font-semibold text-light-on-primary hover:bg-light-primary-container ${LIGHT_FOCUS}`}
              >
                Đóng
              </button>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      {/* Hub Reboot Confirmation Modal */}
      <ModalDialog
        open={rebootOpen}
        title="Khởi động lại hub?"
        onClose={() => setRebootOpen(false)}
      >
        <p className="text-sm text-light-on-surface-variant">
          Tự động lưu NVS trước khi khởi động lại ESP32.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setRebootOpen(false)}
            className={`rounded-lg border border-light-outline-variant px-4 py-2 text-xs font-semibold hover:bg-light-surface-container-low ${LIGHT_FOCUS}`}
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={rebooting}
            onClick={() => void handleRebootHub()}
            className={`rounded-lg bg-light-error px-4 py-2 text-xs font-semibold text-light-on-error hover:opacity-90 disabled:opacity-60 ${LIGHT_FOCUS}`}
          >
            {rebooting ? "Đang gửi..." : "Khởi động lại"}
          </button>
        </div>
      </ModalDialog>

      {/* Keyboard Shortcuts Cheat Sheet Modal */}
      <ModalDialog
        open={shortcutsOpen}
        title="Phím tắt"
        onClose={() => setShortcutsOpen(false)}
      >
        <div className="space-y-2 text-xs">
          {[
            { key: "Ctrl + 1 / 2 / 3", desc: "Chuyển nhanh tới Đèn đường / Bãi đỗ xe / Môi trường" },
            { key: "Ctrl + E", desc: "Mở xác nhận Sơ tán khẩn cấp" },
            { key: "Ctrl + M", desc: "Tắt nhanh còi báo động" },
            { key: "F5", desc: "Làm mới dữ liệu thiết bị & cảnh báo" },
            { key: "?", desc: "Mở bảng phím tắt này" },
          ].map((row) => (
            <div
              key={row.key}
              className="flex items-center justify-between gap-3 rounded-lg border border-light-outline-variant bg-light-surface-container-low px-3 py-2"
            >
              <span className="text-light-on-surface">{row.desc}</span>
              <kbd className="shrink-0 rounded-sm border border-light-outline-variant bg-light-surface-container-lowest px-2 py-0.5 font-mono text-[11px] font-semibold text-light-primary">
                {row.key}
              </kbd>
            </div>
          ))}
        </div>
      </ModalDialog>
    </div>
  );
}
