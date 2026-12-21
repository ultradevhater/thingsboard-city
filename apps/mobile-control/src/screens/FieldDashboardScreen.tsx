import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  DEMO_SCENARIOS,
  formatAlarmTypeLabel,
  formatDeviceLabel,
  isDemoClient,
  triggerDemoScenario,
  type DemoScenarioId,
  type EnvironmentTelemetry,
  type LiveTransportMode,
  type ParkingTelemetry,
  type RpcCallResult,
  type SmartCityDeviceRegistry,
  type StreetlightTelemetry,
  type TbAlarm,
  type ThingsBoardClient,
} from "@smartcity/tb-client";
import { BrightnessSlider } from "../components/BrightnessSlider";
import { StatusBadge } from "../components/StatusBadge";
import {
  TRANSPORT_LABEL_VI,
  formatRelativeAge,
  formatTime,
} from "../lib/format";
import { useAppTheme, TOUCH_TARGET_MIN, type AppTheme } from "../theme";
import { triggerImpactHaptic } from "../lib/haptics";

interface FieldDashboardScreenProps {
  client: ThingsBoardClient;
  registry: SmartCityDeviceRegistry;
  streetlight: StreetlightTelemetry | null;
  parking: ParkingTelemetry | null;
  environment: EnvironmentTelemetry | null;
  activeAlarms: TbAlarm[];
  transport: LiveTransportMode;
  showAlertBanner: boolean;
  refreshing: boolean;
  reduceMotion?: boolean;
  onRefresh: () => void;
  onAlarmsChanged: () => Promise<void>;
  onOpenAlertsTab: () => void;
  userEmail: string;
}

interface Feedback {
  ok: boolean;
  message: string;
}

function formatUptime(sec: number): string {
  const total = Math.max(0, Math.floor(sec));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  if (h > 0) return `${h}g ${m}p`;
  if (m > 0) return `${m}p`;
  return `${total}s`;
}

