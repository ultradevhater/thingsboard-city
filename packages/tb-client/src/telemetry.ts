import type { ThingsBoardClient } from "./client.js";
import type {
  EnvironmentTelemetry,
  LiveTransportMode,
  OperatingMode,
  ParkingTelemetry,
  StreetlightTelemetry,
  TbTelemetryMap,
} from "./types.js";

export function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function toBoolean(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const norm = value.trim().toLowerCase();
    if (norm === "true" || norm === "1") return true;
    if (norm === "false" || norm === "0") return false;
  }
  return fallback;
}

export function toStringVal(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function latestEntry(map: TbTelemetryMap, key: string): { ts: number; value: unknown } | undefined {
  const list = map[key];
  if (!list || list.length === 0) return undefined;
  return list[0];
}

function maxTs(map: TbTelemetryMap): number {
  let latest = 0;
  for (const entries of Object.values(map)) {
    if (entries && entries.length > 0 && entries[0].ts > latest) {
      latest = entries[0].ts;
    }
  }
  return latest;
}

function parseMode(value: unknown): OperatingMode {
  return toStringVal(value, "AUTO").toUpperCase() === "MANUAL" ? "MANUAL" : "AUTO";
}

export function parseStreetlightTelemetry(map: TbTelemetryMap): StreetlightTelemetry {
  const result: StreetlightTelemetry = {
    ts: maxTs(map),
    lux: toNumber(latestEntry(map, "lux")?.value, 0),
    motion: toBoolean(latestEntry(map, "motion")?.value, false),
    lampOn: toBoolean(latestEntry(map, "lampOn")?.value, false),
    brightness: toNumber(latestEntry(map, "brightness")?.value, 0),
    mode: parseMode(latestEntry(map, "mode")?.value),
    fsmState: toStringVal(latestEntry(map, "fsmState")?.value, "UNKNOWN"),
  };

  const powerWatts = latestEntry(map, "powerWatts");
  if (powerWatts !== undefined) result.powerWatts = toNumber(powerWatts.value, 0);
  const energySavedWh = latestEntry(map, "energySavedWh");
  if (energySavedWh !== undefined) result.energySavedWh = toNumber(energySavedWh.value, 0);

  return result;
}

export function parseParkingTelemetry(map: TbTelemetryMap): ParkingTelemetry {
  const result: ParkingTelemetry = {
    ts: maxTs(map),
    distanceCm: toNumber(latestEntry(map, "distanceCm")?.value, 0),
    occupied: toBoolean(latestEntry(map, "occupied")?.value, false),
    gateOpen: toBoolean(latestEntry(map, "gateOpen")?.value, false),
    gateAngle: toNumber(latestEntry(map, "gateAngle")?.value, 0),
    mode: parseMode(latestEntry(map, "mode")?.value),
    fsmState: toStringVal(latestEntry(map, "fsmState")?.value, "UNKNOWN"),
  };

  const dailyVehicles = latestEntry(map, "dailyVehicles");
  if (dailyVehicles !== undefined) result.dailyVehicles = toNumber(dailyVehicles.value, 0);
  const avgDwellSec = latestEntry(map, "avgDwellSec");
  if (avgDwellSec !== undefined) result.avgDwellSec = toNumber(avgDwellSec.value, 0);

  return result;
}

export function parseEnvironmentTelemetry(map: TbTelemetryMap): EnvironmentTelemetry {
  const result: EnvironmentTelemetry = {
    ts: maxTs(map),
    temperature: toNumber(latestEntry(map, "temperature")?.value, 0),
    humidity: toNumber(latestEntry(map, "humidity")?.value, 0),
    aqi: toNumber(latestEntry(map, "aqi")?.value, 0),
    waterLevelPct: toNumber(latestEntry(map, "waterLevelPct")?.value, 0),
    alarmActive: toBoolean(latestEntry(map, "alarmActive")?.value, false),
    buzzerMuted: toBoolean(latestEntry(map, "buzzerMuted")?.value, false),
    lcdPage: toNumber(latestEntry(map, "lcdPage")?.value, 0),
    fsmState: toStringVal(latestEntry(map, "fsmState")?.value, "UNKNOWN"),
  };

  const wifiRssi = latestEntry(map, "wifiRssi");
  if (wifiRssi !== undefined) result.wifiRssi = toNumber(wifiRssi.value, 0);
  const uptimeSec = latestEntry(map, "uptimeSec");
  if (uptimeSec !== undefined) result.uptimeSec = toNumber(uptimeSec.value, 0);
  const freeHeapKb = latestEntry(map, "freeHeapKb");
  if (freeHeapKb !== undefined) result.freeHeapKb = toNumber(freeHeapKb.value, 0);
  const mqttReconnects = latestEntry(map, "mqttReconnects");
  if (mqttReconnects !== undefined) result.mqttReconnects = toNumber(mqttReconnects.value, 0);
  const bufferedCount = latestEntry(map, "bufferedCount");
  if (bufferedCount !== undefined) result.bufferedCount = toNumber(bufferedCount.value, 0);
  const sensorFault = latestEntry(map, "sensorFault");
  if (sensorFault !== undefined) result.sensorFault = toBoolean(sensorFault.value, false);
  const faultDetail = latestEntry(map, "faultDetail");
  if (faultDetail !== undefined) result.faultDetail = toStringVal(faultDetail.value, "OK");

  return result;
}

export interface TelemetrySubscribeOptions {
  deviceIds: string[];
  keysByDevice?: Record<string, string[]>;
  intervalMs?: number;
  preferWebSocket?: boolean;
  onData: (deviceId: string, telemetry: TbTelemetryMap) => void;
  onStatus?: (mode: LiveTransportMode) => void;
  onError?: (error: unknown) => void;
}

export interface TelemetrySubscription {
  stop(): void;
}

interface TbWsFrame {
  subscriptionId?: number;
  data?: Record<string, [number, unknown][]>;
}

export class TelemetryApi {
  constructor(
    private readonly client: ThingsBoardClient,
    private readonly getWebSocketCtor: () => typeof WebSocket | undefined
  ) {}

  public async getLatest(deviceId: string, keys?: string[]): Promise<TbTelemetryMap> {
    const query = new URLSearchParams({ useStrictDataTypes: "true" });
    if (keys && keys.length > 0) query.set("keys", keys.join(","));
    return this.client.request<TbTelemetryMap>(
      `/api/plugins/telemetry/DEVICE/${encodeURIComponent(deviceId)}/values/timeseries?${query.toString()}`
    );
  }

  public async getHistory(
    deviceId: string,
    keys: string[],
    startTs: number,
    endTs: number,
    limit = 500
  ): Promise<TbTelemetryMap> {
    const query = new URLSearchParams({
      keys: keys.join(","),
      startTs: String(Math.floor(startTs)),
      endTs: String(Math.floor(endTs)),
      limit: String(limit),
      agg: "NONE",
      useStrictDataTypes: "true",
    });
    return this.client.request<TbTelemetryMap>(
      `/api/plugins/telemetry/DEVICE/${encodeURIComponent(deviceId)}/values/timeseries?${query.toString()}`
    );
  }

  public subscribe(options: TelemetrySubscribeOptions): TelemetrySubscription {
    const {
      deviceIds,
      keysByDevice = {},
      intervalMs = 2000,
      preferWebSocket = true,
      onData,
      onStatus,
      onError,
    } = options;

    let stopped = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let pollingActive = false;
    let ws: WebSocket | null = null;

    const clearPollTimer = () => {
      if (pollTimer !== null) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
    };

    const fetchAllOnce = async () => {
      await Promise.all(
        deviceIds.map(async (deviceId) => {
          try {
            const map = await this.getLatest(deviceId, keysByDevice[deviceId]);
            if (!stopped) onData(deviceId, map);
          } catch (err) {
            if (!stopped) onError?.(err);
          }
        })
      );
    };

    const startPolling = () => {
      if (stopped || pollingActive) return;
      pollingActive = true;
      onStatus?.("polling");

      const tick = async () => {
        if (stopped) return;
        await fetchAllOnce();
        if (!stopped) {
          pollTimer = setTimeout(() => {
            void tick();
          }, intervalMs);
        }
      };

      void tick();
    };

    const start = async () => {
      if (deviceIds.length === 0) {
        onStatus?.("disconnected");
        return;
      }

      // Immediate REST snapshot so UI renders right away
      await fetchAllOnce();
      if (stopped) return;

      const wsCtor = this.getWebSocketCtor();
      const canUseWs = preferWebSocket && Boolean(this.client.wsUrl) && Boolean(wsCtor);

      if (!canUseWs) {
        startPolling();
        return;
      }

      const token = await this.client.getAccessToken();
      if (stopped) return;
      if (!token || !this.client.wsUrl || !wsCtor) {
        startPolling();
        return;
      }

      try {
        const wsEndpoint = `${this.client.wsUrl}/api/ws/plugins/telemetry?token=${encodeURIComponent(token)}`;
        const socket = new wsCtor(wsEndpoint);
        ws = socket;

        const cmdToDevice = new Map<number, string>();
        const tsSubCmds = deviceIds.map((deviceId, idx) => {
          const cmdId = idx + 1;
          cmdToDevice.set(cmdId, deviceId);
          return {
            entityType: "DEVICE",
            entityId: deviceId,
            scope: "LATEST_TELEMETRY",
            cmdId,
          };
        });

        socket.onopen = () => {
          if (stopped) {
            socket.close();
            return;
          }
          socket.send(JSON.stringify({ tsSubCmds, historyCmds: [], attrSubCmds: [] }));
          onStatus?.("websocket");
        };

        socket.onmessage = (event) => {
          if (stopped) return;
          try {
            const frame = JSON.parse(String(event.data)) as TbWsFrame;
            if (frame.subscriptionId === undefined || !frame.data) return;
            const deviceId = cmdToDevice.get(frame.subscriptionId);
            if (!deviceId) return;

            const normalized: TbTelemetryMap = {};
            for (const [key, points] of Object.entries(frame.data)) {
              normalized[key] = points.map(([ts, value]) => ({ ts, value }));
            }
            onData(deviceId, normalized);
          } catch (err) {
            onError?.(err);
          }
        };

        socket.onerror = () => {
          if (!stopped) startPolling();
        };

        socket.onclose = () => {
          ws = null;
          if (!stopped) startPolling();
        };
      } catch (err) {
        onError?.(err);
        startPolling();
      }
    };

    void start();

    return {
      stop: () => {
        stopped = true;
        pollingActive = false;
        clearPollTimer();
        if (ws) {
          try {
            ws.close();
          } catch {
            // Ignore close errors
          }
          ws = null;
        }
        onStatus?.("disconnected");
      },
    };
  }
}
