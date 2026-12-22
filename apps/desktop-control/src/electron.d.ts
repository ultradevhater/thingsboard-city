export interface DesktopHttpPayload {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export interface DesktopHttpResponse {
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string;
}

export interface DesktopApi {
  httpRequest: (payload: DesktopHttpPayload) => Promise<DesktopHttpResponse>;
  exportCsv: (
    defaultFilename: string,
    content: string
  ) => Promise<{ canceled: boolean; filePath?: string }>;
  getInfo: () => Promise<{ version: string; platform: string; isPackaged: boolean }>;
  notify?: (payload: {
    title: string;
    body: string;
    urgency?: "normal" | "critical";
  }) => Promise<{ shown: boolean }>;
  updateTray?: (payload: {
    activeCount: number;
    criticalCount: number;
  }) => Promise<{ updated: boolean }>;
  onTrayAction?: (handler: (action: "mute_alarm" | "refresh") => void) => () => void;
}

declare global {
  interface Window {
    desktopApi?: DesktopApi;
  }
}

export {};
