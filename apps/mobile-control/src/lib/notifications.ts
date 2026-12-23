import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import {
  formatAlarmTypeLabel,
  formatDeviceLabel,
  type TbAlarm,
} from "@smartcity/tb-client";

const CHANNEL_CRITICAL = "smartcity-critical";
const CHANNEL_ALERTS = "smartcity-alerts";

// Present native system banners with sound even when the app is in foreground.
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      priority: Notifications.AndroidNotificationPriority.MAX,
    }),
  });
}

let channelsConfigured = false;

export async function initLocalNotifications(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    if (Platform.OS === "android" && !channelsConfigured) {
      await Promise.all([
        Notifications.setNotificationChannelAsync(CHANNEL_CRITICAL, {
          name: "Cảnh báo khẩn cấp",
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 300, 150, 300],
          enableLights: true,
          sound: "default",
          showBadge: true,
        }),
        Notifications.setNotificationChannelAsync(CHANNEL_ALERTS, {
          name: "Cảnh báo hệ thống",
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 200],
          sound: "default",
          showBadge: true,
        }),
      ]);
      channelsConfigured = true;
    }

    const current = await Notifications.getPermissionsAsync();
    if (current.status === "granted") return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === "granted";
  } catch {
    return false;
  }
}

export async function sendAlarmSystemNotification(alarm: TbAlarm): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    const isCritical = alarm.severity === "CRITICAL";
    const label = formatAlarmTypeLabel(alarm.type);
    const deviceLabel = formatDeviceLabel(alarm.originatorName);
    const rawDetail =
      typeof alarm.details?.message === "string" && alarm.details.message.trim()
        ? alarm.details.message.trim()
        : null;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: isCritical ? `KHẨN CẤP · ${label}` : `Cảnh báo · ${label}`,
        body: rawDetail ? `${deviceLabel}: ${rawDetail}` : `Thiết bị: ${deviceLabel}`,
        sound: "default",
        priority: isCritical
          ? Notifications.AndroidNotificationPriority.MAX
          : Notifications.AndroidNotificationPriority.HIGH,
        vibrate: isCritical ? [0, 300, 150, 300] : [0, 200],
        data: { alarmId: alarm.id.id, screen: "alerts" },
      },
      trigger: Platform.OS === "android"
        ? { channelId: isCritical ? CHANNEL_CRITICAL : CHANNEL_ALERTS }
        : null,
    });
  } catch {
    // Ignore notification errors on unsupported environments (e.g. web preview)
  }
}

export function subscribeNotificationTap(onOpenAlerts: () => void): () => void {
  try {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const screen = response.notification.request.content.data?.screen;
      if (screen === "alerts" || !screen) {
        onOpenAlerts();
      }
    });
    return () => sub.remove();
  } catch {
    return () => undefined;
  }
}
