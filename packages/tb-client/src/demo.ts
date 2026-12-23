import { ThingsBoardClient } from "./client.js";
import {
  MemoryTokenStorage,
  SMART_CITY_ASSETS,
  SMART_CITY_DEVICES,
  type TbAlarm,
  type TbAsset,
  type TbAttributeScope,
  type TbCustomer,
  type TbDevice,
  type TbPageData,
  type TbUser,
} from "./types.js";

export interface DemoClientOptions {
  rpcDelayMs?: number;
}

export type DemoScenarioId =
  | "fire_gas"
  | "flood"
  | "sensor_fault"
  | "night_motion"
  | "car_arrival"
  | "normal";

export interface DemoScenarioMeta {
  id: DemoScenarioId;
  label: string;
  shortLabel: string;
  description: string;
  tone: "normal" | "warning" | "critical";
}

export interface DemoScenarioResult {
  scenario: DemoScenarioId;
  summary: string;
  orchestratedActions: string[];
}

export const DEMO_SCENARIOS: readonly DemoScenarioMeta[] = [
  {
    id: "fire_gas",
    label: "Cháy / Khí gas",
    shortLabel: "Khí gas",
    description: "AQI 820, 44.5°C — Tự động mở khẩn cấp rào chắn và bật đèn 100%",
    tone: "critical",
  },
  {
    id: "flood",
    label: "Ngập nước",
    shortLabel: "Ngập",
    description: "Mực nước 86% — Tự động mở khẩn cấp rào chắn và bật đèn 100%",
    tone: "critical",
  },
  {
    id: "sensor_fault",
    label: "Lỗi cảm biến",
    shortLabel: "Lỗi CB",
    description: "Giả lập mất tín hiệu cảm biến nhiệt ẩm để kiểm tra cảnh báo phần cứng",
    tone: "warning",
  },
  {
    id: "night_motion",
    label: "Đêm + Có người",
    shortLabel: "Đêm",
    description: "85 lux và có chuyển động — Đèn đường tự động sáng 100%",
    tone: "warning",
  },
  {
    id: "car_arrival",
    label: "Xe vào cổng",
    shortLabel: "Xe vào",
    description: "Khoảng cách 14.5 cm — Rào chắn tự động mở",
    tone: "warning",
  },
  {
    id: "normal",
    label: "Về bình thường",
    shortLabel: "Bình thường",
    description: "Đưa toàn bộ thiết bị về chế độ tự động và đóng các cảnh báo",
    tone: "normal",
  },
] as const;

const demoScenarioHandlers = new WeakMap<
  ThingsBoardClient,
  (scenario: DemoScenarioId) => DemoScenarioResult
>();

export function isDemoClient(client: ThingsBoardClient | null | undefined): boolean {
  return Boolean(client && demoScenarioHandlers.has(client));
}

export function triggerDemoScenario(
  client: ThingsBoardClient,
  scenario: DemoScenarioId
): DemoScenarioResult {
  const handler = demoScenarioHandlers.get(client);
  if (!handler) {
    throw new Error("triggerDemoScenario can only be called on a Demo Mode client.");
  }
  return handler(scenario);
}

interface DemoDeviceState {
  device: TbDevice;
  token: string;
  attributes: Record<TbAttributeScope, Record<string, unknown>>;
  telemetry: Record<string, unknown>;
}

const DEMO_BASE_URL = "https://demo.smartcity.local";

