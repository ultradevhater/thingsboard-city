import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { TbAlarm, ThingsBoardClient } from "@smartcity/tb-client";
import {
  ALARM_SEVERITY_VI,
  ALARM_STATUS_VI,
  SEVERITY_COLORS,
  deviceDisplayName,
  formatTime,
} from "../lib/format";
import { theme } from "../theme";

type AlarmFilter = "ACTIVE" | "UNACK" | "ANY";

interface AlertsScreenProps {
  client: ThingsBoardClient;
  activeAlarms: TbAlarm[];
  onAlarmsChanged: () => Promise<void>;
}

const FILTERS: { key: AlarmFilter; label: string }[] = [
  { key: "ACTIVE", label: "Đang hoạt động" },
  { key: "UNACK", label: "Chưa xác nhận" },
  { key: "ANY", label: "Tất cả" },
];

export function AlertsScreen({
  client,
  activeAlarms,
  onAlarmsChanged,
}: AlertsScreenProps) {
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
    if (filter === "ACTIVE") {
      setItems(activeAlarms);
    }
  }, [activeAlarms, filter]);

  useEffect(() => {
    void loadFiltered();
  }, [loadFiltered]);

  const handleAck = async (alarmId: string) => {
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
    const sev = SEVERITY_COLORS[item.severity] ?? SEVERITY_COLORS.INDETERMINATE;
    const isAcked = Boolean(item.acknowledged) || item.status.endsWith("_ACK");
    const isCleared = Boolean(item.cleared) || item.status.startsWith("CLEARED_");
    const alarmId = item.id.id;
    const ackBusy = busyId === `ack:${alarmId}`;
    const clearBusy = busyId === `clear:${alarmId}`;

    return (
      <View style={[styles.card, { borderLeftColor: sev.text, borderLeftWidth: 4 }]}>
        <View style={styles.cardTop}>
          <View
            style={[
              styles.sevBadge,
              { backgroundColor: sev.bg, borderColor: sev.border },
            ]}
          >
            <Text style={[styles.sevText, { color: sev.text }]}>
              {ALARM_SEVERITY_VI[item.severity] ?? item.severity}
            </Text>
          </View>
          <Text style={styles.timeText}>{formatTime(item.createdTime)}</Text>
        </View>

        <Text style={styles.alarmType}>{item.type}</Text>

        <View style={styles.metaLine}>
          <Ionicons name="hardware-chip-outline" size={14} color={theme.colors.muted} />
          <Text style={styles.metaText}>
            {deviceDisplayName(item.originatorName)}
            {item.originatorName ? ` (${item.originatorName})` : ""}
          </Text>
        </View>

        <Text style={styles.statusText}>
          {ALARM_STATUS_VI[item.status] ?? item.status}
        </Text>

        {(!isAcked || !isCleared) && (
          <View style={styles.actionRow}>
            {!isAcked && (
              <Pressable
                disabled={busyId !== null}
                onPress={() => void handleAck(alarmId)}
                style={({ pressed }) => [
                  styles.btn,
                  styles.btnAck,
                  pressed && styles.pressed,
                  busyId !== null && styles.disabled,
                ]}
              >
                {ackBusy ? (
                  <ActivityIndicator size="small" color={theme.colors.primaryDark} />
                ) : (
                  <>
                    <Ionicons
                      name="checkmark-done"
                      size={16}
                      color={theme.colors.primaryDark}
                    />
                    <Text style={styles.btnAckText}>Xác nhận (Ack)</Text>
                  </>
                )}
              </Pressable>
            )}

            {!isCleared && (
              <Pressable
                disabled={busyId !== null}
                onPress={() => void handleClear(alarmId)}
                style={({ pressed }) => [
                  styles.btn,
                  styles.btnClear,
                  pressed && styles.pressed,
                  busyId !== null && styles.disabled,
                ]}
              >
                {clearBusy ? (
                  <ActivityIndicator size="small" color="#047857" />
                ) : (
                  <>
                    <Ionicons name="trash-outline" size={16} color="#047857" />
                    <Text style={styles.btnClearText}>Xóa (Clear)</Text>
                  </>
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
      {/* Filter Pills */}
      <View style={styles.filterRow}>
        {FILTERS.map((f) => {
          const active = filter === f.key;
          return (
            <Pressable
              key={f.key}
              onPress={() => setFilter(f.key)}
              style={[styles.filterPill, active && styles.filterPillActive]}
            >
              <Text
                style={[styles.filterText, active && styles.filterTextActive]}
              >
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {error && (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle" size={16} color={theme.colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      <FlatList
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
            tintColor={theme.colors.primary}
            colors={[theme.colors.primary]}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <View style={styles.emptyIcon}>
              <Ionicons
                name="shield-checkmark"
                size={40}
                color={theme.colors.emerald}
              />
            </View>
            <Text style={styles.emptyTitle}>Không có cảnh báo nào</Text>
            <Text style={styles.emptySubtitle}>
              Hệ thống đô thị thông minh đang hoạt động ổn định. Kéo xuống để kiểm tra lại.
            </Text>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: theme.colors.canvas,
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  filterPillActive: {
    backgroundColor: theme.colors.header,
    borderColor: theme.colors.header,
  },
  filterText: {
    fontSize: 12.5,
    fontWeight: "600",
    color: theme.colors.textSecondary,
  },
  filterTextActive: {
    color: theme.colors.white,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 14,
    marginTop: 6,
    padding: 10,
    backgroundColor: theme.colors.dangerSoft,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: "#FCA5A5",
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    color: theme.colors.danger,
  },
  listContent: {
    padding: 14,
    gap: 10,
    paddingBottom: 24,
  },
  emptyContainer: {
    flexGrow: 1,
    justifyContent: "center",
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadow.card,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sevBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.radius.full,
    borderWidth: 1,
  },
  sevText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  timeText: {
    fontSize: 12,
    color: theme.colors.muted,
    fontWeight: "600",
  },
  alarmType: {
    fontSize: 15.5,
    fontWeight: "700",
    color: theme.colors.text,
  },
  metaLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  metaText: {
    fontSize: 12.5,
    color: theme.colors.textSecondary,
  },
  statusText: {
    fontSize: 12,
    color: theme.colors.muted,
    fontWeight: "500",
  },
  actionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
  },
  btn: {
    flex: 1,
    height: 40,
    borderRadius: theme.radius.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
  },
  btnAck: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: "#7DD3FC",
  },
  btnAckText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.primaryDark,
  },
  btnClear: {
    backgroundColor: theme.colors.emeraldSoft,
    borderColor: "#6EE7B7",
  },
  btnClearText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#047857",
  },
  emptyBox: {
    alignItems: "center",
    paddingHorizontal: 28,
    gap: 8,
  },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: theme.colors.emeraldSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: theme.colors.text,
  },
  emptySubtitle: {
    fontSize: 13,
    color: theme.colors.muted,
    textAlign: "center",
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.75,
  },
  disabled: {
    opacity: 0.55,
  },
});
