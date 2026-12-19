import { useMemo, useRef, useState } from "react";
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { theme } from "../theme";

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
    const next = snap(value + delta);
    latestValRef.current = next;
    onValueChange(next);
    onSlidingComplete(next);
  };

  const selectPreset = (preset: number) => {
    if (disabled) return;
    latestValRef.current = preset;
    onValueChange(preset);
    onSlidingComplete(preset);
  };

  const thumbSize = 24;
  const clampedValue = Math.max(0, Math.min(100, value));
  const thumbLeft =
    trackWidth > 0 ? (clampedValue / 100) * Math.max(0, trackWidth - thumbSize) : 0;

  return (
    <View style={[styles.container, disabled && styles.disabled]}>
      <View style={styles.headerRow}>
        <Text style={styles.label}>Độ sáng mục tiêu</Text>
        <Text style={styles.valueText}>{clampedValue}%</Text>
      </View>

      <View style={styles.sliderRow}>
        <Pressable
          style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
          onPress={() => stepBy(-10)}
          disabled={disabled}
        >
          <Text style={styles.stepBtnText}>-10</Text>
        </Pressable>

        <View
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
          style={({ pressed }) => [styles.stepBtn, pressed && styles.pressed]}
          onPress={() => stepBy(10)}
          disabled={disabled}
        >
          <Text style={styles.stepBtnText}>+10</Text>
        </Pressable>
      </View>

      <View style={styles.presetRow}>
        {PRESETS.map((preset) => {
          const active = clampedValue === preset;
          return (
            <Pressable
              key={preset}
              onPress={() => selectPreset(preset)}
              disabled={disabled}
              style={({ pressed }) => [
                styles.presetBtn,
                active && styles.presetBtnActive,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.presetText, active && styles.presetTextActive]}>
                {preset}%
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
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
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.textSecondary,
  },
  valueText: {
    fontSize: 16,
    fontWeight: "700",
    color: theme.colors.amber,
  },
  sliderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  stepBtn: {
    width: 44,
    height: 36,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  stepBtnText: {
    fontSize: 13,
    fontWeight: "700",
    color: theme.colors.textSecondary,
  },
  trackTouchArea: {
    flex: 1,
    height: 40,
    justifyContent: "center",
  },
  trackBg: {
    height: 10,
    borderRadius: 5,
    backgroundColor: "#E2E8F0",
    overflow: "hidden",
  },
  trackFill: {
    height: "100%",
    backgroundColor: theme.colors.amber,
    borderRadius: 5,
  },
  thumb: {
    position: "absolute",
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.colors.white,
    borderWidth: 3,
    borderColor: theme.colors.amber,
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 3,
  },
  presetRow: {
    flexDirection: "row",
    gap: 8,
  },
  presetBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
  },
  presetBtnActive: {
    backgroundColor: theme.colors.amberSoft,
    borderColor: theme.colors.amber,
  },
  presetText: {
    fontSize: 13,
    fontWeight: "600",
    color: theme.colors.textSecondary,
  },
  presetTextActive: {
    color: "#B45309",
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.75,
  },
});
