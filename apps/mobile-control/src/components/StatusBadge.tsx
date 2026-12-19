import { StyleSheet, Text, View } from "react-native";
import { theme } from "../theme";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger" | "violet";

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  compact?: boolean;
}

const TONE_MAP: Record<BadgeTone, { bg: string; text: string; dot: string; border: string }> = {
  neutral: {
    bg: "#F1F5F9",
    text: theme.colors.textSecondary,
    dot: theme.colors.muted,
    border: theme.colors.border,
  },
  info: {
    bg: theme.colors.primarySoft,
    text: theme.colors.primaryDark,
    dot: theme.colors.primary,
    border: "#BAE6FD",
  },
  success: {
    bg: theme.colors.emeraldSoft,
    text: "#047857",
    dot: theme.colors.emerald,
    border: "#A7F3D0",
  },
  warning: {
    bg: theme.colors.amberSoft,
    text: "#B45309",
    dot: theme.colors.amber,
    border: "#FDE68A",
  },
  danger: {
    bg: theme.colors.dangerSoft,
    text: theme.colors.danger,
    dot: theme.colors.danger,
    border: "#FECACA",
  },
  violet: {
    bg: theme.colors.violetSoft,
    text: "#6D28D9",
    dot: theme.colors.violet,
    border: "#DDD6FE",
  },
};

export function StatusBadge({
  label,
  tone = "neutral",
  dot = false,
  compact = false,
}: StatusBadgeProps) {
  const palette = TONE_MAP[tone];
  return (
    <View
      style={[
        styles.badge,
        compact && styles.badgeCompact,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      {dot && <View style={[styles.dot, { backgroundColor: palette.dot }]} />}
      <Text
        style={[
          styles.text,
          compact && styles.textCompact,
          { color: palette.text },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: theme.radius.full,
    borderWidth: 1,
    gap: 6,
  },
  badgeCompact: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    gap: 4,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  text: {
    fontSize: 12,
    fontWeight: "600",
  },
  textCompact: {
    fontSize: 11,
  },
});
