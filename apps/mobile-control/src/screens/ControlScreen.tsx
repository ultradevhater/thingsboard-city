import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type {
  EnvironmentTelemetry,
  ParkingTelemetry,
  RpcCallResult,
  SmartCityDeviceRegistry,
  StreetlightTelemetry,
  ThingsBoardClient,
} from "@smartcity/tb-client";
import { BrightnessSlider } from "../components/BrightnessSlider";
import { StatusBadge } from "../components/StatusBadge";
import type { ControlSection } from "./MonitorScreen";
import { formatFsmLabel } from "../lib/format";
import { theme } from "../theme";

interface ControlScreenProps {
  client: ThingsBoardClient;
  registry: SmartCityDeviceRegistry;
  streetlight: StreetlightTelemetry | null;
  parking: ParkingTelemetry | null;
  environment: EnvironmentTelemetry | null;
  focusSection: ControlSection | null;
  onFocusHandled: () => void;
}

interface FeedbackBanner {
  ok: boolean;
  message: string;
}

export function ControlScreen({
  client,
  registry,
  streetlight,
  parking,
  environment,
  focusSection,
  onFocusHandled,
}: ControlScreenProps) {
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const sectionYRef = useRef<Record<ControlSection, number>>({
    streetlight: 0,
    parking: 0,
    environment: 0,
  });

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [targetBrightness, setTargetBrightness] = useState(
    streetlight?.brightness ? Math.round(streetlight.brightness / 5) * 5 : 80
  );

  // Sync slider from device telemetry when idle
  useEffect(() => {
    if (streetlight && !busyKey) {
      setTargetBrightness(Math.round(Math.max(0, Math.min(100, streetlight.brightness)) / 5) * 5);
    }
  }, [streetlight?.brightness, busyKey]);

  // Scroll to section when tapped from MonitorScreen
  useEffect(() => {
    if (!focusSection) return;
    const y = sectionYRef.current[focusSection] ?? 0;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
      onFocusHandled();
    }, 120);
    return () => clearTimeout(timer);
  }, [focusSection, onFocusHandled]);

  const runRpc = async (
    key: string,
    label: string,
    fn: () => Promise<RpcCallResult<unknown>>
  ) => {
    setBusyKey(key);
    try {
      const res = await fn();
      setFeedback({
        ok: true,
        message: `${label} → OK (${res.latencyMs} ms)`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Lỗi gửi lệnh RPC";
      setFeedback({
        ok: false,
        message: `${label} thất bại: ${msg}`,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRestoreAll = async () => {
    setBusyKey("restore-all");
    try {
      const results = await client.rpc.restoreAutoMode({
        streetlightId: registry.streetlight?.id.id,
        parkingId: registry.parking?.id.id,
        environmentId: registry.environment?.id.id,
      });
      const okCount = results.filter((r) => r.status === "fulfilled").length;
      const failCount = results.length - okCount;
      setFeedback({
        ok: failCount === 0,
        message:
          failCount === 0
            ? `Đã khôi phục chế độ Tự động cho ${okCount}/${results.length} thiết bị`
            : `Khôi phục ${okCount}/${results.length} thiết bị (${failCount} lỗi)`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : "Khôi phục thất bại",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const lightId = registry.streetlight?.id.id;
  const parkingId = registry.parking?.id.id;
  const envId = registry.environment?.id.id;
  const anyBusy = busyKey !== null;

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.root}
      contentContainerStyle={styles.content}
    >
      {feedback && (
        <View
          style={[
            styles.feedbackBanner,
            feedback.ok ? styles.feedbackOk : styles.feedbackErr,
          ]}
        >
          <Ionicons
            name={feedback.ok ? "checkmark-circle" : "alert-circle"}
            size={18}
            color={feedback.ok ? theme.colors.emerald : theme.colors.danger}
          />
          <Text
            style={[
              styles.feedbackText,
              { color: feedback.ok ? "#065F46" : theme.colors.danger },
            ]}
          >
            {feedback.message}
          </Text>
          <Pressable onPress={() => setFeedback(null)} hitSlop={8}>
            <Ionicons name="close" size={18} color={theme.colors.muted} />
          </Pressable>
        </View>
      )}

      {/* Card 1: Streetlight Control */}
      <View
        style={styles.card}
        onLayout={(e) => {
          sectionYRef.current.streetlight = e.nativeEvent.layout.y;
        }}
      >
        <View style={styles.cardHeader}>
          <View style={styles.titleRow}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.amberSoft }]}>
              <Ionicons name="bulb" size={20} color={theme.colors.amber} />
            </View>
            <View>
              <Text style={styles.cardTitle}>Đèn đường A1</Text>
              <Text style={styles.subText}>
                {streetlight
                  ? `${streetlight.lampOn ? "ĐANG BẬT" : "ĐANG TẮT"} · ${Math.round(
                      streetlight.brightness
                    )}% · ${streetlight.lux.toFixed(0)} lux`
                  : "Chưa có dữ liệu"}
              </Text>
            </View>
          </View>
          <StatusBadge
            label={streetlight?.mode ?? "—"}
            tone={streetlight?.mode === "MANUAL" ? "violet" : "info"}
            compact
          />
        </View>

        {!lightId ? (
          <Text style={styles.emptyText}>Chưa tìm thấy thiết bị Smart-Streetlight-01.</Text>
        ) : (
          <>
            <View style={styles.segmentWrap}>
              <Pressable
                style={[
                  styles.segmentBtn,
                  streetlight?.mode !== "MANUAL" && styles.segmentBtnActive,
                ]}
                disabled={anyBusy}
                onPress={() =>
                  void runRpc("light-auto", "Đèn đường → AUTO", () =>
                    client.rpc.setLight(lightId, { mode: "AUTO" })
                  )
                }
              >
                {busyKey === "light-auto" ? (
                  <ActivityIndicator size="small" color={theme.colors.primary} />
                ) : (
                  <Text
                    style={[
                      styles.segmentText,
                      streetlight?.mode !== "MANUAL" && styles.segmentTextActive,
                    ]}
                  >
                    Tự động (AUTO)
                  </Text>
                )}
              </Pressable>

              <Pressable
                style={[
                  styles.segmentBtn,
                  streetlight?.mode === "MANUAL" && styles.segmentBtnActiveViolet,
                ]}
                disabled={anyBusy}
                onPress={() =>
                  void runRpc("light-manual", "Đèn đường → MANUAL", () =>
                    client.rpc.setLight(lightId, {
                      mode: "MANUAL",
                      on: streetlight?.lampOn ?? true,
                      brightness: targetBrightness || 80,
                    })
                  )
                }
              >
                {busyKey === "light-manual" ? (
                  <ActivityIndicator size="small" color={theme.colors.violet} />
                ) : (
                  <Text
                    style={[
                      styles.segmentText,
                      streetlight?.mode === "MANUAL" && styles.segmentTextActiveViolet,
                    ]}
                  >
                    Thủ công (MANUAL)
                  </Text>
                )}
              </Pressable>
            </View>

            <View style={styles.btnRow}>
              <Pressable
                disabled={anyBusy}
                onPress={() => {
                  const br = targetBrightness > 0 ? targetBrightness : 100;
                  setTargetBrightness(br);
                  void runRpc("light-on", `Bật đèn (${br}%)`, () =>
                    client.rpc.setLight(lightId, {
                      mode: "MANUAL",
                      on: true,
                      brightness: br,
                    })
                  );
                }}
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.btnAmber,
                  pressed && styles.pressed,
                  anyBusy && styles.disabled,
                ]}
              >
                {busyKey === "light-on" ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <>
                    <Ionicons name="sunny" size={18} color={theme.colors.white} />
                    <Text style={styles.actionBtnText}>Bật đèn</Text>
                  </>
                )}
              </Pressable>

              <Pressable
                disabled={anyBusy}
                onPress={() => {
                  setTargetBrightness(0);
                  void runRpc("light-off", "Tắt đèn", () =>
                    client.rpc.setLight(lightId, {
                      mode: "MANUAL",
                      on: false,
                      brightness: 0,
                    })
                  );
                }}
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.btnSlate,
                  pressed && styles.pressed,
                  anyBusy && styles.disabled,
                ]}
              >
                {busyKey === "light-off" ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <>
                    <Ionicons name="moon" size={18} color={theme.colors.white} />
                    <Text style={styles.actionBtnText}>Tắt đèn</Text>
                  </>
                )}
              </Pressable>
            </View>

            <BrightnessSlider
              value={targetBrightness}
              disabled={anyBusy}
              onValueChange={setTargetBrightness}
              onSlidingComplete={(val) =>
                void runRpc("light-slider", `Đặt độ sáng ${val}%`, () =>
                  client.rpc.setLight(lightId, {
                    mode: "MANUAL",
                    on: val > 0,
                    brightness: val,
                  })
                )
              }
            />
          </>
        )}
      </View>

      {/* Card 2: Parking Control */}
      <View
        style={styles.card}
        onLayout={(e) => {
          sectionYRef.current.parking = e.nativeEvent.layout.y;
        }}
      >
        <View style={styles.cardHeader}>
          <View style={styles.titleRow}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.primarySoft }]}>
              <Ionicons name="car" size={20} color={theme.colors.primary} />
            </View>
            <View>
              <Text style={styles.cardTitle}>Bãi đỗ xe Cổng 1</Text>
              <Text style={styles.subText}>
                {parking
                  ? `${parking.occupied ? "CÓ XE" : "TRỐNG"} · ${parking.distanceCm.toFixed(
                      1
                    )} cm · Góc ${Math.round(parking.gateAngle)}°`
                  : "Chưa có dữ liệu"}
              </Text>
            </View>
          </View>
          <StatusBadge
            label={parking?.mode ?? "—"}
            tone={parking?.mode === "MANUAL" ? "violet" : "info"}
            compact
          />
        </View>

        {!parkingId ? (
          <Text style={styles.emptyText}>Chưa tìm thấy thiết bị Smart-Parking-01.</Text>
        ) : (
          <>
            {parking && (
              <View style={styles.inlineStatus}>
                <StatusBadge
                  label={parking.occupied ? "TRẠNG THÁI: CÓ XE" : "TRẠNG THÁI: TRỐNG"}
                  tone={parking.occupied ? "danger" : "success"}
                  compact
                />
                <StatusBadge
                  label={formatFsmLabel(parking.fsmState)}
                  tone="neutral"
                  compact
                />
              </View>
            )}

            <View style={styles.btnRow}>
              <Pressable
                disabled={anyBusy}
                onPress={() =>
                  void runRpc("gate-open", "Mở rào chắn", () =>
                    client.rpc.setGate(parkingId, { mode: "MANUAL", action: "OPEN" })
                  )
                }
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.btnEmerald,
                  pressed && styles.pressed,
                  anyBusy && styles.disabled,
                ]}
              >
                {busyKey === "gate-open" ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <>
                    <Ionicons name="arrow-up-circle" size={18} color={theme.colors.white} />
                    <Text style={styles.actionBtnText}>Mở rào chắn</Text>
                  </>
                )}
              </Pressable>

              <Pressable
                disabled={anyBusy}
                onPress={() =>
                  void runRpc("gate-close", "Đóng rào chắn", () =>
                    client.rpc.setGate(parkingId, { mode: "MANUAL", action: "CLOSE" })
                  )
                }
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.btnSlate,
                  pressed && styles.pressed,
                  anyBusy && styles.disabled,
                ]}
              >
                {busyKey === "gate-close" ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <>
                    <Ionicons name="arrow-down-circle" size={18} color={theme.colors.white} />
                    <Text style={styles.actionBtnText}>Đóng rào chắn</Text>
                  </>
                )}
              </Pressable>
            </View>

            <View style={styles.btnRow}>
              <Pressable
                disabled={anyBusy}
                onPress={() =>
                  void runRpc("gate-emergency", "Mở khẩn cấp rào chắn", () =>
                    client.rpc.setGate(parkingId, {
                      mode: "MANUAL",
                      action: "EMERGENCY_OPEN",
                    })
                  )
                }
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.btnDanger,
                  pressed && styles.pressed,
                  anyBusy && styles.disabled,
                ]}
              >
                {busyKey === "gate-emergency" ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <>
                    <Ionicons name="warning" size={18} color={theme.colors.white} />
                    <Text style={styles.actionBtnText}>Mở khẩn cấp</Text>
                  </>
                )}
              </Pressable>

              <Pressable
                disabled={anyBusy}
                onPress={() =>
                  void runRpc("gate-auto", "Bãi đỗ xe → AUTO", () =>
                    client.rpc.setGate(parkingId, { mode: "AUTO" })
                  )
                }
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.btnPrimaryOutline,
                  pressed && styles.pressed,
                  anyBusy && styles.disabled,
                ]}
              >
                {busyKey === "gate-auto" ? (
                  <ActivityIndicator color={theme.colors.primary} size="small" />
                ) : (
                  <>
                    <Ionicons name="sync" size={17} color={theme.colors.primary} />
                    <Text style={styles.actionBtnTextPrimary}>Trả về Tự động</Text>
                  </>
                )}
              </Pressable>
            </View>
          </>
        )}
      </View>

      {/* Card 3: Environment Control */}
      <View
        style={styles.card}
        onLayout={(e) => {
          sectionYRef.current.environment = e.nativeEvent.layout.y;
        }}
      >
        <View style={styles.cardHeader}>
          <View style={styles.titleRow}>
            <View style={[styles.iconBox, { backgroundColor: theme.colors.emeraldSoft }]}>
              <Ionicons name="thermometer" size={20} color={theme.colors.emerald} />
            </View>
            <View>
              <Text style={styles.cardTitle}>Trạm môi trường</Text>
              <Text style={styles.subText}>
                {environment
                  ? `${environment.temperature.toFixed(1)}°C · AQI ${Math.round(
                      environment.aqi
                    )} · Nước ${Math.round(environment.waterLevelPct)}%`
                  : "Chưa có dữ liệu"}
              </Text>
            </View>
          </View>
          {environment && (
            <StatusBadge
              label={
                environment.alarmActive
                  ? environment.buzzerMuted
                    ? "Đã tắt còi"
                    : "Báo động"
                  : "Ổn định"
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
          )}
        </View>

        {!envId ? (
          <Text style={styles.emptyText}>Chưa tìm thấy thiết bị Smart-Environment-01.</Text>
        ) : (
          <>
            <Text style={styles.groupLabel}>Điều khiển còi báo động</Text>
            <View style={styles.btnRow}>
              <Pressable
                disabled={anyBusy}
                onPress={() =>
                  void runRpc("env-mute", "Tắt còi báo động", () =>
                    client.rpc.setAlarm(envId, { action: "MUTE" })
                  )
                }
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.btnSlate,
                  pressed && styles.pressed,
                  anyBusy && styles.disabled,
                ]}
              >
                {busyKey === "env-mute" ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <>
                    <Ionicons name="volume-mute" size={18} color={theme.colors.white} />
                    <Text style={styles.actionBtnText}>Tắt còi</Text>
                  </>
                )}
              </Pressable>

              <Pressable
                disabled={anyBusy}
                onPress={() =>
                  void runRpc("env-unmute", "Bật lại còi", () =>
                    client.rpc.setAlarm(envId, { action: "UNMUTE" })
                  )
                }
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.btnPrimaryOutline,
                  pressed && styles.pressed,
                  anyBusy && styles.disabled,
                ]}
              >
                {busyKey === "env-unmute" ? (
                  <ActivityIndicator color={theme.colors.primary} size="small" />
                ) : (
                  <>
                    <Ionicons name="volume-high" size={18} color={theme.colors.primary} />
                    <Text style={styles.actionBtnTextPrimary}>Bật lại còi</Text>
                  </>
                )}
              </Pressable>

              <Pressable
                disabled={anyBusy}
                onPress={() =>
                  void runRpc("env-test", "Kiểm tra còi", () =>
                    client.rpc.setAlarm(envId, { action: "TEST" })
                  )
                }
                style={({ pressed }) => [
                  styles.actionBtn,
                  styles.btnDanger,
                  pressed && styles.pressed,
                  anyBusy && styles.disabled,
                ]}
              >
                {busyKey === "env-test" ? (
                  <ActivityIndicator color={theme.colors.white} size="small" />
                ) : (
                  <>
                    <Ionicons name="notifications" size={17} color={theme.colors.white} />
                    <Text style={styles.actionBtnText}>Thử còi</Text>
                  </>
                )}
              </Pressable>
            </View>

            <Text style={styles.groupLabel}>
              Chuyển trang LCD1602 (hiện tại: Trang {environment?.lcdPage ?? 0})
            </Text>
            <View style={styles.btnRow}>
              {([0, 1, 2, "NEXT"] as const).map((page) => {
                const active = environment?.lcdPage === page;
                const key = `lcd-${String(page)}`;
                const label = page === "NEXT" ? "Tiếp" : `Trang ${page}`;
                return (
                  <Pressable
                    key={key}
                    disabled={anyBusy}
                    onPress={() =>
                      void runRpc(key, `LCD → ${label}`, () =>
                        client.rpc.setLcdPage(envId, { page })
                      )
                    }
                    style={({ pressed }) => [
                      styles.lcdBtn,
                      active && styles.lcdBtnActive,
                      pressed && styles.pressed,
                      anyBusy && styles.disabled,
                    ]}
                  >
                    {busyKey === key ? (
                      <ActivityIndicator size="small" color={theme.colors.primary} />
                    ) : (
                      <Text
                        style={[
                          styles.lcdBtnText,
                          active && styles.lcdBtnTextActive,
                        ]}
                      >
                        {label}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </>
        )}
      </View>

      {/* Global Reset Card */}
      <Pressable
        disabled={anyBusy || (!lightId && !parkingId && !envId)}
        onPress={() => void handleRestoreAll()}
        style={({ pressed }) => [
          styles.globalBtn,
          pressed && styles.pressed,
          (anyBusy || (!lightId && !parkingId && !envId)) && styles.disabled,
        ]}
      >
        {busyKey === "restore-all" ? (
          <ActivityIndicator color={theme.colors.white} />
        ) : (
          <>
            <Ionicons name="refresh-circle" size={22} color={theme.colors.white} />
            <Text style={styles.globalBtnText}>
              Khôi phục toàn bộ chế độ Tự động
            </Text>
          </>
        )}
      </Pressable>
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
    paddingBottom: 28,
  },
  feedbackBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: theme.radius.md,
    borderWidth: 1,
  },
  feedbackOk: {
    backgroundColor: theme.colors.emeraldSoft,
    borderColor: "#A7F3D0",
  },
  feedbackErr: {
    backgroundColor: theme.colors.dangerSoft,
    borderColor: "#FECACA",
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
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
  titleRow: {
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
  subText: {
    fontSize: 12,
    color: theme.colors.muted,
    marginTop: 1,
  },
  inlineStatus: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  segmentWrap: {
    flexDirection: "row",
    backgroundColor: theme.colors.surfaceSubtle,
    borderRadius: theme.radius.md,
    padding: 4,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    height: 40,
    borderRadius: theme.radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentBtnActive: {
    backgroundColor: theme.colors.primarySoft,
  },
  segmentBtnActiveViolet: {
    backgroundColor: theme.colors.violetSoft,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.muted,
  },
  segmentTextActive: {
    color: theme.colors.primaryDark,
    fontWeight: "700",
  },
  segmentTextActiveViolet: {
    color: "#6D28D9",
    fontWeight: "700",
  },
  btnRow: {
    flexDirection: "row",
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    height: 46,
    borderRadius: theme.radius.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
  },
  btnAmber: {
    backgroundColor: theme.colors.amber,
  },
  btnEmerald: {
    backgroundColor: theme.colors.emerald,
  },
  btnDanger: {
    backgroundColor: theme.colors.danger,
  },
  btnSlate: {
    backgroundColor: "#334155",
  },
  btnPrimaryOutline: {
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: "#7DD3FC",
  },
  actionBtnText: {
    fontSize: 13.5,
    fontWeight: "700",
    color: theme.colors.white,
  },
  actionBtnTextPrimary: {
    fontSize: 13.5,
    fontWeight: "700",
    color: theme.colors.primaryDark,
  },
  groupLabel: {
    fontSize: 12.5,
    fontWeight: "600",
    color: theme.colors.textSecondary,
  },
  lcdBtn: {
    flex: 1,
    height: 40,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  lcdBtnActive: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.primary,
  },
  lcdBtnText: {
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.textSecondary,
  },
  lcdBtnTextActive: {
    color: theme.colors.primaryDark,
    fontWeight: "700",
  },
  globalBtn: {
    height: 52,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.header,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
  },
  globalBtnText: {
    fontSize: 15,
    fontWeight: "700",
    color: theme.colors.white,
  },
  emptyText: {
    fontSize: 13,
    color: theme.colors.muted,
    fontStyle: "italic",
  },
  pressed: {
    opacity: 0.78,
  },
  disabled: {
    opacity: 0.55,
  },
});
