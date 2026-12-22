import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CITY_SCENES,
  MemoryTokenStorage,
  SMART_CITY_ASSETS,
  SMART_CITY_DEVICES,
  TbApiError,
  ThingsBoardClient,
  applyCityScene,
  computeCityMetrics,
  createDemoClient,
  formatActionLabel,
  formatAlarmTypeLabel,
  formatCitySceneLabel,
  formatDeviceLabel,
  formatRpcResponseSummary,
  formatSensorFaultLabel,
  getActiveCityScene,
  isDemoClient,
  parseEnvironmentTelemetry,
  parseParkingTelemetry,
  parseStreetlightTelemetry,
  triggerDemoScenario,
} from "../src/index.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
  });
}

describe("@smartcity/tb-client auth & retry", () => {
  it("logs in, stores JWT, sends X-Authorization, and retries once after 401 refresh", async () => {
    const calls: Array<{ url: string; auth: string | null; method: string }> = [];
    let deviceHits = 0;

    const storage = new MemoryTokenStorage();
    const client = new ThingsBoardClient({
      baseUrl: "https://thingsboard.cloud/",
      storage,
      fetchImpl: async (input, init) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        calls.push({ url, auth: headers.get("X-Authorization"), method: init?.method ?? "GET" });

        if (url.endsWith("/api/auth/login")) {
          return jsonResponse({ token: "jwt-1", refreshToken: "refresh-1" });
        }
        if (url.endsWith("/api/auth/token")) {
          const parsed = JSON.parse(String(init?.body)) as { refreshToken: string };
          assert.equal(parsed.refreshToken, "refresh-1");
          return jsonResponse({ token: "jwt-2", refreshToken: "refresh-2" });
        }
        if (url.endsWith("/api/auth/user")) {
          deviceHits++;
          if (deviceHits === 1) {
            return jsonResponse({ message: "Token expired", errorCode: 11 }, 401);
          }
          return jsonResponse({
            id: { entityType: "USER", id: "u-1" },
            email: "admin@smartcity.test",
            authority: "TENANT_ADMIN",
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      },
    });

    await client.login("admin@smartcity.test", "secret");
    assert.equal(client.baseUrl, "https://thingsboard.cloud");
    assert.equal(client.wsUrl, "wss://thingsboard.cloud");
    assert.equal(await client.getAccessToken(), "jwt-1");

    const user = await client.getCurrentUser();
    assert.equal(user.email, "admin@smartcity.test");
    assert.equal(await client.getAccessToken(), "jwt-2");

    assert.equal(calls[0].url, "https://thingsboard.cloud/api/auth/login");
    assert.equal(calls[0].auth, null);
    assert.equal(calls[1].auth, "Bearer jwt-1");
    assert.equal(calls[2].url, "https://thingsboard.cloud/api/auth/token");
    assert.equal(calls[3].auth, "Bearer jwt-2");
  });

  it("throws TbApiError with status and message on non-2xx responses", async () => {
    const client = new ThingsBoardClient({
      baseUrl: "https://thingsboard.cloud",
      fetchImpl: async () => jsonResponse({ message: "Bad credentials", errorCode: 10 }, 401),
    });

    await assert.rejects(
      () => client.login("bad@test.com", "wrong"),
      (err: unknown) => {
        assert.ok(err instanceof TbApiError);
        assert.equal(err.status, 401);
        assert.equal(err.errorCode, 10);
        assert.equal(err.message, "Bad credentials");
        return true;
      }
    );
  });
});

describe("telemetry parsers", () => {
  it("parses both strict-typed and stringified ThingsBoard telemetry payloads", () => {
    const light = parseStreetlightTelemetry({
      lux: [{ ts: 1000, value: "180.5" }],
      motion: [{ ts: 1010, value: "true" }],
      lampOn: [{ ts: 1010, value: true }],
      brightness: [{ ts: 1010, value: "100" }],
      mode: [{ ts: 1005, value: "MANUAL" }],
      fsmState: [{ ts: 1005, value: "MANUAL_OVERRIDE" }],
    });
    assert.deepEqual(light, {
      ts: 1010,
      lux: 180.5,
      motion: true,
      lampOn: true,
      brightness: 100,
      mode: "MANUAL",
      fsmState: "MANUAL_OVERRIDE",
    });

    const parking = parseParkingTelemetry({
      distanceCm: [{ ts: 2000, value: 14.2 }],
      occupied: [{ ts: 2000, value: "1" }],
      gateOpen: [{ ts: 2000, value: "false" }],
      gateAngle: [{ ts: 2000, value: 0 }],
      mode: [{ ts: 2000, value: "AUTO" }],
      fsmState: [{ ts: 2000, value: "OCCUPIED_CLOSED" }],
    });
    assert.deepEqual(parking, {
      ts: 2000,
      distanceCm: 14.2,
      occupied: true,
      gateOpen: false,
      gateAngle: 0,
      mode: "AUTO",
      fsmState: "OCCUPIED_CLOSED",
    });

    const env = parseEnvironmentTelemetry({
      temperature: [{ ts: 3000, value: 39.2 }],
      humidity: [{ ts: 3000, value: "68.5" }],
      aqi: [{ ts: 3000, value: 650 }],
      waterLevelPct: [{ ts: 3000, value: "80" }],
      alarmActive: [{ ts: 3000, value: true }],
      buzzerMuted: [{ ts: 3000, value: "false" }],
      lcdPage: [{ ts: 3000, value: "2" }],
      fsmState: [{ ts: 3000, value: "ALERT_SOUNDING" }],
    });
    assert.deepEqual(env, {
      ts: 3000,
      temperature: 39.2,
      humidity: 68.5,
      aqi: 650,
      waterLevelPct: 80,
      alarmActive: true,
      buzzerMuted: false,
      lcdPage: 2,
      fsmState: "ALERT_SOUNDING",
    });
  });
});

describe("devices, attributes, alarms & rpc", () => {
  it("resolves Smart City devices, saves shared attributes, and acks/clears alarms", async () => {
    const sentBodies: Array<{ url: string; method: string; body?: unknown }> = [];
    const client = new ThingsBoardClient({
      baseUrl: "https://thingsboard.cloud",
      fetchImpl: async (input, init) => {
        const url = String(input);
        const method = init?.method ?? "GET";
        const body = init?.body ? JSON.parse(String(init.body)) : undefined;
        sentBodies.push({ url, method, body });

        if (url.includes("/api/tenant/devices?pageSize=100")) {
          return jsonResponse({
            data: [
              { id: { entityType: "DEVICE", id: "id-light" }, name: SMART_CITY_DEVICES.streetlight.name, type: "SmartStreetlight" },
              { id: { entityType: "DEVICE", id: "id-park" }, name: SMART_CITY_DEVICES.parking.name, type: "SmartParking" },
              { id: { entityType: "DEVICE", id: "id-env" }, name: SMART_CITY_DEVICES.environment.name, type: "SmartEnvironment" },
            ],
            totalPages: 1,
            totalElements: 3,
            hasNext: false,
          });
        }
        if (url.endsWith("/SHARED_SCOPE") && method === "POST") {
          return new Response(null, { status: 200 });
        }
        if (url.endsWith("/ack") || url.endsWith("/clear")) {
          return jsonResponse({ id: { entityType: "ALARM", id: "a-1" }, status: "CLEARED_ACK" });
        }
        throw new Error(`Unexpected request: ${method} ${url}`);
      },
    });

    const registry = await client.devices.getSmartCityDevices();
    assert.equal(registry.streetlight?.id.id, "id-light");
    assert.equal(registry.parking?.id.id, "id-park");
    assert.equal(registry.environment?.id.id, "id-env");

    await client.devices.saveAttributes("id-light", "SHARED_SCOPE", { luxThreshold: 350 });
    assert.deepEqual(sentBodies[1], {
      url: "https://thingsboard.cloud/api/plugins/telemetry/DEVICE/id-light/SHARED_SCOPE",
      method: "POST",
      body: { luxThreshold: 350 },
    });

    await client.alarms.ackAlarm("a-1");
    await client.alarms.clearAlarm("a-1");
    assert.equal(sentBodies[2].url, "https://thingsboard.cloud/api/alarm/a-1/ack");
    assert.equal(sentBodies[3].url, "https://thingsboard.cloud/api/alarm/a-1/clear");
  });

  it("sends typed two-way RPC commands and reports latencyMs", async () => {
    const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
    const client = new ThingsBoardClient({
      baseUrl: "https://thingsboard.cloud",
      fetchImpl: async (input, init) => {
        sent.push({
          url: String(input),
          body: JSON.parse(String(init?.body)) as Record<string, unknown>,
        });
        return jsonResponse({ ok: true });
      },
    });

    const r1 = await client.rpc.setLight("d-light", { mode: "MANUAL", on: true, brightness: 80 });
    const r2 = await client.rpc.setGate("d-park", { mode: "MANUAL", action: "EMERGENCY_OPEN" });
    const r3 = await client.rpc.setAlarm("d-env", { action: "MUTE" });
    const r4 = await client.rpc.setLcdPage("d-env", { page: "NEXT" });

    assert.equal(r1.method, "setLight");
    assert.ok(r1.latencyMs >= 0);
    assert.deepEqual(sent[0].body.params, { mode: "MANUAL", on: true, brightness: 80 });
    assert.deepEqual(sent[1].body.params, { mode: "MANUAL", action: "EMERGENCY_OPEN" });
    assert.deepEqual(sent[2].body.params, { action: "MUTE" });
    assert.deepEqual(sent[3].body.params, { page: "NEXT" });
    assert.equal(r2.response.ok, true);
    assert.equal(r3.response.ok, true);
    assert.equal(r4.response.ok, true);
  });
});

describe("telemetry.subscribe polling fallback", () => {
  it("falls back to REST polling in relative proxy mode (baseUrl = '') and stops cleanly", async () => {
    let hits = 0;
    const statuses: string[] = [];
    const received: Array<{ deviceId: string; lux: number }> = [];

    const client = new ThingsBoardClient({
      baseUrl: "",
      fetchImpl: async () => {
        hits++;
        return jsonResponse({ lux: [{ ts: Date.now(), value: 250 + hits }] });
      },
    });

    assert.equal(client.wsUrl, null);

    const sub = client.telemetry.subscribe({
      deviceIds: ["d-light"],
      intervalMs: 40,
      onStatus: (mode) => statuses.push(mode),
      onData: (deviceId, map) => {
        received.push({ deviceId, lux: parseStreetlightTelemetry(map).lux });
      },
    });

    await new Promise((r) => setTimeout(r, 110));
    sub.stop();
    const hitsAtStop = hits;
    await new Promise((r) => setTimeout(r, 80));

    assert.ok(statuses.includes("polling"));
    assert.equal(statuses[statuses.length - 1], "disconnected");
    assert.ok(received.length >= 2);
    assert.equal(received[0].deviceId, "d-light");
    assert.equal(hits, hitsAtStop);
  });
});

describe("createDemoClient", () => {
  it("simulates devices, telemetry, history, two-way RPC, and alarms in memory", async () => {
    const client = createDemoClient({ rpcDelayMs: 0 });
    const user = await client.getCurrentUser();
    assert.equal(user.email, "demo@smartcity.vn");

    const reg = await client.devices.getSmartCityDevices();
    assert.ok(reg.streetlight && reg.parking && reg.environment);

    const lightId = reg.streetlight.id.id;
    const parkId = reg.parking.id.id;
    const envId = reg.environment.id.id;

    // History telemetry
    const now = Date.now();
    const hist = await client.telemetry.getHistory(envId, ["temperature", "aqi"], now - 3600_000, now);
    assert.ok((hist.temperature?.length ?? 0) > 10);

    // Streetlight RPC updates state
    const lightRpc = await client.rpc.setLight(lightId, { mode: "MANUAL", on: true, brightness: 85 });
    assert.equal(lightRpc.response.ok, true);
    const lightLatest = parseStreetlightTelemetry(await client.telemetry.getLatest(lightId));
    assert.equal(lightLatest.mode, "MANUAL");
    assert.equal(lightLatest.brightness, 85);

    // Parking RPC updates state
    const gateRpc = await client.rpc.setGate(parkId, { mode: "MANUAL", action: "EMERGENCY_OPEN" });
    assert.equal(gateRpc.response.ok, true);
    const parkLatest = parseParkingTelemetry(await client.telemetry.getLatest(parkId));
    assert.equal(parkLatest.gateOpen, true);
    assert.equal(parkLatest.fsmState, "EMERGENCY_OPEN");

    // Environment RPC & LCD page
    await client.rpc.setAlarm(envId, { action: "TEST" });
    await client.rpc.setLcdPage(envId, { page: "NEXT" });
    const envLatest = parseEnvironmentTelemetry(await client.telemetry.getLatest(envId));
    assert.equal(envLatest.alarmActive, true);
    assert.equal(envLatest.lcdPage, 1);

    // Alarms Ack & Clear
    const active = await client.alarms.listAlarms({ searchStatus: "ACTIVE" });
    assert.ok(active.totalElements >= 2);
    const targetId = active.data[0].id.id;
    const acked = await client.alarms.ackAlarm(targetId);
    assert.equal(acked.acknowledged, true);
    const cleared = await client.alarms.clearAlarm(targetId);
    assert.equal(cleared.cleared, true);
  });

  it("parses gateway health diagnostics and runs cross-device demo scenarios", async () => {
    const parsedHealth = parseEnvironmentTelemetry({
      temperature: [{ ts: 4000, value: 30 }],
      humidity: [{ ts: 4000, value: 60 }],
      aqi: [{ ts: 4000, value: 220 }],
      waterLevelPct: [{ ts: 4000, value: 20 }],
      alarmActive: [{ ts: 4000, value: false }],
      buzzerMuted: [{ ts: 4000, value: false }],
      lcdPage: [{ ts: 4000, value: 0 }],
      fsmState: [{ ts: 4000, value: "NORMAL" }],
      wifiRssi: [{ ts: 4000, value: -55 }],
      uptimeSec: [{ ts: 4000, value: 320 }],
      freeHeapKb: [{ ts: 4000, value: 219 }],
      mqttReconnects: [{ ts: 4000, value: 2 }],
    });
    assert.equal(parsedHealth.wifiRssi, -55);
    assert.equal(parsedHealth.uptimeSec, 320);
    assert.equal(parsedHealth.freeHeapKb, 219);
    assert.equal(parsedHealth.mqttReconnects, 2);

    const normalClient = new ThingsBoardClient({
      baseUrl: "https://thingsboard.cloud",
      fetchImpl: async () => jsonResponse({}),
    });
    assert.equal(isDemoClient(normalClient), false);

    const demoClient = createDemoClient({ rpcDelayMs: 0 });
    assert.equal(isDemoClient(demoClient), true);

    const reg = await demoClient.devices.getSmartCityDevices();
    const lightId = reg.streetlight!.id.id;
    const parkId = reg.parking!.id.id;
    const envId = reg.environment!.id.id;

    // Trigger fire/gas scenario -> Rule Chain opens gate & sets streetlight 100%
    const fireRes = triggerDemoScenario(demoClient, "fire_gas");
    assert.equal(fireRes.orchestratedActions.length, 2);
    const envFire = parseEnvironmentTelemetry(await demoClient.telemetry.getLatest(envId));
    const parkFire = parseParkingTelemetry(await demoClient.telemetry.getLatest(parkId));
    const lightFire = parseStreetlightTelemetry(await demoClient.telemetry.getLatest(lightId));
    assert.equal(envFire.alarmActive, true);
    assert.equal(parkFire.fsmState, "EMERGENCY_OPEN");
    assert.equal(parkFire.gateOpen, true);
    assert.equal(lightFire.brightness, 100);
    assert.ok(envFire.uptimeSec !== undefined && envFire.wifiRssi !== undefined);

    // Flood scenario
    triggerDemoScenario(demoClient, "flood");
    const envFlood = parseEnvironmentTelemetry(await demoClient.telemetry.getLatest(envId));
    assert.ok(envFlood.waterLevelPct >= 80);

    // Night + motion scenario
    triggerDemoScenario(demoClient, "night_motion");
    const lightNight = parseStreetlightTelemetry(await demoClient.telemetry.getLatest(lightId));
    assert.equal(lightNight.fsmState, "NIGHT_ACTIVE");

    // Car arrival scenario
    triggerDemoScenario(demoClient, "car_arrival");
    const parkCar = parseParkingTelemetry(await demoClient.telemetry.getLatest(parkId));
    assert.equal(parkCar.fsmState, "GATE_OPEN");

    // Recover to normal
    triggerDemoScenario(demoClient, "normal");
    const envNorm = parseEnvironmentTelemetry(await demoClient.telemetry.getLatest(envId));
    assert.equal(envNorm.alarmActive, false);
    const activeAfter = await demoClient.alarms.listAlarms({ searchStatus: "ACTIVE" });
    assert.equal(activeAfter.totalElements, 0);
  });

  it("humanizes device names, alarm codes, RPC actions, and responses", () => {
    assert.equal(formatDeviceLabel("Smart-Environment-01"), "Trạm môi trường Trung tâm");
    assert.equal(formatDeviceLabel("SYSTEM_AUTO"), "Hệ thống tự động");
    assert.equal(formatAlarmTypeLabel("GAS_AQI_CRITICAL"), "Cảnh báo khí gas / AQI cao");
    assert.equal(formatAlarmTypeLabel("FLOOD_CRITICAL"), "Cảnh báo ngập nước");
    assert.equal(
      formatActionLabel("setGate", { mode: "MANUAL", action: "EMERGENCY_OPEN" }),
      "Mở khẩn cấp rào chắn"
    );
    assert.equal(
      formatActionLabel("setLight", JSON.stringify({ mode: "MANUAL", on: true, brightness: 80 })),
      "Đặt độ sáng đèn 80%"
    );
    assert.equal(
      formatRpcResponseSummary("setGate", { ok: true, gateOpen: true, gateAngle: 90, fsmState: "EMERGENCY_OPEN" }),
      "Đã mở khẩn cấp rào chắn (90°)"
    );
    assert.equal(
      formatRpcResponseSummary("setLight", { ok: true, mode: "AUTO" }),
      "Đã chuyển về chế độ tự động"
    );
    assert.equal(formatAlarmTypeLabel("SENSOR_FAULT"), "Lỗi cảm biến phần cứng");
    assert.equal(formatSensorFaultLabel("OK"), "Tất cả cảm biến bình thường");
    assert.equal(formatSensorFaultLabel("DHT22"), "Lỗi cảm biến nhiệt độ / độ ẩm");
    assert.equal(formatSensorFaultLabel("HC-SR04"), "Lỗi cảm biến khoảng cách bãi đỗ");
    assert.equal(formatSensorFaultLabel("DHT22+HC-SR04"), "Lỗi cảm biến nhiệt ẩm và khoảng cách");
    assert.equal(formatActionLabel("getDiagnostics"), "Kiểm tra chẩn đoán thiết bị");
    assert.equal(formatActionLabel("rebootDevice", { confirm: true }), "Khởi động lại bộ điều khiển");
    assert.equal(
      formatRpcResponseSummary("rebootDevice", { ok: true, rebooting: true }),
      "Đã gửi lệnh khởi động lại bộ điều khiển"
    );
    assert.match(
      formatRpcResponseSummary("getDiagnostics", {
        ok: true,
        firmwareVersion: "1.2.0",
        bufferedCount: 3,
        faultDetail: "DHT22",
      }),
      /1\.2\.0.*3.*nhiệt độ/
    );
  });

  it("parses v1.2 edge KPIs, sensor fault flags, and maintenance RPCs", async () => {
    const light = parseStreetlightTelemetry({
      lux: [{ ts: 5000, value: 120 }],
      motion: [{ ts: 5000, value: false }],
      lampOn: [{ ts: 5000, value: true }],
      brightness: [{ ts: 5000, value: 30 }],
      mode: [{ ts: 5000, value: "AUTO" }],
      fsmState: [{ ts: 5000, value: "NIGHT_IDLE" }],
      powerWatts: [{ ts: 5000, value: "18.0" }],
      energySavedWh: [{ ts: 5000, value: 12.75 }],
    });
    assert.equal(light.powerWatts, 18);
    assert.equal(light.energySavedWh, 12.75);

    const parking = parseParkingTelemetry({
      distanceCm: [{ ts: 5000, value: 16 }],
      occupied: [{ ts: 5000, value: true }],
      gateOpen: [{ ts: 5000, value: false }],
      gateAngle: [{ ts: 5000, value: 0 }],
      mode: [{ ts: 5000, value: "AUTO" }],
      fsmState: [{ ts: 5000, value: "OCCUPIED_CLOSED" }],
      dailyVehicles: [{ ts: 5000, value: "19" }],
      avgDwellSec: [{ ts: 5000, value: 380 }],
    });
    assert.equal(parking.dailyVehicles, 19);
    assert.equal(parking.avgDwellSec, 380);

    const env = parseEnvironmentTelemetry({
      temperature: [{ ts: 5000, value: 29.5 }],
      humidity: [{ ts: 5000, value: 60 }],
      aqi: [{ ts: 5000, value: 180 }],
      waterLevelPct: [{ ts: 5000, value: 15 }],
      alarmActive: [{ ts: 5000, value: false }],
      buzzerMuted: [{ ts: 5000, value: false }],
      lcdPage: [{ ts: 5000, value: 2 }],
      fsmState: [{ ts: 5000, value: "NORMAL" }],
      bufferedCount: [{ ts: 5000, value: "4" }],
      sensorFault: [{ ts: 5000, value: "true" }],
      faultDetail: [{ ts: 5000, value: "HC-SR04" }],
    });
    assert.equal(env.bufferedCount, 4);
    assert.equal(env.sensorFault, true);
    assert.equal(env.faultDetail, "HC-SR04");

    // Live-mock RPC calls
    const sent: Array<{ method: string; params: Record<string, unknown> }> = [];
    const mockClient = new ThingsBoardClient({
      baseUrl: "https://thingsboard.cloud",
      fetchImpl: async (_input, init) => {
        const body = JSON.parse(String(init?.body)) as { method: string; params: Record<string, unknown> };
        sent.push(body);
        if (body.method === "getDiagnostics") {
          return jsonResponse({ ok: true, firmwareVersion: "1.2.0", bufferedCount: 2, sensorFault: false, faultDetail: "OK" });
        }
        return jsonResponse({ ok: true, rebooting: true, delayMs: 500 });
      },
    });
    const diag = await mockClient.rpc.getDiagnostics("d-env");
    const reb = await mockClient.rpc.rebootDevice("d-env", { confirm: true });
    assert.equal(diag.response.firmwareVersion, "1.2.0");
    assert.equal(diag.response.bufferedCount, 2);
    assert.equal(reb.response.rebooting, true);
    assert.deepEqual(sent[1].params, { confirm: true });

    // Demo Mode sensor_fault scenario + maintenance RPCs
    const demoClient = createDemoClient({ rpcDelayMs: 0 });
    const reg = await demoClient.devices.getSmartCityDevices();
    const envId = reg.environment!.id.id;

    triggerDemoScenario(demoClient, "sensor_fault");
    const envFault = parseEnvironmentTelemetry(await demoClient.telemetry.getLatest(envId));
    assert.equal(envFault.sensorFault, true);
    assert.equal(envFault.faultDetail, "DHT22");
    const activeFaultAlarms = await demoClient.alarms.listAlarms({ searchStatus: "ACTIVE" });
    assert.ok(activeFaultAlarms.data.some((a) => a.type === "SENSOR_FAULT" && a.severity === "WARNING"));

    triggerDemoScenario(demoClient, "normal");
    const envCleared = parseEnvironmentTelemetry(await demoClient.telemetry.getLatest(envId));
    assert.equal(envCleared.sensorFault, false);
    assert.equal(envCleared.faultDetail, "OK");

    const demoDiag = await demoClient.rpc.getDiagnostics(envId);
    assert.equal(demoDiag.response.ok, true);
    assert.equal(demoDiag.response.ntpSynced, true);
    assert.equal(demoDiag.response.watchdogSec, 10);

    const rejected = await demoClient.rpc.rebootDevice(envId, { confirm: false });
    assert.equal(rejected.response.ok, false);

    const accepted = await demoClient.rpc.rebootDevice(envId, { confirm: true });
    assert.equal(accepted.response.ok, true);
    assert.equal(accepted.response.rebooting, true);
    const afterReboot = parseEnvironmentTelemetry(await demoClient.telemetry.getLatest(envId));
    assert.ok((afterReboot.uptimeSec ?? 999) <= 2);
    assert.equal(afterReboot.bufferedCount, 0);
  });
});

describe("Phase 2: Assets hierarchy, City Operating Modes & Safety/Efficiency Score", () => {
  it("resolves ThingsBoard District & Zone Assets and creates new assets", async () => {
    const demoClient = createDemoClient({ rpcDelayMs: 0 });
    const hierarchy = await demoClient.assets.getSmartCityHierarchy();
    assert.equal(hierarchy.district?.name, SMART_CITY_ASSETS.district.name);
    assert.equal(hierarchy.zones.streetlight?.name, SMART_CITY_ASSETS.zones.streetlight.name);
    assert.equal(hierarchy.zones.parking?.name, SMART_CITY_ASSETS.zones.parking.name);
    assert.equal(hierarchy.zones.environment?.name, SMART_CITY_ASSETS.zones.environment.name);

    const created = await demoClient.assets.createAsset({
      name: "Zone-D-Expansion",
      type: "SmartCityZone",
      label: "Khu D – Mở rộng",
    });
    assert.equal(created.name, "Zone-D-Expansion");
    const fetched = await demoClient.assets.getAssetByName("Zone-D-Expansion");
    assert.equal(fetched?.label, "Khu D – Mở rộng");
    assert.equal(await demoClient.assets.getAssetByName("Does-Not-Exist"), null);

    assert.equal(formatDeviceLabel("SmartCity-District-01"), "Khu đô thị HVKTMM");
    assert.equal(formatDeviceLabel("Zone-A-Lighting"), "Khu A – Tuyến chiếu sáng");
    assert.equal(formatCitySceneLabel("eco_night"), "Tiết kiệm đêm");
    assert.equal(formatCitySceneLabel("emergency_evac"), "Sơ tán khẩn cấp");
    assert.equal(formatActionLabel("peak_event"), "Bật chế độ giờ cao điểm / sự kiện");
  });

  it("applies City Operating Modes, enforces confirm on emergency_evac, persists active scene, and handles partial failures", async () => {
    assert.equal(CITY_SCENES.length, 4);
    const demoClient = createDemoClient({ rpcDelayMs: 0 });
    const reg = await demoClient.devices.getSmartCityDevices();
    const lightId = reg.streetlight!.id.id;
    const parkId = reg.parking!.id.id;
    const envId = reg.environment!.id.id;

    // emergency_evac rejected without confirm
    const unconfirmed = await applyCityScene(demoClient, reg, "emergency_evac");
    assert.equal(unconfirmed.ok, false);
    assert.equal(unconfirmed.appliedActions.length, 0);

    // eco_night updates shared attributes + persists activeCityScene
    const eco = await applyCityScene(demoClient, reg, "eco_night", { actor: "ops@hvktmm.vn" });
    assert.equal(eco.ok, true);
    assert.equal(eco.partial, false);
    const lightCfg = await demoClient.devices.getAttributesRecord(lightId, "SHARED_SCOPE", [
      "idleBrightness",
      "activeBrightness",
      "motionHoldSec",
    ]);
    assert.equal(lightCfg.idleBrightness, 15);
    assert.equal(lightCfg.activeBrightness, 80);
    assert.equal(lightCfg.motionHoldSec, 8);
    const savedEco = await getActiveCityScene(demoClient, reg);
    assert.equal(savedEco?.sceneId, "eco_night");
    assert.equal(savedEco?.updatedBy, "ops@hvktmm.vn");

    // peak_event sets manual 100% + gate open
    const peak = await applyCityScene(demoClient, reg, "peak_event");
    assert.equal(peak.ok, true);
    assert.equal(parseStreetlightTelemetry(await demoClient.telemetry.getLatest(lightId)).brightness, 100);
    assert.equal(parseParkingTelemetry(await demoClient.telemetry.getLatest(parkId)).gateOpen, true);

    // emergency_evac with confirm triggers gate EMERGENCY_OPEN, light 100%, alarm TEST
    const evac = await applyCityScene(demoClient, reg, "emergency_evac", { confirm: true });
    assert.equal(evac.ok, true);
    assert.equal(parseParkingTelemetry(await demoClient.telemetry.getLatest(parkId)).fsmState, "EMERGENCY_OPEN");
    assert.equal(parseStreetlightTelemetry(await demoClient.telemetry.getLatest(lightId)).brightness, 100);
    assert.equal(parseEnvironmentTelemetry(await demoClient.telemetry.getLatest(envId)).alarmActive, true);
    assert.equal((await getActiveCityScene(demoClient, reg))?.sceneId, "emergency_evac");

    // normal restores auto mode
    const norm = await applyCityScene(demoClient, reg, "normal");
    assert.equal(norm.ok, true);
    assert.equal((await getActiveCityScene(demoClient, reg))?.sceneId, "normal");

    // Partial failure resilience: one device RPC fails, others still succeed
    const flakyClient = new ThingsBoardClient({
      baseUrl: "https://thingsboard.cloud",
      fetchImpl: async (input, init) => {
        const url = String(input);
        if (url.includes("/rpc/twoway/id-park")) {
          return jsonResponse({ message: "Device offline" }, 504);
        }
        if (init?.method === "POST") {
          return jsonResponse({ ok: true });
        }
        return jsonResponse({});
      },
    });
    const mockReg = {
      streetlight: { id: { entityType: "DEVICE", id: "id-light" }, name: SMART_CITY_DEVICES.streetlight.name, type: "SmartStreetlight" },
      parking: { id: { entityType: "DEVICE", id: "id-park" }, name: SMART_CITY_DEVICES.parking.name, type: "SmartParking" },
      environment: { id: { entityType: "DEVICE", id: "id-env" }, name: SMART_CITY_DEVICES.environment.name, type: "SmartEnvironment" },
      all: [],
    };
    const partialRes = await applyCityScene(flakyClient, mockReg, "emergency_evac", { confirm: true });
    assert.equal(partialRes.ok, false);
    assert.equal(partialRes.partial, true);
    assert.equal(partialRes.appliedActions.length, 2);
    assert.equal(partialRes.failedActions.length, 1);
  });

  it("computes City Safety & Efficiency Score across healthy, warning, and critical states", () => {
    const healthy = computeCityMetrics({
      streetlight: { ts: 1, lux: 600, motion: false, lampOn: false, brightness: 0, mode: "AUTO", fsmState: "DAY_OFF", energySavedWh: 25 },
      parking: { ts: 1, distanceCm: 80, occupied: false, gateOpen: false, gateAngle: 0, mode: "AUTO", fsmState: "VACANT_CLOSED" },
      environment: { ts: 1, temperature: 29, humidity: 60, aqi: 180, waterLevelPct: 20, alarmActive: false, buzzerMuted: false, lcdPage: 0, fsmState: "NORMAL", sensorFault: false },
      alarms: [],
    });
    assert.equal(healthy.safetyScore, 100);
    assert.equal(healthy.safetyLevel, "healthy");
    assert.equal(healthy.efficiencyPct, 85); // 100*0.7 + 50*0.3
    assert.equal(healthy.zones.length, 3);
    assert.ok(healthy.zones.every((z) => z.status === "healthy"));

    const warning = computeCityMetrics({
      streetlight: { ts: 1, lux: 120, motion: false, lampOn: true, brightness: 30, mode: "AUTO", fsmState: "NIGHT_IDLE", energySavedWh: 10 },
      parking: { ts: 1, distanceCm: 15, occupied: true, gateOpen: false, gateAngle: 0, mode: "AUTO", fsmState: "OCCUPIED_CLOSED" },
      environment: { ts: 1, temperature: 36.2, humidity: 70, aqi: 490, waterLevelPct: 60, alarmActive: false, buzzerMuted: false, lcdPage: 0, fsmState: "NORMAL", sensorFault: true },
      alarms: [],
    });
    assert.equal(warning.safetyLevel, "warning");
    assert.equal(warning.safetyScore, 64); // 100 - 15 (fault) - 8 (aqi) - 8 (flood) - 5 (temp)
    assert.equal(warning.zones.find((z) => z.zoneKey === "environment")?.status, "warning");

    const critical = computeCityMetrics({
      streetlight: { ts: 1, lux: 80, motion: false, lampOn: true, brightness: 100, mode: "MANUAL", fsmState: "MANUAL_OVERRIDE", energySavedWh: 0 },
      parking: { ts: 1, distanceCm: 15, occupied: true, gateOpen: true, gateAngle: 90, mode: "MANUAL", fsmState: "EMERGENCY_OPEN" },
      environment: { ts: 1, temperature: 44, humidity: 40, aqi: 820, waterLevelPct: 22, alarmActive: true, buzzerMuted: false, lcdPage: 0, fsmState: "ALERT_SOUNDING", sensorFault: false },
      alarms: [
        {
          id: { entityType: "ALARM", id: "a-crit" },
          createdTime: 1,
          startTs: 1,
          type: "GAS_AQI_CRITICAL",
          originator: { entityType: "DEVICE", id: "id-env" },
          originatorName: SMART_CITY_DEVICES.environment.name,
          severity: "CRITICAL",
          status: "ACTIVE_UNACK",
        },
        {
          id: { entityType: "ALARM", id: "a-maj" },
          createdTime: 1,
          startTs: 1,
          type: "HIGH_TEMP",
          originator: { entityType: "DEVICE", id: "id-env" },
          originatorName: SMART_CITY_DEVICES.environment.name,
          severity: "MAJOR",
          status: "ACTIVE_UNACK",
        },
      ],
    });
    assert.equal(critical.safetyLevel, "critical");
    assert.equal(critical.safetyScore, 45); // 100 - 35 - 20
    assert.equal(critical.activeCriticalCount, 1);
    assert.equal(critical.efficiencyPct, 0);
    assert.equal(critical.zones.find((z) => z.zoneKey === "environment")?.status, "critical");
  });
});
