import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  MapPin,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { SMART_CITY_DEVICES, type DeviceLocationMeta, type TbDevice } from "@smartcity/tb-client";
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

  return (
    <div className="space-y-5">
      {notice && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline"
          >
            Đóng
          </button>
        </div>
      )}

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên, loại, khu vực..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
          />
        </div>
        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-sky-700"
        >
          <Plus className="h-4 w-4" />
          Thêm thiết bị mới
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Tên thiết bị</th>
                <th className="px-5 py-3">Profile / Loại</th>
                <th className="px-5 py-3">Tên hiển thị & Khu vực</th>
                <th className="px-5 py-3">Tọa độ</th>
                <th className="px-5 py-3">Ngày tạo</th>
                <th className="px-5 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDevices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">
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
                    <tr key={device.id.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900">
                            {device.name}
                          </span>
                          {isCore && (
                            <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700 border border-sky-200">
                              Chính
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-700">{device.type}</td>
                      <td className="px-5 py-3.5">
                        <p className="text-xs font-semibold text-slate-800">{meta.displayName}</p>
                        <p className="text-[11px] text-slate-500">{meta.zone}</p>
                      </td>
                      <td className="tabular-nums px-5 py-3.5 font-mono text-[11px] text-slate-600">
                        {meta.latitude.toFixed(5)}, {meta.longitude.toFixed(5)}
                      </td>
                      <td className="tabular-nums px-5 py-3.5 text-xs text-slate-500">
                        {formatDateTime(device.createdTime)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openTokenModal(device)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            title="Xem Access Token"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Token
                          </button>
                          <button
                            type="button"
                            onClick={() => openLocationModal(device)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            title="Chỉnh sửa vị trí"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                            Vị trí
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(device)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
                            title="Xóa thiết bị"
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
      </div>

      {/* Add Device Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Thêm thiết bị IoT mới</h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleCreateDevice} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tên thiết bị (duy nhất)
                </label>
                <input
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Smart-Streetlight-02"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Device Profile / Loại
                </label>
                <input
                  required
                  value={newType}
                  onChange={(e) => setNewType(e.target.value)}
                  placeholder="SmartStreetlight"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nhãn mô tả (tùy chọn)
                </label>
                <input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Khu B - Cổng phụ"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingAdd}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                >
                  {savingAdd && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Tạo thiết bị
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Token Modal */}
      {tokenDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Access Token</h3>
                <p className="font-mono text-xs text-slate-500">{tokenDevice.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setTokenDevice(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {loadingToken ? (
              <div className="flex items-center justify-center py-6 text-sm text-slate-500">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Đang tải token...
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <code className="flex-1 break-all font-mono text-xs text-slate-900">
                    {tokenValue || "Không có token"}
                  </code>
                  <button
                    type="button"
                    disabled={!tokenValue}
                    onClick={handleCopyToken}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Đã chép" : "Sao chép"}
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  Dùng token này làm MQTT username khi kết nối trực tiếp thiết bị vào ThingsBoard Cloud.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Location Edit Modal */}
      {editDevice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Cập nhật vị trí thiết bị</h3>
                <p className="font-mono text-xs text-slate-500">{editDevice.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditDevice(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveMeta} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Tên hiển thị
                </label>
                <input
                  value={editMeta.displayName}
                  onChange={(e) => setEditMeta((p) => ({ ...p, displayName: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Khu vực</label>
                <input
                  value={editMeta.zone}
                  onChange={(e) => setEditMeta((p) => ({ ...p, zone: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Vĩ độ (Latitude)
                  </label>
                  <input
                    required
                    value={editMeta.latitude}
                    onChange={(e) => setEditMeta((p) => ({ ...p, latitude: e.target.value }))}
                    className="tabular-nums w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Kinh độ (Longitude)
                  </label>
                  <input
                    required
                    value={editMeta.longitude}
                    onChange={(e) => setEditMeta((p) => ({ ...p, longitude: e.target.value }))}
                    className="tabular-nums w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditDevice(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingMeta}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
                >
                  {savingMeta && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Lưu Server Attributes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">Xác nhận xóa thiết bị</h3>
            <p className="mt-2 text-sm text-slate-600">
              Bạn có chắc chắn muốn xóa{" "}
              <strong className="font-mono text-slate-900">{deleteTarget.name}</strong> khỏi
              ThingsBoard Cloud?
            </p>
            {CORE_NAMES.has(deleteTarget.name) && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                Cảnh báo: Đây là một trong 3 thiết bị cốt lõi của hệ thống Smart City. Xóa nó sẽ
                tạm mất dữ liệu cho đến khi Wokwi tự động đăng ký lại.
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteDevice}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Xóa thiết bị
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
