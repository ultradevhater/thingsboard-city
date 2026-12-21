import {
  ThingsBoardClient,
  formatActionLabel,
  formatDeviceLabel,
  type TbAlarmSeverity,
  type TbAlarmStatus,
  type TbAuthTokens,
  type TokenStorage,
} from "@smartcity/tb-client";

const TOKENS_KEY = "smartcity.desktop.tokens";
const BASE_URL_KEY = "smartcity.desktop.baseUrl";

export class DesktopTokenStorage implements TokenStorage {
  getTokens(): TbAuthTokens | null {
    try {
      const raw = localStorage.getItem(TOKENS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<TbAuthTokens>;
      if (typeof parsed.token === "string" && typeof parsed.refreshToken === "string") {
        return { token: parsed.token, refreshToken: parsed.refreshToken };
      }
      return null;
    } catch {
      return null;
    }
  }

  setTokens(tokens: TbAuthTokens): void {
    try {
      localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
    } catch {
      // Ignore storage errors
    }
  }

  clearTokens(): void {
    try {
      localStorage.removeItem(TOKENS_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

export function isElectronRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.desktopApi);
}

export function getSavedDesktopBaseUrl(): string {
  try {
    const saved = localStorage.getItem(BASE_URL_KEY);
    if (saved !== null) return saved;
  } catch {
    // Ignore storage errors
  }
  return isElectronRuntime() ? "https://thingsboard.cloud" : "";
}

export function saveDesktopBaseUrl(url: string): void {
  try {
    localStorage.setItem(BASE_URL_KEY, url.trim().replace(/\/+$/, ""));
  } catch {
    // Ignore storage errors
  }
}

export function createDesktopFetch(): typeof fetch {
  if (!isElectronRuntime() || !window.desktopApi) {
    return globalThis.fetch.bind(globalThis);
  }

  const desktopApi = window.desktopApi;
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const headersRecord: Record<string, string> = {};
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => {
        headersRecord[key] = value;
      });
    }

    const bodyStr = typeof init?.body === "string" ? init.body : undefined;
    const ipcResp = await desktopApi.httpRequest({
      url,
      method: init?.method ?? "GET",
      headers: headersRecord,
      body: bodyStr,
      timeoutMs: 15000,
    });

    const responseHeaders = new Headers();
    for (const [k, v] of Object.entries(ipcResp.headers)) {
      responseHeaders.set(k, v);
    }

    const emptyBodyStatus = ipcResp.status === 204 || ipcResp.status === 205 || ipcResp.status === 304;
    return new Response(emptyBodyStatus ? null : ipcResp.body, {
      status: ipcResp.status,
      statusText: ipcResp.statusText,
      headers: responseHeaders,
    });
  };
}

export function createDesktopTbClient(
  baseUrl: string,
  onAuthExpired?: () => void
): ThingsBoardClient {
  return new ThingsBoardClient({
    baseUrl,
    storage: new DesktopTokenStorage(),
    fetchImpl: createDesktopFetch(),
    onAuthExpired,
  });
}

export interface RpcLogEntry {
  id: string;
  timestamp: number;
  deviceName: string;
  method: string;
  params: string;
  status: "OK" | "ERR";
  latencyMs: number;
  response: string;
}

function csvCell(value: string | number): string {
  const s = String(value);
  return `"${s.replaceAll('"', '""')}"`;
}

export function formatTimeMs(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  const ms = String(d.getMilliseconds()).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${ms}`;
}

export function buildRpcLogCsv(entries: RpcLogEntry[]): string {
  const header = ["Thời gian", "Khu vực", "Thao tác", "Trạng thái", "Độ trễ (ms)", "Kết quả"]
    .map(csvCell)
    .join(",");

  const rows = entries.map((e) =>
    [
      formatTimeMs(e.timestamp),
      formatDeviceLabel(e.deviceName),
      formatActionLabel(e.method, e.params),
      e.status === "OK" ? "Thành công" : "Lỗi",
      e.latencyMs,
      e.response,
    ]
      .map(csvCell)
      .join(",")
  );

  return [header, ...rows].join("\r\n");
}

export async function exportCsvFile(
  defaultFilename: string,
  content: string
): Promise<{ canceled: boolean; filePath?: string }> {
  if (window.desktopApi) {
    return window.desktopApi.exportCsv(defaultFilename, content);
  }
  const blob = new Blob([`\uFEFF${content}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = defaultFilename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return { canceled: false, filePath: defaultFilename };
}

export const SEVERITY_DARK: Record<TbAlarmSeverity, { label: string; cls: string }> = {
  CRITICAL: { label: "Nghiêm trọng", cls: "border-light-error/40 bg-light-error-container text-light-on-error-container" },
  MAJOR: { label: "Mức cao", cls: "border-warning/40 bg-warning-container text-on-warning-container" },
  WARNING: { label: "Cảnh báo", cls: "border-warning/40 bg-warning-container text-on-warning-container" },
  MINOR: { label: "Mức nhẹ", cls: "border-dark-outline-variant bg-dark-surface-container-highest text-light-inverse-on-surface" },
  INDETERMINATE: { label: "Chưa rõ", cls: "border-dark-outline-variant bg-dark-surface-container-highest text-dark-on-surface-variant" },
};

export const ALARM_STATUS_VI: Record<TbAlarmStatus, string> = {
  ACTIVE_UNACK: "Chưa xác nhận",
  ACTIVE_ACK: "Đã xác nhận",
  CLEARED_UNACK: "Đã hết (chưa xác nhận)",
  CLEARED_ACK: "Đã xử lý",
};
