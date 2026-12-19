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
}

declare global {
  interface Window {
    desktopApi?: DesktopApi;
  }
}

export {};
