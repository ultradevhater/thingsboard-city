import { app, BrowserWindow, dialog, ipcMain } from "electron";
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

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: "#0b1120",
    title: "SmartCity Control Center · HVKTMM",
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

app.whenReady().then(() => {
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
