import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Alert,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
  useWindowDimensions,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  formatAlarmTypeLabel,
  formatDeviceLabel,
  parseEnvironmentTelemetry,
  parseParkingTelemetry,
  parseStreetlightTelemetry,
  type LiveTransportMode,
  type SmartCityDeviceRegistry,
  type TbAlarm,
  type TbTelemetryMap,
  type TbUser,
  type ThingsBoardClient,
} from "@smartcity/tb-client";

const SEVERITY_RANK: Record<string, number> = {
  CRITICAL: 4,
  MAJOR: 3,
  WARNING: 2,
  MINOR: 1,
  INDETERMINATE: 0,
};

function pickTopAlarm(alarms: TbAlarm[]): TbAlarm | null {
  if (alarms.length === 0) return null;
  return [...alarms].sort((a, b) => {
    const diff = (SEVERITY_RANK[b.severity] ?? 0) - (SEVERITY_RANK[a.severity] ?? 0);
    if (diff !== 0) return diff;
    return b.createdTime - a.createdTime;
  })[0];
}
import { StatusBadge } from "./src/components/StatusBadge";
import { createMobileTbClient, loadSavedHost } from "./src/lib/storage";
import { mergeTelemetry } from "./src/lib/format";
import { LoginScreen } from "./src/screens/LoginScreen";
import { FieldDashboardScreen } from "./src/screens/FieldDashboardScreen";
import { AlertsScreen } from "./src/screens/AlertsScreen";
import { useAppTheme, TOUCH_TARGET_MIN, type AppTheme } from "./src/theme";
import {
  triggerCriticalAlertHaptic,
  triggerImpactHaptic,
  triggerSelectionHaptic,
} from "./src/lib/haptics";
import {
  initLocalNotifications,
  sendAlarmSystemNotification,
  subscribeNotificationTap,
} from "./src/lib/notifications";

type TabKey = "all" | "control" | "alerts";

interface NavDestination {
  id: TabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
}

const NAV_DESTINATIONS: NavDestination[] = [
  { id: "all", label: "Tổng quan", icon: "grid-outline", iconActive: "grid" },
  { id: "control", label: "Điều khiển", icon: "options-outline", iconActive: "options" },
  {
    id: "alerts",
    label: "Cảnh báo",
    icon: "notifications-outline",
    iconActive: "notifications",
  },
];

const EMPTY_REGISTRY: SmartCityDeviceRegistry = {
  streetlight: null,
  parking: null,
  environment: null,
  all: [],
};

