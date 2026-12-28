import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { countdown } from "../lib/habitDuration";
import { clearTimer, pauseTimer, resumeTimer, type HabitTimer } from "../lib/habitTimer";
import { radius, type, type Palette } from "../lib/theme";
import { useColors, useStyles } from "../lib/useTheme";

// A running timer, inside the habit page's status card.
export default function HabitTimerPanel({
  timer,
  left,
  busy,
  onComplete,
}: {
  timer: HabitTimer;
  left: number;
  busy: boolean;
  onComplete: () => void;
}) {
  const colors = useColors();
  const styles = useStyles(makeStyles);
  const paused = timer.endsAt === null;
  return (
    <View style={styles.panel}>
      <Text style={styles.time} accessibilityRole="timer">
        {countdown(left)}
      </Text>
      <Text style={styles.label}>{paused ? "Paused" : left > 0 ? "Left to go" : "Time's up, saving…"}</Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${Math.min(100, (1 - left / timer.totalMs) * 100)}%` }]} />
      </View>
      {!timer.notify && <Text style={styles.hint}>Turn on notifications to hear when it's done.</Text>}
      <View style={styles.buttons}>
        <Pressable
          onPress={() => (paused ? resumeTimer(timer.habitId) : pauseTimer(timer.habitId))}
          style={styles.pause}
          accessibilityRole="button"
        >
          <Ionicons name={paused ? "play" : "pause"} size={18} color={colors.accent} />
          <Text style={styles.pauseText}>{paused ? "Resume" : "Pause"}</Text>
        </Pressable>
        <Pressable onPress={onComplete} disabled={busy} style={styles.complete} accessibilityRole="button">
          <Ionicons name="checkmark" size={18} color={colors.onSurfaceInverse} />
          <Text style={styles.completeText}>Mark complete</Text>
        </Pressable>
      </View>
      <Pressable onPress={() => clearTimer(timer.habitId)} hitSlop={8} style={styles.cancel} accessibilityRole="button">
        <Text style={styles.cancelText}>Cancel timer</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  panel: {
    marginTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 16,
  },
  time: {
    fontSize: 44,
    fontWeight: "800",
    textAlign: "center",
    color: colors.textPrimary,
    fontVariant: ["tabular-nums"],
  },
  label: {
    fontSize: type.caption,
    textAlign: "center",
    color: colors.textSecondary,
  },
  track: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.successSoft,
    overflow: "hidden",
    marginTop: 12,
  },
  fill: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.success,
  },
  hint: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 8,
  },
  buttons: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
  },
  pause: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingVertical: 12,
  },
  pauseText: {
    fontSize: type.large,
    fontWeight: "700",
    color: colors.accent,
  },
  complete: {
    flex: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.success,
    paddingVertical: 12,
  },
  completeText: {
    fontSize: type.large,
    fontWeight: "700",
    color: colors.onSurfaceInverse,
  },
  cancel: {
    alignSelf: "center",
    marginTop: 12,
  },
  cancelText: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textSecondary,
  },
});
