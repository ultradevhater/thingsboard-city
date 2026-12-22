import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, Tray } from "electron";
import * as fsSync from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";

interface DesktopHttpPayload {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

interface DesktopHttpResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
}

let mainWin: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;

function resolveIconPath(file: "icon.ico" | "icon.png"): string | null {
  const candidates = [
    path.join(__dirname, "../build", file),
    path.join(process.resourcesPath ?? "", "build", file),
  ];
  for (const candidate of candidates) {
    if (candidate && fsSync.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function showMainWindow(): void {
  if (!mainWin || mainWin.isDestroyed()) {
    mainWin = createMainWindow();
    return;
  }
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();
}

function buildTrayMenu(activeCount: number, criticalCount: number): Electron.Menu {
  const statusLabel =
    criticalCount > 0
      ? `CẢNH BÁO KHẨN CẤP (${criticalCount})`
      : activeCount > 0
        ? `${activeCount} cảnh báo đang mở`
        : "Hệ thống ổn định";

  return Menu.buildFromTemplate([
    { label: `SmartCity · ${statusLabel}`, enabled: false },
    { type: "separator" },
    {
      label: "Mở bảng điều khiển",
      click: () => showMainWindow(),
    },
    {
      label: "Tắt còi nhanh",
      click: () => {
        showMainWindow();
        mainWin?.webContents.send("tray:action", "mute_alarm");
      },
    },
    {
      label: "Làm mới dữ liệu",
      click: () => {
        mainWin?.webContents.send("tray:action", "refresh");
      },
    },
    { type: "separator" },
    {
      label: "Thoát SmartCity Control",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
}

function ensureTray(): void {
  if (tray) return;
  const iconPath = resolveIconPath("icon.png") ?? resolveIconPath("icon.ico");
  const icon = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
  tray = new Tray(icon.isEmpty() ? icon : icon.resize({ width: 16, height: 16 }));
  tray.setToolTip("SmartCity Control Center · Hệ thống ổn định");
  tray.setContextMenu(buildTrayMenu(0, 0));
  tray.on("double-click", () => showMainWindow());
}

function createMainWindow(): BrowserWindow {
  const iconPath = resolveIconPath("icon.ico") ?? resolveIconPath("icon.png");
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: "#181C20",
    title: "SmartCity Control Center · HVKTMM",
    icon: iconPath ?? undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const devServerUrl = process.env.VITE_DEV_SERVER_URL;
  if (devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    void win.loadFile(path.join(__dirname, "../dist/index.html"));
  }

  win.on("closed", () => {
    if (mainWin === win) mainWin = null;
  });

  mainWin = win;
  return win;
}

ipcMain.handle(
  "tb:httpRequest",
  async (_event, payload: DesktopHttpPayload): Promise<DesktopHttpResponse> => {
    const controller = new AbortController();
    const timeoutMs = payload.timeoutMs ?? 15000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(payload.url, {
        method: payload.method ?? "GET",
        headers: payload.headers,
        body: payload.body,
        signal: controller.signal,
      });

      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headers[key] = value;
      });

      const body = response.status === 204 ? "" : await response.text();
      return {
        status: response.status,
        statusText: response.statusText,
        headers,
        body,
      };
    } finally {
      clearTimeout(timer);
    }
  }
);

ipcMain.handle(
  "app:exportCsv",
  async (
    event,
    payload: { defaultFilename: string; content: string }
  ): Promise<{ canceled: boolean; filePath?: string }> => {
    const parent = BrowserWindow.fromWebContents(event.sender);
    const saveOpts: Electron.SaveDialogOptions = {
      title: "Xuất nhật ký RPC (CSV)",
      defaultPath: payload.defaultFilename,
      filters: [{ name: "CSV UTF-8", extensions: ["csv"] }],
    };

    const result = parent
      ? await dialog.showSaveDialog(parent, saveOpts)
      : await dialog.showSaveDialog(saveOpts);

    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }

    // Prefix UTF-8 BOM so Vietnamese characters render correctly in Excel
    await fs.writeFile(result.filePath, `\uFEFF${payload.content}`, "utf8");
    return { canceled: false, filePath: result.filePath };
  }
);

ipcMain.handle("app:getInfo", () => ({
  version: app.getVersion(),
  platform: process.platform,
  isPackaged: app.isPackaged,
}));

ipcMain.handle(
  "app:notify",
  (_event, payload: { title: string; body: string; urgency?: "normal" | "critical" }) => {
    if (!Notification.isSupported()) return { shown: false };
    const iconPath = resolveIconPath("icon.png") ?? resolveIconPath("icon.ico");
    const notif = new Notification({
      title: payload.title,
      body: payload.body,
      icon: iconPath ?? undefined,
      urgency: payload.urgency === "critical" ? "critical" : "normal",
    });
    notif.on("click", () => showMainWindow());
    notif.show();
    return { shown: true };
  }
);

ipcMain.handle(
  "app:updateTray",
  (_event, payload: { activeCount: number; criticalCount: number }) => {
    if (!tray) return { updated: false };
    const tip =
      payload.criticalCount > 0
        ? `SmartCity Control · CẢNH BÁO KHẨN CẤP (${payload.criticalCount})`
        : payload.activeCount > 0
          ? `SmartCity Control · ${payload.activeCount} cảnh báo mở`
          : "SmartCity Control · Hệ thống ổn định";
    tray.setToolTip(tip);
    tray.setContextMenu(buildTrayMenu(payload.activeCount, payload.criticalCount));
    return { updated: true };
  }
);

if (process.platform === "win32") {
  app.setAppUserModelId("vn.hvktmm.smartcity.control");
}

app.whenReady().then(() => {
  createMainWindow();
  ensureTray();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else {
      showMainWindow();
    }
  });
});

app.on("before-quit", () => {
  isQuitting = true;
});

app.on("window-all-closed", () => {
  if (tray && !tray.isDestroyed()) {
    tray.destroy();
    tray = null;
  }
  if (process.platform !== "darwin" || isQuitting) {
    app.quit();
  }
});
