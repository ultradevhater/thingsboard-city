import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  CITY_SCENES,
  DEMO_SCENARIOS,
  applyCityScene,
  computeCityMetrics,
  formatCitySceneLabel,
  formatSensorFaultLabel,
  getActiveCityScene,
  isDemoClient,
  triggerDemoScenario,
  type CitySceneId,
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
import { TRANSPORT_LABEL_VI, formatRelativeAge } from "../lib/format";
import { useAppTheme, TOUCH_TARGET_MIN, type AppTheme } from "../theme";
import { triggerImpactHaptic, triggerSelectionHaptic } from "../lib/haptics";

interface FieldDashboardScreenProps {
  client: ThingsBoardClient;
  registry: SmartCityDeviceRegistry;
  streetlight: StreetlightTelemetry | null;
  parking: ParkingTelemetry | null;
  environment: EnvironmentTelemetry | null;
  activeAlarms: TbAlarm[];
  transport: LiveTransportMode;
  viewMode: "overview" | "control";
  refreshing: boolean;
  reduceMotion?: boolean;
  onRefresh: () => void;
  onAlarmsChanged: () => Promise<void>;
  onOpenAlertsTab: () => void;
  onOpenControlTab: () => void;
  userEmail: string;
}

interface Feedback {
  ok: boolean;
  message: string;
}

interface InspectionRecord {
  note: string;
  at?: number;
  by?: string;
}

const INSPECTION_PRESETS = [
  "Đã kiểm tra – Bình thường",
  "Cần bảo trì cảm biến",
  "Đã xử lý sự cố",
];

const SCENE_ICONS: Record<CitySceneId, keyof typeof Ionicons.glyphMap> = {
  normal: "shield-checkmark-outline",
  eco_night: "moon-outline",
  peak_event: "flash-outline",
  emergency_evac: "warning-outline",
};

const SCENARIO_ICONS: Record<DemoScenarioId, keyof typeof Ionicons.glyphMap> = {
  fire_gas: "flame-outline",
  flood: "water-outline",
  sensor_fault: "alert-circle-outline",
  night_motion: "moon-outline",
  car_arrival: "car-outline",
  normal: "refresh-outline",
};

