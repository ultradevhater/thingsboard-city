import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type {
  EnvironmentTelemetry,
  LiveTransportMode,
  ParkingTelemetry,
  SmartCityDeviceRegistry,
  StreetlightTelemetry,
} from "@smartcity/tb-client";
import { StatusBadge } from "../components/StatusBadge";
import {
  TRANSPORT_LABEL_VI,
  formatFsmLabel,
  formatRelativeAge,
  isDeviceOnline,
} from "../lib/format";
import { theme } from "../theme";

export type ControlSection = "streetlight" | "parking" | "environment";

interface MonitorScreenProps {
  registry: SmartCityDeviceRegistry;
  streetlight: StreetlightTelemetry | null;
  parking: ParkingTelemetry | null;
  environment: EnvironmentTelemetry | null;
  activeAlarmCount: number;
  transport: LiveTransportMode;
  refreshing: boolean;
  onRefresh: () => void;
  onOpenControl: (section: ControlSection) => void;
  onOpenAlerts: () => void;
}

export function MonitorScreen({
  registry,
  streetlight,
  parking,
  environment,
  activeAlarmCount,
  transport,
  refreshing,
  onRefresh,
  onOpenControl,
  onOpenAlerts,
}: MonitorScreenProps) {
  const onlineCount = [
    isDeviceOnline(streetlight?.ts),
    isDeviceOnline(parking?.ts),
    isDeviceOnline(environment?.ts),
  ].filter(Boolean).length;

  const missingCount = [
    registry.streetlight,
    registry.parking,
    registry.environment,
  ].filter((d) => !d).length;

  const transportTone =
    transport === "websocket"
      ? "success"
      : transport === "polling"
      ? "warning"
      : "danger";

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={theme.colors.primary}
          colors={[theme.colors.primary]}
        />
      }
    >
      {/* Summary Strip */}
      <View style={styles.summaryStrip}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryValue}>{onlineCount}/3</Text>
          <Text style={styles.summaryLabel}>Trực tuyến</Text>
        </View>
        <View style={styles.summaryDivider} />
        <Pressable style={styles.summaryItem} onPress={onOpenAlerts}>
          <Text
            style={[
              styles.summaryValue,
              activeAlarmCount > 0 && { color: theme.colors.danger },
            ]}
          >
            {activeAlarmCount}
          </Text>
          <Text style={styles.summaryLabel}>Cảnh báo mở</Text>
        </Pressable>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryItem}>
          <StatusBadge
            label={TRANSPORT_LABEL_VI[transport]}
            tone={transportTone}
            dot
            compact
          />
          <Text style={[styles.summaryLabel, { marginTop: 4 }]}>Kết nối</Text>
        </View>
      </View>

      {missingCount > 0 && (
        <View style={styles.noticeBox}>
          <Ionicons
            name="information-circle"
            size={18}
            color={theme.colors.amber}
          />
          <Text style={styles.noticeText}>
            Chưa tìm thấy {missingCount} thiết bị chuẩn trên ThingsBoard. Hãy khởi động Wokwi Gateway hoặc kéo xuống để tải lại.
          </Text>
        </View>
      )}

      {/* Card 1: Streetlight */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleGroup}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.amberSoft }]}>
              <Ionicons name="bulb" size={20} color={theme.colors.amber} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Đèn đường thông minh A1</Text>
              <Text style={styles.deviceId}>Smart-Streetlight-01</Text>
            </View>
          </View>
          <StatusBadge
            label={isDeviceOnline(streetlight?.ts) ? "Online" : "Offline"}
            tone={isDeviceOnline(streetlight?.ts) ? "success" : "neutral"}
            dot
            compact
          />
        </View>

        {!registry.streetlight ? (
          <Text style={styles.emptyText}>Thiết bị chưa được khởi tạo trên ThingsBoard.</Text>
        ) : !streetlight ? (
          <Text style={styles.emptyText}>Đang chờ dữ liệu telemetry đầu tiên...</Text>
        ) : (
          <>
            <View style={styles.metricsRow}>
              <View style={styles.metricTile}>
                <Text style={styles.metricLabel}>Cường độ sáng</Text>
                <Text style={styles.metricValue}>
                  {streetlight.lux.toFixed(0)} <Text style={styles.metricUnit}>lux</Text>
                </Text>
              </View>
              <View style={styles.metricTile}>
                <Text style={styles.metricLabel}>Độ sáng đèn</Text>
                <Text style={[styles.metricValue, streetlight.lampOn && { color: theme.colors.amber }]}>
                  {streetlight.lampOn ? `${Math.round(streetlight.brightness)}%` : "TẮT"}
                </Text>
              </View>
            </View>

            <View style={styles.metaRow}>
              <StatusBadge
                label={streetlight.motion ? "PIR: Có người" : "PIR: Không"}
                tone={streetlight.motion ? "warning" : "neutral"}
                compact
              />
              <StatusBadge
                label={streetlight.mode}
                tone={streetlight.mode === "MANUAL" ? "violet" : "info"}
                compact
              />
              <StatusBadge
                label={formatFsmLabel(streetlight.fsmState)}
                tone="neutral"
                compact
              />
            </View>
          </>
        )}

        <View style={styles.cardFooter}>
          <Text style={styles.updatedText}>
            Cập nhật: {formatRelativeAge(streetlight?.ts)}
          </Text>
          <Pressable
            onPress={() => onOpenControl("streetlight")}
            style={({ pressed }) => [styles.actionLink, pressed && styles.pressed]}
          >
            <Text style={styles.actionLinkText}>Điều khiển</Text>
            <Ionicons name="arrow-forward" size={14} color={theme.colors.primary} />
          </Pressable>
        </View>
      </View>

      {/* Card 2: Parking */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleGroup}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
              <Ionicons name="car" size={20} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Bãi đỗ xe Cổng 1</Text>
              <Text style={styles.deviceId}>Smart-Parking-01</Text>
            </View>
          </View>
          <StatusBadge
            label={isDeviceOnline(parking?.ts) ? "Online" : "Offline"}
            tone={isDeviceOnline(parking?.ts) ? "success" : "neutral"}
            dot
            compact
          />
        </View>

        {!registry.parking ? (
          <Text style={styles.emptyText}>Thiết bị chưa được khởi tạo trên ThingsBoard.</Text>
        ) : !parking ? (
          <Text style={styles.emptyText}>Đang chờ dữ liệu telemetry đầu tiên...</Text>
        ) : (
          <>
            <View
              style={[
                styles.occupancyBanner,
                parking.occupied ? styles.occupancyBusy : styles.occupancyFree,
              ]}
            >
              <Ionicons
                name={parking.occupied ? "close-circle" : "checkmark-circle"}
                size={22}
                color={parking.occupied ? theme.colors.danger : theme.colors.emerald}
              />
              <Text
                style={[
                  styles.occupancyText,
                  {
                    color: parking.occupied
                      ? theme.colors.danger
                      : "#047857",
                  },
                ]}
              >
                {parking.occupied ? "CÓ XE" : "TRỐNG"}
              </Text>
            </View>

            <View style={styles.metricsRow}>
              <View style={styles.metricTile}>
                <Text style={styles.metricLabel}>Khoảng cách HC-SR04</Text>
                <Text style={styles.metricValue}>
                  {parking.distanceCm.toFixed(1)} <Text style={styles.metricUnit}>cm</Text>
                </Text>
              </View>
              <View style={styles.metricTile}>
                <Text style={styles.metricLabel}>Rào chắn</Text>
                <Text
                  style={[
                    styles.metricValue,
                    { color: parking.gateOpen ? theme.colors.primary : theme.colors.text },
                  ]}
                >
                  {parking.gateOpen ? "MỞ" : "ĐÓNG"}{" "}
                  <Text style={styles.metricUnit}>{Math.round(parking.gateAngle)}°</Text>
                </Text>
              </View>
            </View>

            <View style={styles.metaRow}>
              <StatusBadge
                label={parking.mode}
                tone={parking.mode === "MANUAL" ? "violet" : "info"}
                compact
              />
              <StatusBadge
                label={formatFsmLabel(parking.fsmState)}
                tone={parking.fsmState === "EMERGENCY_OPEN" ? "danger" : "neutral"}
                compact
              />
            </View>
          </>
        )}

        <View style={styles.cardFooter}>
          <Text style={styles.updatedText}>
            Cập nhật: {formatRelativeAge(parking?.ts)}
          </Text>
          <Pressable
            onPress={() => onOpenControl("parking")}
            style={({ pressed }) => [styles.actionLink, pressed && styles.pressed]}
          >
            <Text style={styles.actionLinkText}>Điều khiển</Text>
            <Ionicons name="arrow-forward" size={14} color={theme.colors.primary} />
          </Pressable>
        </View>
      </View>

      {/* Card 3: Environment */}
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleGroup}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.emeraldSoft }]}>
              <Ionicons name="thermometer" size={20} color={theme.colors.emerald} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Trạm môi trường Trung tâm</Text>
              <Text style={styles.deviceId}>Smart-Environment-01</Text>
            </View>
          </View>
          <StatusBadge
            label={isDeviceOnline(environment?.ts) ? "Online" : "Offline"}
            tone={isDeviceOnline(environment?.ts) ? "success" : "neutral"}
            dot
            compact
          />
        </View>

        {!registry.environment ? (
          <Text style={styles.emptyText}>Thiết bị chưa được khởi tạo trên ThingsBoard.</Text>
        ) : !environment ? (
          <Text style={styles.emptyText}>Đang chờ dữ liệu telemetry đầu tiên...</Text>
        ) : (
          <>
            <View style={styles.grid2x2}>
              <View style={styles.metricTileHalf}>
                <Text style={styles.metricLabel}>Nhiệt độ</Text>
                <Text style={styles.metricValue}>
                  {environment.temperature.toFixed(1)}{" "}
                  <Text style={styles.metricUnit}>°C</Text>
                </Text>
              </View>
              <View style={styles.metricTileHalf}>
                <Text style={styles.metricLabel}>Độ ẩm</Text>
                <Text style={styles.metricValue}>
                  {environment.humidity.toFixed(0)}{" "}
                  <Text style={styles.metricUnit}>%</Text>
                </Text>
              </View>
              <View style={styles.metricTileHalf}>
                <Text style={styles.metricLabel}>Chỉ số khí AQI</Text>
                <Text
                  style={[
                    styles.metricValue,
                    environment.aqi > 600 && { color: theme.colors.danger },
                  ]}
                >
                  {Math.round(environment.aqi)}
                </Text>
              </View>
              <View style={styles.metricTileHalf}>
                <Text style={styles.metricLabel}>Mực nước</Text>
                <Text
                  style={[
                    styles.metricValue,
                    environment.waterLevelPct > 75 && { color: theme.colors.danger },
                  ]}
                >
                  {Math.round(environment.waterLevelPct)}{" "}
                  <Text style={styles.metricUnit}>%</Text>
                </Text>
              </View>
            </View>

            <View style={styles.metaRow}>
              <StatusBadge
                label={
                  environment.alarmActive
                    ? environment.buzzerMuted
                      ? "Báo động (Đã tắt còi)"
                      : "ĐANG BÁO ĐỘNG"
                    : "Còi bình thường"
                }
                tone={
                  environment.alarmActive
                    ? environment.buzzerMuted
                      ? "warning"
                      : "danger"
                    : "success"
                }
                compact
              />
              <StatusBadge
                label={`LCD: Trang ${environment.lcdPage}`}
                tone="info"
                compact
              />
            </View>
          </>
        )}

        <View style={styles.cardFooter}>
          <Text style={styles.updatedText}>
            Cập nhật: {formatRelativeAge(environment?.ts)}
          </Text>
          <Pressable
            onPress={() => onOpenControl("environment")}
            style={({ pressed }) => [styles.actionLink, pressed && styles.pressed]}
          >
            <Text style={styles.actionLinkText}>Điều khiển</Text>
            <Ionicons name="arrow-forward" size={14} color={theme.colors.primary} />
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.canvas,
  },
  content: {
    padding: 14,
    gap: 12,
    paddingBottom: 24,
  },
  summaryStrip: {
    flexDirection: "row",
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: "center",
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.card,
  },
  summaryItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryValue: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.colors.text,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: "600",
    color: theme.colors.muted,
    marginTop: 2,
  },
  summaryDivider: {
    width: 1,
    height: 30,
    backgroundColor: theme.colors.border,
  },
  noticeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: theme.colors.amberSoft,
    borderColor: "#FDE68A",
    borderWidth: 1,
    borderRadius: theme.radius.md,
    padding: 12,
  },
  noticeText: {
    flex: 1,
    fontSize: 12.5,
    color: "#92400E",
    lineHeight: 17,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.lg,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.card,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  cardTitleGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.text,
  },
  deviceId: {
    fontSize: 11.5,
    color: theme.colors.muted,
    marginTop: 1,
  },
  metricsRow: {
    flexDirection: "row",
    gap: 10,
  },
  grid2x2: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  metricTile: {
    flex: 1,
    backgroundColor: theme.colors.surfaceSubtle,
    borderRadius: theme.radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  metricTileHalf: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: theme.colors.surfaceSubtle,
    borderRadius: theme.radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  metricLabel: {
    fontSize: 11.5,
    fontWeight: "600",
    color: theme.colors.muted,
    marginBottom: 4,
  },
  metricValue: {
    fontSize: 20,
    fontWeight: "800",
    color: theme.colors.text,
  },
  metricUnit: {
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.muted,
  },
  occupancyBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 10,
    borderRadius: theme.radius.md,
    borderWidth: 1,
  },
  occupancyFree: {
    backgroundColor: theme.colors.emeraldSoft,
    borderColor: "#A7F3D0",
  },
  occupancyBusy: {
    backgroundColor: theme.colors.dangerSoft,
    borderColor: "#FECACA",
  },
  occupancyText: {
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  emptyText: {
    fontSize: 13,
    color: theme.colors.muted,
    fontStyle: "italic",
    paddingVertical: 6,
  },
  cardFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  updatedText: {
    fontSize: 11.5,
    color: theme.colors.muted,
  },
  actionLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.primarySoft,
  },
  actionLinkText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: theme.colors.primaryDark,
  },
  pressed: {
    opacity: 0.7,
  },
});
