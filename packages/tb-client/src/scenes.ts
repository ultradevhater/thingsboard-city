import type { ThingsBoardClient } from "./client.js";
import { formatCitySceneLabel } from "./labels.js";
import type {
  ApplyCitySceneOptions,
  ApplyCitySceneResult,
  CitySceneId,
  CitySceneMeta,
  CitySceneState,
  SmartCityDeviceRegistry,
} from "./types.js";

export const CITY_SCENES: readonly CitySceneMeta[] = [
  {
    id: "normal",
    label: "Vận hành chuẩn",
    shortLabel: "Chuẩn",
    description: "Đưa đèn đường và rào chắn về tự động với cấu hình chuẩn, sẵn sàng cảnh báo.",
    tone: "normal",
    requiresConfirm: false,
  },
  {
    id: "eco_night",
    label: "Tiết kiệm đêm",
    shortLabel: "Tiết kiệm",
    description: "Giảm sáng chờ đèn đường xuống 15%, sáng tối đa 80%, giữ sáng 8 giây khi có chuyển động.",
    tone: "eco",
    requiresConfirm: false,
  },
  {
    id: "peak_event",
    label: "Giờ cao điểm / Sự kiện",
    shortLabel: "Cao điểm",
    description: "Bật sáng đèn đường 100% và mở rào chắn liên tục để giải tỏa lưu lượng xe.",
    tone: "warning",
    requiresConfirm: false,
  },
  {
    id: "emergency_evac",
    label: "Sơ tán khẩn cấp",
    shortLabel: "Sơ tán",
    description: "Mở khẩn cấp rào chắn (90°), bật đèn 100% và kích hoạt còi cảnh báo sơ tán.",
    tone: "critical",
    requiresConfirm: true,
  },
] as const;

const SCENE_IDS = new Set<string>(CITY_SCENES.map((s) => s.id));

export function getCitySceneMeta(sceneId: CitySceneId): CitySceneMeta {
  return CITY_SCENES.find((s) => s.id === sceneId) ?? CITY_SCENES[0];
}

export async function getActiveCityScene(
  client: ThingsBoardClient,
  registry: SmartCityDeviceRegistry
): Promise<CitySceneState | null> {
  if (!registry.environment) return null;
  const attrs = await client.devices.getAttributesRecord(registry.environment.id.id, "SERVER_SCOPE", [
    "activeCityScene",
    "activeCitySceneAt",
    "activeCitySceneBy",
  ]);
  const rawId = attrs.activeCityScene;
  if (typeof rawId !== "string" || !SCENE_IDS.has(rawId)) {
    return null;
  }
  return {
    sceneId: rawId as CitySceneId,
    updatedAt: typeof attrs.activeCitySceneAt === "number" ? attrs.activeCitySceneAt : undefined,
    updatedBy: typeof attrs.activeCitySceneBy === "string" ? attrs.activeCitySceneBy : undefined,
  };
}

interface LabeledTask {
  label: string;
  run: () => Promise<unknown>;
}

