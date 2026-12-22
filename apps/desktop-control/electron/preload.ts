import { contextBridge, ipcRenderer } from "electron";

interface DesktopHttpPayload {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

contextBridge.exposeInMainWorld("desktopApi", {
  httpRequest: (payload: DesktopHttpPayload) => ipcRenderer.invoke("tb:httpRequest", payload),
  exportCsv: (defaultFilename: string, content: string) =>
    ipcRenderer.invoke("app:exportCsv", { defaultFilename, content }),
  getInfo: () => ipcRenderer.invoke("app:getInfo"),
  notify: (payload: { title: string; body: string; urgency?: "normal" | "critical" }) =>
    ipcRenderer.invoke("app:notify", payload),
  updateTray: (payload: { activeCount: number; criticalCount: number }) =>
    ipcRenderer.invoke("app:updateTray", payload),
  onTrayAction: (handler: (action: "mute_alarm" | "refresh") => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: "mute_alarm" | "refresh") => {
      handler(action);
    };
    ipcRenderer.on("tray:action", listener);
    return () => {
      ipcRenderer.removeListener("tray:action", listener);
    };
  },
});
