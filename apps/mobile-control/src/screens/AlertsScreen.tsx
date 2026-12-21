import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  formatAlarmTypeLabel,
  formatDeviceLabel,
  type TbAlarm,
  type ThingsBoardClient,
} from "@smartcity/tb-client";
import { SegmentedControl } from "../components/SegmentedControl";
import {
  ALARM_SEVERITY_VI,
  ALARM_STATUS_VI,
  formatTime,
  getSeverityColors,
} from "../lib/format";
import { useAppTheme, TOUCH_TARGET_MIN, type AppTheme } from "../theme";
import { triggerImpactHaptic } from "../lib/haptics";

type AlarmFilter = "ACTIVE" | "UNACK" | "ANY";

interface AlertsScreenProps {
  client: ThingsBoardClient;
  activeAlarms: TbAlarm[];
  onAlarmsChanged: () => Promise<void>;
  reduceMotion?: boolean;
}

const FILTERS: Array<{ id: AlarmFilter; label: string }> = [
  { id: "ACTIVE", label: "Đang mở" },
  { id: "UNACK", label: "Chưa XN" },
  { id: "ANY", label: "Tất cả" },
];

export function AlertsScreen({
  client,
  activeAlarms,
  onAlarmsChanged,
  reduceMotion = false,
}: AlertsScreenProps) {
  const t = useAppTheme();
  const styles = useMemo(() => createStyles(t), [t]);
  const severityColors = useMemo(() => getSeverityColors(t), [t]);
  const { width } = useWindowDimensions();
  const isWide = width >= 768;

  const [filter, setFilter] = useState<AlarmFilter>("ACTIVE");
  const [items, setItems] = useState<TbAlarm[]>(activeAlarms);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFiltered = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await client.alarms.listAlarms({
        searchStatus: filter,
        pageSize: 50,
      });
      setItems(page.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải cảnh báo.");
    } finally {
      setLoading(false);
    }
  }, [client, filter]);

  useEffect(() => {
    if (filter === "ACTIVE") setItems(activeAlarms);
  }, [activeAlarms, filter]);

  useEffect(() => {
    void loadFiltered();
  }, [loadFiltered]);

  const handleAck = async (alarmId: string) => {
    triggerImpactHaptic(false);
    setBusyId(`ack:${alarmId}`);
    setError(null);
    try {
      await client.alarms.ackAlarm(alarmId);
      await Promise.all([loadFiltered(), onAlarmsChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xác nhận cảnh báo thất bại.");
    } finally {
      setBusyId(null);
    }
  };

  const handleClear = async (alarmId: string) => {
    triggerImpactHaptic(false);
    setBusyId(`clear:${alarmId}`);
    setError(null);
    try {
      await client.alarms.clearAlarm(alarmId);
      await Promise.all([loadFiltered(), onAlarmsChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xóa cảnh báo thất bại.");
    } finally {
      setBusyId(null);
    }
  };

  const renderItem = ({ item }: { item: TbAlarm }) => {
    const sev = severityColors[item.severity] ?? severityColors.INDETERMINATE;
    const isAcked = Boolean(item.acknowledged) || item.status.endsWith("_ACK");
    const isCleared = Boolean(item.cleared) || item.status.startsWith("CLEARED_");
    const alarmId = item.id.id;
    const ackBusy = busyId === `ack:${alarmId}`;
    const clearBusy = busyId === `clear:${alarmId}`;
    const anyBusy = busyId !== null;

    return (
      <View
        style={[
          styles.card,
          isWide && styles.cardGridItem,
          { borderColor: sev.border },
        ]}
      >
        <View style={styles.cardTop}>
          <View style={[styles.sevBadge, { backgroundColor: sev.bg, borderColor: sev.border }]}>
            <Text maxFontSizeMultiplier={1.3} style={[styles.sevText, { color: sev.text }]}>
              {ALARM_SEVERITY_VI[item.severity] ?? item.severity}
            </Text>
          </View>
          <Text style={styles.timeText}>{formatTime(item.createdTime)}</Text>
        </View>

        <Text style={styles.alarmType}>{formatAlarmTypeLabel(item.type)}</Text>

        <View style={styles.metaLine}>
          <Ionicons name="hardware-chip-outline" size={14} color={t.colors.textSecondary} />
          <Text style={styles.metaText}>{formatDeviceLabel(item.originatorName)}</Text>
        </View>

        <Text style={styles.statusText}>
          {ALARM_STATUS_VI[item.status] ?? item.status}
        </Text>

        {(!isAcked || !isCleared) && (
          <View style={styles.actionRow}>
            {!isAcked && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Xác nhận cảnh báo ${formatAlarmTypeLabel(item.type)}`}
                accessibilityState={{ disabled: anyBusy, busy: ackBusy }}
                disabled={anyBusy}
                onPress={() => void handleAck(alarmId)}
                android_ripple={{ color: t.colors.rippleOnPrimary }}
                style={({ pressed }) => [
                  styles.btnAck,
                  pressed && styles.pressed,
                  anyBusy && styles.disabled,
                ]}
              >
                {ackBusy ? (
                  reduceMotion ? (
                    <Text style={styles.btnAckText}>Đang xử lý...</Text>
                  ) : (
                    <ActivityIndicator size="small" color={t.colors.white} />
                  )
                ) : (
                  <Text style={styles.btnAckText}>Xác nhận</Text>
                )}
              </Pressable>
            )}
            {!isCleared && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Xóa cảnh báo ${formatAlarmTypeLabel(item.type)}`}
                accessibilityState={{ disabled: anyBusy, busy: clearBusy }}
                disabled={anyBusy}
                onPress={() => void handleClear(alarmId)}
                android_ripple={{ color: t.colors.ripple }}
                style={({ pressed }) => [
                  styles.btnClear,
                  pressed && styles.pressed,
                  anyBusy && styles.disabled,
                ]}
              >
                {clearBusy ? (
                  reduceMotion ? (
                    <Text style={styles.btnClearText}>Đang xóa...</Text>
                  ) : (
                    <ActivityIndicator size="small" color={t.colors.text} />
                  )
                ) : (
                  <Text style={styles.btnClearText}>Xóa</Text>
                )}
              </Pressable>
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.root}>
      <View style={styles.innerWrap}>
        <View style={styles.filterWrap}>
          <SegmentedControl
            accessibilityLabel="Lọc trạng thái cảnh báo"
            options={FILTERS}
            value={filter}
            onChange={setFilter}
          />
        </View>

        {error && (
          <View style={styles.errorBox} accessibilityRole="alert">
            <Ionicons name="alert-circle" size={16} color={t.colors.dangerText} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <FlatList
          key={isWide ? "cols-2" : "cols-1"}
          numColumns={isWide ? 2 : 1}
          columnWrapperStyle={isWide ? styles.columnGap : undefined}
          data={items}
          keyExtractor={(item) => item.id.id}
          renderItem={renderItem}
          contentContainerStyle={[
            styles.listContent,
            items.length === 0 && styles.emptyContainer,
          ]}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => {
                void loadFiltered();
                void onAlarmsChanged();
              }}
              tintColor={t.isDark ? t.colors.inversePrimary : t.colors.primary}
              colors={[t.colors.primary]}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <View style={styles.emptyIcon}>
                <Ionicons name="shield-checkmark" size={34} color={t.colors.emerald} />
              </View>
              <Text style={styles.emptyTitle}>Không có cảnh báo nào</Text>
              <Text style={styles.emptySubtitle}>
                Hệ thống đô thị thông minh đang hoạt động ổn định. Kéo xuống để tải lại.
              </Text>
            </View>
          }
        />
      </View>
    </View>
  );
}

function createStyles(t: AppTheme) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: t.colors.canvas,
    },
    innerWrap: {
      flex: 1,
      width: "100%",
      maxWidth: 1040,
      alignSelf: "center",
    },
    filterWrap: {
      paddingHorizontal: 16,
      paddingTop: 14,
      paddingBottom: 4,
    },
    errorBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginHorizontal: 16,
      marginTop: 8,
      padding: 10,
      backgroundColor: t.colors.dangerSoft,
      borderRadius: t.radius.md,
    },
    errorText: {
      flex: 1,
      fontSize: 12.5,
      color: t.colors.dangerText,
    },
    listContent: {
      padding: 16,
      gap: 12,
      paddingBottom: 28,
    },
    columnGap: {
      gap: 12,
    },
    emptyContainer: {
      flexGrow: 1,
      justifyContent: "center",
    },
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.lg,
      borderWidth: 1,
      borderColor: t.colors.border,
      padding: 14,
      gap: 8,
    },
    cardGridItem: {
      flex: 1,
    },
    cardTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    sevBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: t.radius.sm,
      borderWidth: 1,
    },
    sevText: {
      fontSize: 11.5,
      fontWeight: "600",
    },
    timeText: {
      fontSize: 12,
      color: t.colors.muted,
      fontWeight: "500",
    },
    alarmType: {
      fontSize: 15,
      fontWeight: "700",
      color: t.colors.text,
    },
    metaLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    metaText: {
      fontSize: 12.5,
      color: t.colors.textSecondary,
    },
    statusText: {
      fontSize: 12,
      color: t.colors.muted,
    },
    actionRow: {
      flexDirection: "row",
      gap: 8,
      marginTop: 4,
    },
    btnAck: {
      flex: 1,
      minHeight: TOUCH_TARGET_MIN,
      paddingVertical: 10,
      borderRadius: t.radius.sm,
      backgroundColor: t.colors.primary,
      alignItems: "center",
      justifyContent: "center",
    },
    btnAckText: {
      fontSize: 13,
      fontWeight: "600",
      color: t.colors.white,
    },
    btnClear: {
      flex: 1,
      minHeight: TOUCH_TARGET_MIN,
      paddingVertical: 10,
      borderRadius: t.radius.sm,
      backgroundColor: t.colors.surfaceLow,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    btnClearText: {
      fontSize: 13,
      fontWeight: "600",
      color: t.colors.text,
    },
    emptyBox: {
      alignItems: "center",
      paddingHorizontal: 28,
      gap: 8,
    },
    emptyIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: t.colors.emeraldSoft,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 4,
    },
    emptyTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: t.colors.text,
    },
    emptySubtitle: {
      fontSize: 13,
      color: t.colors.textSecondary,
      textAlign: "center",
      lineHeight: 18,
    },
    pressed: {
      opacity: 0.78,
    },
    disabled: {
      opacity: 0.5,
    },
  });
}
