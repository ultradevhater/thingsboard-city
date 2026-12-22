import * as Haptics from "expo-haptics";

export function triggerSelectionHaptic(): void {
  try {
    void Haptics.selectionAsync();
  } catch {
    // Ignore on platforms/simulators without haptic hardware
  }
}

export function triggerImpactHaptic(heavy = false): void {
  try {
    void Haptics.impactAsync(
      heavy ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light
    );
  } catch {
    // Ignore on platforms/simulators without haptic hardware
  }
}

export function triggerCriticalAlertHaptic(): void {
  try {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  } catch {
    // Ignore on platforms/simulators without haptic hardware
  }
}
