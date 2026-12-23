import {
  SMART_CITY_ASSETS,
  type CityMetricsSummary,
  type EnvironmentTelemetry,
  type ParkingTelemetry,
  type StreetlightTelemetry,
  type TbAlarm,
  type ZoneHealth,
  type ZoneHealthStatus,
} from "./types.js";

export interface ComputeCityMetricsInput {
  streetlight: StreetlightTelemetry | null;
  parking: ParkingTelemetry | null;
  environment: EnvironmentTelemetry | null;
  alarms: TbAlarm[];
}

function statusLabelOf(status: ZoneHealthStatus): string {
  if (status === "critical") return "Cảnh báo khẩn cấp";
  if (status === "warning") return "Cần theo dõi";
  return "An toàn";
}

function worstStatus(a: ZoneHealthStatus, b: ZoneHealthStatus): ZoneHealthStatus {
  const rank: Record<ZoneHealthStatus, number> = { healthy: 0, warning: 1, critical: 2 };
  return rank[b] > rank[a] ? b : a;
}

function zoneAlarmStatus(alarms: TbAlarm[]): ZoneHealthStatus {
  let status: ZoneHealthStatus = "healthy";
  for (const alarm of alarms) {
    if (alarm.severity === "CRITICAL") return "critical";
    if (alarm.severity === "MAJOR" || alarm.severity === "WARNING") {
      status = worstStatus(status, "warning");
    }
  }
  return status;
}

