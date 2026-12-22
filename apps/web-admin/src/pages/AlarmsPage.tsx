import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, Loader2, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { formatAlarmTypeLabel, formatDeviceLabel, type TbAlarm } from "@smartcity/tb-client";
import { NoticeBanner, SegmentedControl, SurfaceCard } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";
import { downloadCsv, formatCsvFilename } from "../lib/csv";
import { ALARM_STATUS_META, SEVERITY_META, formatDateTime } from "../lib/tb";

type FilterStatus = "ACTIVE" | "UNACK" | "ANY" | "CLEARED";

const FILTERS: Array<{ id: FilterStatus; label: string }> = [
  { id: "ACTIVE", label: "Đang mở" },
  { id: "UNACK", label: "Chưa XN" },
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

  const handleExportCsv = () => {
    const rows = alarms.map((alarm) => {
      const sev = SEVERITY_META[alarm.severity] ?? SEVERITY_META.INDETERMINATE;
      const st = ALARM_STATUS_META[alarm.status];
      const detailMsg =
        alarm.details && typeof alarm.details.message === "string"
          ? alarm.details.message
          : "";
      return [
        sev.label,
        formatAlarmTypeLabel(alarm.type),
        formatDeviceLabel(alarm.originatorName),
        st ? st.label : alarm.status,
        formatDateTime(alarm.createdTime),
        detailMsg,
      ];
    });
    downloadCsv(
      formatCsvFilename(`smartcity-alarms-${filter.toLowerCase()}`),
      ["Mức độ", "Loại cảnh báo", "Thiết bị nguồn", "Trạng thái", "Thời điểm tạo", "Chi tiết"],
      rows
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[32px] font-light leading-tight tracking-[-0.02em] text-light-on-surface sm:text-[36px]">
          Cảnh báo
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            ariaLabel="Lọc trạng thái cảnh báo"
            options={FILTERS}
            value={filter}
            onChange={setFilter}
          />
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={loading || alarms.length === 0}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-3 text-xs font-medium text-light-on-surface transition-colors hover:bg-light-surface-container-low disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất CSV
          </button>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-3 text-xs font-medium text-light-on-surface transition-colors hover:bg-light-surface-container-low disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Làm mới
          </button>
        </div>
      </div>

      {error && <NoticeBanner tone="err" onClose={() => setError(null)}>{error}</NoticeBanner>}

      <SurfaceCard className="overflow-hidden">
        {alarms.length === 0 && !loading ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <CheckCircle2 className="h-9 w-9 text-success" />
            <p className="mt-2.5 text-sm font-semibold text-light-on-surface">Không có cảnh báo.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-light-outline-variant bg-light-surface-container-low text-xs font-medium uppercase tracking-wide text-light-on-surface-variant">
                <tr>
                  <th className="px-5 py-3">Mức độ</th>
                  <th className="px-5 py-3">Loại cảnh báo</th>
                  <th className="px-5 py-3">Thiết bị nguồn</th>
                  <th className="px-5 py-3">Trạng thái</th>
                  <th className="px-5 py-3">Thời điểm tạo</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface-container-high">
                {alarms.map((alarm) => {
                  const sev = SEVERITY_META[alarm.severity] ?? SEVERITY_META.INDETERMINATE;
                  const st = ALARM_STATUS_META[alarm.status] ?? {
                    label: alarm.status,
                    badgeClass: "bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant",
                  };
                  const canAck = alarm.status === "ACTIVE_UNACK" || alarm.status === "CLEARED_UNACK";
                  const canClear = alarm.status === "ACTIVE_UNACK" || alarm.status === "ACTIVE_ACK";
                  const isBusy = busyId === alarm.id.id;
                  return (
                    <tr key={alarm.id.id} className="hover:bg-light-surface-container-low/60">
                      <td className="px-5 py-3.5">
                        <span className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium ${sev.badgeClass}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${sev.dotClass}`} />
                          {sev.label}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-xs font-medium text-light-on-surface">
                        {formatAlarmTypeLabel(alarm.type)}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-light-on-surface-variant">
                        {formatDeviceLabel(alarm.originatorName)}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className={`inline-flex rounded-sm border px-2 py-0.5 text-xs font-medium ${st.badgeClass}`}>
                          {st.label}
                        </span>
                      </td>
                      <td className="tabular-nums px-5 py-3.5 font-mono text-xs text-light-on-surface-variant">
                        {formatDateTime(alarm.createdTime)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-1.5">
                          {canAck && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAck(alarm.id.id)}
                              className="inline-flex items-center gap-1 rounded-sm bg-light-primary px-2.5 py-1.5 text-xs font-medium text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-50"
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
                              className="inline-flex items-center gap-1 rounded-sm border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5 text-xs font-medium text-light-on-surface transition-colors hover:bg-light-surface-container-low disabled:opacity-50"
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
      </SurfaceCard>
    </div>
  );
}
