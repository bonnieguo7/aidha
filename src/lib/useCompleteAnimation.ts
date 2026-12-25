import { useRef, useState } from "react";
import { Animated, LayoutAnimation, Platform, UIManager } from "react-native";
import { playSuccessHaptic } from "./haptics";

// Older Android (pre-Fabric) needs this opt-in for LayoutAnimation to do
// anything; harmless no-op everywhere else (iOS, and the new architecture).
if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// Shared "check something off" feel for any row that can be completed: a
// success haptic on tap, the circle fills in, then a quick fade + shrink of that row before the
// caller's own onComplete (the async save + state removal) actually runs -
// by the time the network call resolves the row is already invisible, so its
// removal from the list never causes a visible jump.
export function useCompleteAnimation() {
  const progress = useRef(new Animated.Value(0)).current;
  // True from the tap on, so the row's circle can show its checkmark.
  const [isCompleting, setIsCompleting] = useState(false);

  const animatedStyle = {
    opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
    transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] }) }],
  };

  // If saving fails (onComplete resolves to false) the row comes back.
  function playComplete(onComplete: () => Promise<boolean>) {
    if (isCompleting) return;
    setIsCompleting(true);
    playSuccessHaptic();
    Animated.timing(progress, {
      toValue: 1,
      duration: 180,
      delay: 160,
      useNativeDriver: true,
    }).start(async () => {
      const ok = await onComplete().catch(() => false);
      if (!ok) {
        progress.setValue(0);
        setIsCompleting(false);
      }
    });
  }

  return { animatedStyle, playComplete, isCompleting };
}

// Call right before removing a completed item from list state, so the
// remaining rows slide up to fill the gap instead of snapping into place.
export function configureRemovalAnimation() {
  LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
}