export async function applyCityScene(
  client: ThingsBoardClient,
  registry: SmartCityDeviceRegistry,
  sceneId: CitySceneId,
  options: ApplyCitySceneOptions = {}
): Promise<ApplyCitySceneResult> {
  if (sceneId === "emergency_evac" && options.confirm !== true) {
    return {
      ok: false,
      partial: false,
      scene: sceneId,
      appliedActions: [],
      failedActions: ["Cần xác nhận trước khi kích hoạt chế độ Sơ tán khẩn cấp"],
      summary: "Chưa kích hoạt Sơ tán khẩn cấp vì thiếu xác nhận.",
    };
  }

  const tasks: LabeledTask[] = [];
  const lightId = registry.streetlight?.id.id;
  const parkId = registry.parking?.id.id;
  const envId = registry.environment?.id.id;

  if (sceneId === "normal") {
    if (lightId) {
      tasks.push({
        label: "Đèn đường Khu A: Cập nhật ngưỡng chuẩn và chuyển về tự động",
        run: async () => {
          await client.devices.saveAttributes(lightId, "SHARED_SCOPE", {
            idleBrightness: 30,
            activeBrightness: 100,
            motionHoldSec: 10,
          });
          await client.rpc.setLight(lightId, { mode: "AUTO" });
        },
      });
    }
    if (parkId) {
      tasks.push({
        label: "Bãi đỗ xe Cổng 1: Chuyển về chế độ tự động",
        run: () => client.rpc.setGate(parkId, { mode: "AUTO" }),
      });
    }
    if (envId) {
      tasks.push({
        label: "Trạm môi trường Trung tâm: Khôi phục trạng thái cảnh báo",
        run: () => client.rpc.setAlarm(envId, { action: "UNMUTE" }),
      });
    }
  } else if (sceneId === "eco_night") {
    if (lightId) {
      tasks.push({
        label: "Đèn đường Khu A: Bật chế độ tiết kiệm đêm (chờ 15%, tối đa 80%, giữ 8 giây)",
        run: async () => {
          await client.devices.saveAttributes(lightId, "SHARED_SCOPE", {
            idleBrightness: 15,
            activeBrightness: 80,
            motionHoldSec: 8,
          });
          await client.rpc.setLight(lightId, { mode: "AUTO" });
        },
      });
    }
    if (parkId) {
      tasks.push({
        label: "Bãi đỗ xe Cổng 1: Duy trì chế độ tự động",
        run: () => client.rpc.setGate(parkId, { mode: "AUTO" }),
      });
    }
  } else if (sceneId === "peak_event") {
    if (lightId) {
      tasks.push({
        label: "Đèn đường Khu A: Bật sáng tối đa 100%",
        run: () => client.rpc.setLight(lightId, { mode: "MANUAL", on: true, brightness: 100 }),
      });
    }
    if (parkId) {
      tasks.push({
        label: "Bãi đỗ xe Cổng 1: Mở rào chắn đón lưu lượng cao",
        run: () => client.rpc.setGate(parkId, { mode: "MANUAL", action: "OPEN" }),
      });
    }
  } else if (sceneId === "emergency_evac") {
    if (parkId) {
      tasks.push({
        label: "Bãi đỗ xe Cổng 1: Mở khẩn cấp rào chắn (90°)",
        run: () => client.rpc.setGate(parkId, { mode: "MANUAL", action: "EMERGENCY_OPEN" }),
      });
    }
    if (lightId) {
      tasks.push({
        label: "Đèn đường Khu A: Bật sáng tối đa 100% dẫn hướng sơ tán",
        run: () => client.rpc.setLight(lightId, { mode: "MANUAL", on: true, brightness: 100 }),
      });
    }
    if (envId) {
      tasks.push({
        label: "Trạm môi trường Trung tâm: Kích hoạt còi báo động sơ tán",
        run: () => client.rpc.setAlarm(envId, { action: "TEST" }),
      });
    }
  }

  const appliedActions: string[] = [];
  const failedActions: string[] = [];

  if (tasks.length > 0) {
    const settled = await Promise.allSettled(tasks.map((t) => t.run()));
    settled.forEach((result, idx) => {
      if (result.status === "fulfilled") {
        appliedActions.push(tasks[idx].label);
      } else {
        failedActions.push(`Không thể thực hiện: ${tasks[idx].label}`);
      }
    });
  } else {
    failedActions.push("Không tìm thấy thiết bị nào để áp dụng chế độ vận hành");
  }

  if (appliedActions.length > 0 && envId) {
    try {
      await client.devices.saveAttributes(envId, "SERVER_SCOPE", {
        activeCityScene: sceneId,
        activeCitySceneAt: Date.now(),
        activeCitySceneBy: options.actor ?? "operator",
      });
    } catch {
      // Best-effort metadata persistence; device actions already applied
    }
  }

  const sceneLabel = formatCitySceneLabel(sceneId);
  const ok = failedActions.length === 0 && appliedActions.length > 0;
  const partial = appliedActions.length > 0 && failedActions.length > 0;
  const summary = ok
    ? `Đã kích hoạt chế độ "${sceneLabel}" trên ${appliedActions.length} hạng mục.`
    : partial
      ? `Đã áp dụng một phần chế độ "${sceneLabel}" (${appliedActions.length}/${tasks.length} hạng mục thành công).`
      : `Không thể kích hoạt chế độ "${sceneLabel}".`;

  return {
    ok,
    partial,
    scene: sceneId,
    appliedActions,
    failedActions,
    summary,
  };
}
