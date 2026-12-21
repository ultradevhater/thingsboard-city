import { useMemo, useRef, useState } from "react";
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
} from "react-native";
import { useAppTheme, TOUCH_TARGET_MIN, type AppTheme } from "../theme";
import { triggerSelectionHaptic } from "../lib/haptics";

interface BrightnessSliderProps {
  value: number;
  disabled?: boolean;
  onValueChange: (val: number) => void;
  onSlidingComplete: (val: number) => void;
}

const PRESETS = [0, 30, 60, 100] as const;

function snap(raw: number): number {
  const clamped = Math.max(0, Math.min(100, raw));
  return Math.round(clamped / 5) * 5;
}

export function BrightnessSlider({
  value,
  disabled = false,
  onValueChange,
  onSlidingComplete,
}: BrightnessSliderProps) {
  const t = useAppTheme();
  const styles = useMemo(() => createStyles(t), [t]);

  const [trackWidth, setTrackWidth] = useState(0);
  const trackWidthRef = useRef(0);
  const latestValRef = useRef(value);
  const disabledRef = useRef(disabled);
  const onChangeRef = useRef(onValueChange);
  const onCompleteRef = useRef(onSlidingComplete);

  disabledRef.current = disabled;
  onChangeRef.current = onValueChange;
  onCompleteRef.current = onSlidingComplete;

  const updateFromX = (locationX: number, commit: boolean) => {
    const w = trackWidthRef.current;
    if (w <= 0) return;
    const pct = snap((locationX / w) * 100);
    latestValRef.current = pct;
    onChangeRef.current(pct);
    if (commit) {
      onCompleteRef.current(pct);
    }
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabledRef.current,
        onMoveShouldSetPanResponder: () => !disabledRef.current,
        onPanResponderGrant: (evt) => {
          updateFromX(evt.nativeEvent.locationX, false);
        },
        onPanResponderMove: (evt) => {
          updateFromX(evt.nativeEvent.locationX, false);
        },
        onPanResponderRelease: () => {
          onCompleteRef.current(latestValRef.current);
        },
        onPanResponderTerminate: () => {
          onCompleteRef.current(latestValRef.current);
        },
      }),
    []
  );

  const handleLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    trackWidthRef.current = width;
    setTrackWidth(width);
  };

  const stepBy = (delta: number) => {
    if (disabled) return;
    triggerSelectionHaptic();
    const next = snap(value + delta);
    latestValRef.current = next;
    onValueChange(next);
    onSlidingComplete(next);
  };

  const selectPreset = (preset: number) => {
    if (disabled) return;
    triggerSelectionHaptic();
    latestValRef.current = preset;
    onValueChange(preset);
    onSlidingComplete(preset);
  };

  const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
    if (disabled) return;
    if (event.nativeEvent.actionName === "increment") {
      stepBy(10);
    } else if (event.nativeEvent.actionName === "decrement") {
      stepBy(-10);
    }
  };

  const thumbSize = 22;
  const clampedValue = Math.max(0, Math.min(100, value));
  const thumbLeft =
    trackWidth > 0 ? (clampedValue / 100) * Math.max(0, trackWidth - thumbSize) : 0;

  return (
    <View style={[styles.container, disabled && styles.disabled]}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>Độ sáng thủ công</Text>
        <Text style={styles.valueText}>{clampedValue}%</Text>
      </View>

      <View style={styles.sliderRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Giảm độ sáng 10%"
          accessibilityState={{ disabled }}
          style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
          android_ripple={{ color: t.colors.ripple }}
          onPress={() => stepBy(-10)}
          disabled={disabled}
        >
          <Text maxFontSizeMultiplier={1.3} style={styles.stepBtnText}>
            -10
          </Text>
        </Pressable>

        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Độ sáng thủ công"
          accessibilityValue={{
            min: 0,
            max: 100,
            now: clampedValue,
            text: `${clampedValue}%`,
          }}
          accessibilityState={{ disabled }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={handleAccessibilityAction}
          style={styles.trackTouchArea}
          onLayout={handleLayout}
          {...panResponder.panHandlers}
        >
          <View style={styles.trackBg} pointerEvents="none">
            <View style={[styles.trackFill, { width: `${clampedValue}%` }]} />
          </View>
          {trackWidth > 0 && (
            <View
              style={[styles.thumb, { left: thumbLeft }]}
              pointerEvents="none"
            />
          )}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Tăng độ sáng 10%"
          accessibilityState={{ disabled }}
          style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
          android_ripple={{ color: t.colors.ripple }}
          onPress={() => stepBy(10)}
          disabled={disabled}
        >
          <Text maxFontSizeMultiplier={1.3} style={styles.stepBtnText}>
            +10
          </Text>
        </Pressable>
      </View>

      <View style={styles.presetRow}>
        {PRESETS.map((preset) => {
          const active = clampedValue === preset;
          return (
            <Pressable
              key={preset}
              accessibilityRole="button"
              accessibilityLabel={`Đặt độ sáng ${preset}%`}
              accessibilityState={{ disabled, selected: active }}
              onPress={() => selectPreset(preset)}
              android_ripple={{
                color: active ? t.colors.rippleOnPrimary : t.colors.ripple,
              }}
              disabled={disabled}
              style={({ pressed }) => [
                styles.presetBtn,
                active && styles.presetBtnActive,
                pressed && styles.pressed,
              ]}
            >
              <Text
                maxFontSizeMultiplier={1.3}
                style={[styles.presetText, active && styles.presetTextActive]}
              >
                {preset}%
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function createStyles(t: AppTheme) {
  return StyleSheet.create({
    container: {
      gap: 8,
    },
    disabled: {
      opacity: 0.6,
    },
    headerRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    label: {
      fontSize: 12.5,
      fontWeight: "600",
      color: t.colors.text,
    },
    valueText: {
      fontSize: 14,
      fontWeight: "700",
      color: t.isDark ? t.colors.inversePrimary : t.colors.primary,
    },
    sliderRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    stepBtn: {
      minWidth: TOUCH_TARGET_MIN,
      minHeight: TOUCH_TARGET_MIN,
      borderRadius: t.radius.sm,
      backgroundColor: t.colors.surfaceLow,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    stepBtnText: {
      fontSize: 12,
      fontWeight: "600",
      color: t.colors.text,
    },
    trackTouchArea: {
      flex: 1,
      height: TOUCH_TARGET_MIN,
      justifyContent: "center",
    },
    trackBg: {
      height: 8,
      borderRadius: 4,
      backgroundColor: t.colors.surfaceHigh,
      overflow: "hidden",
    },
    trackFill: {
      height: "100%",
      backgroundColor: t.isDark ? t.colors.inversePrimary : t.colors.primary,
      borderRadius: 4,
    },
    thumb: {
      position: "absolute",
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: t.colors.white,
      borderWidth: 2.5,
      borderColor: t.isDark ? t.colors.inversePrimary : t.colors.primary,
      shadowColor: t.colors.shadow,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.16,
      shadowRadius: 2,
      elevation: 2,
    },
    presetRow: {
      flexDirection: "row",
      gap: 6,
    },
    presetBtn: {
      flex: 1,
      minHeight: TOUCH_TARGET_MIN,
      paddingVertical: 8,
      borderRadius: t.radius.sm,
      backgroundColor: t.colors.surfaceLow,
      borderWidth: 1,
      borderColor: t.colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    presetBtnActive: {
      backgroundColor: t.colors.primary,
      borderColor: t.colors.primary,
    },
    presetText: {
      fontSize: 12,
      fontWeight: "600",
      color: t.colors.textSecondary,
    },
    presetTextActive: {
      color: t.colors.white,
    },
    pressed: {
      opacity: 0.78,
    },
  });
}
