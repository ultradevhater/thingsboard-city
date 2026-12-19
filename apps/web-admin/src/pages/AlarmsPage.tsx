import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import type { TbAlarm } from "@smartcity/tb-client";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";
import { ALARM_STATUS_META, SEVERITY_META, formatDateTime } from "../lib/tb";

type FilterStatus = "ACTIVE" | "UNACK" | "ANY" | "CLEARED";

const FILTERS: Array<{ id: FilterStatus; label: string }> = [
  { id: "ACTIVE", label: "Đang hoạt động" },
  { id: "UNACK", label: "Chưa xác nhận" },
  { id: "ANY", label: "Tất cả" },
  { id: "CLEARED", label: "Đã xóa" },
];

export function AlarmsPage() {
  const { client } = useAuth();
  const { refreshAlarms } = useSmartCityData();

  const [filter, setFilter] = useState<FilterStatus>("ACTIVE");
  const [alarms, setAlarms] = useState<TbAlarm[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await client.alarms.listAlarms({ searchStatus: filter, pageSize: 100 });
      setAlarms(page.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải danh sách cảnh báo");
    } finally {
      setLoading(false);
    }
  }, [client, filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAck = async (alarmId: string) => {
    setBusyId(alarmId);
    setError(null);
    try {
      await client.alarms.ackAlarm(alarmId);
      await Promise.all([load(), refreshAlarms()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xác nhận cảnh báo thất bại");
    } finally {
      setBusyId(null);
    }
  };

  const handleClear = async (alarmId: string) => {
    setBusyId(alarmId);
    setError(null);
    try {
      await client.alarms.clearAlarm(alarmId);
      await Promise.all([load(), refreshAlarms()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xóa cảnh báo thất bại");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                filter === f.id
                  ? "bg-sky-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Làm mới
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {alarms.length === 0 && !loading ? (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <CheckCircle2 className="h-9 w-9 text-emerald-500" />
            <p className="mt-2 text-sm font-semibold text-slate-800">Không có cảnh báo phù hợp</p>
            <p className="mt-0.5 text-xs text-slate-500">
              Thay đổi bộ lọc phía trên để xem các cảnh báo khác.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Mức độ</th>
                  <th className="px-5 py-3">Loại cảnh báo</th>
                  <th className="px-5 py-3">Thiết bị nguồn</th>
                  <th className="px-5 py-3">Trạng thái</th>
                  <th className="px-5 py-3">Thời điểm tạo</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alarms.map((alarm) => {
                  const sev = SEVERITY_META[alarm.severity] ?? SEVERITY_META.INDETERMINATE;
                  const st = ALARM_STATUS_META[alarm.status] ?? {
                    label: alarm.status,
                    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                  };
                  const canAck = alarm.status === "ACTIVE_UNACK" || alarm.status === "CLEARED_UNACK";
                  const canClear = alarm.status === "ACTIVE_UNACK" || alarm.status === "ACTIVE_ACK";
                  const isBusy = busyId === alarm.id.id;
                  return (
                    <tr key={alarm.id.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${sev.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${sev.dotClass}`} />
                          {sev.label}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                        {alarm.type}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-700">
                        {alarm.originatorName ?? alarm.originator.id}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${st.badgeClass}`}
                        >
                          {st.label}
                        </span>
                      </td>
                      <td className="tabular-nums px-5 py-3.5 text-xs text-slate-500">
                        {formatDateTime(alarm.createdTime)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-1.5">
                          {canAck && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAck(alarm.id.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100 disabled:opacity-50"
                            >
                              <ShieldCheck className="h-3.5 w-3.5" />
                              Xác nhận
                            </button>
                          )}
                          {canClear && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleClear(alarm.id.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Xóa
                            </button>
                          )}
                        </div>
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
