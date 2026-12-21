export function formatDeviceLabel(name?: string): string {
  if (name === "Smart-Streetlight-01") return "Đèn đường Khu A";
  if (name === "Smart-Parking-01") return "Bãi đỗ xe Cổng 1";
  if (name === "Smart-Environment-01") return "Trạm môi trường Trung tâm";
  if (name === "SmartCity-Gateway-01") return "Bộ điều khiển trung tâm";
  if (name === "RuleChain" || name === "SYSTEM_AUTO") return "Hệ thống tự động";
  return name || "Thiết bị không xác định";
}

export function formatAlarmTypeLabel(type?: string): string {
  switch (type) {
    case "GAS_AQI_CRITICAL":
      return "Cảnh báo khí gas / AQI cao";
    case "FLOOD_CRITICAL":
      return "Cảnh báo ngập nước";
    case "HIGH_TEMP":
      return "Cảnh báo nhiệt độ cao";
    case "PARKING_FULL":
      return "Bãi đỗ xe đã có xe";
    case "TEST_ALARM":
      return "Kiểm tra còi báo động";
    case "LAMP_FAULT":
      return "Sự cố đèn đường";
    case "OFFLINE":
      return "Mất kết nối thiết bị";
    default:
      return type ? type.replaceAll("_", " ") : "Cảnh báo hệ thống";
  }
}

function parseParamsObject(
  params?: Record<string, unknown> | string
): Record<string, unknown> {
  if (!params) return {};
  if (typeof params === "string") {
    try {
      const parsed = JSON.parse(params) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return {};
    } catch {
      return {};
    }
  }
  return params;
}

export function formatActionLabel(
  method: string,
  params?: Record<string, unknown> | string
): string {
  const p = parseParamsObject(params);

  switch (method) {
    case "setLight": {
      if (p.mode === "AUTO") return "Chuyển đèn sang tự động";
      if (p.on === false || p.brightness === 0) return "Tắt đèn đường";
      return `Đặt độ sáng đèn ${p.brightness ?? 100}%`;
    }
    case "setGate": {
      if (p.mode === "AUTO") return "Chuyển rào chắn sang tự động";
      if (p.action === "EMERGENCY_OPEN") return "Mở khẩn cấp rào chắn";
      if (p.action === "OPEN") return "Mở rào chắn";
      if (p.action === "CLOSE") return "Đóng rào chắn";
      return "Điều khiển rào chắn";
    }
    case "setAlarm": {
      if (p.action === "MUTE") return "Tắt còi báo động";
      if (p.action === "UNMUTE") return "Bật lại còi báo động";
      if (p.action === "TEST") return "Thử còi báo động";
      return "Điều khiển còi báo động";
    }
    case "setLcdPage":
      return "Đổi trang màn hình LCD";
    case "restoreAutoMode":
      return "Khôi phục chế độ tự động";
    case "fire_gas":
      return "Phản ứng sự cố khí gas";
    case "flood":
      return "Phản ứng sự cố ngập nước";
    case "night_motion":
      return "Mô phỏng ban đêm";
    case "car_arrival":
      return "Mô phỏng xe vào cổng";
    case "normal":
      return "Khôi phục trạng thái bình thường";
    default:
      return "Điều khiển thiết bị";
  }
}

export function formatRpcResponseSummary(method: string, response: unknown): string {
  if (typeof response === "string") return response;
  if (!response || typeof response !== "object" || Array.isArray(response)) {
    return "Đã thực thi thành công";
  }

  const r = response as Record<string, unknown>;
  if (typeof r.error === "string" && r.error.trim().length > 0) {
    return r.error;
  }

  switch (method) {
    case "setLight": {
      if (r.mode === "AUTO") return "Đã chuyển về chế độ tự động";
      if (r.lampOn === false) return "Đèn đã tắt";
      return `Đèn đang bật (${r.brightness ?? 100}%)`;
    }
    case "setGate": {
      if (r.fsmState === "EMERGENCY_OPEN") return "Đã mở khẩn cấp rào chắn (90°)";
      if (r.gateOpen === true) return `Rào chắn đã mở (${r.gateAngle ?? 90}°)`;
      if (r.gateOpen === false) return `Rào chắn đã đóng (${r.gateAngle ?? 0}°)`;
      return "Đã cập nhật trạng thái rào chắn";
    }
    case "setAlarm": {
      if (r.buzzerMuted === true) return "Đã tắt còi báo động";
      if (r.alarmActive === true) return "Còi báo động đang hoạt động";
      return "Còi báo động đã sẵn sàng";
    }
    case "setLcdPage": {
      if (r.page !== undefined) return `Đang hiển thị màn hình trang ${r.page}`;
      return "Đã đổi trang màn hình";
    }
    default:
      return "Đã thực thi thành công";
  }
}
