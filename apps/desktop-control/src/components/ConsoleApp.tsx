import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Download,
  Lightbulb,
  Loader2,
  LogOut,
  Monitor,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Terminal,
  Thermometer,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  parseEnvironmentTelemetry,
  parseParkingTelemetry,
  parseStreetlightTelemetry,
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

export function ConsoleApp({ client, user, onLogout }: ConsoleAppProps) {
  const [registry, setRegistry] = useState<SmartCityDeviceRegistry>(EMPTY_REGISTRY);
  const [rawTelemetry, setRawTelemetry] = useState<Record<string, TbTelemetryMap>>({});
  const [activeAlarms, setActiveAlarms] = useState<TbAlarm[]>([]);
  const [transport, setTransport] = useState<LiveTransportMode>("disconnected");
  const [loading, setLoading] = useState(true);
  const [busyTag, setBusyTag] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Streetlight manual controls
  const [manualBrightness, setManualBrightness] = useState(80);
  const [manualLampOn, setManualLampOn] = useState(true);

  // Bottom dock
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
      setStatusMsg(err instanceof Error ? err.message : "Không thể tải danh sách thiết bị");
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
    deviceName: string,
    method: string,
    params: Record<string, unknown>,
    fn: () => Promise<RpcCallResult<T>>
  ) => {
    setBusyTag(tag);
    setStatusMsg(null);
    const started = Date.now();
    try {
      const res = await fn();
      appendLog({
        timestamp: res.timestamp,
        deviceName,
        method,
        params: JSON.stringify(params),
        status: "OK",
        latencyMs: res.latencyMs,
        response: JSON.stringify(res.response),
      });
      setStatusMsg(`${deviceName} · ${method} OK (${res.latencyMs} ms)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "RPC lỗi";
      appendLog({
        timestamp: Date.now(),
        deviceName,
        method,
        params: JSON.stringify(params),
        status: "ERR",
        latencyMs: Date.now() - started,
        response: msg,
      });
      setStatusMsg(`${deviceName} · ${method} THẤT BẠI: ${msg}`);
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
      registry.streetlight.name,
      "setLight",
      { mode: "MANUAL", on: true, brightness: 100 },
      () =>
        client.rpc.setLight(registry.streetlight!.id.id, {
          mode: "MANUAL",
          on: true,
          brightness: 100,
        })
    );
  };

  const handleEmergencyGate = async () => {
    if (!registry.parking) return;
    await executeRpc(
      "emg-gate",
      registry.parking.name,
      "setGate",
      { mode: "MANUAL", action: "EMERGENCY_OPEN" },
      () =>
        client.rpc.setGate(registry.parking!.id.id, {
          mode: "MANUAL",
          action: "EMERGENCY_OPEN",
        })
    );
  };

  const handleEmergencyMute = async () => {
    if (!registry.environment) return;
    await executeRpc(
      "emg-mute",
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
          response: JSON.stringify(res.value.response),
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
    setStatusMsg("Đã gửi lệnh khôi phục chế độ Tự động (AUTO) cho toàn hệ thống.");
    setBusyTag(null);
  };

  const handleExportCsv = async () => {
    if (rpcLogs.length === 0) return;
    const csv = buildRpcLogCsv(rpcLogs);
    const stamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
    const result = await exportCsvFile(`smartcity-rpc-log-${stamp}.csv`, csv);
    if (!result.canceled && result.filePath) {
      setStatusMsg(`Đã xuất CSV: ${result.filePath}`);
    }
  };

  const handleAckAlarm = async (alarmId: string) => {
    setBusyTag(`ack-${alarmId}`);
    try {
      await client.alarms.ackAlarm(alarmId);
      await refreshAlarms();
    } finally {
      setBusyTag(null);
    }
  };

  const handleClearAlarm = async (alarmId: string) => {
    setBusyTag(`clr-${alarmId}`);
    try {
      await client.alarms.clearAlarm(alarmId);
      await refreshAlarms();
    } finally {
      setBusyTag(null);
    }
  };

  const transportBadge =
    transport === "websocket"
      ? { label: "WebSocket LIVE", dot: "bg-emerald-400", cls: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300" }
      : transport === "polling"
        ? { label: "Polling 2s", dot: "bg-sky-400", cls: "border-sky-500/40 bg-sky-500/15 text-sky-300" }
        : { label: "Ngoại tuyến", dot: "bg-slate-500", cls: "border-slate-700 bg-slate-800 text-slate-400" };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0b1120] text-slate-100">
      {/* Top Header */}
      <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-800 bg-[#0f172a] px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600/20 text-sky-400 ring-1 ring-sky-500/40">
            <Monitor className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-tight text-white">
              SmartCity Control Center
            </h1>
            <p className="text-[11px] text-slate-400">
              Trung tâm Điều hành Thiết bị · {user.email}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {statusMsg && (
            <span className="hidden max-w-[320px] truncate rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono text-[11px] text-slate-300 xl:inline-block">
              {statusMsg}
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${transportBadge.cls}`}
          >
            <span className={`h-2 w-2 rounded-full ${transportBadge.dot}`} />
            {transportBadge.label}
          </span>

          <button
            type="button"
            onClick={() => setDockTab("alarms")}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              activeAlarms.length > 0
                ? "border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                : "border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span className="tabular-nums">{activeAlarms.length}</span>
          </button>

          <button
            type="button"
            onClick={() => void refreshDevices()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Làm mới
          </button>

          <button
            type="button"
            onClick={() => void onLogout()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Đăng xuất
          </button>
        </div>
      </header>

      {/* Emergency Master Strip */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/70 px-5 py-2.5">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <Siren className="h-4 w-4 text-rose-400" />
          Điều khiển khẩn cấp toàn đô thị
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!registry.streetlight || busyTag !== null}
            onClick={handleEmergencyLights}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30 disabled:opacity-40"
          >
            {busyTag === "emg-light" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lightbulb className="h-3.5 w-3.5" />}
            Bật toàn bộ đèn 100%
          </button>
          <button
            type="button"
            disabled={!registry.parking || busyTag !== null}
            onClick={handleEmergencyGate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30 disabled:opacity-40"
          >
            {busyTag === "emg-gate" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldAlert className="h-3.5 w-3.5" />}
            Mở khẩn cấp rào chắn
          </button>
          <button
            type="button"
            disabled={!registry.environment || busyTag !== null}
            onClick={handleEmergencyMute}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/30 disabled:opacity-40"
          >
            {busyTag === "emg-mute" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <VolumeX className="h-3.5 w-3.5" />}
            Tắt còi báo động
          </button>
          <button
            type="button"
            disabled={coreDeviceIds.length === 0 || busyTag !== null}
            onClick={handleRestoreAllAuto}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-40"
          >
            {busyTag === "emg-auto" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
            Khôi phục Tự động
          </button>
        </div>
      </div>

      {/* Main 3-Column Multi-Device Grid */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-3">
        {/* Panel 1: Smart Streetlight */}
        <section className="flex flex-col rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400">
                <Lightbulb className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">Đèn đường thông minh</h2>
                <p className="font-mono text-[11px] text-slate-400">Smart-Streetlight-01</p>
              </div>
            </div>
            <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
              {streetlight?.fsmState ?? "—"}
            </span>
          </div>

          <div className="tabular-nums mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
              <p className="text-[10px] uppercase text-slate-400">Ánh sáng</p>
              <p className="mt-1 text-base font-bold text-white">
                {streetlight ? `${streetlight.lux.toFixed(0)}` : "—"}
                <span className="ml-0.5 text-[11px] font-normal text-slate-400">lx</span>
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
              <p className="text-[10px] uppercase text-slate-400">Công suất</p>
              <p className="mt-1 text-base font-bold text-amber-300">
                {streetlight ? `${streetlight.brightness}%` : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
              <p className="text-[10px] uppercase text-slate-400">PIR</p>
              <p className={`mt-1 text-sm font-bold ${streetlight?.motion ? "text-emerald-400" : "text-slate-400"}`}>
                {streetlight ? (streetlight.motion ? "PHÁT HIỆN" : "Yên tĩnh") : "—"}
              </p>
            </div>
          </div>

          <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-300"
              style={{ width: `${streetlight?.brightness ?? 0}%` }}
            />
          </div>

          <div className="mt-4 flex-1 space-y-3 border-t border-slate-800 pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">Độ sáng thủ công</span>
              <span className="tabular-nums font-mono text-xs font-semibold text-amber-300">
                {manualLampOn ? `${manualBrightness}%` : "TẮT (0%)"}
              </span>
            </div>

            <input
              type="range"
              min={0}
              max={100}
              value={manualBrightness}
              onChange={(e) => setManualBrightness(Number(e.target.value))}
              className="w-full accent-amber-400"
            />

            <div className="grid grid-cols-4 gap-1.5">
              {[0, 30, 70, 100].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setManualBrightness(preset);
                    setManualLampOn(preset > 0);
                  }}
                  className="rounded-md border border-slate-700 bg-slate-900 py-1 font-mono text-[11px] font-medium text-slate-300 hover:bg-slate-800"
                >
                  {preset}%
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={!registry.streetlight || busyTag !== null}
                onClick={() =>
                  registry.streetlight &&
                  executeRpc(
                    "light-send",
                    registry.streetlight.name,
                    "setLight",
                    { mode: "MANUAL", on: manualLampOn && manualBrightness > 0, brightness: manualBrightness },
                    () =>
                      client.rpc.setLight(registry.streetlight!.id.id, {
                        mode: "MANUAL",
                        on: manualLampOn && manualBrightness > 0,
                        brightness: manualBrightness,
                      })
                  )
                }
                className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
              >
                Gửi lệnh Thủ công
              </button>
              <button
                type="button"
                disabled={!registry.streetlight || busyTag !== null}
                onClick={() =>
                  registry.streetlight &&
                  executeRpc(
                    "light-auto",
                    registry.streetlight.name,
                    "setLight",
                    { mode: "AUTO" },
                    () => client.rpc.setLight(registry.streetlight!.id.id, { mode: "AUTO" })
                  )
                }
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                Chế độ Tự động
              </button>
            </div>
          </div>
        </section>

        {/* Panel 2: Smart Parking */}
        <section className="flex flex-col rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
                <Car className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">Bãi đỗ xe Cổng 1</h2>
                <p className="font-mono text-[11px] text-slate-400">Smart-Parking-01</p>
              </div>
            </div>
            <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
              {parking?.fsmState ?? "—"}
            </span>
          </div>

          <div
            className={`mt-3 rounded-xl border px-4 py-4 text-center ${
              !parking
                ? "border-slate-800 bg-slate-900/70"
                : parking.occupied
                  ? "border-rose-500/40 bg-rose-500/10"
                  : "border-emerald-500/40 bg-emerald-500/10"
            }`}
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Trạng thái ô đỗ
            </p>
            <p
              className={`mt-1 text-2xl font-bold tracking-tight ${
                !parking ? "text-slate-400" : parking.occupied ? "text-rose-400" : "text-emerald-400"
              }`}
            >
              {!parking ? "CHƯA CÓ DỮ LIỆU" : parking.occupied ? "CÓ XE" : "TRỐNG"}
            </p>
          </div>

          <div className="tabular-nums mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
              <p className="text-[10px] uppercase text-slate-400">Cảm biến HC-SR04</p>
              <p className="mt-1 text-base font-bold text-white">
                {parking ? `${parking.distanceCm.toFixed(1)}` : "—"}
                <span className="ml-0.5 text-[11px] font-normal text-slate-400">cm</span>
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
              <p className="text-[10px] uppercase text-slate-400">Rào chắn Servo</p>
              <p className="mt-1 text-base font-bold text-sky-300">
                {parking ? `${parking.gateOpen ? "MỞ" : "ĐÓNG"} (${parking.gateAngle}°)` : "—"}
              </p>
            </div>
          </div>

          <div className="mt-4 grid flex-1 grid-cols-2 content-end gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              disabled={!registry.parking || busyTag !== null}
              onClick={() =>
                registry.parking &&
                executeRpc(
                  "gate-open",
                  registry.parking.name,
                  "setGate",
                  { mode: "MANUAL", action: "OPEN" },
                  () => client.rpc.setGate(registry.parking!.id.id, { mode: "MANUAL", action: "OPEN" })
                )
              }
              className="rounded-lg bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
            >
              Mở rào chắn
            </button>
            <button
              type="button"
              disabled={!registry.parking || busyTag !== null}
              onClick={() =>
                registry.parking &&
                executeRpc(
                  "gate-close",
                  registry.parking.name,
                  "setGate",
                  { mode: "MANUAL", action: "CLOSE" },
                  () => client.rpc.setGate(registry.parking!.id.id, { mode: "MANUAL", action: "CLOSE" })
                )
              }
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              Đóng rào chắn
            </button>
            <button
              type="button"
              disabled={!registry.parking || busyTag !== null}
              onClick={handleEmergencyGate}
              className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 disabled:opacity-40"
            >
              Mở khẩn cấp
            </button>
            <button
              type="button"
              disabled={!registry.parking || busyTag !== null}
              onClick={() =>
                registry.parking &&
                executeRpc(
                  "gate-auto",
                  registry.parking.name,
                  "setGate",
                  { mode: "AUTO" },
                  () => client.rpc.setGate(registry.parking!.id.id, { mode: "AUTO" })
                )
              }
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              Chế độ Tự động
            </button>
          </div>
        </section>

        {/* Panel 3: Smart Environment */}
        <section className="flex flex-col rounded-xl border border-slate-800 bg-[#111827] p-4">
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                  environment?.alarmActive
                    ? "bg-rose-500/15 text-rose-400"
                    : "bg-emerald-500/15 text-emerald-400"
                }`}
              >
                <Thermometer className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-white">Trạm môi trường & An toàn</h2>
                <p className="font-mono text-[11px] text-slate-400">Smart-Environment-01</p>
              </div>
            </div>
            <span
              className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${
                environment?.alarmActive
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                  : "border-slate-700 bg-slate-900 text-emerald-300"
              }`}
            >
              {environment?.fsmState ?? "—"}
            </span>
          </div>

          <div className="tabular-nums mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
              <p className="text-[10px] uppercase text-slate-400">Nhiệt độ (DHT22)</p>
              <p className="mt-1 text-lg font-bold text-orange-300">
                {environment ? `${environment.temperature.toFixed(1)}°C` : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
              <p className="text-[10px] uppercase text-slate-400">Độ ẩm (DHT22)</p>
              <p className="mt-1 text-lg font-bold text-sky-300">
                {environment ? `${environment.humidity.toFixed(0)}%` : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
              <p className="text-[10px] uppercase text-slate-400">Khí gas / AQI (MQ-2)</p>
              <p className={`mt-1 text-lg font-bold ${(environment?.aqi ?? 0) > 600 ? "text-rose-400" : "text-white"}`}>
                {environment ? environment.aqi : "—"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
              <p className="text-[10px] uppercase text-slate-400">Mực nước ngập</p>
              <p className={`mt-1 text-lg font-bold ${(environment?.waterLevelPct ?? 0) > 75 ? "text-rose-400" : "text-teal-300"}`}>
                {environment ? `${environment.waterLevelPct}%` : "—"}
              </p>
            </div>
          </div>

          <div className="mt-4 flex-1 space-y-3 border-t border-slate-800 pt-3">
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={!registry.environment || busyTag !== null}
                onClick={handleEmergencyMute}
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-rose-600 px-2 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-40"
              >
                <VolumeX className="h-3.5 w-3.5" />
                Tắt còi
              </button>
              <button
                type="button"
                disabled={!registry.environment || busyTag !== null}
                onClick={() =>
                  registry.environment &&
                  executeRpc(
                    "alarm-unmute",
                    registry.environment.name,
                    "setAlarm",
                    { action: "UNMUTE" },
                    () => client.rpc.setAlarm(registry.environment!.id.id, { action: "UNMUTE" })
                  )
                }
                className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Bật còi
              </button>
              <button
                type="button"
                disabled={!registry.environment || busyTag !== null}
                onClick={() =>
                  registry.environment &&
                  executeRpc(
                    "alarm-test",
                    registry.environment.name,
                    "setAlarm",
                    { action: "TEST" },
                    () => client.rpc.setAlarm(registry.environment!.id.id, { action: "TEST" })
                  )
                }
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 disabled:opacity-40"
              >
                Thử còi
              </button>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-medium text-slate-400">
                Điều khiển trang LCD 16×2 (Hiện tại: Trang {environment?.lcdPage ?? 0})
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {([0, 1, 2, "NEXT"] as const).map((page) => (
                  <button
                    key={String(page)}
                    type="button"
                    disabled={!registry.environment || busyTag !== null}
                    onClick={() =>
                      registry.environment &&
                      executeRpc(
                        `lcd-${page}`,
                        registry.environment.name,
                        "setLcdPage",
                        { page },
                        () => client.rpc.setLcdPage(registry.environment!.id.id, { page })
                      )
                    }
                    className={`rounded-md border py-1.5 text-[11px] font-semibold transition disabled:opacity-40 ${
                      environment?.lcdPage === page
                        ? "border-sky-500 bg-sky-600/25 text-sky-300"
                        : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    {page === "NEXT" ? "Tiếp →" : `Trang ${page}`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Dock: Live RPC Console & Active Alarms */}
      <div className="flex h-60 shrink-0 flex-col border-t border-slate-800 bg-[#0f172a]">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2">
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setDockTab("logs")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
                dockTab === "logs"
                  ? "bg-sky-600/20 text-sky-300 ring-1 ring-sky-500/40"
                  : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              Nhật ký lệnh RPC ({rpcLogs.length})
            </button>
            <button
              type="button"
              onClick={() => setDockTab("alarms")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition ${
                dockTab === "alarms"
                  ? "bg-rose-600/20 text-rose-300 ring-1 ring-rose-500/40"
                  : "text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Cảnh báo đang mở ({activeAlarms.length})
            </button>
          </div>

          {dockTab === "logs" && (
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={rpcLogs.length === 0}
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                <Download className="h-3 w-3" />
                Xuất CSV
              </button>
              <button
                type="button"
                disabled={rpcLogs.length === 0}
                onClick={() => setRpcLogs([])}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-400 hover:bg-slate-800 hover:text-slate-200 disabled:opacity-40"
              >
                <Trash2 className="h-3 w-3" />
                Xóa log
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-auto p-2">
          {dockTab === "logs" ? (
            rpcLogs.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Chưa có lệnh RPC nào được gửi trong phiên làm việc này.
              </div>
            ) : (
              <table className="w-full text-left font-mono text-[11px]">
                <thead className="sticky top-0 bg-slate-900 text-slate-400">
                  <tr>
                    <th className="px-2.5 py-1.5">Thời gian</th>
                    <th className="px-2.5 py-1.5">Thiết bị</th>
                    <th className="px-2.5 py-1.5">Lệnh</th>
                    <th className="px-2.5 py-1.5">Tham số</th>
                    <th className="px-2.5 py-1.5">TT</th>
                    <th className="px-2.5 py-1.5 text-right">Trễ</th>
                    <th className="px-2.5 py-1.5">Phản hồi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {rpcLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-800/40">
                      <td className="tabular-nums whitespace-nowrap px-2.5 py-1.5 text-slate-400">
                        {formatTimeMs(log.timestamp)}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-sky-300">
                        {log.deviceName}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 font-semibold text-white">
                        {log.method}
                      </td>
                      <td className="max-w-[200px] truncate px-2.5 py-1.5 text-slate-300">
                        {log.params}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            log.status === "OK"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-2.5 py-1.5 text-right text-amber-300">
                        {log.latencyMs}ms
                      </td>
                      <td className="max-w-[260px] truncate px-2.5 py-1.5 text-slate-300">
                        {log.response}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : activeAlarms.length === 0 ? (
            <div className="flex h-full items-center justify-center gap-2 text-xs text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Không có cảnh báo đang hoạt động.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-900 text-[11px] text-slate-400">
                <tr>
                  <th className="px-3 py-1.5">Mức độ</th>
                  <th className="px-3 py-1.5">Loại</th>
                  <th className="px-3 py-1.5">Thiết bị</th>
                  <th className="px-3 py-1.5">Trạng thái</th>
                  <th className="px-3 py-1.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {activeAlarms.map((alarm) => {
                  const sev = SEVERITY_DARK[alarm.severity] ?? SEVERITY_DARK.INDETERMINATE;
                  const canAck = alarm.status === "ACTIVE_UNACK";
                  return (
                    <tr key={alarm.id.id} className="hover:bg-slate-800/40">
                      <td className="px-3 py-2">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${sev.cls}`}>
                          {sev.label}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold text-white">{alarm.type}</td>
                      <td className="px-3 py-2 text-slate-300">
                        {alarm.originatorName ?? alarm.originator.id}
                      </td>
                      <td className="px-3 py-2 text-slate-400">
                        {ALARM_STATUS_VI[alarm.status] ?? alarm.status}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="inline-flex gap-1.5">
                          {canAck && (
                            <button
                              type="button"
                              disabled={busyTag !== null}
                              onClick={() => handleAckAlarm(alarm.id.id)}
                              className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2 py-1 text-[11px] font-semibold text-sky-300 hover:bg-sky-500/25 disabled:opacity-40"
                            >
                              <ShieldCheck className="h-3 w-3" />
                              Xác nhận
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyTag !== null}
                            onClick={() => handleClearAlarm(alarm.id.id)}
                            className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40"
                          >
                            Xóa
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
