import {
  SMART_CITY_DEVICES,
  ThingsBoardClient,
  type DeviceLocationMeta,
  type TbAlarmSeverity,
  type TbAlarmStatus,
  type TbAuthTokens,
  type TokenStorage,
} from "@smartcity/tb-client";

const TOKENS_KEY = "smartcity.web.tokens";
const BASE_URL_KEY = "smartcity.web.baseUrl";

export class LocalStorageTokenStorage implements TokenStorage {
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
      // Ignore storage quota errors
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

export function getSavedBaseUrl(): string {
  try {
    const saved = localStorage.getItem(BASE_URL_KEY);
    if (saved !== null) return saved;
  } catch {
    // Ignore storage errors
  }
  return (import.meta.env.VITE_TB_BASE_URL as string | undefined) ?? "";
}

export function saveBaseUrl(url: string): void {
  try {
    localStorage.setItem(BASE_URL_KEY, url.trim().replace(/\/+$/, ""));
  } catch {
    // Ignore storage errors
  }
}

export function createWebTbClient(baseUrl: string, onAuthExpired?: () => void): ThingsBoardClient {
  return new ThingsBoardClient({
    baseUrl,
    storage: new LocalStorageTokenStorage(),
    onAuthExpired,
  });
}

export const DEFAULT_DEVICE_META: Record<string, Required<DeviceLocationMeta>> = {
  [SMART_CITY_DEVICES.streetlight.name]: {
    displayName: "Đèn đường thông minh A1",
    zone: "Khu A - Đường chính",
    latitude: 20.98095,
    longitude: 105.79615,
  },
  [SMART_CITY_DEVICES.parking.name]: {
    displayName: "Bãi đỗ xe Cổng 1",
    zone: "Bãi đỗ xe Cổng 1",
    latitude: 20.9807,
    longitude: 105.79645,
  },
  [SMART_CITY_DEVICES.environment.name]: {
    displayName: "Trạm môi trường Trung tâm",
    zone: "Trạm quan trắc Trung tâm",
    latitude: 20.98115,
    longitude: 105.79665,
  },
};

export function resolveDeviceMeta(
  deviceName: string,
  meta?: DeviceLocationMeta
): Required<DeviceLocationMeta> {
  const fallback = DEFAULT_DEVICE_META[deviceName] ?? {
    displayName: deviceName,
    zone: "Chưa phân khu",
    latitude: 20.98095,
    longitude: 105.7964,
  };
  return {
    displayName: meta?.displayName || fallback.displayName,
    zone: meta?.zone || fallback.zone,
    latitude:
      typeof meta?.latitude === "number" && Number.isFinite(meta.latitude)
        ? meta.latitude
        : fallback.latitude,
    longitude:
      typeof meta?.longitude === "number" && Number.isFinite(meta.longitude)
        ? meta.longitude
        : fallback.longitude,
  };
}

export function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function formatDateTime(ts?: number): string {
  if (!ts) return "—";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(ts));
}

export function formatTimeShort(ts: number): string {
  return new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(ts));
}

export function formatRelativeTime(ts?: number): string {
  if (!ts) return "Chưa có dữ liệu";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 5) return "Vừa xong";
  if (diffSec < 60) return `${diffSec} giây trước`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  return formatDateTime(ts);
}

export const SEVERITY_META: Record<
  TbAlarmSeverity,
  { label: string; badgeClass: string; dotClass: string }
> = {
  CRITICAL: {
    label: "Nghiêm trọng",
    badgeClass: "bg-light-error-container text-light-on-error-container border-light-error/30",
    dotClass: "bg-light-error",
  },
  MAJOR: {
    label: "Mức cao",
    badgeClass: "bg-warning-container text-on-warning-container border-warning/30",
    dotClass: "bg-warning",
  },
  WARNING: {
    label: "Cảnh báo",
    badgeClass: "bg-warning-container text-on-warning-container border-warning/30",
    dotClass: "bg-warning",
  },
  MINOR: {
    label: "Mức nhẹ",
    badgeClass: "bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant",
    dotClass: "bg-light-primary",
  },
  INDETERMINATE: {
    label: "Chưa rõ",
    badgeClass: "bg-light-surface-container text-light-on-surface-variant border-light-outline-variant",
    dotClass: "bg-light-outline",
  },
};

export const ALARM_STATUS_META: Record<
  TbAlarmStatus,
  { label: string; badgeClass: string }
> = {
  ACTIVE_UNACK: {
    label: "Đang mở · Chưa xác nhận",
    badgeClass: "bg-light-error-container text-light-on-error-container border-light-error/30",
  },
  ACTIVE_ACK: {
    label: "Đang mở · Đã xác nhận",
    badgeClass: "bg-warning-container text-on-warning-container border-warning/30",
  },
  CLEARED_UNACK: {
    label: "Đã hết · Chưa xác nhận",
    badgeClass: "bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant",
  },
  CLEARED_ACK: {
    label: "Đã xử lý",
    badgeClass: "bg-success-container text-on-success-container border-success/30",
  },
};

export const AUTHORITY_LABEL: Record<string, string> = {
  TENANT_ADMIN: "Quản trị viên (Tenant Admin)",
  CUSTOMER_USER: "Người vận hành (Customer)",
  SYS_ADMIN: "Quản trị hệ thống",
};