function chunkPairs<T>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) {
    rows.push(items.slice(i, i + 2) as T[]);
  }
  return rows;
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
  viewMode,
  refreshing,
  reduceMotion = false,
  onRefresh,
  onAlarmsChanged,
  onOpenAlertsTab,
  onOpenControlTab,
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
  const [activeScene, setActiveScene] = useState<CitySceneId>("normal");
  const [simExpanded, setSimExpanded] = useState(false);
  const [inspections, setInspections] = useState<Record<string, InspectionRecord>>({});
  const [inspectTarget, setInspectTarget] = useState<{
    deviceId: string;
    label: string;
  } | null>(null);
  const [inspectNote, setInspectNote] = useState("");
  const [savingInspect, setSavingInspect] = useState(false);

  const cityMetrics = useMemo(
    () =>
      computeCityMetrics({
        streetlight,
        parking,
        environment,
        alarms: activeAlarms,
      }),
    [activeAlarms, environment, parking, streetlight]
  );

  const sceneRows = useMemo(() => chunkPairs(CITY_SCENES), []);
  const scenarioRows = useMemo(() => chunkPairs(DEMO_SCENARIOS), []);

  useEffect(() => {
    let alive = true;
    const loadMeta = async () => {
      try {
        const saved = await getActiveCityScene(client, registry);
        if (alive && saved) setActiveScene(saved.sceneId);
      } catch {
        // Ignore transient scene read failure
      }
      const core = [registry.streetlight, registry.parking, registry.environment].filter(
        (d): d is NonNullable<typeof d> => d !== null
      );
      const next: Record<string, InspectionRecord> = {};
      await Promise.all(
        core.map(async (dev) => {
          try {
            const rec = await client.devices.getAttributesRecord(dev.id.id, "SERVER_SCOPE", [
              "lastInspectionNote",
              "lastInspectionAt",
              "lastInspectionBy",
            ]);
            if (typeof rec.lastInspectionNote === "string" && rec.lastInspectionNote.trim()) {
              next[dev.id.id] = {
                note: rec.lastInspectionNote,
                at: typeof rec.lastInspectionAt === "number" ? rec.lastInspectionAt : undefined,
                by: typeof rec.lastInspectionBy === "string" ? rec.lastInspectionBy : undefined,
              };
            }
          } catch {
            // Ignore per-device inspection read error
          }
        })
      );
      if (alive) setInspections(next);
    };
    void loadMeta();
    return () => {
      alive = false;
    };
  }, [client, registry]);

  useEffect(() => {
    if (streetlight && !busyKey) {
      setTargetBrightness(
        Math.round(Math.max(0, Math.min(100, streetlight.brightness)) / 5) * 5
      );
    }
  }, [streetlight?.brightness, busyKey]);

  const executeScene = async (sceneId: CitySceneId, confirm = false) => {
    triggerImpactHaptic(sceneId === "emergency_evac");
    setBusyKey(`scene-${sceneId}`);
    try {
      const res = await applyCityScene(client, registry, sceneId, {
        confirm,
        actor: userEmail,
      });
      if (res.ok || res.partial) {
        setActiveScene(sceneId);
        onRefresh();
        void onAlarmsChanged();
      }
      setFeedback({ ok: res.ok, message: res.summary });
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : "Không thể chuyển chế độ vận hành.",
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleSelectScene = (sceneId: CitySceneId, requiresConfirm: boolean) => {
    if (requiresConfirm) {
      Alert.alert(
        "Xác nhận Sơ tán khẩn cấp",
        "Mở khẩn cấp rào chắn (90°), bật đèn 100% và kích hoạt còi cảnh báo?",
        [
          { text: "Hủy", style: "cancel" },
          {
            text: "Xác nhận",
            style: "destructive",
            onPress: () => void executeScene("emergency_evac", true),
          },
        ]
      );
      return;
    }
    void executeScene(sceneId, false);
  };

  const openInspection = (deviceId: string, label: string) => {
    triggerImpactHaptic(false);
    setInspectTarget({ deviceId, label });
    setInspectNote(inspections[deviceId]?.note ?? INSPECTION_PRESETS[0]);
  };

  const handleSaveInspection = async () => {
    if (!inspectTarget) return;
    const trimmed = inspectNote.trim();
    if (!trimmed) return;
    setSavingInspect(true);
    try {
      const now = Date.now();
      await client.devices.saveAttributes(inspectTarget.deviceId, "SERVER_SCOPE", {
        lastInspectionNote: trimmed,
        lastInspectionBy: userEmail,
        lastInspectionAt: now,
      });
      setInspections((prev) => ({
        ...prev,
        [inspectTarget.deviceId]: { note: trimmed, at: now, by: userEmail },
      }));
      setFeedback({
        ok: true,
        message: `Đã ghi nhận kiểm tra tại ${inspectTarget.label}.`,
      });
      setInspectTarget(null);
    } catch (err) {
      setFeedback({
        ok: false,
        message: err instanceof Error ? err.message : "Không thể lưu ghi chú kiểm tra.",
      });
    } finally {
      setSavingInspect(false);
    }
  };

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

  const lightId = registry.streetlight?.id.id;
  const parkingId = registry.parking?.id.id;
  const envId = registry.environment?.id.id;
  const anyBusy = busyKey !== null;
  const demoMode = isDemoClient(client);

  const statusDotColor =
    transport === "websocket"
      ? t.colors.statusDotLive
      : transport === "polling"
      ? t.colors.statusDotPolling
      : t.colors.statusDotOffline;

  const safetyTone =
    cityMetrics.safetyLevel === "critical"
      ? "danger"
      : cityMetrics.safetyLevel === "warning"
      ? "warning"
      : "success";

  const activeSceneTone =
    activeScene === "emergency_evac"
      ? "danger"
      : activeScene === "peak_event"
      ? "warning"
      : activeScene === "eco_night"
      ? "violet"
      : "success";

  const feedbackBanner = feedback && (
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
            color: feedback.ok ? t.colors.emeraldText : t.colors.dangerText,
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
  );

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
        {feedbackBanner}

        {viewMode === "overview" ? (
          <>
            {/* City Overview Summary Card */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Tổng quan đô thị</Text>
                  <Text style={styles.cardSubtitle}>
                    Chế độ: {formatCitySceneLabel(activeScene)}
                  </Text>
                </View>
                <StatusBadge
                  label={`An toàn ${cityMetrics.safetyScore}/100`}
                  tone={safetyTone}
                  compact
                />
              </View>

              <View style={styles.metricWell}>
                <View style={styles.metricCol}>
                  <Text style={styles.metricLabel}>Tiết kiệm</Text>
                  <Text style={styles.metricValueSm}>
                    {streetlight?.energySavedWh !== undefined
                      ? `${streetlight.energySavedWh.toFixed(1)} Wh`
                      : "—"}
                  </Text>
                </View>
                <View style={styles.metricCol}>
                  <Text style={styles.metricLabel}>Lượt xe</Text>
                  <Text style={styles.metricValueSm}>
                    {parking?.dailyVehicles ?? 0} lượt
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Xem ${activeAlarms.length} cảnh báo đang hoạt động`}
                  onPress={onOpenAlertsTab}
                  style={({ pressed }) => [styles.metricCol, pressed && styles.pressed]}
                >
                  <Text style={styles.metricLabel}>Cảnh báo</Text>
                  <Text
                    style={[
                      styles.metricValueSm,
                      activeAlarms.length > 0 && { color: t.colors.dangerText },
                    ]}
                  >
                    {activeAlarms.length} mục
                  </Text>
                </Pressable>
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Mở trang Điều khiển thiết bị"
                onPress={() => {
                  triggerSelectionHaptic();
                  onOpenControlTab();
                }}
                android_ripple={{ color: t.colors.ripple }}
                style={({ pressed }) => [styles.shortcutBtn, pressed && styles.pressed]}
              >
                <Ionicons
                  name="options-outline"
                  size={16}
                  color={t.isDark ? t.colors.inversePrimary : t.colors.primary}
                />
                <Text style={styles.shortcutBtnText}>Mở điều khiển</Text>
                <Ionicons
                  name="chevron-forward"
                  size={16}
                  color={t.colors.textSecondary}
                />
              </Pressable>
            </View>

            {/* 3 Read-Only Monitoring & Inspection Cards */}
            <View style={[styles.cardsGrid, isWide && styles.cardsGridWide]}>
              {/* Card 1: Đèn đường */}
              <View style={[styles.card, isWide && styles.cardHalf]}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Đèn đường</Text>
                    <Text style={styles.cardSubtitle}>Khu A</Text>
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

                <View style={styles.metaStrip}>
                  <Text style={styles.metaText}>
                    Công suất:{" "}
                    {streetlight?.powerWatts !== undefined
                      ? `${streetlight.powerWatts.toFixed(1)} W`
                      : "—"}
                  </Text>
                  <Text style={styles.metaText}>
                    Tiết kiệm:{" "}
                    {streetlight?.energySavedWh !== undefined
                      ? `${streetlight.energySavedWh.toFixed(2)} Wh`
                      : "—"}
                  </Text>
                </View>

                {lightId && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ghi nhận kiểm tra Đèn đường Khu A"
                    onPress={() => openInspection(lightId, "Đèn đường Khu A")}
                    android_ripple={{ color: t.colors.ripple }}
                    style={({ pressed }) => [styles.inspectBtn, pressed && styles.pressed]}
                  >
                    <Ionicons name="clipboard-outline" size={15} color={t.colors.textSecondary} />
                    <Text style={styles.inspectBtnText} numberOfLines={1}>
                      {inspections[lightId]
                        ? `Kiểm tra: ${inspections[lightId].note}`
                        : "Ghi nhận kiểm tra hiện trường"}
                    </Text>
                  </Pressable>
                )}
              </View>

              {/* Card 2: Bãi đỗ xe */}
              <View style={[styles.card, isWide && styles.cardHalf]}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Bãi đỗ xe</Text>
                    <Text style={styles.cardSubtitle}>Cổng 1</Text>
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

                <View style={styles.metaStrip}>
                  <Text style={styles.metaText}>
                    Lượt xe hôm nay: {parking?.dailyVehicles ?? 0} lượt
                  </Text>
                  <Text style={styles.metaText}>
                    Đỗ TB: {parking?.avgDwellSec ? formatUptime(parking.avgDwellSec) : "—"}
                  </Text>
                </View>

                {parkingId && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ghi nhận kiểm tra Bãi đỗ xe Cổng 1"
                    onPress={() => openInspection(parkingId, "Bãi đỗ xe Cổng 1")}
                    android_ripple={{ color: t.colors.ripple }}
                    style={({ pressed }) => [styles.inspectBtn, pressed && styles.pressed]}
                  >
                    <Ionicons name="clipboard-outline" size={15} color={t.colors.textSecondary} />
                    <Text style={styles.inspectBtnText} numberOfLines={1}>
                      {inspections[parkingId]
                        ? `Kiểm tra: ${inspections[parkingId].note}`
                        : "Ghi nhận kiểm tra hiện trường"}
                    </Text>
                  </Pressable>
                )}
              </View>

              {/* Card 3: Môi trường */}
              <View style={[styles.card, isWide && styles.cardFull]}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Môi trường</Text>
                    <Text style={styles.cardSubtitle}>Trung tâm</Text>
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

                {envId && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Ghi nhận kiểm tra Trạm môi trường"
                    onPress={() => openInspection(envId, "Trạm môi trường Trung tâm")}
                    android_ripple={{ color: t.colors.ripple }}
                    style={({ pressed }) => [styles.inspectBtn, pressed && styles.pressed]}
                  >
                    <Ionicons name="clipboard-outline" size={15} color={t.colors.textSecondary} />
                    <Text style={styles.inspectBtnText} numberOfLines={1}>
                      {inspections[envId]
                        ? `Kiểm tra: ${inspections[envId].note}`
                        : "Ghi nhận kiểm tra hiện trường"}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>

            {/* Obsidian Gateway Footer Card */}
            <View style={styles.obsidianFooter}>
              <View style={{ flex: 1 }}>
                <Text style={styles.obsidianTitle}>Trạm trung tâm</Text>
                <Text style={styles.obsidianSub} numberOfLines={1}>
                  {userEmail} ·{" "}
                  {formatRelativeAge(environment?.ts ?? parking?.ts ?? streetlight?.ts)}
                </Text>
                {environment?.uptimeSec !== undefined && (
                  <Text style={styles.obsidianHealth} numberOfLines={1}>
                    Wi-Fi {environment.wifiRssi ?? 0} dBm · Hoạt động{" "}
                    {formatUptime(environment.uptimeSec)} · Đệm{" "}
                    {environment.bufferedCount ?? 0}
                  </Text>
                )}
                {environment?.sensorFault && (
                  <Text style={styles.obsidianFault} numberOfLines={1}>
                    {formatSensorFaultLabel(environment.faultDetail)}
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
          </>
        ) : (
          <>
            {/* Dedicated Control View: City Operating Modes (Strict 2x2 Grid) */}
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>Chế độ vận hành</Text>
                <StatusBadge
                  label={formatCitySceneLabel(activeScene)}
                  tone={activeSceneTone}
                  compact
                />
              </View>
              <View style={styles.gridRows}>
                {sceneRows.map((row, rowIdx) => (
                  <View key={`scene-row-${rowIdx}`} style={styles.gridRow}>
                    {row.map((scene) => {
                      const isCurrent = activeScene === scene.id;
                      const isCrit = scene.tone === "critical";
                      const isWarn = scene.tone === "warning";
                      const iconColor = isCurrent
                        ? t.colors.white
                        : isCrit
                        ? t.colors.dangerText
                        : isWarn
                        ? t.colors.amberText
                        : t.colors.textSecondary;
                      return (
                        <Pressable
                          key={scene.id}
                          accessibilityRole="button"
                          accessibilityLabel={`Chế độ ${scene.label}`}
                          accessibilityState={{ disabled: anyBusy, selected: isCurrent }}
                          disabled={anyBusy}
                          onPress={() => handleSelectScene(scene.id, scene.requiresConfirm)}
                          android_ripple={{
                            color: isCurrent ? t.colors.rippleOnPrimary : t.colors.ripple,
                          }}
                          style={({ pressed }) => [
                            styles.gridTile,
                            styles.sceneTile,
                            isCrit && styles.gridTileCrit,
                            isWarn && styles.gridTileWarn,
                            isCurrent && styles.gridTileActive,
                            pressed && styles.pressed,
                            anyBusy && styles.disabled,
                          ]}
                        >
                          <Ionicons name={SCENE_ICONS[scene.id]} size={17} color={iconColor} />
                          <Text
                            maxFontSizeMultiplier={1.25}
                            numberOfLines={1}
                            style={[
                              styles.gridTileText,
                              isCrit && styles.gridTileTextCrit,
                              isWarn && styles.gridTileTextWarn,
                              isCurrent && styles.gridTileTextActive,
                            ]}
                          >
                            {scene.shortLabel}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            </View>

            {/* Demo Scenarios (Collapsible, Collapsed by Default, Strict 3x2 Grid) */}
            {demoMode && (
              <View style={styles.card}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Mở rộng hoặc thu gọn kịch bản mô phỏng"
                  accessibilityState={{ expanded: simExpanded }}
                  onPress={() => {
                    triggerSelectionHaptic();
                    setSimExpanded((v) => !v);
                  }}
                  style={styles.collapseHeader}
                >
                  <View style={styles.collapseTitleRow}>
                    <Ionicons
                      name="flask-outline"
                      size={17}
                      color={t.colors.textSecondary}
                    />
                    <Text style={styles.cardTitle}>Mô phỏng</Text>
                    <StatusBadge label="Demo" tone="violet" compact />
                  </View>
                  <Ionicons
                    name={simExpanded ? "chevron-up" : "chevron-down"}
                    size={19}
                    color={t.colors.textSecondary}
                  />
                </Pressable>

                {simExpanded && (
                  <View style={styles.gridRows}>
                    {scenarioRows.map((row, rowIdx) => (
                      <View key={`sc-row-${rowIdx}`} style={styles.gridRow}>
                        {row.map((sc) => {
                          const isCrit = sc.tone === "critical";
                          const isWarn = sc.tone === "warning";
                          const iconColor = isCrit
                            ? t.colors.dangerText
                            : isWarn
                            ? t.colors.amberText
                            : t.colors.textSecondary;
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
                                styles.gridTile,
                                styles.scenarioTile,
                                isCrit && styles.gridTileCrit,
                                isWarn && styles.gridTileWarn,
                                pressed && styles.pressed,
                                anyBusy && styles.disabled,
                              ]}
                            >
                              <Ionicons
                                name={SCENARIO_ICONS[sc.id]}
                                size={16}
                                color={iconColor}
                              />
                              <Text
                                maxFontSizeMultiplier={1.25}
                                numberOfLines={1}
                                style={[
                                  styles.gridTileText,
                                  isCrit && styles.gridTileTextCrit,
                                  isWarn && styles.gridTileTextWarn,
                                ]}
                              >
                                {sc.shortLabel}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* 3 Focused Interactive Control Cards */}
            <View style={[styles.cardsGrid, isWide && styles.cardsGridWide]}>
              {/* Control 1: Đèn đường */}
              <View style={[styles.card, isWide && styles.cardHalf]}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Đèn đường</Text>
                    <Text style={styles.cardSubtitle}>Khu A</Text>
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
                    accessibilityState={{
                      disabled: anyBusy || !lightId,
                      busy: busyKey === "light-100",
                    }}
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
                      <Text style={styles.btnPrimaryText}>Bật 100%</Text>
                    )}
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Chuyển đèn sang chế độ Tự động"
                    accessibilityState={{
                      disabled: anyBusy || !lightId,
                      busy: busyKey === "light-auto",
                    }}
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
                      <Text style={styles.btnSecondaryText}>Tự động</Text>
                    )}
                  </Pressable>
                </View>
              </View>

              {/* Control 2: Bãi đỗ xe */}
              <View style={[styles.card, isWide && styles.cardHalf]}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Bãi đỗ xe</Text>
                    <Text style={styles.cardSubtitle}>Cổng 1</Text>
                  </View>
                  <StatusBadge
                    label={
                      parking
                        ? `${Math.round(parking.gateAngle)}° · ${parking.gateOpen ? "Mở" : "Đóng"}`
                        : "—"
                    }
                    tone={parking?.gateOpen ? "warning" : "success"}
                    compact
                  />
                </View>

                <View style={styles.btnGrid3}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Mở rào chắn"
                    accessibilityState={{
                      disabled: anyBusy || !parkingId,
                      busy: busyKey === "gate-open",
                    }}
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
                    accessibilityState={{
                      disabled: anyBusy || !parkingId,
                      busy: busyKey === "gate-close",
                    }}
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
                    accessibilityState={{
                      disabled: anyBusy || !parkingId,
                      busy: busyKey === "gate-auto",
                    }}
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
                  accessibilityState={{
                    disabled: anyBusy || !parkingId,
                    busy: busyKey === "gate-emg",
                  }}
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
                  <Text style={styles.btnDangerOutlineText}>Mở khẩn cấp</Text>
                </Pressable>
              </View>

              {/* Control 3: Môi trường */}
              <View style={[styles.card, isWide && styles.cardFull]}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle}>Môi trường</Text>
                    <Text style={styles.cardSubtitle}>Trung tâm</Text>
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

                <View style={styles.btnGrid3}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      environment?.buzzerMuted ? "Bật còi báo động" : "Tắt còi báo động"
                    }
                    accessibilityState={{
                      disabled: anyBusy || !envId,
                      busy: busyKey === "env-mute",
                    }}
                    disabled={anyBusy || !envId}
                    onPress={() => {
                      if (!envId) return;
                      const nextAction = environment?.buzzerMuted ? "UNMUTE" : "MUTE";
                      void runRpc(
                        "env-mute",
                        nextAction === "MUTE" ? "Tắt còi" : "Bật còi",
                        () => client.rpc.setAlarm(envId, { action: nextAction })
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
                    accessibilityState={{
                      disabled: anyBusy || !envId,
                      busy: busyKey === "env-test",
                    }}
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
                    accessibilityState={{
                      disabled: anyBusy || !envId,
                      busy: busyKey === "env-lcd",
                    }}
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
                      <Text style={styles.btnPrimaryText}>Đổi LCD</Text>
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
                  <Text style={styles.btnOutlineWideText}>Khôi phục Tự động</Text>
                </>
              )}
            </Pressable>
          </>
        )}
      </View>

      {/* Field Inspection Log Modal */}
      <Modal
        visible={Boolean(inspectTarget)}
        transparent
        animationType={reduceMotion ? "none" : "fade"}
        onRequestClose={() => setInspectTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Ghi nhận kiểm tra hiện trường</Text>
                <Text style={styles.cardSubtitle}>{inspectTarget?.label}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đóng ghi nhận kiểm tra"
                onPress={() => setInspectTarget(null)}
                style={styles.dismissBtn}
              >
                <Ionicons name="close" size={20} color={t.colors.muted} />
              </Pressable>
            </View>

            <View style={styles.presetWrap}>
              {INSPECTION_PRESETS.map((preset) => (
                <Pressable
                  key={preset}
                  accessibilityRole="button"
                  onPress={() => setInspectNote(preset)}
                  style={[
                    styles.presetChip,
                    inspectNote === preset && styles.presetChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.presetChipText,
                      inspectNote === preset && styles.presetChipTextActive,
                    ]}
                  >
                    {preset}
                  </Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              accessibilityLabel="Ghi chú kiểm tra"
              value={inspectNote}
              onChangeText={setInspectNote}
              placeholder="Nhập ghi chú kiểm tra..."
              placeholderTextColor={t.colors.muted}
              multiline
              style={styles.modalInput}
            />

            <View style={styles.btnGrid2}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setInspectTarget(null)}
                style={styles.btnOutline}
              >
                <Text style={styles.btnOutlineText}>Hủy</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={savingInspect || !inspectNote.trim()}
                onPress={() => void handleSaveInspection()}
                style={[
                  styles.btnPrimary,
                  (savingInspect || !inspectNote.trim()) && styles.disabled,
                ]}
              >
                <Text style={styles.btnPrimaryText}>
                  {savingInspect ? "Đang lưu..." : "Lưu ghi nhận"}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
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
      alignItems: "center",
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
    collapseHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 36,
    },
    collapseTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    gridRows: {
      gap: 8,
    },
    gridRow: {
      flexDirection: "row",
      gap: 8,
    },
    gridTile: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 7,
      paddingHorizontal: 10,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surfaceLow,
    },
    sceneTile: {
      minHeight: 48,
    },
    scenarioTile: {
      minHeight: 44,
    },
    gridTileCrit: {
      borderColor: t.colors.dangerBorder,
      backgroundColor: t.colors.dangerSoft,
    },
    gridTileWarn: {
      borderColor: t.colors.amberBorder,
      backgroundColor: t.colors.amberSoft,
    },
    gridTileActive: {
      borderColor: t.colors.primary,
      backgroundColor: t.colors.primary,
    },
    gridTileText: {
      fontSize: 13,
      fontWeight: "600",
      color: t.colors.text,
    },
    gridTileTextCrit: {
      color: t.colors.dangerText,
    },
    gridTileTextWarn: {
      color: t.colors.amberText,
    },
    gridTileTextActive: {
      color: t.colors.white,
    },
    shortcutBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: TOUCH_TARGET_MIN,
      paddingHorizontal: 12,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surfaceLow,
    },
    shortcutBtnText: {
      flex: 1,
      fontSize: 13,
      fontWeight: "600",
      color: t.colors.text,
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
    obsidianFault: {
      fontSize: 11,
      color: t.colors.inversePrimary,
      fontWeight: "600",
      marginTop: 2,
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
    inspectBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: TOUCH_TARGET_MIN,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surfaceLow,
    },
    inspectBtnText: {
      flex: 1,
      fontSize: 12,
      fontWeight: "500",
      color: t.colors.textSecondary,
    },
    presetWrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: "rgba(24, 28, 32, 0.58)",
      justifyContent: "center",
      padding: 20,
    },
    modalSheet: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      borderWidth: 1,
      borderColor: t.colors.border,
      padding: 16,
      gap: 14,
    },
    modalHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
    },
    modalTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: t.colors.text,
    },
    presetChip: {
      minHeight: TOUCH_TARGET_MIN,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surfaceLow,
      justifyContent: "center",
    },
    presetChipActive: {
      borderColor: t.colors.primary,
      backgroundColor: t.colors.primarySoft,
    },
    presetChipText: {
      fontSize: 12,
      fontWeight: "500",
      color: t.colors.text,
    },
    presetChipTextActive: {
      color: t.isDark ? t.colors.inversePrimary : t.colors.primary,
      fontWeight: "600",
    },
    modalInput: {
      minHeight: 72,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surfaceLow,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 13,
      color: t.colors.text,
      textAlignVertical: "top",
    },
    pressed: {
      opacity: 0.78,
    },
    disabled: {
      opacity: 0.5,
    },
  });
}