function MobileAppInner() {
  const t = useAppTheme();
  const styles = useMemo(() => createStyles(t), [t]);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;

  const [reduceMotion, setReduceMotion] = useState(false);
  const [booting, setBooting] = useState(true);
  const [client, setClient] = useState<ThingsBoardClient | null>(null);
  const [user, setUser] = useState<TbUser | null>(null);
  const [host, setHost] = useState("");
  const [expiredNotice, setExpiredNotice] = useState<string | null>(null);

  const [tab, setTab] = useState<TabKey>("all");
  const [registry, setRegistry] = useState<SmartCityDeviceRegistry>(EMPTY_REGISTRY);
  const [rawTelemetry, setRawTelemetry] = useState<Record<string, TbTelemetryMap>>({});
  const [activeAlarms, setActiveAlarms] = useState<TbAlarm[]>([]);
  const [transport, setTransport] = useState<LiveTransportMode>("disconnected");
  const [refreshing, setRefreshing] = useState(false);
  const [patrolVibration, setPatrolVibration] = useState(true);
  const [dismissedAlarmId, setDismissedAlarmId] = useState<string | null>(null);
  const [ackingTop, setAckingTop] = useState(false);

  const seenAlarmIdsRef = useRef<Set<string>>(new Set());
  const alarmsInitRef = useRef(false);

  const topAlarm = useMemo(() => pickTopAlarm(activeAlarms), [activeAlarms]);

  useEffect(() => {
    if (topAlarm && dismissedAlarmId && topAlarm.id.id !== dismissedAlarmId) {
      setDismissedAlarmId(null);
    }
    if (!topAlarm && dismissedAlarmId) {
      setDismissedAlarmId(null);
    }
  }, [topAlarm, dismissedAlarmId]);

  const handleAckTopAlarm = async () => {
    if (!client || !topAlarm) return;
    triggerImpactHaptic(false);
    setAckingTop(true);
    try {
      await client.alarms.ackAlarm(topAlarm.id.id);
      await refreshAlarms();
      setDismissedAlarmId(topAlarm.id.id);
    } finally {
      setAckingTop(false);
    }
  };

  // Respect system Reduce Motion preference
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (alive) setReduceMotion(enabled);
    });
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (enabled) => {
      setReduceMotion(enabled);
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  // Android hardware Back button returns to main overview tab before exiting
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (client && user && tab !== "all") {
        setTab("all");
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [client, user, tab]);

  const handleAuthExpired = useCallback(() => {
    setClient(null);
    setUser(null);
    setRegistry(EMPTY_REGISTRY);
    setRawTelemetry({});
    setActiveAlarms([]);
    setTransport("disconnected");
    setExpiredNotice("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const savedHost = await loadSavedHost();
        const restored = createMobileTbClient(savedHost, handleAuthExpired);
        if (await restored.isAuthenticated()) {
          const currentUser = await restored.getCurrentUser();
          if (!alive) return;
          setClient(restored);
          setUser(currentUser);
          setHost(savedHost);
        }
      } catch {
        // Show login screen
      } finally {
        if (alive) setBooting(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [handleAuthExpired]);

  const refreshAlarms = useCallback(async () => {
    if (!client) return;
    try {
      const page = await client.alarms.listAlarms({
        searchStatus: "ACTIVE",
        pageSize: 50,
      });
      setActiveAlarms(page.data);
    } catch {
      // Keep last known alarms
    }
  }, [client]);

  const refreshAll = useCallback(async () => {
    if (!client) return;
    setRefreshing(true);
    try {
      const reg = await client.devices.getSmartCityDevices();
      setRegistry(reg);
      const ids = [
        reg.streetlight?.id.id,
        reg.parking?.id.id,
        reg.environment?.id.id,
      ].filter((id): id is string => Boolean(id));

      await Promise.all([
        refreshAlarms(),
        ...ids.map(async (id) => {
          try {
            const map = await client.telemetry.getLatest(id);
            setRawTelemetry((prev) => ({
              ...prev,
              [id]: mergeTelemetry(prev[id] ?? {}, map),
            }));
          } catch {
            // Ignore per-device error
          }
        }),
      ]);
    } catch {
      // Ignore transient error
    } finally {
      setRefreshing(false);
    }
  }, [client, refreshAlarms]);

  useEffect(() => {
    if (client && user) {
      void initLocalNotifications();
      void refreshAll();
    } else {
      seenAlarmIdsRef.current.clear();
      alarmsInitRef.current = false;
    }
  }, [client, user, refreshAll]);

  // Open Cảnh báo tab when user taps a system notification banner
  useEffect(() => {
    return subscribeNotificationTap(() => setTab("alerts"));
  }, []);

  const coreDeviceIds = useMemo(
    () =>
      [
        registry.streetlight?.id.id,
        registry.parking?.id.id,
        registry.environment?.id.id,
      ].filter((id): id is string => Boolean(id)),
    [
      registry.environment?.id.id,
      registry.parking?.id.id,
      registry.streetlight?.id.id,
    ]
  );

  useEffect(() => {
    if (!client || coreDeviceIds.length === 0) {
      setTransport("disconnected");
      return;
    }

    const sub = client.telemetry.subscribe({
      deviceIds: coreDeviceIds,
      intervalMs: 2000,
      preferWebSocket: Boolean(client.wsUrl),
      onStatus: setTransport,
      onData: (deviceId, map) => {
        setRawTelemetry((prev) => ({
          ...prev,
          [deviceId]: mergeTelemetry(prev[deviceId] ?? {}, map),
        }));
      },
      onError: () => {
        // Silent transient polling error
      },
    });

    const alarmTimer = setInterval(() => {
      void refreshAlarms();
    }, 8000);

    return () => {
      sub.stop();
      clearInterval(alarmTimer);
    };
  }, [client, coreDeviceIds, refreshAlarms]);

  const streetlight = useMemo(() => {
    const id = registry.streetlight?.id.id;
    return id && rawTelemetry[id]
      ? parseStreetlightTelemetry(rawTelemetry[id])
      : null;
  }, [rawTelemetry, registry.streetlight?.id.id]);

  const parking = useMemo(() => {
    const id = registry.parking?.id.id;
    return id && rawTelemetry[id]
      ? parseParkingTelemetry(rawTelemetry[id])
      : null;
  }, [rawTelemetry, registry.parking?.id.id]);

  const environment = useMemo(() => {
    const id = registry.environment?.id.id;
    return id && rawTelemetry[id]
      ? parseEnvironmentTelemetry(rawTelemetry[id])
      : null;
  }, [rawTelemetry, registry.environment?.id.id]);

  // Native system notifications + patrol vibration on newly arrived alarms
  useEffect(() => {
    if (!alarmsInitRef.current) {
      if (activeAlarms.length > 0 || registry.environment) {
        for (const a of activeAlarms) seenAlarmIdsRef.current.add(a.id.id);
        alarmsInitRef.current = true;
      }
      return;
    }
    const newlyArrived = activeAlarms.filter((a) => !seenAlarmIdsRef.current.has(a.id.id));
    if (newlyArrived.length > 0) {
      for (const a of newlyArrived) seenAlarmIdsRef.current.add(a.id.id);
      if (patrolVibration) {
        for (const alarm of newlyArrived) {
          void sendAlarmSystemNotification(alarm);
        }
        const hasCritical = newlyArrived.some((a) => a.severity === "CRITICAL");
        if (hasCritical) {
          triggerCriticalAlertHaptic();
          try {
            Vibration.vibrate(reduceMotion ? 120 : [0, 250, 150, 250]);
          } catch {
            // Ignore devices without vibration motor
          }
        }
      }
    }
  }, [activeAlarms, patrolVibration, reduceMotion, registry.environment]);

  const confirmLogout = () => {
    Alert.alert("Đăng xuất", "Bạn muốn đăng xuất khỏi SmartCity HVKTMM?", [
      { text: "Hủy", style: "cancel" },
      {
        text: "Đăng xuất",
        style: "destructive",
        onPress: () => {
          void (async () => {
            if (client) await client.logout();
            setClient(null);
            setUser(null);
            setRegistry(EMPTY_REGISTRY);
            setRawTelemetry({});
            setActiveAlarms([]);
            setTransport("disconnected");
            setExpiredNotice(null);
            setTab("all");
          })();
        },
      },
    ]);
  };

  if (booting) {
    return (
      <SafeAreaView style={styles.bootRoot}>
        <StatusBar style={t.isDark ? "light" : "dark"} />
        <ActivityIndicator
          size="large"
          animating={!reduceMotion}
          color={t.isDark ? t.colors.inversePrimary : t.colors.primary}
        />
        <Text style={styles.bootText}>Đang khởi động SmartCity HVKTMM...</Text>
      </SafeAreaView>
    );
  }

  if (!client || !user) {
    return (
      <SafeAreaView style={styles.safeLight} edges={["top", "bottom", "left", "right"]}>
        <StatusBar style={t.isDark ? "light" : "dark"} />
        <LoginScreen
          expiredNotice={expiredNotice}
          reduceMotion={reduceMotion}
          onAuthExpired={handleAuthExpired}
          onSuccess={(tbClient, loggedInUser, savedHost) => {
            setExpiredNotice(null);
            setClient(tbClient);
            setUser(loggedInUser);
            setHost(savedHost);
            setTab("all");
          }}
        />
      </SafeAreaView>
    );
  }

  const isDemo = host.includes("demo.smartcity.local");
  const badgeLabel =
    transport === "websocket"
      ? "Trực tuyến"
      : transport === "polling"
      ? isDemo
        ? "Demo"
        : "REST 2s"
      : "Chờ kết nối";
  const badgeTone =
    transport === "websocket"
      ? "success"
      : transport === "polling"
      ? isDemo
        ? "violet"
        : "warning"
      : "neutral";

  const alarmCount = activeAlarms.length;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar style={t.isDark ? "light" : "dark"} />

      {/* Sticky Header */}
      <View
        style={[
          styles.header,
          {
            paddingLeft: Math.max(16, insets.left),
            paddingRight: Math.max(16, insets.right),
          },
        ]}
      >
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              SmartCity
            </Text>
          </View>

          <View style={styles.headerRight}>
            <StatusBadge label={badgeLabel} tone={badgeTone} dot compact />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                patrolVibration ? "Tắt thông báo & rung cảnh báo" : "Bật thông báo & rung cảnh báo"
              }
              accessibilityState={{ selected: patrolVibration }}
              onPress={() => {
                triggerSelectionHaptic();
                setPatrolVibration((prev) => {
                  const next = !prev;
                  if (next) void initLocalNotifications();
                  return next;
                });
              }}
              android_ripple={{ color: t.colors.ripple }}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
            >
              <Ionicons
                name={patrolVibration ? "notifications-outline" : "notifications-off-outline"}
                size={19}
                color={
                  patrolVibration
                    ? t.isDark
                      ? t.colors.inversePrimary
                      : t.colors.primary
                    : t.colors.muted
                }
              />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Làm mới dữ liệu"
              accessibilityState={{ busy: refreshing, disabled: refreshing }}
              disabled={refreshing}
              onPress={() => {
                triggerImpactHaptic(false);
                void refreshAll();
              }}
              android_ripple={{ color: t.colors.ripple }}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
            >
              {refreshing && !reduceMotion ? (
                <ActivityIndicator
                  size="small"
                  color={t.isDark ? t.colors.inversePrimary : t.colors.primary}
                />
              ) : (
                <Ionicons
                  name="refresh"
                  size={19}
                  color={refreshing ? t.colors.muted : t.colors.text}
                />
              )}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đăng xuất"
              onPress={() => {
                triggerImpactHaptic(false);
                confirmLogout();
              }}
              android_ripple={{ color: t.colors.ripple }}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
            >
              <Ionicons name="log-out-outline" size={19} color={t.colors.textSecondary} />
            </Pressable>
          </View>
        </View>
      </View>

      {/* High-Contrast Global Top Alert Notification Bar */}
      {topAlarm && topAlarm.id.id !== dismissedAlarmId && (
        <View
          accessibilityRole="alert"
          style={[
            styles.topAlertBar,
            topAlarm.severity === "CRITICAL"
              ? styles.topAlertCritical
              : styles.topAlertWarning,
            {
              paddingLeft: Math.max(14, insets.left),
              paddingRight: Math.max(10, insets.right),
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Xem cảnh báo: ${formatAlarmTypeLabel(topAlarm.type)}`}
            onPress={() => setTab("alerts")}
            style={styles.topAlertLeft}
          >
            <Ionicons name="warning" size={18} color={t.colors.white} />
            <Text style={styles.topAlertText} numberOfLines={1}>
              {topAlarm.severity === "CRITICAL" ? "KHẨN CẤP · " : ""}
              {formatAlarmTypeLabel(topAlarm.type)} · {formatDeviceLabel(topAlarm.originatorName)}
              {activeAlarms.length > 1 ? ` (+${activeAlarms.length - 1})` : ""}
            </Text>
          </Pressable>
          <View style={styles.topAlertActions}>
            {topAlarm.status === "ACTIVE_UNACK" && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Xác nhận cảnh báo"
                disabled={ackingTop}
                onPress={() => void handleAckTopAlarm()}
                android_ripple={{ color: t.colors.ripple }}
                style={({ pressed }) => [styles.topAlertAckBtn, pressed && styles.iconBtnPressed]}
              >
                <Text style={styles.topAlertAckText}>Xác nhận</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ẩn thông báo cảnh báo"
              onPress={() => setDismissedAlarmId(topAlarm.id.id)}
              style={styles.topAlertCloseBtn}
            >
              <Ionicons name="close" size={18} color={t.colors.white} />
            </Pressable>
          </View>
        </View>
      )}

      {/* Main Shell: Left Rail on Tablet / Vertical Stack on Phone */}
      <View style={[styles.mainRow, { paddingBottom: isTablet ? insets.bottom : 0 }]}>
        {isTablet && (
          <View
            accessibilityRole="tablist"
            accessibilityLabel="Điều hướng chính"
            style={[styles.rail, { paddingLeft: Math.max(8, insets.left) }]}
          >
            {NAV_DESTINATIONS.map((dest) => {
              const active = tab === dest.id;
              const badge = dest.id === "alerts" ? alarmCount : 0;
              return (
                <Pressable
                  key={dest.id}
                  accessibilityRole="tab"
                  accessibilityLabel={badge > 0 ? `${dest.label}, ${badge} cảnh báo` : dest.label}
                  accessibilityState={{ selected: active }}
                  onPress={() => {
                    if (!active) triggerSelectionHaptic();
                    setTab(dest.id);
                  }}
                  android_ripple={{
                    color: active ? t.colors.rippleOnPrimary : t.colors.ripple,
                  }}
                  style={({ pressed }) => [
                    styles.railItem,
                    active && styles.railItemActive,
                    pressed && styles.iconBtnPressed,
                  ]}
                >
                  <View style={styles.navIconWrap}>
                    <Ionicons
                      name={active ? dest.iconActive : dest.icon}
                      size={22}
                      color={
                        active
                          ? t.colors.white
                          : t.colors.textSecondary
                      }
                    />
                    {badge > 0 && (
                      <View style={[styles.navBadge, active && styles.navBadgeActive]}>
                        <Text
                          maxFontSizeMultiplier={1.2}
                          style={[styles.navBadgeText, active && styles.navBadgeTextActive]}
                        >
                          {badge > 99 ? "99+" : badge}
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text
                    maxFontSizeMultiplier={1.25}
                    numberOfLines={1}
                    style={[styles.railLabel, active && styles.railLabelActive]}
                  >
                    {dest.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <View
          style={[
            styles.body,
            {
              paddingLeft: isTablet ? 0 : insets.left,
              paddingRight: insets.right,
            },
          ]}
        >
          {(tab === "all" || tab === "control") && (
            <FieldDashboardScreen
              client={client}
              registry={registry}
              streetlight={streetlight}
              parking={parking}
              environment={environment}
              activeAlarms={activeAlarms}
              transport={transport}
              viewMode={tab === "all" ? "overview" : "control"}
              refreshing={refreshing}
              reduceMotion={reduceMotion}
              onRefresh={() => void refreshAll()}
              onAlarmsChanged={refreshAlarms}
              onOpenAlertsTab={() => setTab("alerts")}
              onOpenControlTab={() => setTab("control")}
              userEmail={user.email}
            />
          )}

          {tab === "alerts" && (
            <AlertsScreen
              client={client}
              activeAlarms={activeAlarms}
              reduceMotion={reduceMotion}
              onAlarmsChanged={refreshAlarms}
            />
          )}
        </View>
      </View>

      {/* Bottom Tab Bar on Phones */}
      {!isTablet && (
        <View
          accessibilityRole="tablist"
          accessibilityLabel="Điều hướng chính"
          style={[
            styles.bottomBar,
            {
              paddingBottom: Math.max(insets.bottom, 8),
              paddingLeft: Math.max(8, insets.left),
              paddingRight: Math.max(8, insets.right),
            },
          ]}
        >
          {NAV_DESTINATIONS.map((dest) => {
            const active = tab === dest.id;
            const badge = dest.id === "alerts" ? alarmCount : 0;
            return (
              <Pressable
                key={dest.id}
                accessibilityRole="tab"
                accessibilityLabel={badge > 0 ? `${dest.label}, ${badge} cảnh báo` : dest.label}
                accessibilityState={{ selected: active }}
                onPress={() => {
                  if (!active) triggerSelectionHaptic();
                  setTab(dest.id);
                }}
                android_ripple={{ color: t.colors.ripple }}
                style={({ pressed }) => [
                  styles.bottomTab,
                  active && styles.bottomTabActive,
                  pressed && styles.iconBtnPressed,
                ]}
              >
                <View style={styles.navIconWrap}>
                  <Ionicons
                    name={active ? dest.iconActive : dest.icon}
                    size={21}
                    color={
                      active
                        ? t.isDark
                          ? t.colors.inversePrimary
                          : t.colors.primary
                        : t.colors.muted
                    }
                  />
                  {badge > 0 && (
                    <View style={styles.navBadge}>
                      <Text maxFontSizeMultiplier={1.2} style={styles.navBadgeText}>
                        {badge > 99 ? "99+" : badge}
                      </Text>
                    </View>
                  )}
                </View>
                <Text
                  maxFontSizeMultiplier={1.35}
                  numberOfLines={1}
                  style={[styles.bottomTabLabel, active && styles.bottomTabLabelActive]}
                >
                  {dest.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <MobileAppInner />
    </SafeAreaProvider>
  );
}

function createStyles(t: AppTheme) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: t.colors.surface,
    },
    safeLight: {
      flex: 1,
      backgroundColor: t.colors.canvas,
    },
    bootRoot: {
      flex: 1,
      backgroundColor: t.colors.canvas,
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
    },
    bootText: {
      color: t.colors.textSecondary,
      fontSize: 14,
    },
    header: {
      backgroundColor: t.colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: t.colors.border,
      paddingTop: 10,
      paddingBottom: 10,
    },
    headerTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    headerTitle: {
      fontSize: 20,
      fontWeight: "600",
      color: t.colors.text,
      letterSpacing: -0.3,
    },
    headerRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    iconBtn: {
      width: TOUCH_TARGET_MIN,
      height: TOUCH_TARGET_MIN,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surfaceLow,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    iconBtnPressed: {
      opacity: 0.72,
    },
    mainRow: {
      flex: 1,
      flexDirection: "row",
      backgroundColor: t.colors.canvas,
    },
    body: {
      flex: 1,
      backgroundColor: t.colors.canvas,
    },
    rail: {
      width: 96,
      paddingVertical: 14,
      paddingRight: 8,
      gap: 8,
      backgroundColor: t.colors.surface,
      borderRightWidth: 1,
      borderRightColor: t.colors.border,
    },
    railItem: {
      minHeight: 64,
      borderRadius: t.radius.md,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      paddingHorizontal: 6,
      paddingVertical: 8,
    },
    railItemActive: {
      backgroundColor: t.colors.primary,
    },
    railLabel: {
      fontSize: 11.5,
      fontWeight: "600",
      color: t.colors.textSecondary,
    },
    railLabelActive: {
      color: t.colors.white,
    },
    bottomBar: {
      flexDirection: "row",
      minHeight: 58,
      paddingTop: 6,
      backgroundColor: t.colors.surface,
      borderTopWidth: 1,
      borderTopColor: t.colors.border,
      gap: 4,
    },
    bottomTab: {
      flex: 1,
      minHeight: 48,
      borderRadius: t.radius.md,
      alignItems: "center",
      justifyContent: "center",
      gap: 2,
      paddingVertical: 4,
    },
    bottomTabActive: {
      backgroundColor: t.colors.primarySoft,
    },
    bottomTabLabel: {
      fontSize: 11.5,
      fontWeight: "600",
      color: t.colors.muted,
    },
    bottomTabLabelActive: {
      color: t.isDark ? t.colors.inversePrimary : t.colors.primary,
    },
    navIconWrap: {
      position: "relative",
      alignItems: "center",
      justifyContent: "center",
    },
    navBadge: {
      position: "absolute",
      top: -5,
      right: -12,
      minWidth: 17,
      height: 17,
      borderRadius: 9,
      paddingHorizontal: 4,
      backgroundColor: t.colors.danger,
      alignItems: "center",
      justifyContent: "center",
    },
    navBadgeActive: {
      backgroundColor: t.colors.white,
    },
    navBadgeText: {
      fontSize: 10,
      fontWeight: "700",
      color: t.colors.white,
    },
    navBadgeTextActive: {
      color: t.colors.primary,
    },
    topAlertBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingVertical: 8,
    },
    topAlertCritical: {
      backgroundColor: t.isDark ? t.colors.dangerBorder : t.colors.danger,
    },
    topAlertWarning: {
      backgroundColor: t.colors.primary,
    },
    topAlertLeft: {
      flex: 1,
      minHeight: TOUCH_TARGET_MIN - 8,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    topAlertText: {
      flex: 1,
      fontSize: 12.5,
      fontWeight: "700",
      color: t.colors.white,
    },
    topAlertActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    topAlertAckBtn: {
      minHeight: 36,
      paddingHorizontal: 10,
      borderRadius: t.radius.sm,
      backgroundColor: t.colors.white,
      alignItems: "center",
      justifyContent: "center",
    },
    topAlertAckText: {
      fontSize: 12,
      fontWeight: "700",
      color: t.colors.obsidian,
    },
    topAlertCloseBtn: {
      width: 36,
      height: 36,
      alignItems: "center",
      justifyContent: "center",
    },
  });
}