function jsonResp(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function parseUrlParts(rawUrl: string): { path: string; params: URLSearchParams } {
  const withoutOrigin = rawUrl.replace(/^https?:\/\/[^/]+/, "");
  const qIndex = withoutOrigin.indexOf("?");
  if (qIndex === -1) {
    return { path: withoutOrigin, params: new URLSearchParams() };
  }
  return {
    path: withoutOrigin.slice(0, qIndex),
    params: new URLSearchParams(withoutOrigin.slice(qIndex + 1)),
  };
}

function paginate<T>(items: T[], params: URLSearchParams): TbPageData<T> {
  const pageSize = Math.max(1, Number(params.get("pageSize") ?? 50) || 50);
  const page = Math.max(0, Number(params.get("page") ?? 0) || 0);
  const start = page * pageSize;
  const data = items.slice(start, start + pageSize);
  const totalElements = items.length;
  const totalPages = Math.max(1, Math.ceil(totalElements / pageSize));
  return {
    data,
    totalPages,
    totalElements,
    hasNext: start + data.length < totalElements,
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function jitter(val: number, spread: number, min: number, max: number, decimals = 1): number {
  const next = clamp(val + (Math.random() - 0.5) * 2 * spread, min, max);
  const factor = 10 ** decimals;
  return Math.round(next * factor) / factor;
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function createInitialState(): {
  user: TbUser;
  devices: Map<string, DemoDeviceState>;
  assets: Map<string, TbAsset>;
  alarms: TbAlarm[];
  customers: TbCustomer[];
  users: TbUser[];
} {
  const now = Date.now();
  const user: TbUser = {
    id: { entityType: "USER", id: "demo-user-1" },
    email: "demo@smartcity.vn",
    authority: "TENANT_ADMIN",
    firstName: "Demo",
    lastName: "Operator",
    name: "demo@smartcity.vn",
  };

  const lightState: DemoDeviceState = {
    device: {
      id: { entityType: "DEVICE", id: "demo-dev-light" },
      createdTime: now - 86_400_000 * 3,
      name: SMART_CITY_DEVICES.streetlight.name,
      type: SMART_CITY_DEVICES.streetlight.type,
      label: SMART_CITY_DEVICES.streetlight.displayName,
    },
    token: "demo-token-streetlight",
    attributes: {
      CLIENT_SCOPE: {
        firmwareVersion: "1.2.0-demo",
        fw_version: "1.2.0-demo",
      },
      SERVER_SCOPE: {
        displayName: "Đèn đường thông minh A1",
        zone: "Khu A - Đường chính",
        latitude: 20.98095,
        longitude: 105.79615,
      },
      SHARED_SCOPE: { ...SMART_CITY_DEVICES.streetlight.defaultConfig },
    },
    telemetry: {
      lux: 260,
      motion: false,
      lampOn: true,
      brightness: 30,
      mode: "AUTO",
      fsmState: "NIGHT_IDLE",
      powerWatts: 18,
      energySavedWh: 12.45,
    },
  };

  const parkingState: DemoDeviceState = {
    device: {
      id: { entityType: "DEVICE", id: "demo-dev-parking" },
      createdTime: now - 86_400_000 * 3,
      name: SMART_CITY_DEVICES.parking.name,
      type: SMART_CITY_DEVICES.parking.type,
      label: SMART_CITY_DEVICES.parking.displayName,
    },
    token: "demo-token-parking",
    attributes: {
      CLIENT_SCOPE: {
        firmwareVersion: "1.2.0-demo",
        fw_version: "1.2.0-demo",
      },
      SERVER_SCOPE: {
        displayName: "Bãi đỗ xe Cổng 1",
        zone: "Bãi đỗ xe Cổng 1",
        latitude: 20.9807,
        longitude: 105.79645,
      },
      SHARED_SCOPE: { ...SMART_CITY_DEVICES.parking.defaultConfig },
    },
    telemetry: {
      distanceCm: 18.4,
      occupied: true,
      gateOpen: false,
      gateAngle: 0,
      mode: "AUTO",
      fsmState: "OCCUPIED_CLOSED",
      dailyVehicles: 14,
      avgDwellSec: 420,
    },
  };

  const envState: DemoDeviceState = {
    device: {
      id: { entityType: "DEVICE", id: "demo-dev-env" },
      createdTime: now - 86_400_000 * 3,
      name: SMART_CITY_DEVICES.environment.name,
      type: SMART_CITY_DEVICES.environment.type,
      label: SMART_CITY_DEVICES.environment.displayName,
    },
    token: "demo-token-environment",
    attributes: {
      CLIENT_SCOPE: {
        firmwareVersion: "1.2.0-demo",
        fw_title: "SmartCity-Hub-ESP32",
        fw_version: "1.2.0-demo",
        fw_state: "UPDATED",
        nvsPersisted: true,
        watchdogSec: 10,
      },
      SERVER_SCOPE: {
        displayName: "Trạm môi trường Trung tâm",
        zone: "Trạm quan trắc Trung tâm",
        latitude: 20.98115,
        longitude: 105.79665,
        activeCityScene: "normal",
        activeCitySceneAt: now,
        activeCitySceneBy: "demo@smartcity.vn",
      },
      SHARED_SCOPE: { ...SMART_CITY_DEVICES.environment.defaultConfig },
    },
    telemetry: {
      temperature: 31.4,
      humidity: 64,
      aqi: 410,
      waterLevelPct: 32,
      alarmActive: false,
      buzzerMuted: false,
      lcdPage: 0,
      fsmState: "NORMAL",
      wifiRssi: -54,
      uptimeSec: 1840,
      freeHeapKb: 222,
      mqttReconnects: 0,
      bufferedCount: 0,
      sensorFault: false,
      faultDetail: "OK",
    },
  };

  const devices = new Map<string, DemoDeviceState>([
    [lightState.device.id.id, lightState],
    [parkingState.device.id.id, parkingState],
    [envState.device.id.id, envState],
  ]);

  const assets = new Map<string, TbAsset>([
    [
      "demo-asset-district",
      {
        id: { entityType: "ASSET", id: "demo-asset-district" },
        createdTime: now - 86_400_000 * 3,
        name: SMART_CITY_ASSETS.district.name,
        type: SMART_CITY_ASSETS.district.type,
        label: SMART_CITY_ASSETS.district.label,
      },
    ],
    [
      "demo-asset-zone-a",
      {
        id: { entityType: "ASSET", id: "demo-asset-zone-a" },
        createdTime: now - 86_400_000 * 3,
        name: SMART_CITY_ASSETS.zones.streetlight.name,
        type: SMART_CITY_ASSETS.zones.streetlight.type,
        label: SMART_CITY_ASSETS.zones.streetlight.label,
      },
    ],
    [
      "demo-asset-zone-b",
      {
        id: { entityType: "ASSET", id: "demo-asset-zone-b" },
        createdTime: now - 86_400_000 * 3,
        name: SMART_CITY_ASSETS.zones.parking.name,
        type: SMART_CITY_ASSETS.zones.parking.type,
        label: SMART_CITY_ASSETS.zones.parking.label,
      },
    ],
    [
      "demo-asset-zone-c",
      {
        id: { entityType: "ASSET", id: "demo-asset-zone-c" },
        createdTime: now - 86_400_000 * 3,
        name: SMART_CITY_ASSETS.zones.environment.name,
        type: SMART_CITY_ASSETS.zones.environment.type,
        label: SMART_CITY_ASSETS.zones.environment.label,
      },
    ],
  ]);

  const alarms: TbAlarm[] = [
    {
      id: { entityType: "ALARM", id: "demo-alarm-1" },
      createdTime: now - 95_000,
      startTs: now - 95_000,
      type: "PARKING_FULL",
      originator: parkingState.device.id,
      originatorName: parkingState.device.name,
      severity: "WARNING",
      status: "ACTIVE_UNACK",
      acknowledged: false,
      cleared: false,
      details: { message: "Chỗ đỗ xe đang có xe (dữ liệu mô phỏng)." },
    },
    {
      id: { entityType: "ALARM", id: "demo-alarm-2" },
      createdTime: now - 240_000,
      startTs: now - 240_000,
      type: "HIGH_TEMP",
      originator: envState.device.id,
      originatorName: envState.device.name,
      severity: "MAJOR",
      status: "ACTIVE_UNACK",
      acknowledged: false,
      cleared: false,
      details: { message: "Cảnh báo nhiệt độ tăng cao (dữ liệu mô phỏng)." },
    },
  ];

  const customers: TbCustomer[] = [
    {
      id: { entityType: "CUSTOMER", id: "demo-cust-1" },
      title: "Trung tâm Điều hành Đô thị",
      email: "ops@smartcity.vn",
      address: "Khu A - Trụ sở chính",
    },
    {
      id: { entityType: "CUSTOMER", id: "demo-cust-2" },
      title: "Đội Kỹ thuật Hiện trường",
      email: "field@smartcity.vn",
      address: "Trạm bảo trì Cổng 1",
    },
  ];

  const users: TbUser[] = [
    user,
    {
      id: { entityType: "USER", id: "demo-user-2" },
      email: "field.operator@smartcity.vn",
      authority: "CUSTOMER_USER",
      firstName: "Field",
      lastName: "Technician",
      name: "field.operator@smartcity.vn",
      customerId: customers[1].id,
    },
  ];

  return { user, devices, assets, alarms, customers, users };
}

interface InternalDemoRuntime {
  fetchImpl: typeof fetch;
  runScenario: (scenario: DemoScenarioId) => DemoScenarioResult;
}

function createDemoRuntime(options: DemoClientOptions = {}): InternalDemoRuntime {
  const rpcDelayMs = options.rpcDelayMs ?? 60;
  const state = createInitialState();
  let bootTs = Date.now() - 1_840_000;
  let nextDevSeq = 4;
  let nextAssetSeq = 5;
  let nextAlarmSeq = 3;

  const findByName = (name: string): DemoDeviceState | undefined => {
    for (const entry of state.devices.values()) {
      if (entry.device.name === name) return entry;
    }
    return undefined;
  };

  const pushDemoAlarm = (
    entry: DemoDeviceState,
    type: string,
    severity: TbAlarm["severity"],
    message: string
  ) => {
    const now = Date.now();
    state.alarms.unshift({
      id: { entityType: "ALARM", id: `demo-alarm-${nextAlarmSeq++}` },
      createdTime: now,
      startTs: now,
      type,
      originator: entry.device.id,
      originatorName: entry.device.name,
      severity,
      status: "ACTIVE_UNACK",
      acknowledged: false,
      cleared: false,
      details: { message },
    });
  };

  const runEmergencyRuleChain = (): string[] => {
    const park = findByName(SMART_CITY_DEVICES.parking.name);
    const light = findByName(SMART_CITY_DEVICES.streetlight.name);
    const actions: string[] = [];

    if (park) {
      park.telemetry.mode = "MANUAL";
      park.telemetry.gateOpen = true;
      park.telemetry.gateAngle = 90;
      park.telemetry.fsmState = "EMERGENCY_OPEN";
      actions.push("Bãi đỗ xe Cổng 1: Đã mở khẩn cấp rào chắn");
    }
    if (light) {
      light.telemetry.mode = "MANUAL";
      light.telemetry.lampOn = true;
      light.telemetry.brightness = 100;
      light.telemetry.powerWatts = 60;
      light.telemetry.fsmState = "MANUAL_OVERRIDE";
      actions.push("Đèn đường Khu A: Đã bật sáng tối đa 100%");
    }
    return actions;
  };

  const runScenario = (scenario: DemoScenarioId): DemoScenarioResult => {
    const light = findByName(SMART_CITY_DEVICES.streetlight.name);
    const park = findByName(SMART_CITY_DEVICES.parking.name);
    const env = findByName(SMART_CITY_DEVICES.environment.name);

    if (scenario === "fire_gas" && env) {
      env.telemetry.temperature = 44.5;
      env.telemetry.humidity = 38;
      env.telemetry.aqi = 820;
      env.telemetry.waterLevelPct = 22;
      env.telemetry.alarmActive = true;
      env.telemetry.buzzerMuted = false;
      env.telemetry.fsmState = "ALERT_SOUNDING";
      pushDemoAlarm(
        env,
        "GAS_AQI_CRITICAL",
        "CRITICAL",
        "Đang mô phỏng rò rỉ khí gas / cháy (AQI 820, 44.5°C). Hệ thống tự động đã kích hoạt sơ tán."
      );
      const orchestratedActions = runEmergencyRuleChain();
      return {
        scenario,
        summary: "Đang mô phỏng sự cố khí gas (AQI 820, 44.5°C) — Hệ thống đã tự động mở rào chắn và bật đèn 100%.",
        orchestratedActions,
      };
    }

    if (scenario === "flood" && env) {
      env.telemetry.temperature = 28.5;
      env.telemetry.humidity = 91;
      env.telemetry.aqi = 240;
      env.telemetry.waterLevelPct = 86;
      env.telemetry.alarmActive = true;
      env.telemetry.buzzerMuted = false;
      env.telemetry.fsmState = "ALERT_SOUNDING";
      pushDemoAlarm(
        env,
        "FLOOD_CRITICAL",
        "CRITICAL",
        "Đang mô phỏng ngập nước nghiêm trọng (86%). Hệ thống tự động đã mở rào chắn và bật đèn 100%."
      );
      const orchestratedActions = runEmergencyRuleChain();
      return {
        scenario,
        summary: "Đang mô phỏng cảnh báo ngập nước (86%) — Hệ thống đã tự động mở rào chắn và bật đèn 100%.",
        orchestratedActions,
      };
    }

    if (scenario === "sensor_fault" && env) {
      env.telemetry.sensorFault = true;
      env.telemetry.faultDetail = "DHT22";
      pushDemoAlarm(
        env,
        "SENSOR_FAULT",
        "WARNING",
        "Mất tín hiệu cảm biến nhiệt độ / độ ẩm (mô phỏng chẩn đoán phần cứng)."
      );
      return {
        scenario,
        summary: "Đang mô phỏng lỗi cảm biến nhiệt độ / độ ẩm — Đã tạo cảnh báo phần cứng.",
        orchestratedActions: ["Trạm môi trường Trung tâm: Phát hiện lỗi cảm biến nhiệt ẩm"],
      };
    }

    if (scenario === "night_motion" && light) {
      light.telemetry.mode = "AUTO";
      light.telemetry.lux = 85;
      light.telemetry.motion = true;
      light.telemetry.lampOn = true;
      light.telemetry.brightness = Number(light.attributes.SHARED_SCOPE.activeBrightness ?? 100);
      light.telemetry.powerWatts = Math.round(60 * (Number(light.telemetry.brightness) / 100) * 10) / 10;
      light.telemetry.fsmState = "NIGHT_ACTIVE";
      return {
        scenario,
        summary: "Đang mô phỏng trời tối có chuyển động (85 lux) — Đèn đường đã bật sáng 100%.",
        orchestratedActions: ["Đèn đường Khu A: Bật sáng 100% khi có người qua"],
      };
    }

    if (scenario === "car_arrival" && park) {
      park.telemetry.mode = "AUTO";
      park.telemetry.distanceCm = 14.5;
      park.telemetry.occupied = true;
      park.telemetry.gateOpen = true;
      park.telemetry.gateAngle = 90;
      park.telemetry.fsmState = "GATE_OPEN";
      park.telemetry.dailyVehicles = Number(park.telemetry.dailyVehicles ?? 0) + 1;
      return {
        scenario,
        summary: "Đang mô phỏng xe vào cổng (14.5 cm) — Rào chắn đã tự động mở.",
        orchestratedActions: ["Bãi đỗ xe Cổng 1: Rào chắn đã tự động mở (90°)"],
      };
    }

    // normal recovery
    if (light) {
      light.telemetry.lux = 620;
      light.telemetry.motion = false;
      light.telemetry.lampOn = false;
      light.telemetry.brightness = 0;
      light.telemetry.powerWatts = 0;
      light.telemetry.mode = "AUTO";
      light.telemetry.fsmState = "DAY_OFF";
    }
    if (park) {
      park.telemetry.distanceCm = 82.0;
      park.telemetry.occupied = false;
      park.telemetry.gateOpen = false;
      park.telemetry.gateAngle = 0;
      park.telemetry.mode = "AUTO";
      park.telemetry.fsmState = "VACANT_CLOSED";
    }
    if (env) {
      env.telemetry.temperature = 29.5;
      env.telemetry.humidity = 62;
      env.telemetry.aqi = 210;
      env.telemetry.waterLevelPct = 18;
      env.telemetry.alarmActive = false;
      env.telemetry.buzzerMuted = false;
      env.telemetry.fsmState = "NORMAL";
      env.telemetry.sensorFault = false;
      env.telemetry.faultDetail = "OK";
    }
    const now = Date.now();
    for (const alarm of state.alarms) {
      if (!alarm.cleared) {
        alarm.cleared = true;
        alarm.acknowledged = true;
        alarm.clearTs = now;
        alarm.ackTs = alarm.ackTs ?? now;
        alarm.endTs = now;
        alarm.status = "CLEARED_ACK";
      }
    }
    return {
      scenario: "normal",
      summary: "Đã đưa toàn bộ thiết bị về trạng thái bình thường và đóng các cảnh báo.",
      orchestratedActions: [
        "Đèn đường Khu A: Đã về chế độ tự động",
        "Bãi đỗ xe Cổng 1: Đã về chế độ tự động",
        "Trạm môi trường Trung tâm: Bình thường",
      ],
    };
  };

  const tickSensors = (entry: DemoDeviceState) => {
    const t = entry.telemetry;
    if (entry.device.name === SMART_CITY_DEVICES.streetlight.name) {
      t.lux = t.fsmState === "NIGHT_ACTIVE"
        ? jitter(Number(t.lux), 5, 50, 140, 0)
        : jitter(Number(t.lux), 12, 80, 950, 0);
      if (t.mode === "AUTO") {
        const threshold = Number(entry.attributes.SHARED_SCOPE.luxThreshold ?? 400);
        const idle = Number(entry.attributes.SHARED_SCOPE.idleBrightness ?? 30);
        const active = Number(entry.attributes.SHARED_SCOPE.activeBrightness ?? 100);
        if (Math.random() < 0.08 && t.fsmState !== "NIGHT_ACTIVE") {
          t.motion = !Boolean(t.motion);
        }
        if (Number(t.lux) >= threshold) {
          t.lampOn = false;
          t.brightness = 0;
          t.fsmState = "DAY_OFF";
        } else if (t.motion) {
          t.lampOn = true;
          t.brightness = active;
          t.fsmState = "NIGHT_ACTIVE";
        } else {
          t.lampOn = true;
          t.brightness = idle;
          t.fsmState = "NIGHT_IDLE";
        }
      }
      t.powerWatts = Math.round(60 * (Number(t.brightness) / 100) * 10) / 10;
      if (Number(t.lux) < Number(entry.attributes.SHARED_SCOPE.luxThreshold ?? 400) && Number(t.brightness) < 100) {
        const savedDelta = (60 * ((100 - Number(t.brightness)) / 100) * 2) / 3600;
        t.energySavedWh = Math.round((Number(t.energySavedWh ?? 0) + savedDelta) * 100) / 100;
      }
    } else if (entry.device.name === SMART_CITY_DEVICES.parking.name) {
      if (t.mode === "AUTO") {
        t.distanceCm = t.fsmState === "GATE_OPEN"
          ? jitter(Number(t.distanceCm), 0.6, 10, 20, 1)
          : jitter(Number(t.distanceCm), 1.1, 10, 88, 1);
        const occDist = Number(entry.attributes.SHARED_SCOPE.occupiedDistanceCm ?? 25);
        t.occupied = Number(t.distanceCm) <= occDist;
        t.fsmState = t.gateOpen
          ? "GATE_OPEN"
          : t.occupied
            ? "OCCUPIED_CLOSED"
            : "VACANT_CLOSED";
      }
    } else if (entry.device.name === SMART_CITY_DEVICES.environment.name) {
      if (t.alarmActive) {
        // Keep active emergency readings pinned above threshold so alerts stay realistic
        t.temperature = jitter(Number(t.temperature), 0.2, 24, 52, 1);
        t.aqi = jitter(Number(t.aqi), 6, 180, 920, 0);
        t.waterLevelPct = jitter(Number(t.waterLevelPct), 0.8, 15, 96, 0);
      } else {
        t.temperature = jitter(Number(t.temperature), 0.3, 24, 37, 1);
        t.humidity = jitter(Number(t.humidity), 1, 45, 85, 0);
        t.aqi = jitter(Number(t.aqi), 12, 150, 560, 0);
        t.waterLevelPct = jitter(Number(t.waterLevelPct), 1.5, 10, 68, 0);
      }
      t.wifiRssi = jitter(Number(t.wifiRssi ?? -54), 2, -66, -46, 0);
      t.uptimeSec = Math.max(1, Math.floor((Date.now() - bootTs) / 1000));
      t.freeHeapKb = jitter(Number(t.freeHeapKb ?? 222), 1, 214, 228, 0);
      t.mqttReconnects = Number(t.mqttReconnects ?? 0);
    }
  };

  const buildHistory = (
    entry: DemoDeviceState,
    keys: string[],
    startTs: number,
    endTs: number
  ): Record<string, Array<{ ts: number; value: unknown }>> => {
    const points = 36;
    const span = Math.max(1, endTs - startTs);
    const out: Record<string, Array<{ ts: number; value: unknown }>> = {};

    for (const key of keys) {
      const base = entry.telemetry[key];
      const series: Array<{ ts: number; value: unknown }> = [];
      for (let i = 0; i < points; i++) {
        const ts = Math.round(startTs + (span * i) / (points - 1));
        if (typeof base === "number") {
          const wave = Math.sin(i * 0.45) * (key === "temperature" ? 1.4 : key === "lux" ? 55 : key === "aqi" ? 42 : key === "distanceCm" ? 4 : 6);
          const drift = (Math.random() - 0.5) * (key === "temperature" ? 0.4 : 4);
          const val = Math.round((base + wave + drift) * 10) / 10;
          series.push({ ts, value: Math.max(0, val) });
        } else {
          series.push({ ts, value: base });
        }
      }
      out[key] = series;
    }
    return out;
  };

  const parseBody = (init?: RequestInit): Record<string, unknown> => {
    if (!init?.body) return {};
    try {
      return JSON.parse(String(init.body)) as Record<string, unknown>;
    } catch {
      return {};
    }
  };

  const fetchImpl: typeof fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const { path, params } = parseUrlParts(rawUrl);
    const body = parseBody(init);

    // Auth
    if ((path === "/api/auth/login" || path === "/api/auth/token") && method === "POST") {
      return jsonResp({ token: "demo-jwt-token", refreshToken: "demo-refresh-token" });
    }
    if (path === "/api/auth/logout" && method === "POST") {
      return new Response(null, { status: 204 });
    }
    if (path === "/api/auth/user" && method === "GET") {
      return jsonResp(state.user);
    }

    // Devices
    if (path === "/api/tenant/devices" && method === "GET") {
      const deviceName = params.get("deviceName");
      if (deviceName) {
        const found = Array.from(state.devices.values()).find((d) => d.device.name === deviceName);
        return found ? jsonResp(found.device) : jsonResp({ message: "Device not found" }, 404);
      }
      const search = (params.get("textSearch") ?? "").toLowerCase();
      const typeFilter = params.get("type") ?? "";
      const list = Array.from(state.devices.values())
        .map((d) => d.device)
        .filter((d) => (!typeFilter || d.type === typeFilter))
        .filter(
          (d) =>
            !search ||
            d.name.toLowerCase().includes(search) ||
            (d.label ?? "").toLowerCase().includes(search)
        );
      return jsonResp(paginate(list, params));
    }

    if (path === "/api/device" && method === "POST") {
      const id = `demo-dev-${nextDevSeq++}`;
      const device: TbDevice = {
        id: { entityType: "DEVICE", id },
        createdTime: Date.now(),
        name: String(body.name ?? `Demo-Device-${nextDevSeq}`),
        type: String(body.type ?? "default"),
        label: typeof body.label === "string" ? body.label : undefined,
        additionalInfo: (body.additionalInfo as Record<string, unknown> | undefined) ?? undefined,
      };
      state.devices.set(id, {
        device,
        token: `demo-token-${nextDevSeq}`,
        attributes: { CLIENT_SCOPE: {}, SERVER_SCOPE: {}, SHARED_SCOPE: {} },
        telemetry: {},
      });
      return jsonResp(device);
    }

    const credMatch = path.match(/^\/api\/device\/([^/]+)\/credentials$/);
    if (credMatch && method === "GET") {
      const entry = state.devices.get(decodeURIComponent(credMatch[1]));
      if (!entry) return jsonResp({ message: "Device not found" }, 404);
      return jsonResp({
        deviceId: entry.device.id,
        credentialsType: "ACCESS_TOKEN",
        credentialsId: entry.token,
      });
    }

    const delDevMatch = path.match(/^\/api\/device\/([^/]+)$/);
    if (delDevMatch && method === "DELETE") {
      state.devices.delete(decodeURIComponent(delDevMatch[1]));
      return new Response(null, { status: 204 });
    }

    // Telemetry timeseries
    const tsMatch = path.match(/^\/api\/plugins\/telemetry\/DEVICE\/([^/]+)\/values\/timeseries$/);
    if (tsMatch && method === "GET") {
      const entry = state.devices.get(decodeURIComponent(tsMatch[1]));
      if (!entry) return jsonResp({ message: "Device not found" }, 404);

      const keysParam = params.get("keys");
      const keys = keysParam
        ? keysParam.split(",").map((k) => k.trim()).filter(Boolean)
        : Object.keys(entry.telemetry);

      const startTs = params.get("startTs");
      const endTs = params.get("endTs");
      if (startTs && endTs) {
        return jsonResp(buildHistory(entry, keys, Number(startTs), Number(endTs)));
      }

      tickSensors(entry);
      const ts = Date.now();
      const out: Record<string, Array<{ ts: number; value: unknown }>> = {};
      for (const key of keys) {
        if (key in entry.telemetry) {
          out[key] = [{ ts, value: entry.telemetry[key] }];
        }
      }
      return jsonResp(out);
    }

    // Attributes GET
    const attrGetMatch = path.match(
      /^\/api\/plugins\/telemetry\/DEVICE\/([^/]+)\/values\/attributes\/(CLIENT_SCOPE|SHARED_SCOPE|SERVER_SCOPE)$/
    );
    if (attrGetMatch && method === "GET") {
      const entry = state.devices.get(decodeURIComponent(attrGetMatch[1]));
      if (!entry) return jsonResp({ message: "Device not found" }, 404);
      const scope = attrGetMatch[2] as TbAttributeScope;
      const keysParam = params.get("keys");
      const keys = keysParam
        ? keysParam.split(",").map((k) => k.trim()).filter(Boolean)
        : Object.keys(entry.attributes[scope]);
      const ts = Date.now();
      const list = keys
        .filter((k) => k in entry.attributes[scope])
        .map((key) => ({ lastUpdateTs: ts, key, value: entry.attributes[scope][key] }));
      return jsonResp(list);
    }

    // Attributes POST
    const attrPostMatch = path.match(
      /^\/api\/plugins\/telemetry\/DEVICE\/([^/]+)\/(CLIENT_SCOPE|SHARED_SCOPE|SERVER_SCOPE)$/
    );
    if (attrPostMatch && method === "POST") {
      const entry = state.devices.get(decodeURIComponent(attrPostMatch[1]));
      if (!entry) return jsonResp({ message: "Device not found" }, 404);
      const scope = attrPostMatch[2] as TbAttributeScope;
      Object.assign(entry.attributes[scope], body);
      return new Response(null, { status: 200 });
    }

    // Two-way RPC
    const rpcMatch = path.match(/^\/api\/rpc\/twoway\/([^/]+)$/);
    if (rpcMatch && method === "POST") {
      const entry = state.devices.get(decodeURIComponent(rpcMatch[1]));
      if (!entry) return jsonResp({ message: "Device not found" }, 404);
      const rpcMethod = String(body.method ?? "");
      const rpcParams = (body.params as Record<string, unknown> | undefined) ?? {};
      const jitterDelay = rpcDelayMs > 0 ? Math.max(0, rpcDelayMs + Math.round((Math.random() - 0.5) * 30)) : 0;
      await sleep(jitterDelay);

      const t = entry.telemetry;
      if (rpcMethod === "setLight") {
        const mode = rpcParams.mode === "AUTO" ? "AUTO" : rpcParams.mode === "MANUAL" ? "MANUAL" : t.mode;
        t.mode = mode;
        if (mode === "AUTO") {
          const threshold = Number(entry.attributes.SHARED_SCOPE.luxThreshold ?? 400);
          const idle = Number(entry.attributes.SHARED_SCOPE.idleBrightness ?? 30);
          if (Number(t.lux) >= threshold) {
            t.lampOn = false;
            t.brightness = 0;
            t.fsmState = "DAY_OFF";
          } else {
            t.lampOn = true;
            t.brightness = idle;
            t.fsmState = "NIGHT_IDLE";
          }
        } else {
          if (typeof rpcParams.brightness === "number") {
            t.brightness = clamp(Math.round(rpcParams.brightness), 0, 100);
          }
          if (typeof rpcParams.on === "boolean") {
            t.lampOn = rpcParams.on;
            if (!rpcParams.on) t.brightness = 0;
          } else {
            t.lampOn = Number(t.brightness) > 0;
          }
          t.fsmState = "MANUAL_OVERRIDE";
        }
        t.powerWatts = Math.round(60 * (Number(t.brightness) / 100) * 10) / 10;
        return jsonResp({
          ok: true,
          mode: t.mode,
          lampOn: t.lampOn,
          brightness: t.brightness,
          fsmState: t.fsmState,
        });
      }

      if (rpcMethod === "setGate") {
        const mode = rpcParams.mode === "AUTO" ? "AUTO" : rpcParams.mode === "MANUAL" ? "MANUAL" : t.mode;
        t.mode = mode;
        if (mode === "AUTO") {
          t.gateOpen = false;
          t.gateAngle = 0;
          t.fsmState = t.occupied ? "OCCUPIED_CLOSED" : "VACANT_CLOSED";
        } else {
          const action = String(rpcParams.action ?? "");
          if (action === "EMERGENCY_OPEN") {
            t.gateOpen = true;
            t.gateAngle = 90;
            t.fsmState = "EMERGENCY_OPEN";
          } else if (action === "OPEN") {
            t.gateOpen = true;
            t.gateAngle = 90;
            t.fsmState = "GATE_OPENING";
          } else if (action === "CLOSE") {
            t.gateOpen = false;
            t.gateAngle = 0;
            t.fsmState = t.occupied ? "OCCUPIED_CLOSED" : "VACANT_CLOSED";
          }
        }
        return jsonResp({
          ok: true,
          mode: t.mode,
          gateOpen: t.gateOpen,
          gateAngle: t.gateAngle,
          fsmState: t.fsmState,
        });
      }

      if (rpcMethod === "setAlarm") {
        const action = String(rpcParams.action ?? "");
        if (action === "MUTE") {
          t.buzzerMuted = true;
          if (t.alarmActive) t.fsmState = "ALERT_MUTED";
        } else if (action === "UNMUTE") {
          t.buzzerMuted = false;
          t.alarmActive = false;
          t.fsmState = "NORMAL";
        } else if (action === "TEST") {
          t.alarmActive = true;
          t.buzzerMuted = false;
          t.fsmState = "ALERT_SOUNDING";
          const now = Date.now();
          state.alarms.unshift({
            id: { entityType: "ALARM", id: `demo-alarm-${nextAlarmSeq++}` },
            createdTime: now,
            startTs: now,
            type: "TEST_ALARM",
            originator: entry.device.id,
            originatorName: entry.device.name,
            severity: "WARNING",
            status: "ACTIVE_UNACK",
            acknowledged: false,
            cleared: false,
            details: { message: "Còi báo động được kích hoạt kiểm tra (Demo)." },
          });
        }
        return jsonResp({
          ok: true,
          alarmActive: t.alarmActive,
          buzzerMuted: t.buzzerMuted,
          fsmState: t.fsmState,
        });
      }

      if (rpcMethod === "setLcdPage") {
        const page = rpcParams.page;
        if (page === "NEXT") {
          t.lcdPage = (Number(t.lcdPage ?? 0) + 1) % 3;
        } else if (page === 0 || page === 1 || page === 2) {
          t.lcdPage = page;
        }
        return jsonResp({ ok: true, page: t.lcdPage });
      }

      if (rpcMethod === "getState") {
        return jsonResp({ ok: true, device: entry.device.name, ...t });
      }

      if (rpcMethod === "getDiagnostics") {
        const light = findByName(SMART_CITY_DEVICES.streetlight.name);
        const park = findByName(SMART_CITY_DEVICES.parking.name);
        const env = findByName(SMART_CITY_DEVICES.environment.name);
        return jsonResp({
          ok: true,
          firmwareVersion: "1.2.0-demo",
          fwTitle: "SmartCity-Hub-ESP32",
          uptimeSec: Math.max(0, Math.floor((Date.now() - bootTs) / 1000)),
          wifiRssi: Number(env?.telemetry.wifiRssi ?? -54),
          freeHeapKb: Number(env?.telemetry.freeHeapKb ?? 222),
          mqttReconnects: Number(env?.telemetry.mqttReconnects ?? 0),
          nvsPersisted: true,
          watchdogSec: 10,
          mqttTls: false,
          mqttPort: 1883,
          ntpSynced: true,
          bufferedCount: Number(env?.telemetry.bufferedCount ?? 0),
          sensorFault: Boolean(env?.telemetry.sensorFault ?? false),
          faultDetail: String(env?.telemetry.faultDetail ?? "OK"),
          energySavedWh: Number(light?.telemetry.energySavedWh ?? 0),
          dailyVehicles: Number(park?.telemetry.dailyVehicles ?? 0),
          avgDwellSec: Number(park?.telemetry.avgDwellSec ?? 0),
        });
      }

      if (rpcMethod === "rebootDevice") {
        if (rpcParams.confirm !== true) {
          return jsonResp({ ok: false, error: "Confirmation required (confirm: true)" });
        }
        bootTs = Date.now();
        const env = findByName(SMART_CITY_DEVICES.environment.name);
        if (env) {
          env.telemetry.uptimeSec = 0;
          env.telemetry.bufferedCount = 0;
        }
        return jsonResp({ ok: true, rebooting: true, delayMs: 500 });
      }

      return jsonResp({ ok: true, method: rpcMethod, params: rpcParams });
    }

    // Alarms
    if (path === "/api/alarms" && method === "GET") {
      const searchStatus = params.get("searchStatus") ?? "ANY";
      const filtered = state.alarms.filter((a) => {
        if (searchStatus === "ACTIVE") return a.status.startsWith("ACTIVE_");
        if (searchStatus === "CLEARED") return a.status.startsWith("CLEARED_");
        if (searchStatus === "UNACK") return a.status.endsWith("_UNACK");
        if (searchStatus === "ACK") return a.status.endsWith("_ACK");
        return true;
      });
      return jsonResp(paginate(filtered, params));
    }

    const devAlarmMatch = path.match(/^\/api\/alarm\/DEVICE\/([^/]+)$/);
    if (devAlarmMatch && method === "GET") {
      const devId = decodeURIComponent(devAlarmMatch[1]);
      const filtered = state.alarms.filter((a) => a.originator.id === devId);
      return jsonResp(paginate(filtered, params));
    }

    const ackMatch = path.match(/^\/api\/alarm\/([^/]+)\/ack$/);
    if (ackMatch && method === "POST") {
      const alarm = state.alarms.find((a) => a.id.id === decodeURIComponent(ackMatch[1]));
      if (!alarm) return jsonResp({ message: "Alarm not found" }, 404);
      alarm.acknowledged = true;
      alarm.ackTs = Date.now();
      alarm.status = alarm.status.startsWith("CLEARED_") ? "CLEARED_ACK" : "ACTIVE_ACK";
      return jsonResp(alarm);
    }

    const clearMatch = path.match(/^\/api\/alarm\/([^/]+)\/clear$/);
    if (clearMatch && method === "POST") {
      const alarm = state.alarms.find((a) => a.id.id === decodeURIComponent(clearMatch[1]));
      if (!alarm) return jsonResp({ message: "Alarm not found" }, 404);
      alarm.cleared = true;
      alarm.clearTs = Date.now();
      alarm.endTs = Date.now();
      alarm.status = alarm.status.endsWith("_ACK") ? "CLEARED_ACK" : "CLEARED_UNACK";
      return jsonResp(alarm);
    }

    // Customers & Users
    if (path === "/api/tenant/assets" && method === "GET") {
      const assetName = params.get("assetName");
      if (assetName) {
        const found = Array.from(state.assets.values()).find((a) => a.name === assetName);
        return found ? jsonResp(found) : jsonResp({ message: "Asset not found" }, 404);
      }
      const search = (params.get("textSearch") ?? "").toLowerCase();
      const typeFilter = params.get("type") ?? "";
      const list = Array.from(state.assets.values())
        .filter((a) => (!typeFilter || a.type === typeFilter))
        .filter(
          (a) =>
            !search ||
            a.name.toLowerCase().includes(search) ||
            (a.label ?? "").toLowerCase().includes(search)
        );
      return jsonResp(paginate(list, params));
    }

    if (path === "/api/asset" && method === "POST") {
      const id = `demo-asset-${nextAssetSeq++}`;
      const asset: TbAsset = {
        id: { entityType: "ASSET", id },
        createdTime: Date.now(),
        name: String(body.name ?? `Demo-Asset-${nextAssetSeq}`),
        type: String(body.type ?? "SmartCityZone"),
        label: typeof body.label === "string" ? body.label : undefined,
        additionalInfo: (body.additionalInfo as Record<string, unknown> | undefined) ?? undefined,
      };
      state.assets.set(id, asset);
      return jsonResp(asset);
    }

    if (path === "/api/relation" && method === "POST") {
      return new Response(null, { status: 200 });
    }

    if (path === "/api/customers" && method === "GET") {
      return jsonResp(paginate(state.customers, params));
    }
    if (path === "/api/users" && method === "GET") {
      return jsonResp(paginate(state.users, params));
    }

    return jsonResp({ message: `Demo endpoint not implemented: ${method} ${path}` }, 404);
  };

  return { fetchImpl, runScenario };
}

export function createDemoFetch(options: DemoClientOptions = {}): typeof fetch {
  return createDemoRuntime(options).fetchImpl;
}

export function createDemoClient(options: DemoClientOptions = {}): ThingsBoardClient {
  const storage = new MemoryTokenStorage();
  storage.setTokens({ token: "demo-jwt-token", refreshToken: "demo-refresh-token" });
  const runtime = createDemoRuntime(options);
  const client = new ThingsBoardClient({
    baseUrl: DEMO_BASE_URL,
    wsUrl: null,
    storage,
    fetchImpl: runtime.fetchImpl,
    defaultTimeoutMs: 5000,
  });
  demoScenarioHandlers.set(client, runtime.runScenario);
  return client;
}
