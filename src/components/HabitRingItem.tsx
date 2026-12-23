import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { periodPhrase, progressLabel, streakLabel } from "../lib/habits";
import { colors, radius, type } from "../lib/theme";
import type { HabitStatus } from "../lib/useHabits";
import ProgressRing from "./ProgressRing";

const RING_SIZE = 76;

// One habit on the Habits page. Tapping the ring checks in, or takes back the
// latest check-in once the goal is met; a long press takes one back partway
// there. Tapping the name opens the habit.
export default function HabitRingItem({
  status,
  busy,
  onCheckIn,
  onUncheck,
  onPress,
}: {
  status: HabitStatus;
  busy: boolean;
  onCheckIn: () => void;
  onUncheck: () => void;
  onPress: () => void;
}) {
  const { habit, progress } = status;
  const canUndo = progress.done > 0 && !progress.met;

  return (
    <View style={styles.item}>
      <Pressable
        onPress={progress.met ? onUncheck : onCheckIn}
        onLongPress={canUndo ? onUncheck : undefined}
        disabled={busy}
        style={({ pressed }) => pressed && styles.pressed}
        accessibilityRole="checkbox"
        accessibilityLabel={`${habit.title}, ${progressLabel(habit.cadence, progress)}`}
        accessibilityHint={progress.met ? "Unchecks it" : "Checks in"}
        accessibilityState={{ disabled: busy, checked: progress.met ? true : canUndo ? "mixed" : false }}
        accessibilityActions={canUndo ? [{ name: "undo", label: "Undo last check-in" }] : undefined}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "undo") onUncheck();
        }}
      >
        <View style={busy && styles.busy}>
          <ProgressRing value={progress.done / progress.target} label={`${progress.done}/${progress.target}`} size={RING_SIZE} />
        </View>
        {busy && (
          <View style={styles.spinner}>
            <ActivityIndicator size="small" color={colors.success} />
          </View>
        )}
      </Pressable>
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [styles.details, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`Open ${habit.title}`}
      >
        <Text style={styles.title} numberOfLines={2}>
          {habit.title}
        </Text>
        <Text style={styles.meta}>{progress.met ? progressLabel(habit.cadence, progress) : periodPhrase(habit.cadence)}</Text>
        {progress.streak > 0 && <Text style={styles.meta}>🔥 {streakLabel(habit.cadence, progress.streak)}</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  item: {
    alignItems: "center",
  },
  pressed: {
    opacity: 0.6,
  },
  busy: {
    opacity: 0.3,
  },
  spinner: {
    ...StyleSheet.absoluteFill,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  details: {
    alignSelf: "stretch",
    alignItems: "center",
    minHeight: 44,
    paddingTop: 6,
    paddingHorizontal: 4,
  },
  title: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
    textAlign: "center",
  },
  meta: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 1,
    textAlign: "center",
  },
});
