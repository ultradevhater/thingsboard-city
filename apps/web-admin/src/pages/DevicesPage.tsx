import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  Check,
  Copy,
  KeyRound,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import {
  SMART_CITY_DEVICES,
  formatRpcResponseSummary,
  formatSensorFaultLabel,
  type DeviceLocationMeta,
  type DiagnosticsResponse,
  type TbDevice,
} from "@smartcity/tb-client";
import { ModalDialog, NoticeBanner, StatusBadge, SurfaceCard } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";
import { formatDateTime, resolveDeviceMeta } from "../lib/tb";

const CORE_NAMES = new Set<string>([
  SMART_CITY_DEVICES.streetlight.name,
  SMART_CITY_DEVICES.parking.name,
  SMART_CITY_DEVICES.environment.name,
]);

export function DevicesPage() {
  const { client } = useAuth();
  const { registry, metaByDeviceId, refresh } = useSmartCityData();

  const [search, setSearch] = useState("");
  const [extraMeta, setExtraMeta] = useState<Record<string, Required<DeviceLocationMeta>>>({});
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Add device modal
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newType, setNewType] = useState("SmartStreetlight");
  const [newLabel, setNewLabel] = useState("");
  const [savingAdd, setSavingAdd] = useState(false);

  // Token modal
  const [tokenDevice, setTokenDevice] = useState<TbDevice | null>(null);
  const [tokenValue, setTokenValue] = useState<string>("");
  const [loadingToken, setLoadingToken] = useState(false);
  const [copied, setCopied] = useState(false);

  // Location edit modal
  const [editDevice, setEditDevice] = useState<TbDevice | null>(null);
  const [editMeta, setEditMeta] = useState({
    displayName: "",
    zone: "",
    latitude: "",
    longitude: "",
  });
  const [savingMeta, setSavingMeta] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<TbDevice | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Hub diagnostics & reboot modals
  const [diagOpen, setDiagOpen] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagData, setDiagData] = useState<DiagnosticsResponse | null>(null);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [rebootOpen, setRebootOpen] = useState(false);
  const [rebooting, setRebooting] = useState(false);

  useEffect(() => {
    let active = true;
    const loadMissingMeta = async () => {
      const missing = registry.all.filter((d) => !metaByDeviceId[d.id.id]);
      if (missing.length === 0) return;
      const entries = await Promise.all(
        missing.map(async (d) => {
          try {
            const m = await client.devices.getServerMeta(d.id.id);
            return [d.id.id, resolveDeviceMeta(d.name, m)] as const;
          } catch {
            return [d.id.id, resolveDeviceMeta(d.name)] as const;
          }
        })
      );
      if (active) {
        setExtraMeta(Object.fromEntries(entries));
      }
    };
    void loadMissingMeta();
    return () => {
      active = false;
    };
  }, [client, metaByDeviceId, registry.all]);

  const filteredDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return registry.all;
    return registry.all.filter((d) => {
      const meta = metaByDeviceId[d.id.id] ?? extraMeta[d.id.id];
      return (
        d.name.toLowerCase().includes(q) ||
        d.type.toLowerCase().includes(q) ||
        (meta?.displayName?.toLowerCase().includes(q) ?? false) ||
        (meta?.zone?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [extraMeta, metaByDeviceId, registry.all, search]);

  const openTokenModal = async (device: TbDevice) => {
    setTokenDevice(device);
    setTokenValue("");
    setCopied(false);
    setLoadingToken(true);
    try {
      const creds = await client.devices.getDeviceCredentials(device.id.id);
      setTokenValue(creds.credentialsId);
    } catch (err) {
      setTokenValue("");
      setNotice({
        type: "err",
        text: `Không thể lấy Access Token: ${err instanceof Error ? err.message : "Lỗi API"}`,
      });
    } finally {
      setLoadingToken(false);
    }
  };

  const handleCopyToken = async () => {
    if (!tokenValue) return;
    await navigator.clipboard.writeText(tokenValue);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const openLocationModal = (device: TbDevice) => {
    const meta = metaByDeviceId[device.id.id] ?? extraMeta[device.id.id] ?? resolveDeviceMeta(device.name);
    setEditDevice(device);
    setEditMeta({
      displayName: meta.displayName,
      zone: meta.zone,
      latitude: String(meta.latitude),
      longitude: String(meta.longitude),
    });
  };

  const handleCreateDevice = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newType.trim()) return;
    setSavingAdd(true);
    setNotice(null);
    try {
      await client.devices.createDevice({
        name: newName.trim(),
        type: newType.trim(),
        label: newLabel.trim() || undefined,
      });
      setAddOpen(false);
      setNewName("");
      setNewLabel("");
      setNotice({ type: "ok", text: `Đã tạo thiết bị mới "${newName.trim()}" thành công.` });
      await refresh();
    } catch (err) {
      setNotice({
        type: "err",
        text: `Tạo thiết bị thất bại: ${err instanceof Error ? err.message : "Lỗi API"}`,
      });
    } finally {
      setSavingAdd(false);
    }
  };

  const handleSaveMeta = async (e: FormEvent) => {
    e.preventDefault();
    if (!editDevice) return;
    const lat = Number(editMeta.latitude);
    const lng = Number(editMeta.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setNotice({ type: "err", text: "Vĩ độ và kinh độ phải là số hợp lệ." });
      return;
    }
    setSavingMeta(true);
    setNotice(null);
    try {
      await client.devices.saveServerMeta(editDevice.id.id, {
        displayName: editMeta.displayName.trim(),
        zone: editMeta.zone.trim(),
        latitude: lat,
        longitude: lng,
      });
      setEditDevice(null);
      setNotice({
        type: "ok",
        text: `Đã cập nhật vị trí & thông tin hiển thị cho ${editDevice.name}.`,
      });
      await refresh();
    } catch (err) {
      setNotice({
        type: "err",
        text: `Lưu vị trí thất bại: ${err instanceof Error ? err.message : "Lỗi API"}`,
      });
    } finally {
      setSavingMeta(false);
    }
  };

  const handleDeleteDevice = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setNotice(null);
    try {
      await client.devices.deleteDevice(deleteTarget.id.id);
      setNotice({ type: "ok", text: `Đã xóa thiết bị ${deleteTarget.name}.` });
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      setNotice({
        type: "err",
        text: `Xóa thiết bị thất bại: ${err instanceof Error ? err.message : "Lỗi API"}`,
      });
    } finally {
      setDeleting(false);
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
    setNotice(null);
    try {
      const res = await client.rpc.rebootDevice(registry.environment.id.id, { confirm: true });
      setRebootOpen(false);
      setNotice({
        type: res.response.ok ? "ok" : "err",
        text: formatRpcResponseSummary("rebootDevice", res.response),
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: `Khởi động lại thất bại: ${err instanceof Error ? err.message : "Lỗi kết nối"}`,
      });
    } finally {
      setRebooting(false);
    }
  };

  const formatUptime = (sec?: number): string => {
    if (sec === undefined) return "—";
    const total = Math.max(0, Math.floor(sec));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}g ${m}p`;
    if (m > 0) return `${m}p ${s}s`;
    return `${s}s`;
  };

  const inputCls =
    "w-full rounded-lg border border-light-outline-variant bg-light-surface-container-low px-3 py-2 text-sm text-light-on-surface outline-none transition focus:border-light-primary focus:bg-white focus:ring-2 focus:ring-light-primary/20";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[32px] font-light leading-tight tracking-[-0.02em] text-light-on-surface sm:text-[36px]">
          Thiết bị
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!registry.environment}
            onClick={() => void loadHubDiagnostics()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-3 py-2 text-xs font-semibold text-light-on-surface transition-colors hover:bg-light-surface-container-low disabled:opacity-50"
          >
            <Activity className="h-4 w-4 text-light-primary" />
            Chẩn đoán
          </button>
          <button
            type="button"
            disabled={!registry.environment}
            onClick={() => setRebootOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-light-error/30 bg-light-error-container px-3 py-2 text-xs font-semibold text-light-on-error-container transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" />
            Khởi động lại
          </button>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-light-primary px-4 py-2 text-sm font-semibold text-light-on-primary transition-colors hover:bg-light-primary-container"
          >
            <Plus className="h-4 w-4" />
            Thêm thiết bị
          </button>
        </div>
      </div>

      {notice && (
        <NoticeBanner tone={notice.type} onClose={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      )}

      <div className="relative w-full max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-light-outline" />
        <input
          type="text"
          aria-label="Tìm kiếm thiết bị"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm theo tên, loại, khu vực..."
          className="w-full rounded-lg border border-light-outline-variant bg-light-surface-container-lowest py-2 pl-9 pr-3 text-sm text-light-on-surface outline-none focus:border-light-primary focus:ring-2 focus:ring-light-primary/20"
        />
      </div>

      <SurfaceCard className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-light-outline-variant bg-light-surface-container-low text-xs font-medium uppercase tracking-wide text-light-on-surface-variant">
              <tr>
                <th className="px-5 py-3">Tên thiết bị</th>
                <th className="px-5 py-3">Profile / Loại</th>
                <th className="px-5 py-3">Tên hiển thị & Khu vực</th>
                <th className="px-5 py-3">Tọa độ</th>
                <th className="px-5 py-3">Ngày tạo</th>
                <th className="px-5 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-surface-container-high">
              {filteredDevices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-light-on-surface-variant">
                    Không tìm thấy thiết bị nào phù hợp.
                  </td>
                </tr>
              ) : (
                filteredDevices.map((device) => {
                  const meta =
                    metaByDeviceId[device.id.id] ??
                    extraMeta[device.id.id] ??
                    resolveDeviceMeta(device.name);
                  const isCore = CORE_NAMES.has(device.name);
                  return (
                    <tr key={device.id.id} className="hover:bg-light-surface-container-low/60">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-medium text-light-on-surface">
                            {device.name}
                          </span>
                          {isCore && <StatusBadge label="Chính" variant="berry" />}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-light-on-surface-variant">{device.type}</td>
                      <td className="px-5 py-3.5">
                        <p className="text-xs font-semibold text-light-on-surface">{meta.displayName}</p>
                        <p className="text-[11px] text-light-on-surface-variant">{meta.zone}</p>
                      </td>
                      <td className="tabular-nums px-5 py-3.5 font-mono text-[11px] text-light-on-surface-variant">
                        {meta.latitude.toFixed(5)}, {meta.longitude.toFixed(5)}
                      </td>
                      <td className="tabular-nums px-5 py-3.5 font-mono text-xs text-light-on-surface-variant">
                        {formatDateTime(device.createdTime)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openTokenModal(device)}
                            className="inline-flex items-center gap-1 rounded-sm border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5 text-xs font-medium text-light-on-surface hover:bg-light-surface-container-low"
                            title="Xem Access Token"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Token
                          </button>
                          <button
                            type="button"
                            onClick={() => openLocationModal(device)}
                            className="inline-flex items-center gap-1 rounded-sm border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5 text-xs font-medium text-light-on-surface hover:bg-light-surface-container-low"
                            title="Chỉnh sửa vị trí"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                            Vị trí
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(device)}
                            className="inline-flex items-center gap-1 rounded-sm border border-light-error/30 bg-light-error-container px-2.5 py-1.5 text-xs font-medium text-light-on-error-container hover:opacity-90"
                            title="Xóa thiết bị"
                            aria-label="Xóa thiết bị"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </SurfaceCard>

      {/* Add Device Modal */}
      <ModalDialog open={addOpen} title="Thêm thiết bị IoT mới" onClose={() => setAddOpen(false)}>
        <form onSubmit={handleCreateDevice} className="space-y-4">
          <div>
            <label htmlFor="dev-new-name" className="mb-1 block text-xs font-medium text-light-on-surface">
              Tên thiết bị (duy nhất)
            </label>
            <input
              id="dev-new-name"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Smart-Streetlight-02"
              className={`${inputCls} font-mono`}
            />
          </div>
          <div>
            <label htmlFor="dev-new-type" className="mb-1 block text-xs font-medium text-light-on-surface">
              Device Profile / Loại
            </label>
            <input
              id="dev-new-type"
              required
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
              placeholder="SmartStreetlight"
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="dev-new-label" className="mb-1 block text-xs font-medium text-light-on-surface">
              Nhãn mô tả (tùy chọn)
            </label>
            <input
              id="dev-new-label"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Khu B - Cổng phụ"
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="rounded-lg border border-light-outline-variant px-4 py-2 text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingAdd}
              className="inline-flex items-center gap-1.5 rounded-lg bg-light-primary px-4 py-2 text-xs font-semibold text-light-on-primary hover:bg-light-primary-container disabled:opacity-60"
            >
              {savingAdd && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Tạo thiết bị
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Token Modal */}
      <ModalDialog
        open={Boolean(tokenDevice)}
        title="Access Token"
        subtitle={tokenDevice?.name}
        onClose={() => setTokenDevice(null)}
      >
        {loadingToken ? (
          <div className="flex items-center justify-center py-6 text-sm text-light-on-surface-variant">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-light-primary" />
            Đang tải token...
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3">
              <code className="flex-1 break-all font-mono text-xs text-light-on-surface">
                {tokenValue || "Không có token"}
              </code>
              <button
                type="button"
                disabled={!tokenValue}
                onClick={handleCopyToken}
                className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-light-outline-variant bg-light-surface-container-lowest px-2.5 py-1.5 text-xs font-medium text-light-on-surface hover:bg-light-surface-container"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Đã chép" : "Sao chép"}
              </button>
            </div>
            <p className="text-xs text-light-on-surface-variant">
              Dùng token này làm MQTT username khi kết nối trực tiếp thiết bị vào ThingsBoard Cloud.
            </p>
          </div>
        )}
      </ModalDialog>

      {/* Location Edit Modal */}
      <ModalDialog
        open={Boolean(editDevice)}
        title="Cập nhật vị trí thiết bị"
        subtitle={editDevice?.name}
        onClose={() => setEditDevice(null)}
      >
        <form onSubmit={handleSaveMeta} className="space-y-4">
          <div>
            <label htmlFor="dev-edit-display" className="mb-1 block text-xs font-medium text-light-on-surface">
              Tên hiển thị
            </label>
            <input
              id="dev-edit-display"
              value={editMeta.displayName}
              onChange={(e) => setEditMeta((p) => ({ ...p, displayName: e.target.value }))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="dev-edit-zone" className="mb-1 block text-xs font-medium text-light-on-surface">Khu vực</label>
            <input
              id="dev-edit-zone"
              value={editMeta.zone}
              onChange={(e) => setEditMeta((p) => ({ ...p, zone: e.target.value }))}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="dev-edit-lat" className="mb-1 block text-xs font-medium text-light-on-surface">
                Vĩ độ (Latitude)
              </label>
              <input
                id="dev-edit-lat"
                required
                value={editMeta.latitude}
                onChange={(e) => setEditMeta((p) => ({ ...p, latitude: e.target.value }))}
                className={`${inputCls} tabular-nums font-mono`}
              />
            </div>
            <div>
              <label htmlFor="dev-edit-lng" className="mb-1 block text-xs font-medium text-light-on-surface">
                Kinh độ (Longitude)
              </label>
              <input
                id="dev-edit-lng"
                required
                value={editMeta.longitude}
                onChange={(e) => setEditMeta((p) => ({ ...p, longitude: e.target.value }))}
                className={`${inputCls} tabular-nums font-mono`}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditDevice(null)}
              className="rounded-lg border border-light-outline-variant px-4 py-2 text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={savingMeta}
              className="inline-flex items-center gap-1.5 rounded-lg bg-light-primary px-4 py-2 text-xs font-semibold text-light-on-primary hover:bg-light-primary-container disabled:opacity-60"
            >
              {savingMeta && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Lưu Server Attributes
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Delete Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTarget)}
        title="Xác nhận xóa thiết bị"
        subtitle={deleteTarget?.name}
        onClose={() => setDeleteTarget(null)}
      >
        <p className="text-sm text-light-on-surface-variant">
          Bạn có chắc chắn muốn xóa{" "}
          <strong className="font-mono text-light-on-surface">{deleteTarget?.name}</strong> khỏi
          ThingsBoard Cloud?
        </p>
        {deleteTarget && CORE_NAMES.has(deleteTarget.name) && (
          <div className="mt-3">
            <NoticeBanner tone="warn">
              Đây là một trong 3 thiết bị cốt lõi của hệ thống Smart City. Xóa nó sẽ tạm mất dữ liệu
              cho đến khi Wokwi tự động đăng ký lại.
            </NoticeBanner>
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setDeleteTarget(null)}
            className="rounded-lg border border-light-outline-variant px-4 py-2 text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleDeleteDevice}
            className="inline-flex items-center gap-1.5 rounded-lg bg-light-error px-4 py-2 text-xs font-semibold text-light-on-error hover:opacity-90 disabled:opacity-60"
          >
            {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Xóa thiết bị
          </button>
        </div>
      </ModalDialog>
      {/* Hub Diagnostics Modal */}
      <ModalDialog
        open={diagOpen}
        title="Chẩn đoán hub ESP32"
        onClose={() => setDiagOpen(false)}
      >
        {diagLoading ? (
          <div className="flex items-center justify-center py-8 text-sm text-light-on-surface-variant">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-light-primary" />
            Đang lấy thông số chẩn đoán từ ESP32...
          </div>
        ) : diagError ? (
          <NoticeBanner tone="err">{diagError}</NoticeBanner>
        ) : diagData ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3">
                <span className="block text-[11px] text-light-on-surface-variant">Phiên bản phần mềm</span>
                <span className="font-mono font-semibold text-light-on-surface">
                  {diagData.firmwareVersion ?? "—"}
                </span>
              </div>
              <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3">
                <span className="block text-[11px] text-light-on-surface-variant">Thời gian hoạt động</span>
                <span className="tabular-nums font-mono font-semibold text-light-on-surface">
                  {formatUptime(diagData.uptimeSec)}
                </span>
              </div>
              <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3">
                <span className="block text-[11px] text-light-on-surface-variant">Tín hiệu Wi-Fi</span>
                <span className="tabular-nums font-mono font-semibold text-light-on-surface">
                  {diagData.wifiRssi ?? 0} dBm
                </span>
              </div>
              <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3">
                <span className="block text-[11px] text-light-on-surface-variant">Bộ nhớ trống</span>
                <span className="tabular-nums font-mono font-semibold text-light-on-surface">
                  {diagData.freeHeapKb ?? 0} KB
                </span>
              </div>
              <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3">
                <span className="block text-[11px] text-light-on-surface-variant">Bộ đệm ngoại tuyến</span>
                <span className="tabular-nums font-mono font-semibold text-light-on-surface">
                  {diagData.bufferedCount ?? 0} bản ghi
                </span>
              </div>
              <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3">
                <span className="block text-[11px] text-light-on-surface-variant">Đồng bộ thời gian (NTP)</span>
                <span className="font-semibold text-light-on-surface">
                  {diagData.ntpSynced ? "Đã đồng bộ" : "Chưa đồng bộ"}
                </span>
              </div>
              <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3">
                <span className="block text-[11px] text-light-on-surface-variant">Điện năng tiết kiệm</span>
                <span className="tabular-nums font-mono font-semibold text-light-on-surface">
                  {diagData.energySavedWh !== undefined ? `${diagData.energySavedWh.toFixed(2)} Wh` : "—"}
                </span>
              </div>
              <div className="rounded-lg border border-light-outline-variant bg-light-surface-container-low p-3">
                <span className="block text-[11px] text-light-on-surface-variant">Lượt xe trong ngày</span>
                <span className="tabular-nums font-mono font-semibold text-light-on-surface">
                  {diagData.dailyVehicles ?? 0} lượt
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2.5 text-xs">
              <span className="text-light-on-surface-variant">Tình trạng cảm biến</span>
              <StatusBadge
                label={formatSensorFaultLabel(diagData.faultDetail)}
                variant={diagData.sensorFault ? "warning" : "success"}
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-light-outline-variant bg-light-surface-container-low px-3.5 py-2.5 text-xs">
              <span className="text-light-on-surface-variant">Kết nối MQTT</span>
              <StatusBadge
                label={diagData.mqttTls ? `TLS ${diagData.mqttPort ?? 8883}` : `TCP ${diagData.mqttPort ?? 1883}`}
                variant={diagData.mqttTls ? "success" : "neutral"}
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => void loadHubDiagnostics()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-light-outline-variant px-3.5 py-2 text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Kiểm tra lại
              </button>
              <button
                type="button"
                onClick={() => setDiagOpen(false)}
                className="rounded-lg bg-light-primary px-4 py-2 text-xs font-semibold text-light-on-primary hover:bg-light-primary-container"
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
          Cấu hình sẽ được lưu vào NVS trước khi khởi động lại ESP32.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setRebootOpen(false)}
            className="rounded-lg border border-light-outline-variant px-4 py-2 text-xs font-semibold text-light-on-surface hover:bg-light-surface-container-low"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={rebooting}
            onClick={() => void handleRebootHub()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-light-error px-4 py-2 text-xs font-semibold text-light-on-error hover:opacity-90 disabled:opacity-60"
          >
            {rebooting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Khởi động lại ngay
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
