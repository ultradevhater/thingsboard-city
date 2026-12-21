import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lightbulb,
  Loader2,
  LogOut,
  RefreshCw,
  RotateCcw,
  Terminal,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  DEMO_SCENARIOS,
  formatActionLabel,
  formatAlarmTypeLabel,
  formatDeviceLabel,
  formatRpcResponseSummary,
  isDemoClient,
  parseEnvironmentTelemetry,
  parseParkingTelemetry,
  parseStreetlightTelemetry,
  triggerDemoScenario,
  type DemoScenarioId,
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
import { SegmentedControl, StatusBadge } from "./ui";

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
              Nhật ký hoạt động
            </h2>
            <span className="text-xs text-dark-on-surface-variant">Cập nhật trực tiếp</span>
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
              Chưa có lệnh RPC nào được gửi. Bấm điều khiển thiết bị bên trái để ghi nhận độ trễ thực tế.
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
        <div className="shrink-0 border-t border-dark-outline-variant bg-dark-surface-container-low px-5 py-2.5 font-mono text-[11px] text-dark-on-surface-variant">
          <div className="flex items-center justify-between gap-2 tabular-nums">
            <span>Wi-Fi {gatewayHealth.wifiRssi ?? 0} dBm</span>
            <span>Hoạt động {formatUptime(gatewayHealth.uptimeSec)}</span>
            <span>Bộ nhớ {gatewayHealth.freeHeapKb ?? 0} KB</span>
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
  const [statusMsg, setStatusMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  // Per-subsystem last RPC latency (ms)
  const [latencies, setLatencies] = useState<{ light?: number; parking?: number; env?: number }>({});

  // Streetlight manual controls
  const [manualBrightness, setManualBrightness] = useState(80);
  const [manualLampOn, setManualLampOn] = useState(true);

  // Right Obsidian dock
  const [dockTab, setDockTab] = useState<"logs" | "alarms">("logs");
  const [rpcLogs, setRpcLogs] = useState<RpcLogEntry[]>([]);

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

  const handleEmergencyMute = async () => {
    if (!registry.environment) return;
    await executeRpc(
      "emg-mute",
      "env",
      registry.environment.name,
      "setAlarm",
      { action: "MUTE" },
      () => client.rpc.setAlarm(registry.environment!.id.id, { action: "MUTE" })
    );
  };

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
    };
  }, [environment?.wifiRssi, environment?.uptimeSec, environment?.freeHeapKb, environment?.mqttReconnects]);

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
            <span>Bật toàn bộ đèn</span>
          </button>

          <button
            type="button"
            disabled={anyBusy || !registry.parking}
            onClick={() => void handleEmergencyGate()}
            className={`inline-flex items-center gap-1.5 rounded-lg bg-light-error px-3 py-1.5 text-xs font-medium text-light-on-error transition-opacity hover:opacity-90 disabled:opacity-50 ${LIGHT_FOCUS}`}
          >
            {busyTag === "emg-gate" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <AlertTriangle className="h-3.5 w-3.5" />}
            <span>Mở khẩn cấp rào chắn</span>
          </button>

          <button
            type="button"
            disabled={anyBusy || !registry.environment}
            onClick={() => void handleEmergencyMute()}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-low px-3 py-1.5 text-xs font-medium text-light-on-surface transition-colors hover:bg-light-surface-container disabled:opacity-50 ${LIGHT_FOCUS}`}
          >
            {busyTag === "emg-mute" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span>Tắt tất cả còi</span>
          </button>

          <button
            type="button"
            disabled={anyBusy}
            onClick={() => void handleRestoreAllAuto()}
            className={`inline-flex items-center gap-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-3 py-1.5 text-xs font-medium text-light-on-surface transition-colors hover:bg-light-surface-container-low disabled:opacity-50 ${LIGHT_FOCUS}`}
          >
            {busyTag === "emg-auto" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
            <span>Về tự động</span>
          </button>

          <div className="ml-1 flex items-center gap-1 border-l border-light-outline-variant pl-2.5">
            <button
              type="button"
              onClick={() => void refreshDevices()}
              disabled={loading}
              title="Làm mới thiết bị"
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

      {/* Main 8/4 Split */}
      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        {/* Left 8 Columns: 3-Subsystem Control Matrix */}
        <section
          aria-label="Điều khiển thiết bị"
          className="flex flex-col gap-5 p-5 lg:col-span-8 lg:overflow-y-auto lg:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold tracking-[-0.01em] text-light-on-surface">
              Điều khiển thiết bị
            </h1>
            <span className="tabular-nums font-mono text-xs text-light-on-surface-variant">
              Cập nhật mỗi 2 giây
            </span>
          </div>

          {demoMode && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-light-outline-variant bg-light-surface-container-lowest px-4 py-2.5">
              <span className="text-xs font-semibold text-light-on-surface">
                Mô phỏng tình huống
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
                      {sc.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {statusMsg && (
            <div
              className={`flex items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium ${
                statusMsg.tone === "ok"
                  ? "border-success/30 bg-success-container text-on-success-container"
                  : "border-light-error/30 bg-light-error-container text-light-on-error-container"
              }`}
            >
              <span className="flex items-center gap-2">
                {statusMsg.tone === "ok" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                )}
                <span>{statusMsg.text}</span>
              </span>
              <button
                type="button"
                onClick={() => setStatusMsg(null)}
                className="text-[11px] font-semibold underline"
              >
                Đóng
              </button>
            </div>
          )}

          {/* 3 Equal-Height Subsystem Cards */}
          <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-3">
            {/* Panel 1: Đèn đường */}
            <article className="flex h-full flex-col justify-between gap-4 rounded-xl border border-light-outline-variant bg-light-surface-container-lowest p-4">
              <div className="flex flex-col gap-4">
                <header className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-light-on-surface">Đèn đường</h2>
                    <span className="text-xs text-light-on-surface-variant">Khu A · Đường chính</span>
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
                  {busyTag === "l-apply" ? "Đang gửi..." : "Cập nhật đèn"}
                </button>
                <span className="tabular-nums shrink-0 font-mono text-[11px] text-light-on-surface-variant">
                  {latencies.light !== undefined ? `${latencies.light} ms` : "—"}
                </span>
              </footer>
            </article>

            {/* Panel 2: Bãi đỗ xe */}
            <article className="flex h-full flex-col justify-between gap-4 rounded-xl border border-light-outline-variant bg-light-surface-container-lowest p-4">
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
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-xs font-medium text-light-on-surface">Điều khiển rào chắn</span>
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
            <article className="flex h-full flex-col justify-between gap-4 rounded-xl border border-light-outline-variant bg-light-surface-container-lowest p-4">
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
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-xs font-medium text-light-on-surface">Còi & Màn hình</span>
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
                    Đổi trang màn hình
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
    </div>
  );
}
