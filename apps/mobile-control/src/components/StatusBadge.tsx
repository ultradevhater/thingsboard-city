import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useAppTheme, type AppTheme } from "../theme";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger" | "violet";

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  compact?: boolean;
}

function getToneMap(
  t: AppTheme
): Record<BadgeTone, { bg: string; text: string; dot: string; border: string }> {
  return {
    neutral: {
      bg: t.colors.surfaceLow,
      text: t.colors.textSecondary,
      dot: t.colors.muted,
      border: t.colors.border,
    },
    info: {
      bg: t.colors.surfaceLow,
      text: t.colors.text,
      dot: t.colors.primary,
      border: t.colors.border,
    },
    success: {
      bg: t.colors.emeraldSoft,
      text: t.colors.emeraldText,
      dot: t.colors.emerald,
      border: t.colors.emeraldSoft,
    },
    warning: {
      bg: t.colors.amberSoft,
      text: t.colors.amberText,
      dot: t.colors.amber,
      border: t.colors.amberSoft,
    },
    danger: {
      bg: t.colors.dangerSoft,
      text: t.colors.dangerText,
      dot: t.colors.danger,
      border: t.colors.dangerSoft,
    },
    violet: {
      bg: t.colors.primary,
      text: t.colors.white,
      dot: t.colors.inversePrimary,
      border: t.colors.primary,
    },
  };
}

export function StatusBadge({
  label,
  tone = "neutral",
  dot = false,
  compact = false,
}: StatusBadgeProps) {
  const t = useAppTheme();
  const styles = useMemo(() => createStyles(t), [t]);
  const palette = useMemo(() => getToneMap(t)[tone], [t, tone]);

  return (
    <View
      accessibilityRole="text"
      style={[
        styles.badge,
        compact && styles.badgeCompact,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      {dot && <View style={[styles.dot, { backgroundColor: palette.dot }]} />}
      <Text
        maxFontSizeMultiplier={1.35}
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

function createStyles(t: AppTheme) {
  return StyleSheet.create({
    badge: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: t.radius.sm,
      borderWidth: 1,
      gap: 5,
    },
    badgeCompact: {
      paddingHorizontal: 7,
      paddingVertical: 2,
      gap: 4,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
    },
    text: {
      fontSize: 12,
      fontWeight: "600",
    },
    textCompact: {
      fontSize: 11,
    },
  });
}
