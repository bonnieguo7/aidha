import { useEffect, useRef } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { radius, type, type Palette } from "../lib/theme";
import { useStyles } from "../lib/useTheme";

export interface Celebration {
  // Changes for every celebration, so the same message twice still replays.
  id: number;
  title: string;
  // Adds an Undo button.
  onUndo?: () => void;
}

const HOLD_MS = 1600;
// Long enough to notice a mistake and reach the button.
const HOLD_WITH_UNDO_MS = 5000;

// A small toast that drops in at the top of the screen after a task is
// completed. Only its Undo button takes touches.
export default function CelebrationToast({
  celebration,
  onDone,
}: {
  celebration: Celebration | null;
  onDone: () => void;
}) {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const appear = useRef(new Animated.Value(0)).current;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    if (!celebration) return;
    appear.setValue(0);
    const animation = Animated.sequence([
      Animated.spring(appear, { toValue: 1, friction: 6, useNativeDriver: true }),
      Animated.delay(celebration.onUndo ? HOLD_WITH_UNDO_MS : HOLD_MS),
      Animated.timing(appear, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]);
    animation.start(({ finished }) => {
      if (finished) onDoneRef.current();
    });
    return () => animation.stop();
    // Keyed on the id: each new celebration restarts the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celebration?.id]);

  if (!celebration) return null;

  return (
    <View style={[styles.wrap, { top: insets.top + 8 }]} pointerEvents="box-none">
      <Animated.View
        accessibilityLiveRegion="polite"
        style={[
          styles.toast,
          {
            opacity: appear,
            transform: [
              { translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) },
              { scale: appear.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
            ],
          },
        ]}
      >
        <Text style={styles.title}>{celebration.title}</Text>
        {celebration.onUndo && (
          <Pressable
            onPress={celebration.onUndo}
            hitSlop={12}
            style={({ pressed }) => pressed && styles.pressed}
            accessibilityRole="button"
            accessibilityLabel="Undo"
          >
            <Text style={styles.undo}>Undo</Text>
          </Pressable>
        )}
      </Animated.View>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
  },
  toast: {
    flexDirection: "row",
    gap: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.large,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 18,
    paddingVertical: 10,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  pressed: {
    opacity: 0.6,
  },
  undo: {
    fontSize: type.body,
    fontWeight: "700",
    color: colors.accent,
  },
  title: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
  },
});
