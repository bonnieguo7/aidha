import { StyleSheet, Text, View } from "react-native";
import HabitRowItem from "./HabitRowItem";
import { radius, type, type Palette } from "../lib/theme";
import { useStyles } from "../lib/useTheme";
import type { HabitStatus } from "../lib/useHabits";
import type { HabitRow } from "../types/habit";
import { useSky } from "../lib/SkyContext";

// The habits in the "What's my day?" check-in: every habit, checkable in place - the ones still to
// do this period first, then the ones already done (still shown, so a mis-tap
// can be unchecked right there). Renders nothing if the user has no habits.
export default function HabitChecklist({
  statuses,
  busyIds,
  onCheckIn,
  onUncheck,
  onOpen,
}: {
  statuses: HabitStatus[];
  busyIds: Set<string>;
  onCheckIn: (habit: HabitRow) => void;
  onUncheck: (habit: HabitRow) => void;
  onOpen: (habit: HabitRow) => void;
}) {
  const styles = useStyles(makeStyles);
  const { sky } = useSky();
  if (statuses.length === 0) return null;
  const pending = statuses.filter((s) => !s.progress.met);
  const done = statuses.filter((s) => s.progress.met);
  const doneCount = done.length;

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <View style={styles.dot} />
        <Text style={[styles.label, { color: sky.ink }]}>Habits</Text>
        {doneCount > 0 && (
          <Text style={[styles.count, { color: sky.muted }]}>
            {doneCount} of {statuses.length} done
          </Text>
        )}
      </View>
      {[...pending, ...done].map((status) => (
        <HabitRowItem
          key={status.habit.id}
          status={status}
          busy={busyIds.has(status.habit.id)}
          onCheckIn={() => onCheckIn(status.habit)}
          onUncheck={() => onUncheck(status.habit)}
          onPress={() => onOpen(status.habit)}
        />
      ))}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  section: {
    marginBottom: 20,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.textSecondary,
  },
  label: {
    fontSize: type.caption,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.6,
    color: colors.textSecondary,
  },
  count: {
    marginLeft: "auto",
    fontSize: type.caption,
    color: colors.textSecondary,
  },
});
