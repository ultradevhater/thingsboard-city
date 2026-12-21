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

export const FSM_LABELS_VI: Record<string, string> = {
  DAY_OFF: "Ban ngày (Tắt)",
  NIGHT_IDLE: "Ban đêm (Chờ 30%)",
  NIGHT_ACTIVE: "Phát hiện chuyển động (100%)",
  MANUAL_OVERRIDE: "Điều khiển thủ công",
  VACANT_CLOSED: "Trống – Đóng rào",
  GATE_OPENING: "Đang mở rào chắn",
  GATE_CLOSING: "Đang đóng rào chắn",
  OCCUPIED_CLOSED: "Có xe – Đóng rào",
  EMERGENCY_OPEN: "Mở khẩn cấp",
  NORMAL: "Bình thường",
  ALERT_SOUNDING: "Đang hú còi báo động",
  ALERT_MUTED: "Cảnh báo (Đã tắt còi)",
  UNKNOWN: "Chưa rõ trạng thái",
};

export const TRANSPORT_LABEL_VI: Record<LiveTransportMode, string> = {
  websocket: "WS trực tiếp",
  polling: "REST 2s",
  disconnected: "Mất kết nối",
};

export const ONLINE_THRESHOLD_MS = 20_000;

export function isDeviceOnline(ts?: number, now = Date.now()): boolean {
  return Boolean(ts && ts > 0 && now - ts < ONLINE_THRESHOLD_MS);
}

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

export function formatFsmLabel(state?: string): string {
  if (!state) return FSM_LABELS_VI.UNKNOWN;
  return FSM_LABELS_VI[state] ?? state;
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

export function deviceDisplayName(name?: string): string {
  if (name === "Smart-Streetlight-01") return "Đèn đường A1";
  if (name === "Smart-Parking-01") return "Bãi đỗ xe Cổng 1";
  if (name === "Smart-Environment-01") return "Trạm môi trường";
  return name ?? "Thiết bị không xác định";
}