export function FieldDashboardScreen({
  client,
  registry,
  streetlight,
  parking,
  environment,
  activeAlarms,
  transport,
  showAlertBanner,
  refreshing,
  reduceMotion = false,
  onRefresh,
  onAlarmsChanged,
  onOpenAlertsTab,
  userEmail,
}: FieldDashboardScreenProps) {
  const t = useAppTheme();
  const styles = useMemo(() => createStyles(t), [t]);
  const { width } = useWindowDimensions();
  const isWide = width >= 768;

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [targetBrightness, setTargetBrightness] = useState(
    streetlight?.brightness ? Math.round(streetlight.brightness / 5) * 5 : 0
  );

  useEffect(() => {
    if (streetlight && !busyKey) {
      setTargetBrightness(
        Math.round(Math.max(0, Math.min(100, streetlight.brightness)) / 5) * 5
      );
    }
  }, [streetlight?.brightness, busyKey]);

  const runRpc = async (
    key: string,
    label: string,
    fn: () => Promise<RpcCallResult<unknown>>,
    heavyHaptic = false
  ) => {
    triggerImpactHaptic(heavyHaptic);
    setBusyKey(key);
    try {
      const res = await fn();
      setFeedback({ ok: true, message: `${label} · OK (${res.latencyMs} ms)` });
    } catch (err) {
      setFeedback({
        ok: false,
        message: `${label} thất bại: ${err instanceof Error ? err.message : "Lỗi RPC"}`,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleAckTopAlarm = async (alarmId: string) => {
    triggerImpactHaptic(false);
    setBusyKey(`ack-${alarmId}`);
    try {
      await client.alarms.ackAlarm(alarmId);
      await onAlarmsChanged();
      setFeedback({ ok: true, message: "Đã xác nhận cảnh báo." });
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : "Xác nhận cảnh báo thất bại.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRestoreAll = async () => {
    triggerImpactHaptic(false);
    setBusyKey("restore-all");
    try {
      const results = await client.rpc.restoreAutoMode({
        streetlightId: registry.streetlight?.id.id,
        parkingId: registry.parking?.id.id,
        environmentId: registry.environment?.id.id,
      });
      const okCount = results.filter((r) => r.status === "fulfilled").length;
      setFeedback({
        ok: okCount === results.length,
        message: `Khôi phục Tự động: ${okCount}/${results.length} thiết bị.`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : "Khôi phục thất bại.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const lightId = registry.streetlight?.id.id;
  const parkingId = registry.parking?.id.id;
  const envId = registry.environment?.id.id;
  const anyBusy = busyKey !== null;
  const topAlarm = activeAlarms[0];
  const demoMode = isDemoClient(client);

  const handleRunScenario = (scenarioId: DemoScenarioId) => {
    triggerImpactHaptic(scenarioId === "fire_gas" || scenarioId === "flood");
    try {
      const res = triggerDemoScenario(client, scenarioId);
      setFeedback({ ok: true, message: res.summary });
      onRefresh();
      void onAlarmsChanged();
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : "Không thể kích hoạt kịch bản demo.",
      });
    }
  };

  const statusDotColor =
    transport === "websocket"
      ? t.colors.statusDotLive
      : transport === "polling"
      ? t.colors.statusDotPolling
      : t.colors.statusDotOffline;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={t.isDark ? t.colors.inversePrimary : t.colors.primary}
          colors={[t.colors.primary]}
        />
      }
    >
      <View style={styles.innerWrap}>
        {/* Stitch Summary Alert Banner */}
        {showAlertBanner && topAlarm && (
          <View
            style={[
              styles.alertBanner,
              topAlarm.severity === "CRITICAL" && styles.alertBannerCritical,
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Mở danh sách cảnh báo: ${formatAlarmTypeLabel(topAlarm.type)}`}
              style={styles.alertLeft}
              onPress={onOpenAlertsTab}
            >
              <Ionicons
                name="warning"
                size={20}
                color={
                  topAlarm.severity === "CRITICAL"
                    ? t.colors.dangerText
                    : t.colors.amberText
                }
                style={{ marginTop: 1 }}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.alertTitle,
                    topAlarm.severity === "CRITICAL" && { color: t.colors.dangerText },
                  ]}
                >
                  {formatAlarmTypeLabel(topAlarm.type)} · {formatTime(topAlarm.createdTime).slice(0, 5)}
                </Text>
                <Text
                  style={[
                    styles.alertDesc,
                    topAlarm.severity === "CRITICAL" && { color: t.colors.dangerText },
                  ]}
                >
                  {formatDeviceLabel(topAlarm.originatorName)}
                  {activeAlarms.length > 1 ? ` (+${activeAlarms.length - 1} cảnh báo khác)` : ""}
                </Text>
              </View>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Xác nhận cảnh báo ${formatAlarmTypeLabel(topAlarm.type)}`}
              accessibilityState={{ disabled: anyBusy, busy: busyKey === `ack-${topAlarm.id.id}` }}
              disabled={anyBusy}
              onPress={() => void handleAckTopAlarm(topAlarm.id.id)}
              android_ripple={{ color: t.colors.ripple }}
              style={({ pressed }) => [
                styles.alertAckBtn,
                pressed && styles.pressed,
                anyBusy && styles.disabled,
              ]}
            >
              <Text style={styles.alertAckText}>Xác nhận</Text>
            </Pressable>
          </View>
        )}

        {/* RPC Feedback Toast */}
        {feedback && (
          <View
            accessibilityRole="alert"
            style={[
              styles.feedbackBox,
              feedback.ok ? styles.feedbackOk : styles.feedbackErr,
            ]}
          >
            <Ionicons
              name={feedback.ok ? "checkmark-circle" : "alert-circle"}
              size={17}
              color={feedback.ok ? t.colors.emerald : t.colors.danger}
            />
            <Text
              style={[
                styles.feedbackText,
                {
                  color: feedback.ok
                    ? t.colors.emeraldText
                    : t.colors.dangerText,
                },
              ]}
            >
              {feedback.message}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đóng thông báo"
              onPress={() => setFeedback(null)}
              android_ripple={{ color: t.colors.ripple, borderless: true }}
              style={styles.dismissBtn}
            >
              <Ionicons name="close" size={18} color={t.colors.muted} />
            </Pressable>
          </View>
        )}

        {/* Demo Scenario Triggers (Rule Chain Simulation) */}
        {demoMode && (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Mô phỏng tình huống</Text>
                <Text style={styles.cardSubtitle}>Kiểm tra nhanh phản ứng tự động giữa các thiết bị</Text>
              </View>
            </View>
            <View style={styles.scenarioWrap}>
              {DEMO_SCENARIOS.map((sc) => {
                const isCrit = sc.tone === "critical";
                const isWarn = sc.tone === "warning";
                return (
                  <Pressable
                    key={sc.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Kích hoạt kịch bản ${sc.label}`}
                    accessibilityState={{ disabled: anyBusy }}
                    disabled={anyBusy}
                    onPress={() => handleRunScenario(sc.id)}
                    android_ripple={{ color: t.colors.ripple }}
                    style={({ pressed }) => [
                      styles.scenarioBtn,
                      isCrit && styles.scenarioBtnCrit,
                      isWarn && styles.scenarioBtnWarn,
                      pressed && styles.pressed,
                      anyBusy && styles.disabled,
                    ]}
                  >
                    <Text
                      maxFontSizeMultiplier={1.3}
                      style={[
                        styles.scenarioBtnText,
                        isCrit && styles.scenarioBtnTextCrit,
                        isWarn && styles.scenarioBtnTextWarn,
                      ]}
                    >
                      {sc.shortLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {/* Adaptive 1-col (phone) / 2-col (tablet) Subsystem Cards Grid */}
        <View style={[styles.cardsGrid, isWide && styles.cardsGridWide]}>
          {/* Card 1: Đèn đường Khu A */}
          <View style={[styles.card, isWide && styles.cardHalf]}>
            <View style={styles.cardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Đèn đường Khu A</Text>
                <Text style={styles.cardSubtitle}>Chiếu sáng đường chính</Text>
              </View>
              <StatusBadge
                label={
                  streetlight?.lampOn
                    ? `Bật ${Math.round(streetlight.brightness)}%`
                    : "Đang tắt"
                }
                tone={streetlight?.lampOn ? "warning" : "success"}
                compact
              />
            </View>

            <View style={styles.metricWell}>
              <View style={styles.metricCol}>
                <Text style={styles.metricLabel}>Ánh sáng</Text>
                <Text style={styles.metricValue}>
                  {streetlight ? `${streetlight.lux.toFixed(0)} lux` : "—"}
                </Text>
              </View>
              <View style={styles.metricCol}>
                <Text style={styles.metricLabel}>Chế độ</Text>
                <Text style={styles.metricValueSm}>
                  {streetlight?.mode === "MANUAL" ? "Thủ công" : "Tự động"}
                </Text>
              </View>
            </View>

            <BrightnessSlider
              value={targetBrightness}
              disabled={anyBusy || !lightId}
              onValueChange={setTargetBrightness}
              onSlidingComplete={(val) => {
                if (!lightId) return;
                void runRpc("light-slider", `Đặt độ sáng ${val}%`, () =>
                  client.rpc.setLight(lightId, {
                    mode: "MANUAL",
                    on: val > 0,
                    brightness: val,
                  })
                );
              }}
            />

            <View style={styles.btnGrid2}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Bật đèn 100%"
                accessibilityState={{ disabled: anyBusy || !lightId, busy: busyKey === "light-100" }}
                disabled={anyBusy || !lightId}
                onPress={() => {
                  if (!lightId) return;
                  setTargetBrightness(100);
                  void runRpc("light-100", "Bật đèn 100%", () =>
                    client.rpc.setLight(lightId, {
                      mode: "MANUAL",
                      on: true,
                      brightness: 100,
                    })
                  );
                }}
                android_ripple={{ color: t.colors.rippleOnPrimary }}
                style={({ pressed }) => [
                  styles.btnPrimary,
                  pressed && styles.pressed,
                  (anyBusy || !lightId) && styles.disabled,
                ]}
              >
                {busyKey === "light-100" ? (
                  reduceMotion ? (
                    <Text style={styles.btnPrimaryText}>Đang gửi...</Text>
                  ) : (
                    <ActivityIndicator size="small" color={t.colors.white} />
                  )
                ) : (
                  <Text style={styles.btnPrimaryText}>Bật đèn 100%</Text>
                )}
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chuyển đèn sang chế độ Tự động"
                accessibilityState={{ disabled: anyBusy || !lightId, busy: busyKey === "light-auto" }}
                disabled={anyBusy || !lightId}
                onPress={() => {
                  if (!lightId) return;
                  void runRpc("light-auto", "Chế độ Tự động", () =>
                    client.rpc.setLight(lightId, { mode: "AUTO" })
                  );
                }}
                android_ripple={{ color: t.colors.ripple }}
                style={({ pressed }) => [
                  styles.btnSecondary,
                  pressed && styles.pressed,
                  (anyBusy || !lightId) && styles.disabled,
                ]}
              >
                {busyKey === "light-auto" ? (
                  reduceMotion ? (
                    <Text style={styles.btnSecondaryText}>Đang gửi...</Text>
                  ) : (
                    <ActivityIndicator
                      size="small"
                      color={t.isDark ? t.colors.inversePrimary : t.colors.primary}
                    />
                  )
                ) : (
                  <Text style={styles.btnSecondaryText}>Chế độ Tự động</Text>
                )}
              </Pressable>
            </View>
          </View>

          {/* Card 2: Bãi đỗ xe Cổng 1 */}
          <View style={[styles.card, isWide && styles.cardHalf]}>
            <View style={styles.cardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Bãi đỗ xe Cổng 1</Text>
                <Text style={styles.cardSubtitle}>Kiểm soát ra vào</Text>
              </View>
              <StatusBadge
                label={parking?.occupied ? "Có xe" : "Trống"}
                tone={parking?.occupied ? "warning" : "success"}
                compact
              />
            </View>

            <View style={styles.metricWell}>
              <View style={styles.metricCol}>
                <Text style={styles.metricLabel}>Khoảng cách</Text>
                <Text style={styles.metricValue}>
                  {parking ? `${parking.distanceCm.toFixed(1)} cm` : "—"}
                </Text>
              </View>
              <View style={styles.metricCol}>
                <Text style={styles.metricLabel}>Rào chắn</Text>
                <Text style={styles.metricValue}>
                  {parking
                    ? `${Math.round(parking.gateAngle)}° (${parking.gateOpen ? "Mở" : "Đóng"})`
                    : "—"}
                </Text>
              </View>
            </View>

            <View style={styles.btnGrid3}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Mở rào chắn"
                accessibilityState={{ disabled: anyBusy || !parkingId, busy: busyKey === "gate-open" }}
                disabled={anyBusy || !parkingId}
                onPress={() => {
                  if (!parkingId) return;
                  void runRpc("gate-open", "Mở rào chắn", () =>
                    client.rpc.setGate(parkingId, { mode: "MANUAL", action: "OPEN" })
                  );
                }}
                android_ripple={{ color: t.colors.rippleOnPrimary }}
                style={({ pressed }) => [
                  styles.btnPrimary,
                  pressed && styles.pressed,
                  (anyBusy || !parkingId) && styles.disabled,
                ]}
              >
                {busyKey === "gate-open" ? (
                  reduceMotion ? (
                    <Text style={styles.btnPrimaryText}>Đang gửi...</Text>
                  ) : (
                    <ActivityIndicator size="small" color={t.colors.white} />
                  )
                ) : (
                  <Text style={styles.btnPrimaryText}>Mở rào</Text>
                )}
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đóng rào chắn"
                accessibilityState={{ disabled: anyBusy || !parkingId, busy: busyKey === "gate-close" }}
                disabled={anyBusy || !parkingId}
                onPress={() => {
                  if (!parkingId) return;
                  void runRpc("gate-close", "Đóng rào chắn", () =>
                    client.rpc.setGate(parkingId, { mode: "MANUAL", action: "CLOSE" })
                  );
                }}
                android_ripple={{ color: t.colors.ripple }}
                style={({ pressed }) => [
                  styles.btnSecondary,
                  pressed && styles.pressed,
                  (anyBusy || !parkingId) && styles.disabled,
                ]}
              >
                {busyKey === "gate-close" ? (
                  reduceMotion ? (
                    <Text style={styles.btnSecondaryText}>Đang gửi...</Text>
                  ) : (
                    <ActivityIndicator
                      size="small"
                      color={t.isDark ? t.colors.inversePrimary : t.colors.primary}
                    />
                  )
                ) : (
                  <Text style={styles.btnSecondaryText}>Đóng rào</Text>
                )}
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Chuyển rào chắn sang chế độ Tự động"
                accessibilityState={{ disabled: anyBusy || !parkingId, busy: busyKey === "gate-auto" }}
                disabled={anyBusy || !parkingId}
                onPress={() => {
                  if (!parkingId) return;
                  void runRpc("gate-auto", "Rào → Tự động", () =>
                    client.rpc.setGate(parkingId, { mode: "AUTO" })
                  );
                }}
                android_ripple={{ color: t.colors.ripple }}
                style={({ pressed }) => [
                  styles.btnOutline,
                  pressed && styles.pressed,
                  (anyBusy || !parkingId) && styles.disabled,
                ]}
              >
                {busyKey === "gate-auto" ? (
                  reduceMotion ? (
                    <Text style={styles.btnOutlineText}>Đang gửi...</Text>
                  ) : (
                    <ActivityIndicator size="small" color={t.colors.textSecondary} />
                  )
                ) : (
                  <Text style={styles.btnOutlineText}>Tự động</Text>
                )}
              </Pressable>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mở khẩn cấp rào chắn"
              accessibilityState={{ disabled: anyBusy || !parkingId, busy: busyKey === "gate-emg" }}
              disabled={anyBusy || !parkingId}
              onPress={() => {
                if (!parkingId) return;
                void runRpc(
                  "gate-emg",
                  "Mở khẩn cấp rào chắn",
                  () =>
                    client.rpc.setGate(parkingId, {
                      mode: "MANUAL",
                      action: "EMERGENCY_OPEN",
                    }),
                  true
                );
              }}
              android_ripple={{ color: t.colors.ripple }}
              style={({ pressed }) => [
                styles.btnDangerOutline,
                pressed && styles.pressed,
                (anyBusy || !parkingId) && styles.disabled,
              ]}
            >
              <Ionicons name="warning-outline" size={16} color={t.colors.dangerText} />
              <Text style={styles.btnDangerOutlineText}>Mở khẩn cấp rào chắn</Text>
            </Pressable>
          </View>

          {/* Card 3: Trạm môi trường */}
          <View style={[styles.card, isWide && styles.cardFull]}>
            <View style={styles.cardHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Trạm môi trường</Text>
                <Text style={styles.cardSubtitle}>Quan trắc trung tâm</Text>
              </View>
              <StatusBadge
                label={
                  environment?.alarmActive
                    ? environment.buzzerMuted
                      ? "Đã tắt còi"
                      : "Báo động"
                    : "Bình thường"
                }
                tone={
                  environment?.alarmActive
                    ? environment.buzzerMuted
                      ? "warning"
                      : "danger"
                    : "success"
                }
                compact
              />
            </View>

            <View style={styles.metricWell}>
              <View style={styles.metricCol}>
                <Text style={styles.metricLabel}>Nhiệt độ</Text>
                <Text style={styles.metricValueSm}>
                  {environment ? `${environment.temperature.toFixed(1)}°C` : "—"}
                </Text>
              </View>
              <View style={styles.metricCol}>
                <Text style={styles.metricLabel}>Chất lượng khí</Text>
                <Text style={styles.metricValueSm}>
                  {environment ? `${Math.round(environment.aqi)} AQI` : "—"}
                </Text>
              </View>
              <View style={styles.metricCol}>
                <Text style={styles.metricLabel}>Mực nước</Text>
                <Text style={styles.metricValueSm}>
                  {environment ? `${Math.round(environment.waterLevelPct)}%` : "—"}
                </Text>
              </View>
            </View>

            <View style={styles.metaStrip}>
              <Text style={styles.metaText}>
                Độ ẩm: {environment ? `${environment.humidity.toFixed(0)}%` : "—"}
              </Text>
              <Text style={styles.metaText}>
                Màn hình LCD: Trang {environment?.lcdPage ?? 0}
              </Text>
            </View>

            <View style={styles.btnGrid3}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={environment?.buzzerMuted ? "Bật còi báo động" : "Tắt còi báo động"}
                accessibilityState={{ disabled: anyBusy || !envId, busy: busyKey === "env-mute" }}
                disabled={anyBusy || !envId}
                onPress={() => {
                  if (!envId) return;
                  const nextAction = environment?.buzzerMuted ? "UNMUTE" : "MUTE";
                  void runRpc("env-mute", nextAction === "MUTE" ? "Tắt còi" : "Bật còi", () =>
                    client.rpc.setAlarm(envId, { action: nextAction })
                  );
                }}
                android_ripple={{ color: t.colors.ripple }}
                style={({ pressed }) => [
                  styles.btnSecondary,
                  pressed && styles.pressed,
                  (anyBusy || !envId) && styles.disabled,
                ]}
              >
                {busyKey === "env-mute" ? (
                  reduceMotion ? (
                    <Text style={styles.btnSecondaryText}>Đang gửi...</Text>
                  ) : (
                    <ActivityIndicator size="small" color={t.colors.text} />
                  )
                ) : (
                  <Text style={styles.btnSecondaryText}>
                    {environment?.buzzerMuted ? "Bật còi" : "Tắt còi"}
                  </Text>
                )}
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Thử còi báo động"
                accessibilityState={{ disabled: anyBusy || !envId, busy: busyKey === "env-test" }}
                disabled={anyBusy || !envId}
                onPress={() => {
                  if (!envId) return;
                  void runRpc("env-test", "Thử còi báo động", () =>
                    client.rpc.setAlarm(envId, { action: "TEST" })
                  );
                }}
                android_ripple={{ color: t.colors.ripple }}
                style={({ pressed }) => [
                  styles.btnSecondary,
                  pressed && styles.pressed,
                  (anyBusy || !envId) && styles.disabled,
                ]}
              >
                {busyKey === "env-test" ? (
                  reduceMotion ? (
                    <Text style={styles.btnSecondaryText}>Đang gửi...</Text>
                  ) : (
                    <ActivityIndicator size="small" color={t.colors.text} />
                  )
                ) : (
                  <Text style={styles.btnSecondaryText}>Thử còi</Text>
                )}
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đổi trang màn hình LCD"
                accessibilityState={{ disabled: anyBusy || !envId, busy: busyKey === "env-lcd" }}
                disabled={anyBusy || !envId}
                onPress={() => {
                  if (!envId) return;
                  void runRpc("env-lcd", "Đổi màn hình", () =>
                    client.rpc.setLcdPage(envId, { page: "NEXT" })
                  );
                }}
                android_ripple={{ color: t.colors.rippleOnPrimary }}
                style={({ pressed }) => [
                  styles.btnPrimary,
                  pressed && styles.pressed,
                  (anyBusy || !envId) && styles.disabled,
                ]}
              >
                {busyKey === "env-lcd" ? (
                  reduceMotion ? (
                    <Text style={styles.btnPrimaryText}>Đang gửi...</Text>
                  ) : (
                    <ActivityIndicator size="small" color={t.colors.white} />
                  )
                ) : (
                  <Text style={styles.btnPrimaryText}>Đổi màn hình</Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>

        {/* Global Restore Auto */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Khôi phục toàn bộ chế độ Tự động"
          accessibilityState={{
            disabled: anyBusy || (!lightId && !parkingId && !envId),
            busy: busyKey === "restore-all",
          }}
          disabled={anyBusy || (!lightId && !parkingId && !envId)}
          onPress={() => void handleRestoreAll()}
          android_ripple={{ color: t.colors.ripple }}
          style={({ pressed }) => [
            styles.btnOutlineWide,
            pressed && styles.pressed,
            (anyBusy || (!lightId && !parkingId && !envId)) && styles.disabled,
          ]}
        >
          {busyKey === "restore-all" ? (
            reduceMotion ? (
              <Text style={styles.btnOutlineWideText}>Đang khôi phục...</Text>
            ) : (
              <ActivityIndicator
                size="small"
                color={t.isDark ? t.colors.inversePrimary : t.colors.primary}
              />
            )
          ) : (
            <>
              <Ionicons name="refresh" size={16} color={t.colors.text} />
              <Text style={styles.btnOutlineWideText}>Khôi phục toàn bộ chế độ Tự động</Text>
            </>
          )}
        </Pressable>

        {/* Obsidian Gateway Footer Card (Stitch) */}
        <View style={styles.obsidianFooter}>
          <View style={{ flex: 1 }}>
            <Text style={styles.obsidianLabel}>Trạng thái kết nối</Text>
            <Text style={styles.obsidianTitle}>Bộ điều khiển trung tâm</Text>
            <Text style={styles.obsidianSub} numberOfLines={1}>
              {userEmail} · {formatRelativeAge(environment?.ts ?? parking?.ts ?? streetlight?.ts)}
            </Text>
            {environment?.uptimeSec !== undefined && (
              <Text style={styles.obsidianHealth} numberOfLines={1}>
                Wi-Fi {environment.wifiRssi ?? 0} dBm · Hoạt động {formatUptime(environment.uptimeSec)} · Bộ nhớ {environment.freeHeapKb ?? 0} KB
              </Text>
            )}
          </View>
          <View style={styles.obsidianStatus}>
            <View style={[styles.obsidianDot, { backgroundColor: statusDotColor }]} />
            <Text maxFontSizeMultiplier={1.3} style={styles.obsidianStatusText}>
              {TRANSPORT_LABEL_VI[transport]}
            </Text>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}

function createStyles(t: AppTheme) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: t.colors.canvas,
    },
    content: {
      padding: 16,
      paddingBottom: 28,
    },
    innerWrap: {
      width: "100%",
      maxWidth: 1040,
      alignSelf: "center",
      gap: 14,
    },
    cardsGrid: {
      gap: 14,
    },
    cardsGridWide: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "stretch",
    },
    cardHalf: {
      flexBasis: "48%",
      flexGrow: 1,
    },
    cardFull: {
      width: "100%",
    },
    alertBanner: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      backgroundColor: t.colors.amberSoft,
      borderRadius: t.radius.lg,
      padding: 14,
    },
    alertBannerCritical: {
      backgroundColor: t.colors.dangerSoft,
    },
    alertLeft: {
      flex: 1,
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
    },
    alertTitle: {
      fontSize: 12.5,
      fontWeight: "700",
      color: t.colors.amberText,
    },
    alertDesc: {
      fontSize: 12,
      color: t.colors.amberText,
      marginTop: 2,
    },
    alertAckBtn: {
      minHeight: TOUCH_TARGET_MIN,
      backgroundColor: t.colors.surface,
      paddingHorizontal: 14,
      borderRadius: t.radius.sm,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    alertAckText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: t.colors.text,
    },
    feedbackBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingLeft: 12,
      paddingRight: 4,
      paddingVertical: 6,
      borderRadius: t.radius.md,
      borderWidth: 1,
    },
    feedbackOk: {
      backgroundColor: t.colors.emeraldSoft,
      borderColor: t.colors.emeraldSoft,
    },
    feedbackErr: {
      backgroundColor: t.colors.dangerSoft,
      borderColor: t.colors.dangerSoft,
    },
    feedbackText: {
      flex: 1,
      fontSize: 12.5,
      fontWeight: "600",
    },
    dismissBtn: {
      minWidth: TOUCH_TARGET_MIN,
      minHeight: TOUCH_TARGET_MIN,
      alignItems: "center",
      justifyContent: "center",
    },
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      borderWidth: 1,
      borderColor: t.colors.border,
      padding: 16,
      gap: 14,
    },
    cardHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 8,
    },
    cardTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: t.colors.text,
    },
    cardSubtitle: {
      fontSize: 12,
      color: t.colors.textSecondary,
      marginTop: 1,
    },
    metricWell: {
      flexDirection: "row",
      backgroundColor: t.colors.surfaceLow,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      padding: 12,
      gap: 10,
    },
    metricCol: {
      flex: 1,
    },
    metricLabel: {
      fontSize: 11.5,
      color: t.colors.textSecondary,
      marginBottom: 2,
    },
    metricValue: {
      fontSize: 19,
      fontWeight: "700",
      color: t.colors.text,
    },
    metricValueSm: {
      fontSize: 15,
      fontWeight: "700",
      color: t.colors.text,
    },
    metaStrip: {
      flexDirection: "row",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: 6,
    },
    metaText: {
      fontSize: 12,
      color: t.colors.textSecondary,
      fontWeight: "500",
    },
    btnGrid2: {
      flexDirection: "row",
      gap: 8,
    },
    btnGrid3: {
      flexDirection: "row",
      gap: 6,
    },
    btnPrimary: {
      flex: 1,
      minHeight: TOUCH_TARGET_MIN,
      paddingVertical: 10,
      paddingHorizontal: 8,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    btnPrimaryText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: t.colors.white,
    },
    btnSecondary: {
      flex: 1,
      minHeight: TOUCH_TARGET_MIN,
      paddingVertical: 10,
      paddingHorizontal: 8,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surfaceLow,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    btnSecondaryText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: t.colors.text,
    },
    btnOutline: {
      flex: 1,
      minHeight: TOUCH_TARGET_MIN,
      paddingVertical: 10,
      paddingHorizontal: 8,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surface,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    btnOutlineText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: t.colors.textSecondary,
    },
    btnDangerOutline: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minHeight: TOUCH_TARGET_MIN,
      paddingVertical: 10,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.dangerSoft,
      borderWidth: 1,
      borderColor: t.colors.dangerBorder,
    },
    btnDangerOutlineText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: t.colors.dangerText,
    },
    btnOutlineWide: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      minHeight: TOUCH_TARGET_MIN,
      paddingVertical: 12,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surface,
      borderWidth: 1,
      borderColor: t.colors.border,
    },
    btnOutlineWideText: {
      fontSize: 13,
      fontWeight: "600",
      color: t.colors.text,
    },
    obsidianFooter: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      backgroundColor: t.colors.obsidian,
      borderRadius: t.radius.lg,
      padding: 16,
      borderWidth: t.isDark ? 1 : 0,
      borderColor: t.colors.obsidianBorder,
    },
    obsidianLabel: {
      fontSize: 11.5,
      color: t.colors.obsidianMuted,
    },
    obsidianTitle: {
      fontSize: 14.5,
      fontWeight: "600",
      color: t.colors.obsidianText,
      marginTop: 2,
    },
    obsidianSub: {
      fontSize: 11,
      color: t.colors.obsidianMuted,
      marginTop: 2,
    },
    obsidianHealth: {
      fontSize: 11,
      color: t.colors.obsidianMuted,
      marginTop: 3,
      fontVariant: ["tabular-nums"],
    },
    scenarioWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    scenarioBtn: {
      minHeight: TOUCH_TARGET_MIN,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surfaceLow,
      alignItems: "center",
      justifyContent: "center",
    },
    scenarioBtnCrit: {
      borderColor: t.colors.dangerBorder,
      backgroundColor: t.colors.dangerSoft,
    },
    scenarioBtnWarn: {
      borderColor: t.colors.amberBorder,
      backgroundColor: t.colors.amberSoft,
    },
    scenarioBtnText: {
      fontSize: 12.5,
      fontWeight: "600",
      color: t.colors.text,
    },
    scenarioBtnTextCrit: {
      color: t.colors.dangerText,
    },
    scenarioBtnTextWarn: {
      color: t.colors.amberText,
    },
    obsidianStatus: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: t.colors.obsidianCard,
      borderRadius: t.radius.sm,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderWidth: 1,
      borderColor: t.colors.obsidianBorder,
    },
    obsidianDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
    },
    obsidianStatusText: {
      fontSize: 11.5,
      fontWeight: "600",
      color: t.colors.obsidianText,
    },
    pressed: {
      opacity: 0.78,
    },
    disabled: {
      opacity: 0.5,
    },
  });
}
