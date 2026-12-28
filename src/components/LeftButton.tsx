import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { canLeave } from "../lib/departureTiming";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";
import { useNow } from "../lib/useNow";
import type { TaskRow } from "../types/task";

// "I left!", shown only around the time to go.
export default function LeftButton({
  task,
  busy,
  compact = false,
  onPress,
}: {
  task: TaskRow;
  busy: boolean;
  // The small version, for a row in a list.
  compact?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const now = useNow(15_000);
  if (!canLeave(task.leaving_by, task.datetime, now)) return null;
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      hitSlop={compact ? 8 : undefined}
      style={({ pressed }) => [styles.button, compact ? styles.compact : styles.full, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`I left for ${task.title}`}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.onSurfaceInverse} />
      ) : (
        <>
          {!compact && <Ionicons name="walk-outline" size={20} color={colors.onSurfaceInverse} />}
          <Text style={compact ? styles.compactText : styles.fullText}>I left!</Text>
        </>
      )}
    </Pressable>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: colors.accent,
  },
  full: {
    minHeight: 50,
    borderRadius: radius.pill,
    marginTop: 12,
  },
  compact: {
    minHeight: 30,
    minWidth: 58,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
  },
  pressed: {
    opacity: 0.7,
  },
  fullText: {
    color: colors.onSurfaceInverse,
    fontSize: type.large,
    fontWeight: "700",
  },
  compactText: {
    color: colors.onSurfaceInverse,
    fontSize: type.caption,
    fontWeight: "700",
  },
});
