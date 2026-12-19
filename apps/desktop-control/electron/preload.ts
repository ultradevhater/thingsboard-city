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
});
