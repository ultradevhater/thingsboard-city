import { useEffect, useState } from "react";
import { Car, CheckCircle2, Lightbulb, Loader2, Save, Thermometer } from "lucide-react";
import {
  SMART_CITY_DEVICES,
  toNumber,
  type EnvironmentConfig,
  type ParkingConfig,
  type StreetlightConfig,
} from "@smartcity/tb-client";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";

export function ConfigPage() {
  const { client } = useAuth();
  const { registry } = useSmartCityData();

  const [lightCfg, setLightCfg] = useState<StreetlightConfig>({
    ...SMART_CITY_DEVICES.streetlight.defaultConfig,
  });
  const [parkCfg, setParkCfg] = useState<ParkingConfig>({
    ...SMART_CITY_DEVICES.parking.defaultConfig,
  });
  const [envCfg, setEnvCfg] = useState<EnvironmentConfig>({
    ...SMART_CITY_DEVICES.environment.defaultConfig,
  });

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState<"light" | "parking" | "env" | null>(null);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    const loadShared = async () => {
      setLoading(true);
      try {
        const [lRec, pRec, eRec] = await Promise.all([
          registry.streetlight
            ? client.devices.getAttributesRecord(registry.streetlight.id.id, "SHARED_SCOPE")
            : Promise.resolve({} as Record<string, unknown>),
          registry.parking
            ? client.devices.getAttributesRecord(registry.parking.id.id, "SHARED_SCOPE")
            : Promise.resolve({} as Record<string, unknown>),
          registry.environment
            ? client.devices.getAttributesRecord(registry.environment.id.id, "SHARED_SCOPE")
            : Promise.resolve({} as Record<string, unknown>),
        ]);

        if (!active) return;

        setLightCfg({
          luxThreshold: toNumber(lRec.luxThreshold, SMART_CITY_DEVICES.streetlight.defaultConfig.luxThreshold),
          idleBrightness: toNumber(lRec.idleBrightness, SMART_CITY_DEVICES.streetlight.defaultConfig.idleBrightness),
          activeBrightness: toNumber(lRec.activeBrightness, SMART_CITY_DEVICES.streetlight.defaultConfig.activeBrightness),
          motionHoldSec: toNumber(lRec.motionHoldSec, SMART_CITY_DEVICES.streetlight.defaultConfig.motionHoldSec),
        });
        setParkCfg({
          occupiedDistanceCm: toNumber(pRec.occupiedDistanceCm, SMART_CITY_DEVICES.parking.defaultConfig.occupiedDistanceCm),
          gateAutoCloseSec: toNumber(pRec.gateAutoCloseSec, SMART_CITY_DEVICES.parking.defaultConfig.gateAutoCloseSec),
        });
        setEnvCfg({
          tempAlarmThreshold: toNumber(eRec.tempAlarmThreshold, SMART_CITY_DEVICES.environment.defaultConfig.tempAlarmThreshold),
          aqiAlarmThreshold: toNumber(eRec.aqiAlarmThreshold, SMART_CITY_DEVICES.environment.defaultConfig.aqiAlarmThreshold),
          floodAlarmThreshold: toNumber(eRec.floodAlarmThreshold, SMART_CITY_DEVICES.environment.defaultConfig.floodAlarmThreshold),
        });
      } catch (err) {
        if (active) {
          setNotice({
            type: "err",
            text: `Không thể tải cấu hình ngưỡng: ${err instanceof Error ? err.message : "Lỗi API"}`,
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadShared();
    return () => {
      active = false;
    };
  }, [client, registry.environment, registry.parking, registry.streetlight]);

  const saveScope = async (
    key: "light" | "parking" | "env",
    deviceId: string | undefined,
    label: string,
    payload: Record<string, number>
  ) => {
    if (!deviceId) {
      setNotice({ type: "err", text: `Chưa tìm thấy thiết bị ${label} trên ThingsBoard.` });
      return;
    }
    setSaving(key);
    setNotice(null);
    try {
      await client.devices.saveAttributes(deviceId, "SHARED_SCOPE", payload);
      setNotice({
        type: "ok",
        text: `Đã lưu & đồng bộ cấu hình ${label} xuống ESP32 qua SHARED_SCOPE.`,
      });
    } catch (err) {
      setNotice({
        type: "err",
        text: `Lưu cấu hình ${label} thất bại: ${err instanceof Error ? err.message : "Lỗi API"}`,
      });
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs leading-relaxed text-sky-900">
        Mọi thay đổi được ghi trực tiếp vào <strong>Shared Attributes</strong> trên ThingsBoard
        Cloud và đẩy tức thì xuống firmware ESP32 Wokwi qua topic{" "}
        <code className="font-mono font-semibold">v1/gateway/attributes</code>.
      </div>

      {notice && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm ${
            notice.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === "ok" && <CheckCircle2 className="h-4 w-4 shrink-0" />}
            {notice.text}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline"
          >
            Đóng
          </button>
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang tải Shared Attributes hiện tại...
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Streetlight Config */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <Lightbulb className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Đèn đường thông minh</h2>
              <p className="font-mono text-[11px] text-slate-500">Smart-Streetlight-01</p>
            </div>
          </div>

          <div className="flex-1 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Ngưỡng trời tối (lux)
              </label>
              <input
                type="number"
                min={0}
                max={10000}
                value={lightCfg.luxThreshold}
                onChange={(e) =>
                  setLightCfg((p) => ({ ...p, luxThreshold: Number(e.target.value) }))
                }
                className="tabular-nums w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Độ sáng chờ ban đêm (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={lightCfg.idleBrightness}
                onChange={(e) =>
                  setLightCfg((p) => ({ ...p, idleBrightness: Number(e.target.value) }))
                }
                className="tabular-nums w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Độ sáng khi có chuyển động (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={lightCfg.activeBrightness}
                onChange={(e) =>
                  setLightCfg((p) => ({ ...p, activeBrightness: Number(e.target.value) }))
                }
                className="tabular-nums w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Thời gian giữ sáng (giây)
              </label>
              <input
                type="number"
                min={1}
                max={300}
                value={lightCfg.motionHoldSec}
                onChange={(e) =>
                  setLightCfg((p) => ({ ...p, motionHoldSec: Number(e.target.value) }))
                }
                className="tabular-nums w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={saving !== null || !registry.streetlight}
            onClick={() =>
              saveScope("light", registry.streetlight?.id.id, "Đèn đường", {
                luxThreshold: Math.min(10000, Math.max(0, lightCfg.luxThreshold)),
                idleBrightness: Math.min(100, Math.max(0, lightCfg.idleBrightness)),
                activeBrightness: Math.min(100, Math.max(0, lightCfg.activeBrightness)),
                motionHoldSec: Math.min(300, Math.max(1, lightCfg.motionHoldSec)),
              })
            }
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
          >
            {saving === "light" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Lưu & Đồng bộ xuống ESP32
          </button>
        </div>

        {/* Parking Config */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
              <Car className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Bãi đỗ xe Cổng 1</h2>
              <p className="font-mono text-[11px] text-slate-500">Smart-Parking-01</p>
            </div>
          </div>

          <div className="flex-1 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Ngưỡng phát hiện xe (cm)
              </label>
              <input
                type="number"
                min={2}
                max={200}
                value={parkCfg.occupiedDistanceCm}
                onChange={(e) =>
                  setParkCfg((p) => ({ ...p, occupiedDistanceCm: Number(e.target.value) }))
                }
                className="tabular-nums w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Khoảng cách nhỏ hơn giá trị này được coi là ô đang có xe.
              </p>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Thời gian tự đóng rào chắn (giây)
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={parkCfg.gateAutoCloseSec}
                onChange={(e) =>
                  setParkCfg((p) => ({ ...p, gateAutoCloseSec: Number(e.target.value) }))
                }
                className="tabular-nums w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                Áp dụng khi hệ thống ở chế độ Tự động (AUTO).
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={saving !== null || !registry.parking}
            onClick={() =>
              saveScope("parking", registry.parking?.id.id, "Bãi đỗ xe", {
                occupiedDistanceCm: Math.min(200, Math.max(2, parkCfg.occupiedDistanceCm)),
                gateAutoCloseSec: Math.min(120, Math.max(1, parkCfg.gateAutoCloseSec)),
              })
            }
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
          >
            {saving === "parking" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Lưu & Đồng bộ xuống ESP32
          </button>
        </div>

        {/* Environment Config */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
              <Thermometer className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Trạm môi trường & An toàn</h2>
              <p className="font-mono text-[11px] text-slate-500">Smart-Environment-01</p>
            </div>
          </div>

          <div className="flex-1 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Ngưỡng cảnh báo nhiệt độ (°C)
              </label>
              <input
                type="number"
                step="0.5"
                min={-20}
                max={80}
                value={envCfg.tempAlarmThreshold}
                onChange={(e) =>
                  setEnvCfg((p) => ({ ...p, tempAlarmThreshold: Number(e.target.value) }))
                }
                className="tabular-nums w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Ngưỡng cảnh báo khí gas / AQI
              </label>
              <input
                type="number"
                min={50}
                max={1000}
                value={envCfg.aqiAlarmThreshold}
                onChange={(e) =>
                  setEnvCfg((p) => ({ ...p, aqiAlarmThreshold: Number(e.target.value) }))
                }
                className="tabular-nums w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Ngưỡng cảnh báo ngập nước (%)
              </label>
              <input
                type="number"
                min={5}
                max={100}
                value={envCfg.floodAlarmThreshold}
                onChange={(e) =>
                  setEnvCfg((p) => ({ ...p, floodAlarmThreshold: Number(e.target.value) }))
                }
                className="tabular-nums w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={saving !== null || !registry.environment}
            onClick={() =>
              saveScope("env", registry.environment?.id.id, "Trạm môi trường", {
                tempAlarmThreshold: Math.min(80, Math.max(-20, envCfg.tempAlarmThreshold)),
                aqiAlarmThreshold: Math.min(1000, Math.max(50, envCfg.aqiAlarmThreshold)),
                floodAlarmThreshold: Math.min(100, Math.max(5, envCfg.floodAlarmThreshold)),
              })
            }
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
          >
            {saving === "env" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Lưu & Đồng bộ xuống ESP32
          </button>
        </div>
      </div>
    </div>
  );
}
