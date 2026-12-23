import type {
  LiveTransportMode,
  TbAlarmSeverity,
  TbAlarmStatus,
  TbTelemetryMap,
} from "@smartcity/tb-client";
import { lightTheme, type AppTheme } from "../theme";

export const ALARM_STATUS_VI: Record<TbAlarmStatus, string> = {
  ACTIVE_UNACK: "Đang hoạt động – Chưa xác nhận",
  ACTIVE_ACK: "Đang hoạt động – Đã xác nhận",
  CLEARED_UNACK: "Đã hết – Chưa xác nhận",
  CLEARED_ACK: "Đã xử lý",
};

export const ALARM_SEVERITY_VI: Record<TbAlarmSeverity, string> = {
  CRITICAL: "Nghiêm trọng",
  MAJOR: "Cao",
  MINOR: "Thấp",
  WARNING: "Cảnh báo",
  INDETERMINATE: "Không xác định",
};

export function getSeverityColors(
  t: AppTheme = lightTheme
): Record<TbAlarmSeverity, { bg: string; text: string; border: string }> {
  return {
    CRITICAL: {
      bg: t.colors.dangerSoft,
      text: t.colors.dangerText,
      border: t.colors.dangerBorder,
    },
    MAJOR: {
      bg: t.colors.amberSoft,
      text: t.colors.amberText,
      border: t.colors.amberBorder,
    },
    MINOR: {
      bg: t.colors.surfaceLow,
      text: t.colors.textSecondary,
      border: t.colors.border,
    },
    WARNING: {
      bg: t.colors.amberSoft,
      text: t.colors.amberText,
      border: t.colors.amberBorder,
    },
    INDETERMINATE: {
      bg: t.colors.surfaceMid,
      text: t.colors.textSecondary,
      border: t.colors.border,
    },
  };
}

export const TRANSPORT_LABEL_VI: Record<LiveTransportMode, string> = {
  websocket: "WS trực tiếp",
  polling: "REST 2s",
  disconnected: "Mất kết nối",
};

export function formatTime(ts?: number): string {
  if (!ts || ts <= 0) return "--:--:--";
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function formatRelativeAge(ts?: number, now = Date.now()): string {
  if (!ts || ts <= 0) return "Chưa có dữ liệu";
  const diffSec = Math.max(0, Math.floor((now - ts) / 1000));
  if (diffSec < 3) return "vừa xong";
  if (diffSec < 60) return `${diffSec}s trước`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  return `${diffHr} giờ trước`;
}

export function mergeTelemetry(
  prev: TbTelemetryMap,
  next: TbTelemetryMap
): TbTelemetryMap {
  const merged: TbTelemetryMap = { ...prev };
  for (const [key, entries] of Object.entries(next)) {
    if (entries && entries.length > 0) {
      merged[key] = entries;
    }
  }
  return merged;
}
