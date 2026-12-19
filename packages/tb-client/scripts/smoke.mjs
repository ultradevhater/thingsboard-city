import {
  ThingsBoardClient,
  parseEnvironmentTelemetry,
  parseParkingTelemetry,
  parseStreetlightTelemetry,
} from "../dist/index.js";

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(`Smart City ThingsBoard SDK Smoke Test

Usage:
  npm run smoke
  npm run smoke -- --rpc

Environment variables (can be placed in repo-root .env; see .env.example):
  TB_BASE_URL   ThingsBoard base URL (default: https://thingsboard.cloud)
  TB_USERNAME   ThingsBoard login email
  TB_PASSWORD   ThingsBoard login password

Options:
  --rpc         Send a round-trip setLight RPC test (MANUAL 80% -> AUTO) to Smart-Streetlight-01
  --help, -h    Show this help message
`);
  process.exit(0);
}

const baseUrl = process.env.TB_BASE_URL || "https://thingsboard.cloud";
const username = process.env.TB_USERNAME;
const password = process.env.TB_PASSWORD;
const runRpc = args.includes("--rpc");

if (!username || !password) {
  console.error("Missing TB_USERNAME or TB_PASSWORD.");
  console.error("Copy .env.example to .env at the repo root and fill in your ThingsBoard Cloud credentials.");
  process.exit(1);
}

async function main() {
  const client = new ThingsBoardClient({ baseUrl });

  console.log(`[1/4] Logging into ${baseUrl} as ${username}...`);
  await client.login(username, password);
  const user = await client.getCurrentUser();
  console.log(`      Authenticated: ${user.email} (${user.authority})`);

  console.log("[2/4] Resolving Smart City devices...");
  const registry = await client.devices.getSmartCityDevices();
  console.log(`      Total tenant devices : ${registry.all.length}`);
  console.log(`      Smart-Streetlight-01 : ${registry.streetlight?.id.id ?? "NOT FOUND"}`);
  console.log(`      Smart-Parking-01     : ${registry.parking?.id.id ?? "NOT FOUND"}`);
  console.log(`      Smart-Environment-01 : ${registry.environment?.id.id ?? "NOT FOUND"}`);

  console.log("[3/4] Fetching latest telemetry & active alarms...");
  if (registry.streetlight) {
    const raw = await client.telemetry.getLatest(registry.streetlight.id.id);
    console.log("      Streetlight:", parseStreetlightTelemetry(raw));
  }
  if (registry.parking) {
    const raw = await client.telemetry.getLatest(registry.parking.id.id);
    console.log("      Parking    :", parseParkingTelemetry(raw));
  }
  if (registry.environment) {
    const raw = await client.telemetry.getLatest(registry.environment.id.id);
    console.log("      Environment:", parseEnvironmentTelemetry(raw));
  }

  const alarms = await client.alarms.listAlarms({ searchStatus: "ACTIVE", pageSize: 20 });
  console.log(`      Active alarms: ${alarms.totalElements}`);

  if (runRpc) {
    console.log("[4/4] Sending round-trip two-way RPC (setLight MANUAL 80% -> AUTO)...");
    if (!registry.streetlight) {
      console.error("      Cannot run RPC test: Smart-Streetlight-01 not found.");
      process.exit(1);
    }
    const manualRes = await client.rpc.setLight(registry.streetlight.id.id, {
      mode: "MANUAL",
      on: true,
      brightness: 80,
    });
    console.log(`      MANUAL 80% (${manualRes.latencyMs}ms):`, manualRes.response);

    const autoRes = await client.rpc.setLight(registry.streetlight.id.id, {
      mode: "AUTO",
    });
    console.log(`      Restore AUTO (${autoRes.latencyMs}ms):`, autoRes.response);
  } else {
    console.log("[4/4] Skipping RPC test (pass --rpc to toggle Wokwi streetlight LED).");
  }

  console.log("Smoke test completed successfully.");
}

main().catch((err) => {
  console.error("Smoke test failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
