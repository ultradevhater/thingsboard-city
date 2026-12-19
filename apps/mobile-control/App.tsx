import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import {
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
import { createMobileTbClient, loadSavedHost } from "./src/lib/storage";
import { mergeTelemetry } from "./src/lib/format";
import { LoginScreen } from "./src/screens/LoginScreen";
import { MonitorScreen, type ControlSection } from "./src/screens/MonitorScreen";
import { ControlScreen } from "./src/screens/ControlScreen";
import { AlertsScreen } from "./src/screens/AlertsScreen";
import { theme } from "./src/theme";

type TabKey = "monitor" | "control" | "alerts";

const EMPTY_REGISTRY: SmartCityDeviceRegistry = {
  streetlight: null,
  parking: null,
  environment: null,
  all: [],
};

function MobileAppInner() {
  const [booting, setBooting] = useState(true);
  const [client, setClient] = useState<ThingsBoardClient | null>(null);
  const [user, setUser] = useState<TbUser | null>(null);
  const [host, setHost] = useState("");
  const [expiredNotice, setExpiredNotice] = useState<string | null>(null);

  const [tab, setTab] = useState<TabKey>("monitor");
  const [focusSection, setFocusSection] = useState<ControlSection | null>(null);
  const [registry, setRegistry] = useState<SmartCityDeviceRegistry>(EMPTY_REGISTRY);
  const [rawTelemetry, setRawTelemetry] = useState<Record<string, TbTelemetryMap>>({});
  const [activeAlarms, setActiveAlarms] = useState<TbAlarm[]>([]);
  const [transport, setTransport] = useState<LiveTransportMode>("disconnected");
  const [refreshing, setRefreshing] = useState(false);

  const handleAuthExpired = useCallback(() => {
    setClient(null);
    setUser(null);
    setRegistry(EMPTY_REGISTRY);
    setRawTelemetry({});
    setActiveAlarms([]);
    setTransport("disconnected");
    setExpiredNotice("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  }, []);

  // Restore saved session on app start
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
        // Invalid or expired session — show login screen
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
      // Keep last known alarms during transient errors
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
      // Ignore transient network error
    } finally {
      setRefreshing(false);
    }
  }, [client, refreshAlarms]);

  // Initial load after login
  useEffect(() => {
    if (client && user) {
      void refreshAll();
    }
  }, [client, user, refreshAll]);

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

  // Live telemetry subscription + alarm polling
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

  const confirmLogout = () => {
    Alert.alert("Đăng xuất", "Bạn muốn đăng xuất khỏi tài khoản ThingsBoard?", [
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
            setTab("monitor");
          })();
        },
      },
    ]);
  };

  if (booting) {
    return (
      <SafeAreaView style={styles.bootRoot}>
        <StatusBar style="light" />
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={styles.bootText}>Đang khởi động SmartCity Field...</Text>
      </SafeAreaView>
    );
  }

  if (!client || !user) {
    return (
      <SafeAreaView style={styles.loginSafe} edges={["top", "bottom"]}>
        <StatusBar style="light" />
        <LoginScreen
          expiredNotice={expiredNotice}
          onAuthExpired={handleAuthExpired}
          onSuccess={(tbClient, loggedInUser, savedHost) => {
            setExpiredNotice(null);
            setClient(tbClient);
            setUser(loggedInUser);
            setHost(savedHost);
            setTab("monitor");
          }}
        />
      </SafeAreaView>
    );
  }

  const transportColor =
    transport === "websocket"
      ? "#10B981"
      : transport === "polling"
      ? "#F59E0B"
      : "#EF4444";

  return (
    <SafeAreaView style={styles.appSafe} edges={["top", "bottom"]}>
      <StatusBar style="light" />

      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.headerTitleRow}>
            <View style={[styles.statusDot, { backgroundColor: transportColor }]} />
            <Text style={styles.headerTitle}>SmartCity Field</Text>
          </View>
          <Text style={styles.headerSub} numberOfLines={1}>
            {user.email} · {host.replace(/^https?:\/\//, "")}
          </Text>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={() => void refreshAll()}
            hitSlop={8}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={theme.colors.white} />
            ) : (
              <Ionicons name="refresh" size={20} color={theme.colors.white} />
            )}
          </Pressable>
          <Pressable
            onPress={confirmLogout}
            hitSlop={8}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.iconBtnPressed]}
          >
            <Ionicons name="log-out-outline" size={20} color="#FCA5A5" />
          </Pressable>
        </View>
      </View>

      {/* Main Content */}
      <View style={styles.body}>
        {tab === "monitor" && (
          <MonitorScreen
            registry={registry}
            streetlight={streetlight}
            parking={parking}
            environment={environment}
            activeAlarmCount={activeAlarms.length}
            transport={transport}
            refreshing={refreshing}
            onRefresh={() => void refreshAll()}
            onOpenControl={(section) => {
              setFocusSection(section);
              setTab("control");
            }}
            onOpenAlerts={() => setTab("alerts")}
          />
        )}

        {tab === "control" && (
          <ControlScreen
            client={client}
            registry={registry}
            streetlight={streetlight}
            parking={parking}
            environment={environment}
            focusSection={focusSection}
            onFocusHandled={() => setFocusSection(null)}
          />
        )}

        {tab === "alerts" && (
          <AlertsScreen
            client={client}
            activeAlarms={activeAlarms}
            onAlarmsChanged={refreshAlarms}
          />
        )}
      </View>

      {/* Bottom Tab Bar */}
      <View style={styles.tabBar}>
        <Pressable style={styles.tabItem} onPress={() => setTab("monitor")}>
          <Ionicons
            name={tab === "monitor" ? "pulse" : "pulse-outline"}
            size={22}
            color={tab === "monitor" ? theme.colors.primary : theme.colors.muted}
          />
          <Text
            style={[
              styles.tabLabel,
              tab === "monitor" && styles.tabLabelActive,
            ]}
          >
            Giám sát
          </Text>
        </Pressable>

        <Pressable style={styles.tabItem} onPress={() => setTab("control")}>
          <Ionicons
            name={tab === "control" ? "options" : "options-outline"}
            size={22}
            color={tab === "control" ? theme.colors.primary : theme.colors.muted}
          />
          <Text
            style={[
              styles.tabLabel,
              tab === "control" && styles.tabLabelActive,
            ]}
          >
            Điều khiển
          </Text>
        </Pressable>

        <Pressable style={styles.tabItem} onPress={() => setTab("alerts")}>
          <View>
            <Ionicons
              name={tab === "alerts" ? "warning" : "warning-outline"}
              size={22}
              color={tab === "alerts" ? theme.colors.primary : theme.colors.muted}
            />
            {activeAlarms.length > 0 && (
              <View style={styles.tabBadge}>
                <Text style={styles.tabBadgeText}>
                  {activeAlarms.length > 9 ? "9+" : activeAlarms.length}
                </Text>
              </View>
            )}
          </View>
          <Text
            style={[
              styles.tabLabel,
              tab === "alerts" && styles.tabLabelActive,
            ]}
          >
            Cảnh báo
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <MobileAppInner />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  bootRoot: {
    flex: 1,
    backgroundColor: theme.colors.header,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  bootText: {
    color: "#CBD5E1",
    fontSize: 14,
  },
  loginSafe: {
    flex: 1,
    backgroundColor: theme.colors.header,
  },
  appSafe: {
    flex: 1,
    backgroundColor: theme.colors.header,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: theme.colors.header,
    gap: 12,
  },
  headerLeft: {
    flex: 1,
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: theme.colors.white,
    letterSpacing: -0.2,
  },
  headerSub: {
    fontSize: 11.5,
    color: "#94A3B8",
    marginTop: 2,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: theme.colors.headerSubtle,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtnPressed: {
    opacity: 0.7,
  },
  body: {
    flex: 1,
    backgroundColor: theme.colors.canvas,
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  tabItem: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 2,
  },
  tabLabel: {
    fontSize: 11.5,
    fontWeight: "600",
    color: theme.colors.muted,
  },
  tabLabelActive: {
    color: theme.colors.primary,
    fontWeight: "700",
  },
  tabBadge: {
    position: "absolute",
    top: -5,
    right: -10,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: theme.colors.danger,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: theme.colors.surface,
  },
  tabBadgeText: {
    color: theme.colors.white,
    fontSize: 10,
    fontWeight: "800",
  },
});
