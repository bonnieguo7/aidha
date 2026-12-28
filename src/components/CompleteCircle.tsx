import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { radius, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

// The one control for ticking off a task: an empty circle while it's open, a
// filled one with a checkmark once it's done.
export default function CompleteCircle({
  title,
  done,
  busy = false,
  onPress,
}: {
  title: string;
  done: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => [styles.target, pressed && styles.pressed]}
      hitSlop={5}
      accessibilityRole="checkbox"
      accessibilityLabel={title}
      accessibilityState={{ checked: done, disabled: busy }}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.success} />
      ) : (
        <View style={[styles.circle, done && styles.circleDone]}>
          {done && <Ionicons name="checkmark" size={16} color={colors.onSurfaceInverse} />}
        </View>
      )}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  target: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.5,
  },
  circle: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.textSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  circleDone: {
    backgroundColor: colors.success,
    borderColor: colors.success,
  },
});
