import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ThingsBoardClient } from "../dist/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");
const exportsDir = path.join(repoRoot, "docs", "thingsboard-exports");
const refPath = path.join(exportsDir, "device-config-reference.json");
const profilesDir = path.join(exportsDir, "profiles");
const ruleChainPath = path.join(exportsDir, "rule-chains", "smartcity-emergency-orchestration.json");

const PROFILE_FILES = [
  "smart-streetlight-profile.json",
  "smart-parking-profile.json",
  "smart-environment-profile.json",
];

const args = process.argv.slice(2);
const showHelp = args.includes("--help") || args.includes("-h");
const dryRun = args.includes("--dry-run");
const showToken = args.includes("--show-token");

if (showHelp) {
  console.log(`Smart City ThingsBoard Automated Provisioner

Usage:
  npm run provision
  npm run provision -- --dry-run
  npm run provision -- --show-token

Environment variables (can be placed in repo-root .env; see .env.example):
  TB_BASE_URL   ThingsBoard base URL (default: https://thingsboard.cloud)
  TB_USERNAME   ThingsBoard Tenant Admin login email
  TB_PASSWORD   ThingsBoard Tenant Admin login password

Options:
  --dry-run     Validate local profile JSONs and reference config without calling ThingsBoard
  --show-token  Print the full SmartCity-Gateway-01 Access Token (masked by default)
  --help, -h    Show this help message
`);
  process.exit(0);
}

function readJson(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  return JSON.parse(raw);
}

function maskToken(token) {
  if (!token || token.length <= 6) return "******";
  return `${token.slice(0, 4)}${"*".repeat(Math.max(4, token.length - 8))}${token.slice(-4)}`;
}

