import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const results = [];
const startedAt = Date.now();

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

function readJson(relPath) {
  const full = path.join(repoRoot, relPath);
  assert(fs.existsSync(full), `Missing file: ${relPath}`);
  return JSON.parse(fs.readFileSync(full, "utf8"));
}

function runNpm(npmArgs) {
  const cmd = process.platform === "win32" ? `npm ${npmArgs}` : `npm ${npmArgs}`;
  const res = spawnSync(cmd, {
    cwd: repoRoot,
    stdio: "inherit",
    shell: true,
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd}`);
  }
}

function runCheck(name, fn) {
  const t0 = Date.now();
  console.log(`\n=== ${name} ===`);
  try {
    fn();
    const ms = Date.now() - t0;
    results.push({ name, ok: true, ms });
    console.log(`[PASS] ${name} (${ms} ms)`);
  } catch (err) {
    const ms = Date.now() - t0;
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ name, ok: false, ms, msg });
    console.error(`[FAIL] ${name}: ${msg}`);
  }
}

function stripCppComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\r\n]*/g, "");
}

function pinToDiagramLabel(gpio) {
  if (gpio === 36) return "VP";
  if (gpio === 39) return "VN";
  return String(gpio);
}

// 1. Wokwi & Firmware static validation
runCheck("1. Wokwi & Firmware Static Validation", () => {
  const diagram = readJson("firmware/smartcity_hub/diagram.json");
  assert(Array.isArray(diagram.parts) && diagram.parts.length > 0, "diagram.json missing parts");
  assert(Array.isArray(diagram.connections) && diagram.connections.length > 0, "diagram.json missing connections");

  const sketchPath = path.join(repoRoot, "firmware/smartcity_hub/sketch.ino");
  assert(fs.existsSync(sketchPath), "Missing firmware/smartcity_hub/sketch.ino");
  const sketchRaw = fs.readFileSync(sketchPath, "utf8");
  const sketch = stripCppComments(sketchRaw);

  // Extract constexpr int PIN_* = <n>;
  const pinMatches = [...sketch.matchAll(/constexpr\s+int\s+(PIN_[A-Z0-9_]+)\s*=\s*(\d+)\s*;/g)];
  assert(pinMatches.length === 17, `Expected 17 PIN_* definitions in sketch.ino, found ${pinMatches.length}`);

  const seenPins = new Set();
  const expectedLabels = new Set();
  for (const [, name, numStr] of pinMatches) {
    const num = Number(numStr);
    assert(!seenPins.has(num), `Duplicate ESP32 GPIO pin ${num} (${name})`);
    seenPins.add(num);
    expectedLabels.add(pinToDiagramLabel(num));
  }

  // Gather signal ESP32 pins from diagram.json
  const powerPins = new Set(["3V3", "5V", "GND.1", "GND.2", "GND.3"]);
  const diagramSignalPins = new Set();
  const analogPartPins = {};

  for (const [from, to] of diagram.connections) {
    const checkSide = (a, b) => {
      if (a.startsWith("esp:")) {
        const espPin = a.slice(4);
        if (!powerPins.has(espPin)) diagramSignalPins.add(espPin);
        if (/^(ldr|mq2|pot_flood):/.test(b)) {
          analogPartPins[b] = espPin;
        }
      }
    };
    checkSide(from, to);
    checkSide(to, from);
  }

  for (const label of expectedLabels) {
    assert(diagramSignalPins.has(label), `sketch.ino pin esp:${label} not wired in diagram.json`);
  }
  for (const label of diagramSignalPins) {
    assert(expectedLabels.has(label), `diagram.json pin esp:${label} not declared in sketch.ino`);
  }

  // Confirm analog sensors strictly use ADC1 (34, VP/36, VN/39)
  const adc1 = new Set(["34", "VP", "VN"]);
  for (const [partPin, espPin] of Object.entries(analogPartPins)) {
    if (!partPin.endsWith(":VCC") && !partPin.endsWith(":GND") && !partPin.endsWith(":DO")) {
      assert(adc1.has(espPin), `Analog sensor ${partPin} must use ADC1 (34, VP, VN), got esp:${espPin}`);
    }
  }

  // Assert zero blocking delay() calls (delayMicroseconds() is allowed)
  const delayMatches = sketch.match(/\bdelay\s*\(/g) ?? [];
  assert(delayMatches.length === 0, `Found ${delayMatches.length} blocking delay() call(s) in sketch.ino`);

  // Assert NVS persistence, Watchdog timer, NTP ring buffer, KPIs, faults, OTA metadata, and Gateway Health telemetry
  assert(sketchRaw.includes("#include <Preferences.h>"), "sketch.ino missing NVS #include <Preferences.h>");
  assert(sketchRaw.includes("#include <esp_task_wdt.h>"), "sketch.ino missing Watchdog #include <esp_task_wdt.h>");
  assert(sketchRaw.includes("#include <time.h>"), "sketch.ino missing NTP #include <time.h>");
  assert(sketchRaw.includes("esp_task_wdt_reset()"), "sketch.ino loop() must call esp_task_wdt_reset()");
  assert(sketchRaw.includes("OFFLINE_BUF_CAP"), "sketch.ino missing offline ring buffer OFFLINE_BUF_CAP");
  assert(sketchRaw.includes("#define USE_MQTT_TLS"), "sketch.ino missing #define USE_MQTT_TLS switch");
  assert(sketchRaw.includes("#include <WiFiClientSecure.h>"), "sketch.ino missing #include <WiFiClientSecure.h>");
  assert(sketchRaw.includes("TB_ROOT_CA"), "sketch.ino missing pinned TB_ROOT_CA certificate");
  assert(sketchRaw.includes("setCACert"), "sketch.ino missing wifiClient.setCACert() call");
  for (const key of [
    "wifiRssi",
    "uptimeSec",
    "freeHeapKb",
    "mqttReconnects",
    "mqttTls",
    "powerWatts",
    "energySavedWh",
    "dailyVehicles",
    "avgDwellSec",
    "bufferedCount",
    "sensorFault",
    "faultDetail",
    "fw_version",
    "getDiagnostics",
    "rebootDevice",
  ]) {
    assert(sketchRaw.includes(`"${key}"`), `sketch.ino missing v1.2 key/method "${key}"`);
  }

  console.log(`   Verified ${pinMatches.length} unique ESP32 pins, ADC1 safety, NVS/WDT/NTP buffer, KPIs, faults, RPCs, and 0 blocking delay() calls.`);
});

// 2. ThingsBoard Export JSON validation
runCheck("2. ThingsBoard Export JSON Validation", () => {
  const ref = readJson("docs/thingsboard-exports/device-config-reference.json");
  assert(ref.mqtt?.gatewayDevice?.name === "SmartCity-Gateway-01", "Invalid gateway device name in reference JSON");
  assert(Array.isArray(ref.devices) && ref.devices.length === 3, "Expected 3 devices in reference JSON");

  const profileFiles = [
    "docs/thingsboard-exports/profiles/smart-streetlight-profile.json",
    "docs/thingsboard-exports/profiles/smart-parking-profile.json",
    "docs/thingsboard-exports/profiles/smart-environment-profile.json",
  ];
  const profileNames = new Set();
  for (const file of profileFiles) {
    const profile = readJson(file);
    assert(typeof profile.name === "string" && profile.name.length > 0, `Missing name in ${file}`);
    assert(Array.isArray(profile.profileData?.alarms) && profile.profileData.alarms.length > 0, `Missing profileData.alarms in ${file}`);
    profileNames.add(profile.name);
  }
  for (const dev of ref.devices) {
    assert(profileNames.has(dev.deviceProfile), `Missing profile export for ${dev.deviceProfile}`);
  }

  const envProfile = readJson("docs/thingsboard-exports/profiles/smart-environment-profile.json");
  assert(
    envProfile.profileData?.alarms?.some((a) => a.alarmType === "SENSOR_FAULT"),
    "smart-environment-profile.json missing SENSOR_FAULT alarm rule"
  );

  const dash = readJson("docs/thingsboard-exports/dashboards/smartcity-overview-dashboard.json");
  assert(typeof dash.title === "string" && dash.title.length > 0, "Dashboard missing title");
  assert(
    dash.configuration?.widgets && Object.keys(dash.configuration.widgets).length > 0,
    "Dashboard missing configuration.widgets"
  );

  const ruleChainPath = "docs/thingsboard-exports/rule-chains/smartcity-emergency-orchestration.json";
  const rc = readJson(ruleChainPath);
  assert(typeof rc.ruleChain?.name === "string" && rc.ruleChain.name.length > 0, "Rule Chain missing name");
  assert(Array.isArray(rc.metadata?.nodes) && rc.metadata.nodes.length >= 7, "Rule Chain expected >= 7 nodes");
  assert(Array.isArray(rc.metadata?.connections) && rc.metadata.connections.length >= 6, "Rule Chain expected >= 6 connections");
  const rcRaw = JSON.stringify(rc);
  for (const token of ["TbChangeOriginatorNode", "TbTransformMsgNode", "TbSendRPCRequestNode", "EvacuateGate", "EvacuateLight"]) {
    assert(rcRaw.includes(token), `Rule Chain missing expected token: ${token}`);
  }
  assert(!rcRaw.includes("TbMsgTransformNode"), "Rule Chain uses invalid node type TbMsgTransformNode (use TbTransformMsgNode)");

  const assetsPath = "docs/thingsboard-exports/assets/smartcity-assets-hierarchy.json";
  const assets = readJson(assetsPath);
  assert(assets.district?.name === "SmartCity-District-01", "Assets hierarchy missing root SmartCity-District-01");
  assert(Array.isArray(assets.zones) && assets.zones.length === 3, "Assets hierarchy expected 3 zones");
  assert(Array.isArray(assets.relations) && assets.relations.length === 6, "Assets hierarchy expected 6 Contains relations");
  const deviceNames = new Set(ref.devices.map((d) => d.name));
  for (const zone of assets.zones) {
    assert(deviceNames.has(zone.deviceName), `Zone ${zone.name} references unknown device ${zone.deviceName}`);
  }
  assert(
    assets.relations.every((r) => r.type === "Contains"),
    "All hierarchy relations must use type 'Contains'"
  );
  console.log("   Verified reference config, 3 device profiles with alarms, overview dashboard, emergency Rule Chain, and asset hierarchy.");
});

// 3. Shared SDK
runCheck("3. Shared SDK (@smartcity/tb-client)", () => {
  runNpm("run build:sdk");
  runNpm("run typecheck:sdk");
  runNpm("run test:sdk");
  runNpm("run smoke -- --help");
  runNpm("run provision -- --dry-run");
});

// 4. Admin Website
runCheck("4. Admin Website (@smartcity/web-admin)", () => {
  runNpm("run typecheck:web");
  runNpm("run build:web");

  const netlifyPath = path.join(repoRoot, "netlify.toml");
  assert(fs.existsSync(netlifyPath), "Missing netlify.toml");
  const netlify = fs.readFileSync(netlifyPath, "utf8");
  const apiIdx = netlify.indexOf('from = "/api/*"');
  const spaIdx = netlify.indexOf('from = "/*"');
  assert(apiIdx !== -1, 'netlify.toml missing from = "/api/*" redirect');
  assert(spaIdx !== -1, 'netlify.toml missing from = "/*" SPA fallback');
  assert(apiIdx < spaIdx, 'netlify.toml must place "/api/*" before "/*"');
  assert(/status\s*=\s*200/.test(netlify.slice(apiIdx, spaIdx)), '"/api/*" redirect must use status = 200');
  assert(/force\s*=\s*true/.test(netlify.slice(apiIdx, spaIdx)), '"/api/*" redirect must set force = true');
  assert(
    fs.existsSync(path.join(repoRoot, "apps/web-admin/dist/index.html")),
    "Missing apps/web-admin/dist/index.html"
  );
});

// 5. Desktop Control
runCheck("5. Desktop Control (@smartcity/desktop-control)", () => {
  runNpm("run typecheck:desktop");
  runNpm("run build:desktop");

  assert(
    fs.existsSync(path.join(repoRoot, "apps/desktop-control/dist-electron/main.js")),
    "Missing apps/desktop-control/dist-electron/main.js"
  );
  assert(
    fs.existsSync(path.join(repoRoot, "apps/desktop-control/dist-electron/preload.js")),
    "Missing apps/desktop-control/dist-electron/preload.js"
  );
  const indexHtml = fs.readFileSync(
    path.join(repoRoot, "apps/desktop-control/dist/index.html"),
    "utf8"
  );
  assert(indexHtml.includes("./assets/"), "Desktop dist/index.html must use relative ./assets/ paths");
});

// 6. Mobile Control
runCheck("6. Mobile Control (@smartcity/mobile-control)", () => {
  runNpm("run typecheck:mobile");
  runNpm("run export:mobile");

  const appJson = readJson("apps/mobile-control/app.json");
  const assetRefs = [
    appJson.expo?.icon,
    appJson.expo?.splash?.image,
    appJson.expo?.android?.adaptiveIcon?.foregroundImage,
  ].filter(Boolean);
  for (const rel of assetRefs) {
    const full = path.join(repoRoot, "apps/mobile-control", rel);
    assert(fs.existsSync(full), `Missing mobile asset referenced in app.json: ${rel}`);
  }
  assert(
    fs.existsSync(path.join(repoRoot, "apps/mobile-control/dist/metadata.json")),
    "Missing apps/mobile-control/dist/metadata.json"
  );

  const mobilePkg = readJson("apps/mobile-control/package.json");
  assert(
    typeof mobilePkg.dependencies?.["expo-secure-store"] === "string",
    "apps/mobile-control/package.json missing expo-secure-store dependency"
  );
  const storageSrc = fs.readFileSync(
    path.join(repoRoot, "apps/mobile-control/src/lib/storage.ts"),
    "utf8"
  );
  assert(storageSrc.includes("expo-secure-store"), "mobile storage.ts must import expo-secure-store");
  assert(storageSrc.includes("SecureStore.setItemAsync"), "mobile storage.ts must persist tokens with SecureStore.setItemAsync");
});

// Summary
const totalSec = ((Date.now() - startedAt) / 1000).toFixed(1);
console.log("\n============================================================");
console.log("Smart City Monorepo Verification Summary");
console.log("============================================================");
for (const r of results) {
  const icon = r.ok ? "PASS" : "FAIL";
  console.log(`[${icon}] ${r.name.padEnd(46)} ${(r.ms / 1000).toFixed(1)}s`);
  if (!r.ok && r.msg) {
    console.log(`       -> ${r.msg}`);
  }
}
console.log("------------------------------------------------------------");
const failedCount = results.filter((r) => !r.ok).length;
console.log(`Total: ${results.length - failedCount}/${results.length} passed in ${totalSec}s`);
if (failedCount > 0) process.exit(1);
