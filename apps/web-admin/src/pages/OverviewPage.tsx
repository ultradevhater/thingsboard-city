import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Car,
  CheckCircle2,
  Cpu,
  Lightbulb,
  Loader2,
  Thermometer,
  Volume2,
  VolumeX,
} from "lucide-react";
import { CityMap, type CityMapPoint } from "../components/CityMap";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";
import {
  ALARM_STATUS_META,
  SEVERITY_META,
  formatDateTime,
  resolveDeviceMeta,
} from "../lib/tb";

interface RpcFeedback {
  type: "ok" | "err";
  message: string;
}

export function OverviewPage() {
  const { client } = useAuth();
  const {
    registry,
    metaByDeviceId,
    streetlight,
    parking,
    environment,
    activeAlarms,
    error,
    refreshAlarms,
  } = useSmartCityData();

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<RpcFeedback | null>(null);

  const onlineCoreCount = [registry.streetlight, registry.parking, registry.environment].filter(
    Boolean
  ).length;

  const mapPoints = useMemo<CityMapPoint[]>(() => {
    const out: CityMapPoint[] = [];

    if (registry.streetlight) {
      const id = registry.streetlight.id.id;
      const meta = metaByDeviceId[id] ?? resolveDeviceMeta(registry.streetlight.name);
      const hasAlarm = activeAlarms.some((a) => a.originator.id === id);
      out.push({
        id,
        deviceName: registry.streetlight.name,
        displayName: meta.displayName,
        zone: meta.zone,
        latitude: meta.latitude,
        longitude: meta.longitude,
        status: hasAlarm
          ? "critical"
          : streetlight?.mode === "MANUAL"
            ? "warning"
            : "normal",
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
        deviceName: registry.parking.name,
        displayName: meta.displayName,
        zone: meta.zone,
        latitude: meta.latitude,
        longitude: meta.longitude,
        status: hasAlarm || parking?.occupied ? "critical" : parking?.mode === "MANUAL" ? "warning" : "normal",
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

  const runAction = async (key: string, label: string, fn: () => Promise<{ latencyMs?: number } | void>) => {
    setBusyKey(key);
    setFeedback(null);
    try {
      const res = await fn();
      const latency = res && typeof res.latencyMs === "number" ? ` (${res.latencyMs} ms)` : "";
      setFeedback({ type: "ok", message: `Đã thực thi: ${label}${latency}` });
    } catch (err) {
      setFeedback({
        type: "err",
        message: `${label} thất bại: ${err instanceof Error ? err.message : "Lỗi không xác định"}`,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleAck = async (alarmId: string) => {
    await runAction(`ack-${alarmId}`, "Xác nhận cảnh báo", async () => {
      await client.alarms.ackAlarm(alarmId);
      await refreshAlarms();
    });
  };

  return (
    <div className="space-y-5">
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            {feedback.message}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline opacity-80 hover:opacity-100"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Row 1: KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Thiết bị Smart City
            </span>
            <Cpu className="h-4 w-4 text-sky-600" />
          </div>
          <p className="tabular-nums mt-2 text-2xl font-bold text-slate-900">
            {onlineCoreCount} <span className="text-base font-medium text-slate-400">/ 3</span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Tổng thiết bị tenant: {registry.all.length}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Cảnh báo đang mở
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${activeAlarms.length > 0 ? "text-rose-600" : "text-emerald-600"}`}
            />
          </div>
          <p
            className={`tabular-nums mt-2 text-2xl font-bold ${
              activeAlarms.length > 0 ? "text-rose-600" : "text-slate-900"
            }`}
          >
            {activeAlarms.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {activeAlarms.length > 0 ? "Cần kiểm tra & xác nhận" : "Hệ thống hoạt động ổn định"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Môi trường trung tâm
            </span>
            <Thermometer className="h-4 w-4 text-amber-500" />
          </div>
          <p className="tabular-nums mt-2 text-2xl font-bold text-slate-900">
            {environment ? `${environment.temperature.toFixed(1)}°C` : "—"}
          </p>
          <p className="tabular-nums mt-1 text-xs text-slate-500">
            {environment
              ? `Ẩm ${environment.humidity.toFixed(0)}% · AQI ${environment.aqi} · Nước ${environment.waterLevelPct}%`
              : "Chưa nhận telemetry"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Bãi đỗ xe Cổng 1
            </span>
            <Car
              className={`h-4 w-4 ${parking?.occupied ? "text-rose-600" : "text-emerald-600"}`}
            />
          </div>
          <p
            className={`mt-2 text-2xl font-bold ${
              !parking ? "text-slate-900" : parking.occupied ? "text-rose-600" : "text-emerald-600"
            }`}
          >
            {!parking ? "—" : parking.occupied ? "Có xe" : "Trống"}
          </p>
          <p className="tabular-nums mt-1 text-xs text-slate-500">
            {parking
              ? `${parking.distanceCm.toFixed(1)} cm · Rào ${parking.gateOpen ? "Mở" : "Đóng"}`
              : "Chưa nhận telemetry"}
          </p>
        </div>
      </div>

      {/* Row 2: Map + Live Subsystem Cards */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Bản đồ phân bố thiết bị</h2>
              <p className="text-xs text-slate-500">Khu vực HVKTMM · Hà Nội (nhấp vào ghim xem chi tiết)</p>
            </div>
            <Link
              to="/devices"
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700"
            >
              Chỉnh tọa độ
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <CityMap points={mapPoints} />
        </div>

        <div className="space-y-3.5 xl:col-span-5">
          {/* Streetlight Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                  <Lightbulb className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Đèn đường thông minh</h3>
                  <p className="font-mono text-[11px] text-slate-500">Smart-Streetlight-01</p>
                </div>
              </div>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                {streetlight?.fsmState ?? "—"}
              </span>
            </div>
            <div className="tabular-nums mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center text-xs">
              <div>
                <p className="text-[11px] text-slate-500">Ánh sáng</p>
                <p className="font-semibold text-slate-900">
                  {streetlight ? `${streetlight.lux.toFixed(0)} lx` : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Độ sáng đèn</p>
                <p className="font-semibold text-slate-900">
                  {streetlight ? `${streetlight.brightness}%` : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Chuyển động</p>
                <p className="font-semibold text-slate-900">
                  {streetlight ? (streetlight.motion ? "Có" : "Không") : "—"}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!registry.streetlight || busyKey !== null}
                onClick={() =>
                  registry.streetlight &&
                  runAction("light-100", "Bật đèn 100%", () =>
                    client.rpc.setLight(registry.streetlight!.id.id, {
                      mode: "MANUAL",
                      on: true,
                      brightness: 100,
                    })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-50"
              >
                {busyKey === "light-100" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Bật 100%
              </button>
              <button
                type="button"
                disabled={!registry.streetlight || busyKey !== null}
                onClick={() =>
                  registry.streetlight &&
                  runAction("light-auto", "Đèn chế độ Tự động", () =>
                    client.rpc.setLight(registry.streetlight!.id.id, { mode: "AUTO" })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {busyKey === "light-auto" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Tự động
              </button>
            </div>
          </div>

          {/* Parking Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
                  <Car className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Bãi đỗ xe Cổng 1</h3>
                  <p className="font-mono text-[11px] text-slate-500">Smart-Parking-01</p>
                </div>
              </div>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                {parking?.fsmState ?? "—"}
              </span>
            </div>
            <div className="tabular-nums mt-3 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center text-xs">
              <div>
                <p className="text-[11px] text-slate-500">Khoảng cách</p>
                <p className="font-semibold text-slate-900">
                  {parking ? `${parking.distanceCm.toFixed(1)} cm` : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Ô đỗ</p>
                <p className={`font-semibold ${parking?.occupied ? "text-rose-600" : "text-emerald-600"}`}>
                  {parking ? (parking.occupied ? "Có xe" : "Trống") : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Rào chắn</p>
                <p className="font-semibold text-slate-900">
                  {parking ? `${parking.gateOpen ? "Mở" : "Đóng"} (${parking.gateAngle}°)` : "—"}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!registry.parking || busyKey !== null}
                onClick={() =>
                  registry.parking &&
                  runAction("gate-open", "Mở rào chắn", () =>
                    client.rpc.setGate(registry.parking!.id.id, { mode: "MANUAL", action: "OPEN" })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {busyKey === "gate-open" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Mở rào
              </button>
              <button
                type="button"
                disabled={!registry.parking || busyKey !== null}
                onClick={() =>
                  registry.parking &&
                  runAction("gate-close", "Đóng rào chắn", () =>
                    client.rpc.setGate(registry.parking!.id.id, { mode: "MANUAL", action: "CLOSE" })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                {busyKey === "gate-close" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Đóng rào
              </button>
              <button
                type="button"
                disabled={!registry.parking || busyKey !== null}
                onClick={() =>
                  registry.parking &&
                  runAction("gate-auto", "Rào chắn Tự động", () =>
                    client.rpc.setGate(registry.parking!.id.id, { mode: "AUTO" })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Tự động
              </button>
            </div>
          </div>

          {/* Environment Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-lg ${
                    environment?.alarmActive
                      ? "bg-rose-50 text-rose-600"
                      : "bg-emerald-50 text-emerald-600"
                  }`}
                >
                  <Thermometer className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Trạm môi trường & An toàn</h3>
                  <p className="font-mono text-[11px] text-slate-500">Smart-Environment-01</p>
                </div>
              </div>
              <span
                className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${
                  environment?.alarmActive
                    ? "border-rose-200 bg-rose-50 text-rose-700"
                    : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                {environment?.fsmState ?? "—"}
              </span>
            </div>
            <div className="tabular-nums mt-3 grid grid-cols-4 gap-2 rounded-lg bg-slate-50 p-2.5 text-center text-xs">
              <div>
                <p className="text-[11px] text-slate-500">Nhiệt độ</p>
                <p className="font-semibold text-slate-900">
                  {environment ? `${environment.temperature.toFixed(1)}°C` : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Độ ẩm</p>
                <p className="font-semibold text-slate-900">
                  {environment ? `${environment.humidity.toFixed(0)}%` : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">AQI</p>
                <p className="font-semibold text-slate-900">{environment ? environment.aqi : "—"}</p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500">Mực nước</p>
                <p className="font-semibold text-slate-900">
                  {environment ? `${environment.waterLevelPct}%` : "—"}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!registry.environment || busyKey !== null}
                onClick={() =>
                  registry.environment &&
                  runAction("alarm-mute", "Tắt còi báo động", () =>
                    client.rpc.setAlarm(registry.environment!.id.id, { action: "MUTE" })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                <VolumeX className="h-3.5 w-3.5" />
                Tắt còi
              </button>
              <button
                type="button"
                disabled={!registry.environment || busyKey !== null}
                onClick={() =>
                  registry.environment &&
                  runAction("alarm-test", "Thử còi báo động", () =>
                    client.rpc.setAlarm(registry.environment!.id.id, { action: "TEST" })
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Thử còi
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Active Alarms Quick Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Cảnh báo đang mở gần đây</h2>
            <p className="text-xs text-slate-500">Tự động cập nhật mỗi 10 giây từ ThingsBoard</p>
          </div>
          <Link
            to="/alarms"
            className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 hover:text-sky-700"
          >
            Xem tất cả
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {activeAlarms.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
            <CheckCircle2 className="h-8 w-8 text-emerald-500" />
            <p className="mt-2 text-sm font-medium text-slate-800">Không có cảnh báo đang hoạt động</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Toàn bộ cảm biến đô thị đang nằm trong ngưỡng an toàn.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2.5">Mức độ</th>
                  <th className="px-5 py-2.5">Loại cảnh báo</th>
                  <th className="px-5 py-2.5">Thiết bị</th>
                  <th className="px-5 py-2.5">Trạng thái</th>
                  <th className="px-5 py-2.5">Thời điểm</th>
                  <th className="px-5 py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeAlarms.slice(0, 6).map((alarm) => {
                  const sev = SEVERITY_META[alarm.severity] ?? SEVERITY_META.INDETERMINATE;
                  const st = ALARM_STATUS_META[alarm.status] ?? {
                    label: alarm.status,
                    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                  };
                  const canAck = alarm.status === "ACTIVE_UNACK";
                  return (
                    <tr key={alarm.id.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${sev.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${sev.dotClass}`} />
                          {sev.label}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-800">
                        {alarm.type}
                      </td>
                      <td className="px-5 py-3 text-xs text-slate-700">
                        {alarm.originatorName ?? alarm.originator.id}
                      </td>
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${st.badgeClass}`}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td className="tabular-nums px-5 py-3 text-xs text-slate-500">
                        {formatDateTime(alarm.createdTime)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {canAck ? (
                          <button
                            type="button"
                            disabled={busyKey !== null}
                            onClick={() => handleAck(alarm.id.id)}
                            className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50"
                          >
                            Xác nhận
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Đã xác nhận</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
