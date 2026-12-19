import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(appRoot, "../..");
const devUrl = "http://127.0.0.1:5174";

const viteBin = path.join(repoRoot, "node_modules", "vite", "bin", "vite.js");
const electronCli = path.join(repoRoot, "node_modules", "electron", "cli.js");
const electronDistBin =
  process.platform === "win32"
    ? path.join(repoRoot, "node_modules", "electron", "dist", "electron.exe")
    : process.platform === "darwin"
      ? path.join(repoRoot, "node_modules", "electron", "dist", "Electron.app", "Contents", "MacOS", "Electron")
      : path.join(repoRoot, "node_modules", "electron", "dist", "electron");

if (!fs.existsSync(electronDistBin)) {
  console.error("Electron binary is missing:", electronDistBin);
  console.error("This commonly happens when npm skips postinstall scripts.");
  console.error("Fix options:");
  console.error("  1. Run: node node_modules/electron/install.js");
  console.error("  2. Or build the standalone portable .exe: npm run package:desktop");
  process.exit(1);
}

const viteProc = spawn(
  process.execPath,
  [viteBin, "--host", "127.0.0.1", "--port", "5174", "--strictPort"],
  { cwd: appRoot, stdio: "inherit" }
);

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Vite dev server did not respond at ${url}`);
}

function cleanup() {
  if (!viteProc.killed) {
    viteProc.kill();
  }
}

process.on("SIGINT", () => {
  cleanup();
  process.exit(0);
});
process.on("SIGTERM", () => {
  cleanup();
  process.exit(0);
});

try {
  await waitForServer(devUrl);
  const electronProc = spawn(process.execPath, [electronCli, "."], {
    cwd: appRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      VITE_DEV_SERVER_URL: devUrl,
    },
  });

  electronProc.on("close", (code) => {
    cleanup();
    process.exit(code ?? 0);
  });
} catch (err) {
  console.error(err);
  cleanup();
  process.exit(1);
}