export function computeCityMetrics(input: ComputeCityMetricsInput): CityMetricsSummary {
  const { streetlight, parking, environment, alarms } = input;
  const activeAlarms = alarms.filter((a) => a.status.startsWith("ACTIVE_"));

  let safetyScore = 100;
  let activeCriticalCount = 0;
  const deductions: string[] = [];

  for (const alarm of activeAlarms) {
    if (alarm.severity === "CRITICAL") {
      safetyScore -= 35;
      activeCriticalCount++;
      deductions.push("Sự cố nghiêm trọng (-35)");
    } else if (alarm.severity === "MAJOR") {
      safetyScore -= 20;
      deductions.push("Cảnh báo mức cao (-20)");
    } else if (alarm.severity === "WARNING") {
      safetyScore -= 10;
      deductions.push("Cảnh báo vận hành (-10)");
    } else if (alarm.severity === "MINOR") {
      safetyScore -= 5;
      deductions.push("Lưu ý nhẹ (-5)");
    }
  }

  const sensorFaultActive = Boolean(environment?.sensorFault);
  const hasSensorFaultAlarm = activeAlarms.some((a) => a.type === "SENSOR_FAULT");
  if (sensorFaultActive && !hasSensorFaultAlarm) {
    safetyScore -= 15;
    deductions.push("Lỗi cảm biến phần cứng (-15)");
  }

  const hasAqiAlarm = activeAlarms.some((a) => a.type === "GAS_AQI_CRITICAL");
  const hasFloodAlarm = activeAlarms.some((a) => a.type === "FLOOD_CRITICAL");
  const hasTempAlarm = activeAlarms.some((a) => a.type === "HIGH_TEMP");

  let telemetryCritical = false;
  let telemetryWarning = false;

  if (environment) {
    if (!hasAqiAlarm) {
      if (environment.aqi > 600) {
        safetyScore -= 35;
        telemetryCritical = true;
        deductions.push("Chỉ số AQI vượt ngưỡng nguy hiểm (-35)");
      } else if (environment.aqi >= 450) {
        safetyScore -= 8;
        deductions.push("Chỉ số AQI tiệm cận ngưỡng nguy hiểm (-8)");
      }
    }
    if (!hasFloodAlarm) {
      if (environment.waterLevelPct > 75) {
        safetyScore -= 35;
        telemetryCritical = true;
        deductions.push("Mực nước vượt ngưỡng ngập (-35)");
      } else if (environment.waterLevelPct >= 55) {
        safetyScore -= 8;
        deductions.push("Mực nước tiệm cận ngưỡng ngập (-8)");
      }
    }
    if (!hasTempAlarm) {
      if (environment.temperature > 38) {
        safetyScore -= 20;
        telemetryWarning = true;
        deductions.push("Nhiệt độ vượt ngưỡng cảnh báo (-20)");
      } else if (environment.temperature >= 35.5) {
        safetyScore -= 5;
        deductions.push("Nhiệt độ tiệm cận ngưỡng cảnh báo (-5)");
      }
    }
    if (environment.alarmActive && activeAlarms.length === 0 && !telemetryCritical && !telemetryWarning) {
      safetyScore -= 20;
      telemetryWarning = true;
      deductions.push("Cảnh báo môi trường đang kích hoạt tại thiết bị (-20)");
    }
  }

  safetyScore = Math.max(0, Math.min(100, Math.round(safetyScore)));

  let safetyLevel: ZoneHealthStatus = "healthy";
  if (safetyScore < 50 || activeCriticalCount > 0 || telemetryCritical) {
    safetyLevel = "critical";
  } else if (safetyScore < 80 || activeAlarms.length > 0 || sensorFaultActive || telemetryWarning) {
    safetyLevel = "warning";
  }

  const energySavedWh = Math.max(0, Number(streetlight?.energySavedWh ?? 0));
  const liveSavingsRatio = streetlight ? Math.max(0, Math.min(100, 100 - streetlight.brightness)) : 0;
  const cumulativeBonus = Math.min(100, (energySavedWh / 50) * 100);
  const efficiencyPct = Math.max(
    0,
    Math.min(100, Math.round(liveSavingsRatio * 0.7 + cumulativeBonus * 0.3))
  );

  // Per-zone health
  const lightAlarms = activeAlarms.filter(
    (a) => a.originatorName === SMART_CITY_ASSETS.zones.streetlight.deviceName
  );
  const parkAlarms = activeAlarms.filter(
    (a) => a.originatorName === SMART_CITY_ASSETS.zones.parking.deviceName
  );
  const envAlarms = activeAlarms.filter(
    (a) => a.originatorName === SMART_CITY_ASSETS.zones.environment.deviceName
  );

  const lightStatus = zoneAlarmStatus(lightAlarms);
  const parkStatus = zoneAlarmStatus(parkAlarms);
  let envStatus = zoneAlarmStatus(envAlarms);
  if (telemetryCritical) {
    envStatus = worstStatus(envStatus, "critical");
  } else if (sensorFaultActive || telemetryWarning) {
    envStatus = worstStatus(envStatus, "warning");
  }

  const zones: ZoneHealth[] = [
    {
      zoneKey: "streetlight",
      zoneName: SMART_CITY_ASSETS.zones.streetlight.name,
      label: SMART_CITY_ASSETS.zones.streetlight.label,
      deviceName: SMART_CITY_ASSETS.zones.streetlight.deviceName,
      status: lightStatus,
      statusLabel: statusLabelOf(lightStatus),
      detail: streetlight
        ? `${streetlight.lampOn ? `Đang sáng ${streetlight.brightness}%` : "Đang tắt"} · Tiết kiệm ${energySavedWh.toFixed(2)} Wh`
        : "Chưa có dữ liệu đèn đường",
      activeAlarmCount: lightAlarms.length,
    },
    {
      zoneKey: "parking",
      zoneName: SMART_CITY_ASSETS.zones.parking.name,
      label: SMART_CITY_ASSETS.zones.parking.label,
      deviceName: SMART_CITY_ASSETS.zones.parking.deviceName,
      status: parkStatus,
      statusLabel: statusLabelOf(parkStatus),
      detail: parking
        ? `${parking.occupied ? "Đang có xe" : "Còn trống"} · Rào chắn ${parking.gateOpen ? "mở" : "đóng"}`
        : "Chưa có dữ liệu bãi đỗ xe",
      activeAlarmCount: parkAlarms.length,
    },
    {
      zoneKey: "environment",
      zoneName: SMART_CITY_ASSETS.zones.environment.name,
      label: SMART_CITY_ASSETS.zones.environment.label,
      deviceName: SMART_CITY_ASSETS.zones.environment.deviceName,
      status: envStatus,
      statusLabel: statusLabelOf(envStatus),
      detail: environment
        ? `${environment.temperature.toFixed(1)}°C · AQI ${Math.round(environment.aqi)} · Nước ${Math.round(environment.waterLevelPct)}%`
        : "Chưa có dữ liệu trạm môi trường",
      activeAlarmCount: envAlarms.length,
    },
  ];

  return {
    safetyScore,
    safetyLevel,
    safetyLabel: statusLabelOf(safetyLevel),
    efficiencyPct,
    energySavedWh: Math.round(energySavedWh * 100) / 100,
    activeCriticalCount,
    activeAlarmCount: activeAlarms.length,
    sensorFaultActive,
    zones,
    deductions,
  };
}
