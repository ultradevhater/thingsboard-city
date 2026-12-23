export const SMART_CITY_DEVICES = {
  streetlight: {
    name: "Smart-Streetlight-01",
    type: "SmartStreetlight",
    displayName: "Đèn đường thông minh A1",
    telemetryKeys: [
      "lux",
      "motion",
      "lampOn",
      "brightness",
      "mode",
      "fsmState",
      "powerWatts",
      "energySavedWh",
    ] as const,
    defaultConfig: {
      luxThreshold: 400,
      idleBrightness: 30,
      activeBrightness: 100,
      motionHoldSec: 10,
    },
  },
  parking: {
    name: "Smart-Parking-01",
    type: "SmartParking",
    displayName: "Bãi đỗ xe Cổng 1",
    telemetryKeys: [
      "distanceCm",
      "occupied",
      "gateOpen",
      "gateAngle",
      "mode",
      "fsmState",
      "dailyVehicles",
      "avgDwellSec",
    ] as const,
    defaultConfig: {
      occupiedDistanceCm: 25,
      gateAutoCloseSec: 5,
    },
  },
  environment: {
    name: "Smart-Environment-01",
    type: "SmartEnvironment",
    displayName: "Trạm môi trường Trung tâm",
    telemetryKeys: [
      "temperature",
      "humidity",
      "aqi",
      "waterLevelPct",
      "alarmActive",
      "buzzerMuted",
      "lcdPage",
      "fsmState",
      "wifiRssi",
      "uptimeSec",
      "freeHeapKb",
      "mqttReconnects",
      "bufferedCount",
      "sensorFault",
      "faultDetail",
    ] as const,
    defaultConfig: {
      tempAlarmThreshold: 38.0,
      aqiAlarmThreshold: 600,
      floodAlarmThreshold: 75,
    },
  },
} as const;

export const SMART_CITY_ASSETS = {
  district: {
    name: "SmartCity-District-01",
    type: "SmartCityDistrict",
    label: "Khu đô thị HVKTMM",
  },
  zones: {
    streetlight: {
      name: "Zone-A-Lighting",
      type: "SmartCityZone",
      label: "Khu A – Tuyến chiếu sáng",
      deviceName: SMART_CITY_DEVICES.streetlight.name,
    },
    parking: {
      name: "Zone-B-Parking",
      type: "SmartCityZone",
      label: "Khu B – Bãi đỗ xe thông minh",
      deviceName: SMART_CITY_DEVICES.parking.name,
    },
    environment: {
      name: "Zone-C-Environment",
      type: "SmartCityZone",
      label: "Khu C – Trạm môi trường & ngập lụt",
      deviceName: SMART_CITY_DEVICES.environment.name,
    },
  },
} as const;

export interface TbEntityId {
  entityType: string;
  id: string;
}

export interface TbAuthTokens {
  token: string;
  refreshToken: string;
}

export interface TbUser {
  id: TbEntityId;
  tenantId?: TbEntityId;
  customerId?: TbEntityId;
  email: string;
  authority: "SYS_ADMIN" | "TENANT_ADMIN" | "CUSTOMER_USER" | string;
  firstName?: string;
  lastName?: string;
  name?: string;
  additionalInfo?: Record<string, unknown>;
}

export interface TbPageData<T> {
  data: T[];
  totalPages: number;
  totalElements: number;
  hasNext: boolean;
}

export interface TbDevice {
  id: TbEntityId;
  createdTime?: number;
  tenantId?: TbEntityId;
  customerId?: TbEntityId;
  name: string;
  type: string;
  label?: string;
  deviceProfileId?: TbEntityId;
  additionalInfo?: Record<string, unknown>;
}

export interface TbAsset {
  id: TbEntityId;
  createdTime?: number;
  tenantId?: TbEntityId;
  customerId?: TbEntityId;
  name: string;
  type: string;
  label?: string;
  additionalInfo?: Record<string, unknown>;
}

