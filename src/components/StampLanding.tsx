import * as Haptics from "expo-haptics";
import { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from "react-native";
import PostmarkedStamp from "./PostmarkedStamp";
import type { Stamp } from "../lib/stamps";

const HOLD_MS = 900;
const STAMP_WIDTH = 168;

// Same guard as useCompleteAnimation: no buzz rather than an error when the
// native module isn't in this build.
function thunk() {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
  } catch {
    // Not linked - ignore.
  }
}

// The moment a stamp is earned: it drops onto the screen, the postmark hits it,
// and it fades away. Never takes touches. Mount it with a new key per stamp.
export default function StampLanding({ stamp, onDone }: { stamp: Stamp; onDone: () => void }) {
  const land = useRef(new Animated.Value(0)).current;
  const mark = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    let cancelled = false;
    let animation: Animated.CompositeAnimation | null = null;
    let buzz: ReturnType<typeof setTimeout> | undefined;

    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduceMotion) => {
        if (cancelled) return;
        if (reduceMotion) {
          land.setValue(1);
          mark.setValue(1);
          thunk();
        } else {
          buzz = setTimeout(thunk, 260 + 180 + 130);
        }
        const leave = [
          Animated.delay(HOLD_MS),
          Animated.timing(fade, { toValue: 0, duration: 240, useNativeDriver: true }),
        ];
        animation = Animated.sequence(
          reduceMotion
            ? leave
            : [
                Animated.timing(land, { toValue: 1, duration: 260, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }),
                Animated.delay(180),
                Animated.timing(mark, { toValue: 1, duration: 130, easing: Easing.in(Easing.quad), useNativeDriver: true }),
                ...leave,
              ]
        );
        animation.start(({ finished }) => {
          if (finished) onDoneRef.current();
        });
      });

    return () => {
      cancelled = true;
      clearTimeout(buzz);
      animation?.stop();
    };
  }, [land, mark, fade]);

  return (
    <View style={[StyleSheet.absoluteFill, styles.wrap]}>
      <Animated.View
        style={{
          opacity: Animated.multiply(fade, land.interpolate({ inputRange: [0, 0.4], outputRange: [0, 1], extrapolate: "clamp" })),
          transform: [
            { scale: land.interpolate({ inputRange: [0, 1], outputRange: [1.5, 1] }) },
            { rotate: land.interpolate({ inputRange: [0, 1], outputRange: ["-14deg", "0deg"] }) },
          ],
        }}
      >
        <PostmarkedStamp
          stamp={stamp}
          width={STAMP_WIDTH}
          postmarkStyle={{
            opacity: mark.interpolate({ inputRange: [0, 0.3], outputRange: [0, 1], extrapolate: "clamp" }),
            transform: [{ scale: mark.interpolate({ inputRange: [0, 1], outputRange: [2.2, 1] }) }],
          }}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
    pointerEvents: "none",
  },
});
