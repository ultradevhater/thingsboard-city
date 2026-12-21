import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTheme, TOUCH_TARGET_MIN, type AppTheme } from "../theme";
import { triggerSelectionHaptic } from "../lib/haptics";

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  count?: number;
}

interface SegmentedControlProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  accessibilityLabel?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
}: SegmentedControlProps<T>) {
  const t = useAppTheme();
  const styles = useMemo(() => createStyles(t), [t]);

  return (
    <View
      style={styles.track}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
    >
      {options.map((opt) => {
        const active = value === opt.id;
        const a11yLabel =
          typeof opt.count === "number" && opt.count > 0
            ? `${opt.label}, ${opt.count} mục`
            : opt.label;
        return (
          <Pressable
            key={opt.id}
            accessibilityRole="tab"
            accessibilityLabel={a11yLabel}
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (!active) {
                triggerSelectionHaptic();
                onChange(opt.id);
              }
            }}
            android_ripple={{
              color: active ? t.colors.rippleOnPrimary : t.colors.ripple,
              borderless: false,
            }}
            style={({ pressed }) => [
              styles.item,
              active && styles.itemActive,
              pressed && styles.pressed,
            ]}
          >
            <Text
              maxFontSizeMultiplier={1.35}
              style={[styles.label, active && styles.labelActive]}
              numberOfLines={1}
            >
              {opt.label}
            </Text>
            {typeof opt.count === "number" && opt.count > 0 && (
              <View style={[styles.countPill, active && styles.countPillActive]}>
                <Text
                  maxFontSizeMultiplier={1.25}
                  style={[styles.countText, active && styles.countTextActive]}
                >
                  {opt.count > 99 ? "99+" : opt.count}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

function createStyles(t: AppTheme) {
  return StyleSheet.create({
    track: {
      flexDirection: "row",
      padding: 4,
      borderRadius: t.radius.md,
      backgroundColor: t.colors.surfaceLow,
      borderWidth: 1,
      borderColor: t.colors.border,
      gap: 4,
    },
    item: {
      flex: 1,
      minHeight: TOUCH_TARGET_MIN,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      paddingVertical: 8,
      paddingHorizontal: 6,
      borderRadius: t.radius.sm,
    },
    itemActive: {
      backgroundColor: t.colors.primary,
    },
    label: {
      fontSize: 12.5,
      fontWeight: "600",
      color: t.colors.textSecondary,
    },
    labelActive: {
      color: t.colors.white,
    },
    countPill: {
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      paddingHorizontal: 5,
      backgroundColor: t.colors.amberSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    countPillActive: {
      backgroundColor: t.colors.badgeOverlay,
    },
    countText: {
      fontSize: 11,
      fontWeight: "700",
      color: t.colors.amberText,
    },
    countTextActive: {
      color: t.colors.white,
    },
    pressed: {
      opacity: 0.85,
    },
  });
}
