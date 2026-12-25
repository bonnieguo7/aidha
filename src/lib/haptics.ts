import * as Haptics from "expo-haptics";

// expo-haptics is a native module - on a dev-client binary built before it
// was added, the native side isn't linked yet and notificationAsync rejects.
// Swallow that so a missing rebuild degrades to "no buzz" instead of an
// unhandled promise rejection breaking the completion flow.
export function playSuccessHaptic() {
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  } catch {
    // native module not linked in this binary yet - ignore.
  }
}