function validateLocalAssets() {
  if (!fs.existsSync(refPath)) {
    throw new Error(`Missing reference config: ${refPath}`);
  }
  const ref = readJson(refPath);
  if (!ref.mqtt?.gatewayDevice?.name || !Array.isArray(ref.devices) || ref.devices.length !== 3) {
    throw new Error("Invalid device-config-reference.json: expected gatewayDevice and 3 devices.");
  }

  const profiles = new Map();
  for (const file of PROFILE_FILES) {
    const full = path.join(profilesDir, file);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing profile export: ${full}`);
    }
    const profile = readJson(full);
    if (!profile.name || !Array.isArray(profile.profileData?.alarms)) {
      throw new Error(`Invalid device profile JSON: ${file}`);
    }
    profiles.set(profile.name, profile);
  }

  for (const dev of ref.devices) {
    if (!profiles.has(dev.deviceProfile)) {
      throw new Error(`Device ${dev.name} references missing profile export: ${dev.deviceProfile}`);
    }
  }

  if (!fs.existsSync(ruleChainPath)) {
    throw new Error(`Missing rule chain export: ${ruleChainPath}`);
  }
  const ruleChain = readJson(ruleChainPath);
  if (
    !ruleChain.ruleChain?.name ||
    !Array.isArray(ruleChain.metadata?.nodes) ||
    !Array.isArray(ruleChain.metadata?.connections)
  ) {
    throw new Error("Invalid rule chain JSON: expected ruleChain.name, metadata.nodes, metadata.connections.");
  }

  return { ref, profiles, ruleChain };
}

async function listProfiles(client) {
  const page = await client.request("/api/deviceProfiles?pageSize=100&page=0");
  return Array.isArray(page?.data) ? page.data : [];
}

async function ensureProfile(client, existingMap, template) {
  const existing = existingMap.get(template.name);
  if (existing) {
    console.log(`      [OK] Profile exists : ${template.name} (${existing.id.id})`);
    return existing;
  }
  const created = await client.request("/api/deviceProfile", {
    method: "POST",
    body: template,
  });
  existingMap.set(created.name, created);
  console.log(`      [+] Created profile : ${created.name} (${created.id.id})`);
  return created;
}

async function ensureGateway(client, gwName) {
  const existing = await client.devices.getDeviceByName(gwName);
  if (existing) {
    console.log(`      [OK] Gateway exists : ${gwName} (${existing.id.id})`);
    return existing;
  }
  const created = await client.devices.createDevice({
    name: gwName,
    type: "default",
    label: "Smart City ESP32 Gateway (Wokwi)",
    additionalInfo: { gateway: true, overwriteActivityTime: false },
  });
  console.log(`      [+] Created gateway : ${gwName} (${created.id.id})`);
  return created;
}

async function ensureLogicalDevice(client, devSpec, profileId) {
  let device = await client.devices.getDeviceByName(devSpec.name);
  if (device) {
    console.log(`      [OK] Device exists  : ${devSpec.name} (${device.id.id})`);
  } else {
    device = await client.request("/api/device", {
      method: "POST",
      body: {
        name: devSpec.name,
        type: devSpec.deviceProfile,
        label: devSpec.serverAttributes?.displayName ?? devSpec.name,
        deviceProfileId: profileId,
      },
    });
    console.log(`      [+] Created device  : ${devSpec.name} (${device.id.id})`);
  }

  if (devSpec.serverAttributes) {
    await client.devices.saveAttributes(device.id.id, "SERVER_SCOPE", devSpec.serverAttributes);
  }
  if (devSpec.sharedAttributes) {
    await client.devices.saveAttributes(device.id.id, "SHARED_SCOPE", devSpec.sharedAttributes);
  }
  console.log(`      [=] Synced SERVER & SHARED attributes for ${devSpec.name}`);
  return device;
}

async function ensureRelation(client, fromId, toId, type) {
  await client.request("/api/relation", {
    method: "POST",
    body: {
      from: { entityType: "DEVICE", id: fromId },
      to: { entityType: "DEVICE", id: toId },
      type,
      typeGroup: "COMMON",
    },
  });
  console.log(`      [=] Relation ensured: ${type}`);
}

async function ensureEmergencyRuleChain(client, template) {
  const page = await client.request("/api/ruleChains?pageSize=100&page=0");
  const existingList = Array.isArray(page?.data) ? page.data : [];
  const existing = existingList.find((rc) => rc.name === template.ruleChain.name);
  if (existing) {
    console.log(`      [OK] Rule Chain exists: ${existing.name} (${existing.id.id})`);
    return existing;
  }

  const created = await client.request("/api/ruleChain", {
    method: "POST",
    body: template.ruleChain,
  });
  await client.request("/api/ruleChain/metadata", {
    method: "POST",
    body: {
      ...template.metadata,
      ruleChainId: created.id,
    },
  });
  console.log(`      [+] Created Rule Chain: ${created.name} (${created.id.id})`);
  return created;
}

async function main() {
  const { ref, profiles, ruleChain } = validateLocalAssets();

  if (dryRun) {
    console.log("Dry-run validation passed.");
    console.log(`Gateway   : ${ref.mqtt.gatewayDevice.name}`);
    console.log(`Profiles  : ${Array.from(profiles.keys()).join(", ")}`);
    console.log(`Devices   : ${ref.devices.map((d) => `${d.name} (${d.deviceProfile})`).join(", ")}`);
    console.log(`RuleChain : ${ruleChain.ruleChain.name} (${ruleChain.metadata.nodes.length} nodes, ${ruleChain.metadata.connections.length} links)`);
    return;
  }

  const baseUrl = process.env.TB_BASE_URL || "https://thingsboard.cloud";
  const username = process.env.TB_USERNAME;
  const password = process.env.TB_PASSWORD;

  if (!username || !password) {
    console.error("Missing TB_USERNAME or TB_PASSWORD.");
    console.error("Copy .env.example to .env at the repo root and fill in your ThingsBoard Cloud credentials.");
    process.exit(1);
  }

  const client = new ThingsBoardClient({ baseUrl });

  console.log(`[1/5] Logging into ${baseUrl} as ${username}...`);
  await client.login(username, password);
  const user = await client.getCurrentUser();
  console.log(`      Authenticated: ${user.email} (${user.authority})`);

  console.log("[2/5] Ensuring Device Profiles & Alarm Rules...");
  const existingProfiles = await listProfiles(client);
  const profileMap = new Map(existingProfiles.map((p) => [p.name, p]));
  const profileIdByName = new Map();

  for (const [name, template] of profiles.entries()) {
    const ensured = await ensureProfile(client, profileMap, template);
    profileIdByName.set(name, ensured.id);
  }

  console.log("[3/5] Ensuring Gateway Device & Access Token...");
  const gw = await ensureGateway(client, ref.mqtt.gatewayDevice.name);
  const creds = await client.devices.getDeviceCredentials(gw.id.id);
  const gwToken = creds.credentialsId;
  console.log(
    `      Gateway Token   : ${showToken ? gwToken : maskToken(gwToken)}${
      showToken ? "" : "  (re-run with --show-token to print full token)"
    }`
  );

  console.log("[4/5] Ensuring 3 Logical Devices & Default Attributes...");
  const devicesByName = new Map();
  for (const devSpec of ref.devices) {
    const profileId = profileIdByName.get(devSpec.deviceProfile);
    const dev = await ensureLogicalDevice(client, devSpec, profileId);
    devicesByName.set(devSpec.name, dev);
  }

  console.log("[5/5] Ensuring Cross-Device Relations & Emergency Rule Chain...");
  const envDev = devicesByName.get("Smart-Environment-01");
  const parkDev = devicesByName.get("Smart-Parking-01");
  const lightDev = devicesByName.get("Smart-Streetlight-01");
  if (envDev && parkDev) {
    await ensureRelation(client, envDev.id.id, parkDev.id.id, "EvacuateGate");
  }
  if (envDev && lightDev) {
    await ensureRelation(client, envDev.id.id, lightDev.id.id, "EvacuateLight");
  }
  await ensureEmergencyRuleChain(client, ruleChain);

  console.log("\nProvisioning completed successfully.");
  console.log("Next step: paste the Gateway Access Token into TB_GATEWAY_TOKEN in firmware/smartcity_hub/sketch.ino.");
  console.log("Optional: route Smart-Environment-01 telemetry in Root Rule Chain -> 'SmartCity Emergency Orchestration' to enable live cloud evacuation RPCs.");
}

main().catch((err) => {
  console.error("Provisioning failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
