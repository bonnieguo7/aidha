import { Ionicons } from "@expo/vector-icons";
import { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

const FILL_MS = 350;
// Below this the label needs to be smaller to fit.
const SMALL_RING = 56;

// A ring that fills clockwise as `value` goes from 0 to 1, with a label in the
// middle, and turns solid with a checkmark when it's full. Drawn with borders:
// each side of the ring is a half circle turned into view behind a clipped half.
export default function ProgressRing({
  value,
  label,
  size,
  stroke = 7,
}: {
  value: number;
  label: string;
  size: number;
  stroke?: number;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const target = Math.min(Math.max(value, 0), 1);
  const progress = useRef(new Animated.Value(target)).current;
  useEffect(() => {
    const animation = Animated.timing(progress, { toValue: target, duration: FILL_MS, useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [progress, target]);

  const circle = { width: size, height: size, borderWidth: stroke };
  const half = { width: size / 2, height: size };
  // Unturned, the top and right borders cover the ring from -45° to 135°.
  const first = progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: ["-135deg", "45deg", "45deg"] });
  const second = progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: ["45deg", "45deg", "225deg"] });
  const isFull = target >= 1;

  return (
    <View style={{ width: size, height: size }}>
      <View style={[styles.circle, circle, styles.track]} />
      <View style={[styles.half, half, { left: size / 2 }]}>
        <Animated.View
          style={[styles.circle, circle, styles.arc, { left: -size / 2, transform: [{ rotate: first }] }]}
        />
      </View>
      <View style={[styles.half, half, { left: 0 }]}>
        <Animated.View style={[styles.circle, circle, styles.arc, { left: 0, transform: [{ rotate: second }] }]} />
      </View>
      <View style={[styles.center, isFull && styles.full]}>
        {isFull ? (
          <Ionicons name="checkmark" size={size * 0.45} color={colors.onSurfaceInverse} />
        ) : (
          <Text style={[styles.label, size < SMALL_RING && styles.labelSmall]} maxFontSizeMultiplier={1.3} numberOfLines={1}>
            {label}
          </Text>
        )}
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  circle: {
    position: "absolute",
    top: 0,
    borderRadius: radius.pill,
  },
  track: {
    left: 0,
    borderColor: colors.successSoft,
  },
  half: {
    position: "absolute",
    top: 0,
    overflow: "hidden",
  },
  arc: {
    borderTopColor: colors.success,
    borderRightColor: colors.success,
    borderBottomColor: "transparent",
    borderLeftColor: "transparent",
  },
  center: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  full: {
    backgroundColor: colors.success,
  },
  label: {
    fontSize: type.large,
    fontWeight: "700",
    color: colors.textPrimary,
  },
  labelSmall: {
    fontSize: type.caption,
  },
});