export interface SmartCityAssetHierarchy {
  district: TbAsset | null;
  zones: {
    streetlight: TbAsset | null;
    parking: TbAsset | null;
    environment: TbAsset | null;
  };
  all: TbAsset[];
}

export type CitySceneId = "normal" | "eco_night" | "peak_event" | "emergency_evac";

export interface CitySceneMeta {
  id: CitySceneId;
  label: string;
  shortLabel: string;
  description: string;
  tone: "normal" | "eco" | "warning" | "critical";
  requiresConfirm: boolean;
}

export interface CitySceneState {
  sceneId: CitySceneId;
  updatedAt?: number;
  updatedBy?: string;
}

export interface ApplyCitySceneOptions {
  confirm?: boolean;
  actor?: string;
}

export interface ApplyCitySceneResult {
  ok: boolean;
  partial: boolean;
  scene: CitySceneId;
  appliedActions: string[];
  failedActions: string[];
  summary: string;
}

export type ZoneHealthStatus = "healthy" | "warning" | "critical";

export interface ZoneHealth {
  zoneKey: "streetlight" | "parking" | "environment";
  zoneName: string;
  label: string;
  deviceName: string;
  status: ZoneHealthStatus;
  statusLabel: string;
  detail: string;
  activeAlarmCount: number;
}

export interface CityMetricsSummary {
  safetyScore: number;
  safetyLevel: ZoneHealthStatus;
  safetyLabel: string;
  efficiencyPct: number;
  energySavedWh: number;
  activeCriticalCount: number;
  activeAlarmCount: number;
  sensorFaultActive: boolean;
  zones: ZoneHealth[];
  deductions: string[];
}

export interface TbDeviceCredentials {
  id?: TbEntityId;
  deviceId: TbEntityId;
  credentialsType: string;
  credentialsId: string;
  credentialsValue?: string | null;
}

export interface TbTelemetryEntry {
  ts: number;
  value: unknown;
}

export type TbTelemetryMap = Record<string, TbTelemetryEntry[]>;

export type TbAttributeScope = "CLIENT_SCOPE" | "SHARED_SCOPE" | "SERVER_SCOPE";

export interface TbAttributeEntry {
  lastUpdateTs: number;
  key: string;
  value: unknown;
}

export type TbAlarmSeverity = "CRITICAL" | "MAJOR" | "MINOR" | "WARNING" | "INDETERMINATE";

export type TbAlarmStatus =
  | "ACTIVE_UNACK"
  | "ACTIVE_ACK"
  | "CLEARED_UNACK"
  | "CLEARED_ACK";

export interface TbAlarm {
  id: TbEntityId;
  createdTime: number;
  startTs: number;
  endTs?: number;
  ackTs?: number;
  clearTs?: number;
  type: string;
  originator: TbEntityId;
  originatorName?: string;
  severity: TbAlarmSeverity;
  status: TbAlarmStatus;
  details?: Record<string, unknown>;
  acknowledged?: boolean;
  cleared?: boolean;
}

export interface TbCustomer {
  id: TbEntityId;
  title: string;
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  additionalInfo?: Record<string, unknown>;
}

export type OperatingMode = "AUTO" | "MANUAL";

export interface StreetlightTelemetry {
  ts: number;
  lux: number;
  motion: boolean;
  lampOn: boolean;
  brightness: number;
  mode: OperatingMode;
  fsmState: string;
  powerWatts?: number;
  energySavedWh?: number;
}

export interface ParkingTelemetry {
  ts: number;
  distanceCm: number;
  occupied: boolean;
  gateOpen: boolean;
  gateAngle: number;
  mode: OperatingMode;
  fsmState: string;
  dailyVehicles?: number;
  avgDwellSec?: number;
}

