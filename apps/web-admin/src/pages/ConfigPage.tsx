import { useEffect, useState } from "react";
import { Car, Lightbulb, Loader2, Save, Thermometer } from "lucide-react";
import {
  SMART_CITY_DEVICES,
  toNumber,
  type EnvironmentConfig,
  type ParkingConfig,
  type StreetlightConfig,
} from "@smartcity/tb-client";
import { NoticeBanner, SurfaceCard } from "../components/ui";
import { useAuth } from "../context/AuthContext";
import { useSmartCityData } from "../hooks/useSmartCityData";

const INPUT_CLS =
  "tabular-nums w-full rounded-lg border border-light-outline-variant bg-light-surface-container-low px-3 py-2 font-mono text-sm text-light-on-surface outline-none transition focus:border-light-primary focus:bg-white focus:ring-2 focus:ring-light-primary/20";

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
    <div className="space-y-6">
      <div>
        <h1 className="text-[32px] font-light leading-tight tracking-[-0.02em] text-light-on-surface sm:text-[36px]">
          Cấu hình ngưỡng
        </h1>
        <p className="mt-1 text-sm text-light-on-surface-variant">
          Chỉnh sửa Shared Attributes và đồng bộ trực tiếp xuống firmware ESP32 qua{" "}
          <code className="font-mono text-xs font-medium text-light-primary">v1/gateway/attributes</code>
        </p>
      </div>

      {notice && (
        <NoticeBanner tone={notice.type} onClose={() => setNotice(null)}>
          {notice.text}
        </NoticeBanner>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-xs text-light-on-surface-variant">
          <Loader2 className="h-4 w-4 animate-spin text-light-primary" />
          Đang tải Shared Attributes hiện tại...
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Streetlight */}
        <SurfaceCard className="flex flex-col p-5">
          <div className="mb-4 flex items-center gap-3 border-b border-light-outline-variant pb-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-warning-container text-on-warning-container">
              <Lightbulb className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-light-on-surface">Đèn đường thông minh</h2>
              <p className="font-mono text-[11px] text-light-on-surface-variant">Smart-Streetlight-01</p>
            </div>
          </div>

          <div className="flex-1 space-y-3.5">
            <div>
              <label htmlFor="cfg-lux-threshold" className="mb-1 block text-xs font-medium text-light-on-surface">
                Ngưỡng trời tối (lux)
              </label>
              <input
                id="cfg-lux-threshold"
                type="number"
                min={0}
                max={10000}
                value={lightCfg.luxThreshold}
                onChange={(e) => setLightCfg((p) => ({ ...p, luxThreshold: Number(e.target.value) }))}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label htmlFor="cfg-idle-brightness" className="mb-1 block text-xs font-medium text-light-on-surface">
                Độ sáng chờ ban đêm (%)
              </label>
              <input
                id="cfg-idle-brightness"
                type="number"
                min={0}
                max={100}
                value={lightCfg.idleBrightness}
                onChange={(e) => setLightCfg((p) => ({ ...p, idleBrightness: Number(e.target.value) }))}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label htmlFor="cfg-active-brightness" className="mb-1 block text-xs font-medium text-light-on-surface">
                Độ sáng khi có chuyển động (%)
              </label>
              <input
                id="cfg-active-brightness"
                type="number"
                min={0}
                max={100}
                value={lightCfg.activeBrightness}
                onChange={(e) => setLightCfg((p) => ({ ...p, activeBrightness: Number(e.target.value) }))}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label htmlFor="cfg-motion-hold" className="mb-1 block text-xs font-medium text-light-on-surface">
                Thời gian giữ sáng (giây)
              </label>
              <input
                id="cfg-motion-hold"
                type="number"
                min={1}
                max={300}
                value={lightCfg.motionHoldSec}
                onChange={(e) => setLightCfg((p) => ({ ...p, motionHoldSec: Number(e.target.value) }))}
                className={INPUT_CLS}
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
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-light-primary px-4 py-2.5 text-xs font-semibold text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-50"
          >
            {saving === "light" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Lưu & Đồng bộ xuống ESP32
          </button>
        </SurfaceCard>

        {/* Parking */}
        <SurfaceCard className="flex flex-col p-5">
          <div className="mb-4 flex items-center gap-3 border-b border-light-outline-variant pb-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-light-surface-container-low text-light-on-surface border border-light-outline-variant">
              <Car className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-light-on-surface">Bãi đỗ xe Cổng 1</h2>
              <p className="font-mono text-[11px] text-light-on-surface-variant">Smart-Parking-01</p>
            </div>
          </div>

          <div className="flex-1 space-y-3.5">
            <div>
              <label htmlFor="cfg-occupied-dist" className="mb-1 block text-xs font-medium text-light-on-surface">
                Ngưỡng phát hiện xe (cm)
              </label>
              <input
                id="cfg-occupied-dist"
                type="number"
                min={2}
                max={200}
                value={parkCfg.occupiedDistanceCm}
                onChange={(e) => setParkCfg((p) => ({ ...p, occupiedDistanceCm: Number(e.target.value) }))}
                className={INPUT_CLS}
              />
              <p className="mt-1 text-[11px] text-light-on-surface-variant">
                Khoảng cách nhỏ hơn giá trị này được coi là ô đang có xe.
              </p>
            </div>
            <div>
              <label htmlFor="cfg-gate-autoclose" className="mb-1 block text-xs font-medium text-light-on-surface">
                Thời gian tự đóng rào chắn (giây)
              </label>
              <input
                id="cfg-gate-autoclose"
                type="number"
                min={1}
                max={120}
                value={parkCfg.gateAutoCloseSec}
                onChange={(e) => setParkCfg((p) => ({ ...p, gateAutoCloseSec: Number(e.target.value) }))}
                className={INPUT_CLS}
              />
              <p className="mt-1 text-[11px] text-light-on-surface-variant">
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
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-light-primary px-4 py-2.5 text-xs font-semibold text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-50"
          >
            {saving === "parking" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Lưu & Đồng bộ xuống ESP32
          </button>
        </SurfaceCard>

        {/* Environment */}
        <SurfaceCard className="flex flex-col p-5">
          <div className="mb-4 flex items-center gap-3 border-b border-light-outline-variant pb-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-light-error-container text-light-on-error-container">
              <Thermometer className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-light-on-surface">Trạm môi trường</h2>
              <p className="font-mono text-[11px] text-light-on-surface-variant">Smart-Environment-01</p>
            </div>
          </div>

          <div className="flex-1 space-y-3.5">
            <div>
              <label htmlFor="cfg-temp-alarm" className="mb-1 block text-xs font-medium text-light-on-surface">
                Ngưỡng cảnh báo nhiệt độ (°C)
              </label>
              <input
                id="cfg-temp-alarm"
                type="number"
                step="0.5"
                min={-20}
                max={80}
                value={envCfg.tempAlarmThreshold}
                onChange={(e) => setEnvCfg((p) => ({ ...p, tempAlarmThreshold: Number(e.target.value) }))}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label htmlFor="cfg-aqi-alarm" className="mb-1 block text-xs font-medium text-light-on-surface">
                Ngưỡng cảnh báo khí gas / AQI
              </label>
              <input
                id="cfg-aqi-alarm"
                type="number"
                min={50}
                max={1000}
                value={envCfg.aqiAlarmThreshold}
                onChange={(e) => setEnvCfg((p) => ({ ...p, aqiAlarmThreshold: Number(e.target.value) }))}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label htmlFor="cfg-flood-alarm" className="mb-1 block text-xs font-medium text-light-on-surface">
                Ngưỡng cảnh báo ngập nước (%)
              </label>
              <input
                id="cfg-flood-alarm"
                type="number"
                min={5}
                max={100}
                value={envCfg.floodAlarmThreshold}
                onChange={(e) => setEnvCfg((p) => ({ ...p, floodAlarmThreshold: Number(e.target.value) }))}
                className={INPUT_CLS}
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
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-light-primary px-4 py-2.5 text-xs font-semibold text-light-on-primary transition-colors hover:bg-light-primary-container disabled:opacity-50"
          >
            {saving === "env" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Lưu & Đồng bộ xuống ESP32
          </button>
        </SurfaceCard>
      </div>
    </div>
  );
}
