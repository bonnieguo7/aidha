import { Pressable, StyleSheet, Text } from "react-native";
import { periodPhrase, progressLabel, streakLabel } from "../lib/habits";
import { colors, type } from "../lib/theme";
import type { HabitStatus } from "../lib/useHabits";
import ProgressRing from "./ProgressRing";

const RING_SIZE = 76;

// One habit on the Habits page. Tapping it, ring or name, opens the habit -
// checking in happens there, so a stray tap here can't mark anything done.
export default function HabitRingItem({ status, onPress }: { status: HabitStatus; onPress: () => void }) {
  const { habit, progress } = status;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.item, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${habit.title}, ${progressLabel(habit.cadence, progress)}`}
      accessibilityHint="Opens the habit"
    >
      <ProgressRing value={progress.done / progress.target} label={`${progress.done}/${progress.target}`} size={RING_SIZE} />
      <Text style={styles.title} numberOfLines={2}>
        {habit.title}
      </Text>
      <Text style={styles.meta}>{progress.met ? progressLabel(habit.cadence, progress) : periodPhrase(habit.cadence)}</Text>
      {progress.streak > 0 && <Text style={styles.meta}>🔥 {streakLabel(habit.cadence, progress.streak)}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: {
    alignItems: "center",
    paddingHorizontal: 4,
  },
  pressed: {
    opacity: 0.6,
  },
  title: {
    fontSize: type.body,
    fontWeight: "600",
    color: colors.textPrimary,
    textAlign: "center",
    marginTop: 6,
  },
  meta: {
    fontSize: type.caption,
    color: colors.textSecondary,
    marginTop: 1,
    textAlign: "center",
  },
});