export interface EnvironmentTelemetry {
  ts: number;
  temperature: number;
  humidity: number;
  aqi: number;
  waterLevelPct: number;
  alarmActive: boolean;
  buzzerMuted: boolean;
  lcdPage: number;
  fsmState: string;
  wifiRssi?: number;
  uptimeSec?: number;
  freeHeapKb?: number;
  mqttReconnects?: number;
  bufferedCount?: number;
  sensorFault?: boolean;
  faultDetail?: string;
}

export interface StreetlightConfig {
  luxThreshold: number;
  idleBrightness: number;
  activeBrightness: number;
  motionHoldSec: number;
}

export interface ParkingConfig {
  occupiedDistanceCm: number;
  gateAutoCloseSec: number;
}

export interface EnvironmentConfig {
  tempAlarmThreshold: number;
  aqiAlarmThreshold: number;
  floodAlarmThreshold: number;
}

export interface DeviceLocationMeta {
  displayName?: string;
  zone?: string;
  latitude?: number;
  longitude?: number;
}

export interface SmartCityDeviceRegistry {
  streetlight: TbDevice | null;
  parking: TbDevice | null;
  environment: TbDevice | null;
  all: TbDevice[];
}

export interface SetLightParams {
  mode?: OperatingMode;
  on?: boolean;
  brightness?: number;
}

export interface SetLightResponse {
  ok: boolean;
  mode?: OperatingMode;
  lampOn?: boolean;
  brightness?: number;
  error?: string;
}

export interface SetGateParams {
  mode?: OperatingMode;
  action?: "OPEN" | "CLOSE" | "EMERGENCY_OPEN";
}

export interface SetGateResponse {
  ok: boolean;
  mode?: OperatingMode;
  gateOpen?: boolean;
  gateAngle?: number;
  fsmState?: string;
  error?: string;
}

export interface SetAlarmParams {
  action: "MUTE" | "UNMUTE" | "TEST";
}

export interface SetAlarmResponse {
  ok: boolean;
  alarmActive?: boolean;
  buzzerMuted?: boolean;
  error?: string;
}

export interface SetLcdPageParams {
  page: 0 | 1 | 2 | "NEXT";
}

export interface SetLcdPageResponse {
  ok: boolean;
  page?: number;
  error?: string;
}

export interface DiagnosticsResponse {
  ok: boolean;
  firmwareVersion?: string;
  fwTitle?: string;
  uptimeSec?: number;
  wifiRssi?: number;
  freeHeapKb?: number;
  mqttReconnects?: number;
  nvsPersisted?: boolean;
  watchdogSec?: number;
  mqttTls?: boolean;
  mqttPort?: number;
  ntpSynced?: boolean;
  bufferedCount?: number;
  sensorFault?: boolean;
  faultDetail?: string;
  energySavedWh?: number;
  dailyVehicles?: number;
  avgDwellSec?: number;
  error?: string;
}

export interface RebootDeviceParams {
  confirm: boolean;
}

export interface RebootDeviceResponse {
  ok: boolean;
  rebooting?: boolean;
  delayMs?: number;
  error?: string;
}

export interface RpcCallResult<T = Record<string, unknown>> {
  deviceId: string;
  method: string;
  params: Record<string, unknown>;
  response: T;
  latencyMs: number;
  timestamp: number;
}

export interface TokenStorage {
  getTokens(): Promise<TbAuthTokens | null> | TbAuthTokens | null;
  setTokens(tokens: TbAuthTokens): Promise<void> | void;
  clearTokens(): Promise<void> | void;
}

export class MemoryTokenStorage implements TokenStorage {
  private tokens: TbAuthTokens | null = null;

  getTokens(): TbAuthTokens | null {
    return this.tokens ? { ...this.tokens } : null;
  }

  setTokens(tokens: TbAuthTokens): void {
    this.tokens = { ...tokens };
  }

  clearTokens(): void {
    this.tokens = null;
  }
}

export type LiveTransportMode = "websocket" | "polling" | "disconnected";
